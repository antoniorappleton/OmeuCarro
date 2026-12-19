// frota.js — camada de dados dos ecrãs Início, Veículos e Alertas.
//
// Os ecrãs novos só falam com este ficheiro. Na fase 1 (espaços/frotas) muda-se
// aqui a origem dos dados sem tocar na UI.
//
// Depende (por agora) das funções globais de js/core/firestore.js e de
// js/domain/prazos.js (window.L100Prazos).
(function () {
  "use strict";

  const CHAVE_CONTADOR = "l100_alertas_contador";

  function mesDe(dataTexto) {
    return typeof dataTexto === "string" ? dataTexto.slice(0, 7) : null; // "AAAA-MM"
  }

  function mesChave(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function custoDe(a) {
    const total = Number(a.custoTotal ?? a.valorTotal);
    if (!isNaN(total) && total > 0) return total;
    return (Number(a.litros) || 0) * (Number(a.precoPorLitro) || 0);
  }

  /**
   * Carrega tudo o que os ecrãs precisam, já calculado.
   * @returns {Promise<{moeda, veiculos, kpis, atencao, info}>}
   */
  async function carregar() {
    const hoje = new Date();
    const [veiculos, abastecimentos, settings] = await Promise.all([
      getVeiculosDoUtilizador(),
      getTodosAbastecimentosDoUtilizador(500),
      getUserSettings().catch(() => null),
    ]);

    const extras = await Promise.all(
      veiculos.map(async (v) => {
        const [planos, analytics] = await Promise.all([
          getManutencoesPlaneadas(v.id).catch(() => []),
          getVehicleAnalytics(v.id).catch(() => null),
        ]);
        return { planos, analytics };
      }),
    );

    const mesAtual = mesChave(hoje);
    const mesAnterior = mesChave(new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1));

    const porVeiculo = {};
    for (const a of abastecimentos) {
      (porVeiculo[a.veiculoId] = porVeiculo[a.veiculoId] || []).push(a);
    }

    const vms = veiculos.map((v, i) => {
      const { planos, analytics } = extras[i];
      const abs = porVeiculo[v.id] || [];
      let gastoMes = 0;
      let gastoMesAnterior = 0;
      let litrosMes = 0;
      let ultimo = null;
      for (const a of abs) {
        const m = mesDe(a.data);
        if (m === mesAtual) {
          gastoMes += custoDe(a);
          litrosMes += Number(a.litros) || 0;
        } else if (m === mesAnterior) {
          gastoMesAnterior += custoDe(a);
        }
        if (a.data && (!ultimo || a.data > ultimo.data)) ultimo = a;
      }

      const prazos = L100Prazos.prazosDoVeiculo(v, { hoje, planos, analytics });
      const consumo = Number(analytics?.consumoMedioL100) || Number(v.consumoMedio) || null;

      return {
        id: v.id,
        veiculo: v,
        nome: v.nome || [v.marca, v.modelo].filter(Boolean).join(" ") || "Veículo",
        descricao: [v.marca, v.modelo, v.ano].filter(Boolean).join(" · "),
        matricula: v.matricula || "",
        combustivel: v.combustivelPadrao || "",
        fotoUrl: v.fotoUrl || null,
        kmAtual: Number(v.odometroAtual ?? v.odometroInicial ?? 0) || 0,
        consumo,
        gastoMes,
        gastoMesAnterior,
        litrosMes,
        nAbastecimentos: abs.length,
        ultimoAbastecimento: ultimo,
        prazos,
        estado: L100Prazos.resumoVeiculo(prazos),
      };
    });

    // Ordem dos cartões: primeiro os que precisam de atenção
    vms.sort(
      (a, b) =>
        L100Prazos.ORDEM[a.estado.severidade] - L100Prazos.ORDEM[b.estado.severidade] ||
        a.nome.localeCompare(b.nome, "pt"),
    );

    const atencao = [];
    const info = [];
    for (const vm of vms) {
      for (const p of vm.prazos) {
        const item = { ...p, veiculoId: vm.id, veiculoNome: vm.nome, matricula: vm.matricula };
        if (p.severidade === "critico" || p.severidade === "aviso") atencao.push(item);
        else if (p.severidade === "info") info.push(item);
      }
    }
    atencao.sort(L100Prazos.compararItens);

    const comConsumo = vms.filter((v) => v.consumo);
    const kpis = {
      nVeiculos: vms.length,
      gastoMes: vms.reduce((s, v) => s + v.gastoMes, 0),
      gastoMesAnterior: vms.reduce((s, v) => s + v.gastoMesAnterior, 0),
      litrosMes: vms.reduce((s, v) => s + v.litrosMes, 0),
      consumoMedio: comConsumo.length
        ? comConsumo.reduce((s, v) => s + v.consumo, 0) / comConsumo.length
        : null,
      criticos: atencao.filter((a) => a.severidade === "critico").length,
      avisos: atencao.filter((a) => a.severidade === "aviso").length,
    };

    // Contador para o distintivo de Alertas na navegação (lido em todas as páginas)
    try {
      localStorage.setItem(CHAVE_CONTADOR, String(kpis.criticos + kpis.avisos));
    } catch (_) {
      /* modo privado: sem contador */
    }

    return { moeda: settings?.moeda || "EUR", veiculos: vms, kpis, atencao, info };
  }

  /**
   * Prazos de um só veículo (página do veículo).
   * @returns {Promise<{id, veiculo, prazos, estado}|null>}
   */
  async function carregarVeiculo(id) {
    const doc = await db.collection("veiculos").doc(id).get();
    if (!doc.exists) return null;
    const v = { id: doc.id, ...doc.data() };
    const [planos, analytics] = await Promise.all([
      getManutencoesPlaneadas(id).catch(() => []),
      getVehicleAnalytics(id).catch(() => null),
    ]);
    const prazos = L100Prazos.prazosDoVeiculo(v, { hoje: new Date(), planos, analytics });
    return { id, veiculo: v, prazos, estado: L100Prazos.resumoVeiculo(prazos) };
  }

  function contadorAlertas() {
    try {
      return Number(localStorage.getItem(CHAVE_CONTADOR)) || 0;
    } catch (_) {
      return 0;
    }
  }

  window.L100Frota = { carregar, carregarVeiculo, contadorAlertas };
})();
