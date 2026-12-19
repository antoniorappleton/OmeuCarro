// js/estatisticas.js



// manter tracks dos graficos para destruir antes de recriar

const chartInstances = {};



document.addEventListener("DOMContentLoaded", () => {

  auth.onAuthStateChanged(async (user) => {

    if (!user) {

      window.location.href = "auth.html";

      return;

    }

    await initFilter();

    carregarEstatisticas(document.getElementById("filter-vehicle")?.value || null); // escolha inicial (endereço ou última usada)



    // --- NOVO: Listener de mensagens e refresh automático do token ---

    if (typeof window.listenToForegroundMessages === "function") {

      window.listenToForegroundMessages();

    }

    if ("Notification" in window && Notification.permission === "granted") {

      getUserSettings().then((settings) => {

        if (settings && settings.notificacoesAtivas !== false) {

          console.log("[Estatísticas] A atualizar token FCM...");

          window

            .requestNotificationPermissionAndSaveToken()

            .catch(console.error);

        }

      });

    }

    // -----------------------------------------------------------------

  });

});



// Escolha do veículo: botões (até 6 carros) ou lista (frotas maiores).
// O <select id="filter-vehicle"> guarda sempre o valor: o relatório PDF lê-o.
const CHAVE_VEICULO_STATS = "l100:stats-veiculo";
const MAX_BOTOES_VEICULO = 6;

async function initFilter() {
  const select = document.getElementById("filter-vehicle");
  const botoes = document.getElementById("stats-veiculos");
  if (!select) return;

  let veiculos = [];
  try {
    veiculos = await getVeiculosDoUtilizador();
  } catch (e) {
    console.error("Erro ao carregar veiculos filtro:", e);
    if (botoes) botoes.innerHTML = '<span class="stats-ambito-sub">Não foi possível carregar os veículos.</span>';
    return;
  }

  const nome = (v) => [v.nome || v.marca || "Veículo", v.matricula].filter(Boolean).join(" · ");
  select.innerHTML =
    `<option value="">Todos os veículos (${veiculos.length})</option>` +
    veiculos.map((v) => `<option value="${escStats(v.id)}">${escStats(nome(v))}</option>`).join("");

  // Valor inicial: ?vid= no endereço, senão a última escolha, senão todos
  const pedido = new URLSearchParams(location.search).get("vid");
  let guardado = null;
  try {
    guardado = localStorage.getItem(CHAVE_VEICULO_STATS);
  } catch (_) {}
  const valido = (id) => id && veiculos.some((v) => v.id === id);
  select.value = valido(pedido) ? pedido : valido(guardado) ? guardado : "";

  const usarBotoes = botoes && veiculos.length > 1 && veiculos.length <= MAX_BOTOES_VEICULO;
  if (botoes) {
    botoes.hidden = !usarBotoes;
    select.hidden = usarBotoes || veiculos.length <= 1;
    if (usarBotoes) {
      const opcoes = [{ id: "", rotulo: "Todos" }, ...veiculos.map((v) => ({ id: v.id, rotulo: v.nome || v.marca || "Veículo" }))];
      botoes.innerHTML = opcoes
        .map((o) => `<button type="button" class="ui-filter" data-vid="${escStats(o.id)}" aria-pressed="false">${escStats(o.rotulo)}</button>`)
        .join("");
      botoes.addEventListener("click", (ev) => {
        const b = ev.target.closest("[data-vid]");
        if (!b || b.dataset.vid === select.value) return;
        select.value = b.dataset.vid;
        select.dispatchEvent(new Event("change"));
      });
    } else if (veiculos.length <= 1) {
      botoes.innerHTML = "";
    }
  }

  function mostrarEscolha() {
    const vid = select.value;
    for (const b of botoes ? botoes.querySelectorAll("[data-vid]") : []) {
      const ativo = b.dataset.vid === vid;
      b.classList.toggle("is-active", ativo);
      b.setAttribute("aria-pressed", String(ativo));
    }
    const sub = document.getElementById("stats-ambito-sub");
    const v = veiculos.find((x) => x.id === vid);
    if (sub) {
      if (v) sub.textContent = [nome(v), [v.marca, v.modelo].filter(Boolean).join(" ")].filter(Boolean).join(" — ");
      else if (veiculos.length > 1) sub.textContent = `Todos os ${veiculos.length} veículos combinados. O consumo é calculado carro a carro.`;
      else sub.textContent = veiculos.length ? nome(veiculos[0]) : "Ainda não tens veículos.";
    }
  }
  mostrarEscolha();

  select.addEventListener("change", () => {
    const vid = select.value;
    try {
      if (vid) localStorage.setItem(CHAVE_VEICULO_STATS, vid);
      else localStorage.removeItem(CHAVE_VEICULO_STATS);
    } catch (_) {}
    const url = new URL(location.href);
    if (vid) url.searchParams.set("vid", vid);
    else url.searchParams.delete("vid");
    history.replaceState(null, "", url);
    mostrarEscolha();
    // Limpar gráficos antigos
    Object.keys(chartInstances).forEach((k) => destroyChart(k));
    carregarEstatisticas(vid || null);
  });
}

function escStats(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}



function destroyChart(id) {

  if (chartInstances[id]) {

    chartInstances[id].destroy();

    delete chartInstances[id];

  }

}



async function carregarEstatisticas(filterVeiculoId = null) {

  if (typeof Chart !== "undefined") {

    const isDark =

      window.matchMedia &&

      window.matchMedia("(prefers-color-scheme: dark)").matches;

    Chart.defaults.color = isDark ? "#cbd5e1" : "#0f172a";

    Chart.defaults.font.family = "'Inter', sans-serif";

    Chart.defaults.scale.grid.color = isDark ? "#334155" : "#e2e8f0";

  }



  try {

    let abastecimentos = await getTodosAbastecimentosDoUtilizador(1000);



    // FILTRO

    if (filterVeiculoId) {

      abastecimentos = abastecimentos.filter(

        (a) => a.veiculoId === filterVeiculoId,

      );

    }



    abastecimentos.sort((a, b) => dataKey(a.data).localeCompare(dataKey(b.data)));



    // --- AGREGAÇÕES ---

    let totalGasto = 0;

    let totalLitros = 0;



    const porMes = {};

    const porTipo = {};

    const porPosto = {};



    let minOdo = null;

    let maxOdo = null;



    // Para calculo de eficiencia, vamos agrupar por veiculo para calcular deltas

    const registersByVehicle = {};

    abastecimentos.forEach((a) => {

      const vid = a.veiculoId || "unknown";

      if (!registersByVehicle[vid]) registersByVehicle[vid] = [];

      registersByVehicle[vid].push(a);

    });



    // 1. Processar cada veículo separadamente para garantir consistência de odómetros

    Object.values(registersByVehicle).forEach((listaVeiculo) => {

      // Ordenar esta sub-lista

      listaVeiculo.sort((a, b) => dataKey(a.data).localeCompare(dataKey(b.data)));



      let lastOdoLocal = null;



      listaVeiculo.forEach((abs) => {

        const litros = Number(abs.litros) || 0;

        const preco = Number(abs.precoPorLitro) || 0;

        const custo = litros * preco;

        const odo = Number(abs.odometro);



        // Globais

        totalLitros += litros;

        totalGasto += custo;



        // Mes

        let mesKey = null;

        const d = toDate(abs.data);

        if (d && !isNaN(d.getTime())) {

          const ano = d.getFullYear();

          const mes = String(d.getMonth() + 1).padStart(2, "0");

          mesKey = `${ano}-${mes}`;

          if (!porMes[mesKey])

            porMes[mesKey] = { gasto: 0, litros: 0, kmPercorridos: 0 };



          porMes[mesKey].gasto += custo;

          porMes[mesKey].litros += litros;

        }



        // Tipo

        const tipo = abs.tipoCombustivel || "Outro";

        if (!porTipo[tipo]) porTipo[tipo] = { litros: 0 };

        porTipo[tipo].litros += litros;



        // Posto

        const posto =

          abs.posto && abs.posto.trim() ? abs.posto.trim() : "Sem posto";

        if (!porPosto[posto])

          porPosto[posto] = { visitas: 0, totalGasto: 0, litros: 0 };

        porPosto[posto].visitas += 1;

        porPosto[posto].totalGasto += custo;

        porPosto[posto].litros += litros;



        // Odometro (Min/Max apenas faz sentido se for UM veículo)

        if (!isNaN(odo)) {

          if (minOdo === null || odo < minOdo) minOdo = odo;

          if (maxOdo === null || odo > maxOdo) maxOdo = odo;



          // Delta Km

          if (lastOdoLocal !== null && odo > lastOdoLocal) {

            const delta = odo - lastOdoLocal;

            if (mesKey && porMes[mesKey]) {

              porMes[mesKey].kmPercorridos += delta;

            }

          }

          lastOdoLocal = odo;

        }

      });

    });



    // Obter settings do utilizador

    const settings = await getUserSettings();



    const allMonths = Object.keys(porMes).sort();

    const last12 = allMonths.slice(-12); // Mostrar ultimo ano



    // --- Restore Metrics Calculation ---

    const precoMedio = totalLitros > 0 ? totalGasto / totalLitros : 0;



    // Use pure Analytics logic (Same as Vehicle Card)

    let eficiencia = null;

    let totalKmPercorridos = 0;



    // Calculate total distance for context (naive sum of deltas found)

    Object.values(porMes).forEach(

      (m) => (totalKmPercorridos += m.kmPercorridos),

    );



    if (

      window.Analytics &&

      typeof window.Analytics.calculateConsumption === "function"

    ) {

      // CASE: Filter Active -> Just pass the list

      if (filterVeiculoId) {

        const result = window.Analytics.calculateConsumption(abastecimentos);

        if (result && result.averageL100) {

          eficiencia = result.averageL100;

        }

      } else {

        // CASE: Global (All Vehicles) -> Must aggregate individually!

        // Mix of odometers breaks calculation.

        let globalLiters = 0;

        let globalDist = 0;

        let hasValid = false;



        Object.values(registersByVehicle).forEach((list) => {

          const res = window.Analytics.calculateConsumption(list);

          if (res && res.totalDist > 0 && res.totalLiters > 0) {

            globalLiters += res.totalLiters;

            globalDist += res.totalDist;

            hasValid = true;

          }

        });



        if (hasValid && globalDist > 0) {

          eficiencia = (globalLiters / globalDist) * 100;

        }

      }



      // Convert Unit (eficiencia is L/100km here)

      if (eficiencia) {

        if (settings.unidadeConsumo === "km/L") {

          eficiencia = 100 / eficiencia;

        } else if (settings.unidadeConsumo === "mpg") {

          eficiencia = 235.214583 / eficiencia;

        }

      }

    }



    // Fallback if Analytics fails (not likely)

    if (!eficiencia && totalLitros > 0 && totalKmPercorridos > 0) {

      eficiencia = calculateEfficiency(

        totalKmPercorridos,

        totalLitros,

        settings.unidadeConsumo,

      );

    }

    // ------------------------------------



    // --- NON-CHART CALCULATIONS (New KPIs & Insights) ---

    // 1. Custo por Km (Global for the filtered period)

    let totalKmGlobal = 0;

    Object.values(porMes).forEach((m) => (totalKmGlobal += m.kmPercorridos));



    // 2. Micro-Contexts

    const numMonths = allMonths.length || 1;

    const avgSpend = totalGasto / numMonths;

    const avgLiters = totalLitros / numMonths;



    const currentMonthKey = last12[last12.length - 1]; // Last data point

    const prevMonthKey = last12[last12.length - 2]; // Comparison point



    // Price trend check (vs 2 months ago roughly, or simple vs prev)

    // We already have "trend" percentage in existing code (that usually sets kpi-trend).

    // We want to add a text context like "Mais caro que há 2 meses" or "Média: X/mês".



    const contextoGasto = `Média: ~${formatCurrency(avgSpend, settings.moeda)}/mês`;

    const contextoLitros = `Média: ~${formatVolume(avgLiters)}/mês`;



    // Efficiency Context

    // Simple heuristic: compare with user's avg or just say "Global avg"

    const contextoEficiencia = "Média do período selecionado";



    // Price Context

    const contextoPreco = "Média por litro (Global)";



    // 3. Insight Generator

    // Compare last month stats vs previous

    let insightText = "";

    if (currentMonthKey && prevMonthKey) {

      const curr = porMes[currentMonthKey];

      const prev = porMes[prevMonthKey];



      const spendDiff = curr.gasto - prev.gasto;

      const kmDiff = curr.kmPercorridos - prev.kmPercorridos;



      if (spendDiff > 0 && kmDiff < 0) {

        insightText =

          "Conduziste menos km este mês, mas gastaste mais em combustível.";

      } else if (spendDiff < 0 && kmDiff > 0) {

        insightText =

          "Ótimo! Conduziste mais km e gastaste menos que no mês anterior.";

      } else if (spendDiff > 0 && kmDiff > 0) {

        // Both up

        const costPerKmCurr = curr.gasto / (curr.kmPercorridos || 1);

        const costPerKmPrev = prev.gasto / (prev.kmPercorridos || 1);

        if (costPerKmCurr > costPerKmPrev) {

          insightText =

            "Aumentou o gasto e o custo por km. Verifica o preço do combustível ou a eficiência.";

        } else {

          insightText =

            "Gastaste mais, mas foi porque conduziste mais. O custo por km manteve-se estável.";

        }

      } else {

        insightText = "Gasto e distância reduziram face ao mês anterior.";

      }

    } else {

      insightText = "Continua a registar para ver insights de evolução.";

    }



    // --- RENDER DOM ---

    const totalGastoEl = document.getElementById("kpi-total-gasto");

    const totalLitrosEl = document.getElementById("kpi-total-litros");

    const precoMedioEl = document.getElementById("kpi-preco-medio");

    const eficienciaEl = document.getElementById("kpi-eficiencia");

    const custoKmEl = document.getElementById("kpi-custo-km"); // NEW



    // Context Elements

    const ctxGastoEl = document.getElementById("kpi-total-gasto-context");

    const ctxLitrosEl = document.getElementById("kpi-total-litros-context");

    const ctxPrecoEl = document.getElementById("kpi-preco-medio-context");

    const ctxEficEl = document.getElementById("kpi-eficiencia-context");



    // Insight Banner

    const insightBanner = document.getElementById("insight-banner");

    const insightTextEl = document.getElementById("insight-text");



    if (totalGastoEl)

      totalGastoEl.textContent = formatCurrency(totalGasto, settings.moeda);

    if (ctxGastoEl) ctxGastoEl.textContent = contextoGasto;



    if (totalLitrosEl) totalLitrosEl.textContent = formatVolume(totalLitros);

    if (ctxLitrosEl) ctxLitrosEl.textContent = contextoLitros;



    // Price KPI Update

    if (precoMedioEl)

      precoMedioEl.textContent = formatCurrency(precoMedio, settings.moeda);

    if (ctxPrecoEl) ctxPrecoEl.textContent = contextoPreco;



    // Efficiency KPI Update

    if (eficienciaEl)

      eficienciaEl.textContent = eficiencia

        ? formatConsumption(eficiencia, settings.unidadeConsumo)

        : "--";

    if (ctxEficEl) ctxEficEl.textContent = contextoEficiencia;



    // NEW Cost/Km

    // NEW Cost/Km

    if (custoKmEl) {

      // Robust Method: Use Efficiency * AveragePrice

      // This avoids issues with missing history gaps where TotalCost is small but TotalKm is huge.



      let costPerKm = 0;



      if (eficiencia && precoMedio && settings.unidadeConsumo === "L/100km") {

        costPerKm = (eficiencia * precoMedio) / 100;

      } else if (

        eficiencia &&

        precoMedio &&

        settings.unidadeConsumo === "km/L"

      ) {

        costPerKm = precoMedio / eficiencia;

      } else if (totalKmGlobal > 0 && totalGasto > 0) {

        // Fallback

        costPerKm = totalGasto / totalKmGlobal;

      }



      if (costPerKm > 0) {

        const sym = getCurrencySymbol(settings.moeda);

        // Show 3 decimals if small (< 0.10), else 2

        const valStr =

          costPerKm < 0.1 ? costPerKm.toFixed(3) : costPerKm.toFixed(2);

        custoKmEl.textContent = `${sym}${valStr}/km`;

      } else {

        const sym = getCurrencySymbol(settings.moeda);

        custoKmEl.textContent = `${sym}0.00/km`;

      }

    }



    // Insight Banner visibility

    if (insightBanner && insightTextEl && insightText) {

      insightTextEl.textContent = insightText;

      insightBanner.style.display = "flex";

    }



    // --- GRÁFICOS (PREPARATION) ---

    const labelsMeses = last12.map((m) => {

      const [ano, mes] = m.split("-");

      return formatMesCurto(Number(mes));

    });



    const dataGasto = last12.map((m) => porMes[m].gasto);

    const dataLitros = last12.map((m) => porMes[m].litros);

    const dataKm = last12.map((m) => porMes[m].kmPercorridos);

    const dataCusto100 = last12.map((m) => {

      const g = porMes[m].gasto;

      const k = porMes[m].kmPercorridos;

      return k > 0 ? (g / k) * 100 : 0;

    });



    const dataEficienciaMensal = last12.map((m) => {

      const l = porMes[m].litros;

      const k = porMes[m].kmPercorridos;

      // Validar L/100km básico

      return k > 0 ? (l / k) * 100 : 0;

    });



    // Helper para criar ou atualizar chart

    function createOrUpdateChart(id, type, data, options) {

      destroyChart(id);

      const canvas = document.getElementById(id);

      if (canvas) {

        chartInstances[id] = new Chart(canvas, { type, data, options });

      }

    }



    // 1. GASTOS

    createOrUpdateChart(

      "chart-gastos-mensais",

      "bar",

      {

        labels: labelsMeses,

        datasets: [

          {

            label: `Total (${getCurrencySymbol(settings.moeda)})`,

            data: dataGasto,

            backgroundColor: "#0c8c78",

            borderRadius: 4,

          },

        ],

      },

      {

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { display: false } },

      },

    );



    // 2. LITROS

    createOrUpdateChart(

      "chart-litros-mensais",

      "bar",

      {

        labels: labelsMeses,

        datasets: [

          {

            label: "Litros",

            data: dataLitros,

            backgroundColor: "#3b82f6",

            borderRadius: 4,

          },

        ],

      },

      {

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { display: false } },

      },

    );



    // 3. PRECO (Timeline)

    const timelineLabels = [];

    const timelineValues = [];

    abastecimentos.forEach((a) => {

      if (a.data) {

        const d = new Date(a.data);

        timelineLabels.push(`${d.getDate()}/${d.getMonth() + 1}`);

        timelineValues.push(Number(a.precoPorLitro) || 0);

      }

    });



    createOrUpdateChart(

      "chart-preco",

      "line",

      {

        labels: timelineLabels,

        datasets: [

          {

            label: `Preço ${getCurrencySymbol(settings.moeda)}/L`,

            data: timelineValues,

            borderColor: "#1b9b82",

            backgroundColor: "rgba(27,155,130,0.1)",

            tension: 0.1,

            fill: true,

            pointRadius: 1,

          },

        ],

      },

      {

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { display: false } },

      },

    );



    // 4. TIPOS

    createOrUpdateChart(

      "chart-tipos",

      "doughnut",

      {

        labels: Object.keys(porTipo),

        datasets: [

          {

            data: Object.values(porTipo).map((v) => v.litros),

            backgroundColor: ["#0c8c78", "#f59e0b", "#3b82f6", "#64748b"],

          },

        ],

      },

      {

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { position: "right" } },

      },

    );



    // 5. POSTOS

    const postosSorted = Object.entries(porPosto)

      .map(([k, v]) => ({ nome: k, ...v }))

      .sort((a, b) => b.visitas - a.visitas)

      .slice(0, 5);



    createOrUpdateChart(

      "chart-postos",

      "bar",

      {

        labels: postosSorted.map((p) => p.nome),

        datasets: [

          {

            label: "Visitas",

            data: postosSorted.map((p) => p.visitas),

            backgroundColor: "#0c8c78",

            borderRadius: 4,

          },

        ],

      },

      {

        indexAxis: "y",

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { display: false } },

      },

    );



    // 6. KM MENSAIS

    createOrUpdateChart(

      "chart-km-mensais",

      "bar",

      {

        labels: labelsMeses,

        datasets: [

          {

            label: "Km",

            data: dataKm,

            backgroundColor: "#f59e0b",

            borderRadius: 4,

          },

        ],

      },

      {

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { display: false } },

      },

    );



    // 7. CUSTO/100KM

    createOrUpdateChart(

      "chart-custo-100km",

      "line",

      {

        labels: labelsMeses,

        datasets: [

          {

            label: `${getCurrencySymbol(settings.moeda)}/100km`,

            data: dataCusto100,

            borderColor: "#ef4444",

            backgroundColor: "rgba(239, 68, 68, 0.1)",

            tension: 0.3,

            fill: true,

          },

        ],

      },

      {

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { display: false } },

      },

    );



    // 7.1 EFICIENCIA MENSAL (NOVO)

    const unitLabel = settings.unidadeConsumo || "L/100km";

    // NOTE: Se unidade for km/L, teríamos de converter dataEficienciaMensal

    // O array dataEficienciaMensal está em L/100km (base)



    let chartDataEfic = dataEficienciaMensal;

    if (unitLabel === "km/L") {

      chartDataEfic = dataEficienciaMensal.map((v) => (v > 0 ? 100 / v : 0));

    } else if (unitLabel === "mpg") {

      chartDataEfic = dataEficienciaMensal.map((v) =>

        v > 0 ? 235.214583 / v : 0,

      );

    }



    createOrUpdateChart(

      "chart-eficiencia-mensal",

      "line",

      {

        labels: labelsMeses,

        datasets: [

          {

            label: unitLabel,

            data: chartDataEfic,

            borderColor: "#8b5cf6", // Violet

            backgroundColor: "rgba(139, 92, 246, 0.1)",

            tension: 0.3,

            fill: true,

          },

        ],

      },

      {

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { display: false } },

      },

    );



    // 8. POSTOS BARATOS

    const postosBaratos = Object.entries(porPosto)

      .map(([nome, dados]) => ({

        nome,

        precoMedio: dados.litros > 0 ? dados.totalGasto / dados.litros : 0,

        visitas: dados.visitas,

      }))

      .filter((p) => p.visitas > 0 && p.precoMedio > 0)

      .sort((a, b) => a.precoMedio - b.precoMedio)

      .slice(0, 5);



    createOrUpdateChart(

      "chart-postos-baratos",

      "bar",

      {

        labels: postosBaratos.map(

          (p) => `${p.nome} (${formatCurrency(p.precoMedio, settings.moeda)})`,

        ),

        datasets: [

          {

            label: `${getCurrencySymbol(settings.moeda)}/L`,

            data: postosBaratos.map((p) => p.precoMedio),

            backgroundColor: "#10b981",

            borderRadius: 4,

          },

        ],

      },

      {

        indexAxis: "y",

        responsive: true,

        maintainAspectRatio: false,

        plugins: { legend: { display: false } },

        scales: { x: { min: 0 } },

      },

    );

  } catch (err) {

    console.error("Erro stats:", err);

  }

}



function formatMesCurto(m) {

  const nomes = [

    "Jan",

    "Fev",

    "Mar",

    "Abr",

    "Mai",

    "Jun",

    "Jul",

    "Ago",

    "Set",

    "Out",

    "Nov",

    "Dez",

  ];

  return nomes[m - 1] || "";

}

// `data` pode ser texto ("2026-11-27" / ISO com hora) ou Timestamp do Firestore.
function toDate(value) {
  if (!value) return null;
  const d = typeof value.toDate === "function" ? value.toDate() : new Date(value);
  return isNaN(d.getTime()) ? null : d;
}

function dataKey(value) {
  const d = toDate(value);
  return d ? d.toISOString() : "";
}
