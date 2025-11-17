// ======= Estado global =======
let datosCanasta = {};
let ultimoValor = 0;

// Gráfico histórico (mensual)
let chartHistorico = null;
let historicoDesde = null;
let historicoHasta = null;

// ======= Helpers DOM =======
const $ = (id) => document.getElementById(id);

// ======= Tema para gráficos (unificado) =======
function getChartTheme(ctx, opts = {}) {
  const dark = document.body.classList.contains("dark");

  // Paletas desde CSS variables
  const line = getComputedStyle(document.documentElement).getPropertyValue(
    opts.alt ? "--chart2-line" : "--chart-line"
  ).trim();

  const grid = getComputedStyle(document.documentElement).getPropertyValue("--chart-grid").trim();
  const font = getComputedStyle(document.documentElement).getPropertyValue("--chart-font").trim();

  // Gradiente para el relleno
  const grad = ctx.createLinearGradient(0, 0, 0, ctx.canvas.height);
  const fillVar = getComputedStyle(document.documentElement).getPropertyValue(
    opts.alt ? "--chart2-fill" : "--chart-fill"
  ).trim();
  // Usamos el color rgba ya definido en la variable CSS
  grad.addColorStop(0, fillVar);
  grad.addColorStop(1, "rgba(0,0,0,0)");

  return { dark, line, grid, font, grad };
}

// ======= Modo oscuro =======
const modoToggle = $("modoToggle");
modoToggle.addEventListener("click", () => {
  document.body.classList.toggle("dark");
  modoToggle.textContent = document.body.classList.contains("dark") ? "☀️" : "🌙";
  // repintar ambos charts con el tema actual
  repaintHistorico();
  if (window.__pred_repaint) window.__pred_repaint();
});

// ======= Botón “Comenzar” =======
$("btnComenzar").addEventListener("click", () => {
  document.querySelector("#simulador").scrollIntoView({ behavior: "smooth" });
});

// ======= Cargar datos =======
Promise.all([
  fetch("data/canasta.json").then(r => r.json()),
  fetch("data/productos.json").then(r => r.json())
]).then(([canastaData, productosData]) => {
  datosCanasta = canastaData.canasta;       // estructura: { "2024": { "Enero": 760.00, ... }, ... }
  inicializarSelectores();
  inicializarFiltrosGrafico();
  actualizarCostoActual();
  crearGraficoHistorico(datosCanasta);
  mostrarProductos(productosData.productos);

  // Inicializar Predicciones usando promedios anuales derivados de datos mensuales
  initPrediccionesDesdeDatos(datosCanasta);
}).catch(() => {
  mostrarNotificacion("error", "No se pudieron cargar los datos iniciales.");
});

// ======= Inicializar selectores del simulador =======
function inicializarSelectores() {
  const anioSelect = $("anioSelect");
  const mesSelect = $("mesSelect");

  const anios = Object.keys(datosCanasta).sort((a, b) => a - b);
  anios.forEach(anio => {
    const opt = document.createElement("option");
    opt.value = anio;
    opt.textContent = anio;
    anioSelect.appendChild(opt);
  });

  const meses = Object.keys(datosCanasta[anios[0]]);
  meses.forEach(mes => {
    const opt = document.createElement("option");
    opt.value = mes;
    opt.textContent = mes;
    mesSelect.appendChild(opt);
  });

  anioSelect.addEventListener("change", actualizarCostoActual);
  mesSelect.addEventListener("change", actualizarCostoActual);
}

// ======= Inicializar filtros de gráfico histórico =======
function inicializarFiltrosGrafico() {
  const modo = $("modoGrafico");
  const rangoDiv = $("filtrosRango");
  const anioInicio = $("anioInicio");
  const anioFin = $("anioFin");

  const anios = Object.keys(datosCanasta).sort((a, b) => a - b);
  anios.forEach(a => {
    const opt1 = document.createElement("option");
    opt1.value = a; opt1.textContent = a; anioInicio.appendChild(opt1);
    const opt2 = document.createElement("option");
    opt2.value = a; opt2.textContent = a; anioFin.appendChild(opt2);
  });

  anioInicio.value = anios[0];
  anioFin.value = anios[anios.length - 1];

  modo.addEventListener("change", () => {
    rangoDiv.style.display = modo.value === "rango" ? "flex" : "none";
  });

  $("aplicarRango").addEventListener("click", () => {
    const inicio = parseInt(anioInicio.value);
    const fin = parseInt(anioFin.value);
    if (inicio > fin) return mostrarError("El año inicial no puede ser mayor que el final.");
    crearGraficoHistorico(datosCanasta, inicio, fin);
  });
}

// ======= Actualizar costo actual (simulador) =======
function actualizarCostoActual() {
  const anio = $("anioSelect").value;
  const mes = $("mesSelect").value;
  const valorCanasta = $("valorCanasta");

  if (!anio || !mes || !datosCanasta[anio]) {
    valorCanasta.textContent = "Selecciona año y mes.";
    return;
  }

  // Caso especial si defines último dato (puedes editar mes)
  if (anio === "2025" && datosCanasta["2025"]["Septiembre"]) {
    $("mesSelect").value = "Septiembre";
    ultimoValor = datosCanasta["2025"]["Septiembre"];
    valorCanasta.textContent = `$${ultimoValor.toFixed(2)} (Septiembre 2025)`;
    mostrarNotificacion("info", "📊 Último dato oficial del INEC disponible: Septiembre 2025.");
    return;
  }

  if (datosCanasta[anio][mes]) {
    ultimoValor = datosCanasta[anio][mes];
    valorCanasta.textContent = `$${ultimoValor.toFixed(2)} (${mes} ${anio})`;
  } else {
    valorCanasta.textContent = "No hay dato para ese mes.";
  }
}

// ======= Calcular poder adquisitivo =======
$("calcularBtn").addEventListener("click", () => {
  const sueldo = parseFloat($("sueldo").value);
  if (!sueldo || !ultimoValor) return mostrarError("Ingrese el sueldo y seleccione año/mes.");
  const Nm = sueldo / ultimoValor;
  mostrarResultado(Nm);
});

// ======= Comparar con año anterior =======
$("compararBtn").addEventListener("click", () => {
  const anio = parseInt($("anioSelect").value);
  const mes = $("mesSelect").value;
  const sueldo = parseFloat($("sueldo").value);
  if (!anio || !mes || !sueldo) return mostrarError("Seleccione datos válidos.");

  if (datosCanasta[anio] && datosCanasta[anio - 1] && datosCanasta[anio - 1][mes]) {
    const N_actual = sueldo / datosCanasta[anio][mes];
    const N_anterior = sueldo / datosCanasta[anio - 1][mes];
    const deltaN = N_actual - N_anterior;
    mostrarDelta(N_actual, N_anterior, deltaN);
  } else mostrarError("No hay datos del año anterior para comparar.");
});

// ======= Mostrar resultados =======
function mostrarResultado(Nm) {
  const res = $("resultado");
  const cons = $("consejos");
  let clase, mensaje, consejo;

  if (Nm < 0.60) {
    clase = "valor-bajo"; mensaje = "⚠️ Poder adquisitivo crítico";
    consejo = "Prioriza productos básicos y busca ofertas semanales.";
  } else if (Nm < 0.70) {
    clase = "valor-medio"; mensaje = "🔸 Poder adquisitivo medio";
    consejo = "Busca sustitutos económicos y revisa promociones.";
  } else {
    clase = "valor-bueno"; mensaje = "✅ Poder adquisitivo saludable";
    consejo = "Puedes ahorrar una parte del ingreso mensual.";
  }

  res.innerHTML = `<h3 class="${clase}">${(Nm * 100).toFixed(2)}%</h3><p>${mensaje}</p>`;
  cons.innerHTML = `<strong>💡 Consejo:</strong> ${consejo}`;
  mostrarNotificacion("exito", mensaje);
}

// ======= Comparación interanual =======
function mostrarDelta(N_actual, N_anterior, deltaN) {
  const res = $("resultado");
  const cambio = deltaN < 0 ? "🔻 Disminuyó" : "🔼 Aumentó";
  const clase = deltaN < 0 ? "valor-bajo" : "valor-bueno";
  res.innerHTML = `
    <h3 class="${clase}">${cambio} ${(deltaN * 100).toFixed(2)}%</h3>
    <p>Comparación interanual</p>
    <p>Antes: ${(N_anterior * 100).toFixed(2)}% — Ahora: ${(N_actual * 100).toFixed(2)}%</p>
  `;
  mostrarNotificacion(deltaN < 0 ? "advertencia" : "exito", `${cambio} el poder adquisitivo.`);
}

// ======= Productos =======
function mostrarProductos(lista) {
  const cont = $("listaProductos");
  cont.innerHTML = "";
  lista.forEach(p => {
    const card = document.createElement("div");
    card.classList.add("producto-card");
    card.innerHTML = `<h3>${p.nombre}</h3><p>💲 ${p.precio.toFixed(2)} USD</p><p>📦 ${p.unidad}</p>`;
    cont.appendChild(card);
  });
}

// ======= Gráfico histórico (mensual) =======
function crearGraficoHistorico(data, inicio = null, fin = null) {
  const ctx = $("graficoCanasta").getContext("2d");
  const anios = Object.keys(data).sort((a, b) => a - b);

  historicoDesde = (inicio ?? anios[0]).toString();
  historicoHasta = (fin ?? anios[anios.length - 1]).toString();

  const etiquetas = [];
  const valores = [];

  Object.keys(data)
    .filter(a => a >= historicoDesde && a <= historicoHasta)
    .forEach(anio => {
      Object.keys(data[anio]).forEach(mes => {
        etiquetas.push(`${mes.slice(0, 3)} ${anio}`);
        valores.push(data[anio][mes]);
      });
    });

  if (chartHistorico) chartHistorico.destroy();

  const theme = getChartTheme(ctx, { alt: false });

  chartHistorico = new Chart(ctx, {
    type: "line",
    data: {
      labels: etiquetas,
      datasets: [{
        label: "Costo Canasta Básica ($)",
        data: valores,
        borderColor: theme.line,
        backgroundColor: theme.grad,
        borderWidth: 3,
        fill: true,
        tension: 0.35,
        pointRadius: 2.8,
        pointHoverRadius: 5.2
      }]
    },
    options: {
      animation: {
        duration: 1200,
        easing: "easeOutQuart"
      },
      datasets: {
        line: {
          animations: {
            tension: { duration: 900, easing: "linear", from: 0.15, to: 0.4 }
          }
        }
      },
      interaction: { intersect: false, mode: "index" },
      plugins: {
        legend: {
          display: false,
          labels: { color: theme.font }
        },
        tooltip: {
          enabled: true,
          backgroundColor: "rgba(0,0,0,0.75)",
          titleColor: "#fff",
          bodyColor: "#fff",
          padding: 10,
          displayColors: false
        }
      },
      scales: {
        x: {
          grid: { color: theme.grid },
          ticks: { color: theme.font }
        },
        y: {
          grid: { color: theme.grid },
          ticks: { color: theme.font }
        }
      }
    }
  });
}

function repaintHistorico() {
  // repinta con el último rango usado
  if (!datosCanasta || Object.keys(datosCanasta).length === 0) return;
  crearGraficoHistorico(datosCanasta, historicoDesde, historicoHasta);
}

// ======= Alertas globales =======
function mostrarNotificacion(tipo, mensaje) {
  const cont = $("alertaGlobal");
  const alerta = document.createElement("div");
  alerta.classList.add("alerta", tipo);
  alerta.innerHTML = mensaje;
  cont.appendChild(alerta);
  setTimeout(() => {
    alerta.style.animation = "alertaOut .5s forwards";
    setTimeout(() => alerta.remove(), 500);
  }, 5000);
  alerta.addEventListener("click", () => {
    alerta.style.animation = "alertaOut .4s forwards";
    setTimeout(() => alerta.remove(), 400);
  });
}
function mostrarError(msg) { mostrarNotificacion("error", msg); }

// ======= Ayuda contextual =======
document.querySelectorAll(".help-icon").forEach(btn => {
  btn.addEventListener("click", () => {
    const tipo = btn.dataset.help;
    mostrarAyuda(tipo);
  });
});
function mostrarAyuda(tipo) {
  const ayudas = {
    inicio: "👋 Bienvenido a Canasta Inteligente.",
    simulador: "💰 Ingresa tu sueldo y calcula tu poder adquisitivo.",
    productos: "📦 Compara precios promedio de productos (fuente INEC).",
    estadisticas: "📊 Datos históricos de la canasta básica (INEC).",
    predicciones: "🔮 Elige modelo, rango de años y año objetivo para estimar."
  };
  const mensaje = ayudas[tipo] || "Ayuda no disponible.";
  const modal = document.createElement("div");
  modal.className = "help-modal";
  modal.innerHTML = `<div class='help-content'><p>${mensaje}</p><button id='cerrarAyuda'>Cerrar</button></div>`;
  document.body.appendChild(modal);
  $("cerrarAyuda").onclick = () => modal.remove();
  modal.addEventListener("click", e => { if (e.target === modal) modal.remove(); });
}

// ======================================================================
// ===============     SECCIÓN PREDICCIONES (INTEGRADA)    ==============
// ======================================================================

function initPrediccionesDesdeDatos(datosMensuales) {
  // --- Convertir a promedios anuales ---
  const anual = promedioAnual(datosMensuales); // { YYYY: promedio }

  // --- Preparar arrays ordenados ---
  const anios = Object.keys(anual).map(Number).sort((a,b)=>a-b);
  if (anios.length < 2) {
    $("ecuacionTexto").textContent = "Se requieren al menos 2 años de datos.";
    return;
  }
  const anio0 = anios[0];                         // base para t
  const xsBase = anios.map(y => y - anio0);       // t = año - anio0
  const ysBase = anios.map(y => anual[y]);

  // --- Poblar selects de rango y año objetivo ---
  fillYears($("rangoHistoricoInicio"), anios);
  fillYears($("rangoHistoricoFin"), anios);
  $("rangoHistoricoInicio").value = anios[0];
  $("rangoHistoricoFin").value = anios[anios.length - 1];
  $("anioObjetivo").value = anios[anios.length - 1] + 1;

  // --- Chart de predicción ---
  const ctx = $("graficoPredicciones").getContext("2d");
  let chartPred = null;

  // Mantener último estado para repintar con el tema
  let cacheYears = [...anios];
  let cacheValues = [...ysBase];
  let cachePred = null;

  // Utils
  function fillYears(sel, values) {
    sel.innerHTML = "";
    values.forEach(v => {
      const opt = document.createElement("option");
      opt.value = v; opt.textContent = v;
      sel.appendChild(opt);
    });
  }
  const formatUSD = v => (isFinite(v) ? `$ ${v.toFixed(2)}` : "—");

  // Regresión lineal y exponencial (log-lineal)
  function regressionLineal(xs, ys) {
    const n = xs.length;
    const sumX = xs.reduce((a,c)=>a+c,0);
    const sumY = ys.reduce((a,c)=>a+c,0);
    const sumXY = xs.reduce((a,c,i)=>a + c*ys[i],0);
    const sumXX = xs.reduce((a,c)=>a + c*c,0);
    const denom = n*sumXX - sumX*sumX;
    const b = (n*sumXY - sumX*sumY) / denom;
    const a = (sumY - b*sumX) / n;
    const yMean = sumY/n;
    const ssTot = ys.reduce((acc,y)=>acc+(y-yMean)**2,0);
    const ssRes = ys.reduce((acc,y,i)=>acc+(y-(a+b*xs[i]))**2,0);
    const r2 = 1 - (ssRes/ssTot);
    return { a, b, r2 };
  }
  function regressionExponencial(xs, ys) {
    const lnY = ys.map(v => Math.log(v));
    const { a, b } = regressionLineal(xs, lnY); // a = ln A, b = k
    const A = Math.exp(a), k = b;
    const yMean = ys.reduce((s,v)=>s+v,0)/ys.length;
    const ssTot = ys.reduce((acc,y)=>acc+(y-yMean)**2,0);
    const ssRes = ys.reduce((acc,y,i)=>acc+(y-(A*Math.exp(k*xs[i])))**2,0);
    const r2 = 1 - (ssRes/ssTot);
    return { A, k, r2 };
  }

  // Construir/actualizar el chart con tema y animaciones
  function renderChart(years, values, predLine) {
    const theme = getChartTheme(ctx, { alt: true });

    const datasets = [
      {
        label:"Histórico (promedio anual)",
        data: years.map((y,i)=>({x:y,y:values[i]})),
        borderColor: theme.line,
        backgroundColor: theme.grad,
        borderWidth: 3,
        fill: true,
        tension: 0.35,
        pointRadius: 3,
        pointHoverRadius: 5
      }
    ];
    if (predLine?.length) {
      datasets.push({
        label:"Modelo ajustado",
        data: predLine.map(([x,y])=>({x,y})),
        borderColor: theme.dark ? "#7dd3fc" : "#2563eb",
        borderWidth: 2,
        pointRadius: 0,
        fill: false,
        borderDash: [6,4]
      });
    }
    if (chartPred) chartPred.destroy();
    chartPred = new Chart(ctx, {
      type: "line",
      data: { datasets },
      options: {
        animation: { duration: 1200, easing: "easeOutQuart" },
        datasets: {
          line: {
            animations: {
              tension: { duration: 900, easing: "linear", from: 0.15, to: 0.4 }
            }
          }
        },
        interaction: { intersect: false, mode: "nearest" },
        plugins: {
          legend: {
            position: "top",
            labels: { color: theme.font }
          },
          tooltip: {
            enabled: true,
            backgroundColor: "rgba(0,0,0,0.75)",
            titleColor: "#fff",
            bodyColor: "#fff",
            padding: 10,
            displayColors: false
          }
        },
        parsing: false,
        scales: {
          x: {
            type: "linear",
            title: { display: true, text: "Año", color: theme.font },
            grid: { color: theme.grid },
            ticks: { color: theme.font }
          },
          y: {
            title: { display: true, text: "USD", color: theme.font },
            grid: { color: theme.grid },
            ticks: { color: theme.font }
          }
        }
      }
    });

    // actualizar cache para repintar con el toggle de tema
    cacheYears = years;
    cacheValues = values;
    cachePred = predLine;
    // expone un repintado global
    window.__pred_repaint = () => renderChart(cacheYears, cacheValues, cachePred);
  }

  // Primera pintura sin modelo
  renderChart(anios, ysBase, null);

  function clampRange(y0, y1) {
    const a = Math.min(y0, y1), b = Math.max(y0, y1);
    const years = anios.filter(y => y >= a && y <= b);
    const idxs = years.map(y => anios.indexOf(y));
    const X = idxs.map(i => xsBase[i]);
    const Y = idxs.map(i => ysBase[i]);
    return { years, X, Y };
  }

  function updateModel() {
    const yStart = Number($("rangoHistoricoInicio").value);
    const yEnd   = Number($("rangoHistoricoFin").value);
    const yObj   = Number($("anioObjetivo").value);
    const modelo = $("modeloPred").value;

    const { years, X, Y } = clampRange(yStart, yEnd);
    if (!years.length || X.length < 2) {
      $("ecuacionTexto").textContent = "Insuficientes datos en el rango.";
      $("r2Texto").textContent = "R²: —";
      $("precioPredicho").textContent = "—";
      $("notaPred").textContent = "Amplía el rango histórico o agrega datos.";
      renderChart(years, Y, null);
      return;
    }

    const tObj = yObj - anio0;
    let pred, ecuacionStr, r2, linePoints;

    if (modelo === "lineal") {
      const { a, b, r2: r2l } = regressionLineal(X, Y);
      pred = a + b * tObj;
      r2 = r2l;
      ecuacionStr = `C(t) = ${a.toFixed(2)} + ${b.toFixed(4)}·t  (t = año − ${anio0})`;
      const xmin = Math.min(...years);
      const xmax = Math.max(...years, yObj + 5);
      linePoints = [];
      for (let y = xmin; y <= xmax; y++) {
        const t = y - anio0;
        linePoints.push([y, a + b * t]);
      }
    } else {
      const { A, k, r2: r2e } = regressionExponencial(X, Y);
      pred = A * Math.exp(k * tObj);
      r2 = r2e;
      ecuacionStr = `C(t) = ${A.toFixed(2)} · e^{${k.toFixed(4)}·t}  (t = año − ${anio0})`;
      const xmin = Math.min(...years);
      const xmax = Math.max(...years, yObj + 5);
      linePoints = [];
      for (let y = xmin; y <= xmax; y++) {
        const t = y - anio0;
        linePoints.push([y, A * Math.exp(k * t)]);
      }
    }

    $("ecuacionTexto").textContent = ecuacionStr;
    $("r2Texto").textContent = `R²: ${isFinite(r2) ? r2.toFixed(4) : "—"}`;
    $("precioPredicho").textContent = formatUSD(pred);
    $("notaPred").textContent = `Predicción para ${yObj} usando modelo ${modelo}.`;

    const yVals = years.map(y => anual[y]);
    renderChart(years, yVals, linePoints);
  }

  // Eventos
  $("btnCalcularPred").addEventListener("click", updateModel);
  $("btnAplicarRangoHistorico").addEventListener("click", updateModel);
  $("modeloPred").addEventListener("change", updateModel);
}

// Promedio anual a partir de datos mensuales
function promedioAnual(mensual) {
  const acc = {}; const cnt = {};
  Object.entries(mensual).forEach(([anio, meses]) => {
    Object.values(meses).forEach(v => {
      const val = Number(v);
      if (!isFinite(val)) return;
      acc[anio] = (acc[anio] ?? 0) + val;
      cnt[anio] = (cnt[anio] ?? 0) + 1;
    });
  });
  const out = {};
  Object.keys(acc).forEach(y => out[y] = acc[y] / cnt[y]);
  return out;
}
