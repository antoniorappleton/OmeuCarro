// prazos.js — estado de um veículo: o que vence, quando, e quão urgente é.
//
// Lógica pura (sem Firebase nem DOM). Funciona no browser (window.L100Prazos)
// e em Node (require), para ser partilhada com as Cloud Functions na fase 3.
//
// Entradas aceites para datas: Timestamp do Firestore (toDate / seconds),
// Date, número (ms) ou texto "AAAA-MM-DD".
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.L100Prazos = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DIA_MS = 24 * 60 * 60 * 1000;

  // Limiares (dias / km) — num só sítio para a app e para os alertas
  const LIMITES = {
    diasCritico: 7, // vence em ≤ 7 dias (ou já venceu) → crítico
    diasAviso: 30, // vence em ≤ 30 dias → aviso
    kmCritico: 300, // faltam ≤ 300 km (ou já passou) → crítico
    kmAviso: 1000, // faltam ≤ 1000 km → aviso
    diasKmDesatualizados: 30, // km sem atualização há mais de N dias → info
  };

  // Ordem de urgência (menor = mais urgente)
  const ORDEM = { critico: 0, aviso: 1, info: 2, ok: 3 };

  function paraData(v) {
    if (v === null || v === undefined || v === "") return null;
    let d = null;
    if (typeof v.toDate === "function") d = v.toDate();
    else if (v instanceof Date) d = v;
    else if (typeof v === "object" && typeof v.seconds === "number") d = new Date(v.seconds * 1000);
    else if (typeof v === "number") d = new Date(v);
    else if (typeof v === "string") {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
      d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(v);
    }
    return d && !isNaN(d.getTime()) ? d : null;
  }

  function inicioDoDia(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  // Dias de calendário entre hoje e a data (negativo = já passou)
  function diasAte(data, hoje) {
    return Math.round((inicioDoDia(data) - inicioDoDia(hoje)) / DIA_MS);
  }

  function somarMeses(d, meses) {
    const r = new Date(d.getFullYear(), d.getMonth() + Number(meses), d.getDate());
    // 31 jan + 1 mês → último dia de fevereiro, não 3 de março
    if (r.getDate() !== d.getDate()) r.setDate(0);
    return r;
  }

  function severidadePorDias(dias) {
    if (dias <= LIMITES.diasCritico) return "critico";
    if (dias <= LIMITES.diasAviso) return "aviso";
    return "ok";
  }

  function severidadePorKm(km) {
    if (km <= LIMITES.kmCritico) return "critico";
    if (km <= LIMITES.kmAviso) return "aviso";
    return "ok";
  }

  function textoDias(dias) {
    if (dias < -1) return `venceu há ${-dias} dias`;
    if (dias === -1) return "venceu ontem";
    if (dias === 0) return "vence hoje";
    if (dias === 1) return "vence amanhã";
    if (dias <= 45) return `vence em ${dias} dias`;
    const meses = Math.round(dias / 30.4);
    return meses <= 1 ? "vence daqui a 1 mês" : `vence daqui a ${meses} meses`;
  }

  function formatarKm(n) {
    return Math.round(n)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  function textoKm(km) {
    if (km < 0) return `passou ${formatarKm(-km)} km do limite`;
    if (km === 0) return "é agora";
    return `daqui a ${formatarKm(km)} km`;
  }

  function maisUrgente(a, b) {
    return ORDEM[a] <= ORDEM[b] ? a : b;
  }

  function kmAtualDe(v) {
    const n = Number(v.odometroAtual ?? v.odometroInicial ?? 0);
    return isNaN(n) ? 0 : n;
  }

  /**
   * Lista o que vence (e o que falta) num veículo.
   * @param {object} v         documento do veículo
   * @param {object} [opts]
   * @param {Date}   [opts.hoje]
   * @param {Array}  [opts.planos]     manutencoesPlaneadas do veículo
   * @param {object} [opts.analytics]  analytics/current do veículo (reserva)
   * @returns {Array<{id, tipo, titulo, severidade, texto, dias, kmRestantes, data, acao}>}
   */
  function prazosDoVeiculo(v, opts = {}) {
    const hoje = opts.hoje || new Date();
    const planos = opts.planos || [];
    const analytics = opts.analytics || null;
    const itens = [];
    const emFalta = [];

    // 1. Datas legais (campos atuais do veículo)
    const legais = [
      { tipo: "seguro", titulo: "Seguro", valor: v.seguro && v.seguro.validade },
      { tipo: "inspecao", titulo: "Inspeção", valor: v.inspecao && v.inspecao.proximaData },
      { tipo: "iuc", titulo: "IUC", valor: v.iuc && v.iuc.dataLimite },
    ];
    for (const l of legais) {
      const data = paraData(l.valor);
      if (!data) {
        emFalta.push(l.titulo);
        continue;
      }
      const dias = diasAte(data, hoje);
      itens.push({
        id: l.tipo,
        tipo: l.tipo,
        titulo: l.titulo,
        severidade: severidadePorDias(dias),
        texto: `${l.titulo} ${textoDias(dias)}`,
        dias,
        kmRestantes: null,
        data,
        acao: "editar",
      });
    }

    // 2. Manutenções planeadas (por km e/ou por tempo)
    const kmAtual = kmAtualDe(v);
    for (const p of planos) {
      const titulo = p.titulo || p.tipo || "Manutenção";
      let sev = "ok";
      let dias = null;
      let kmRestantes = null;
      let data = null;
      let texto = null;

      if (p.intervaloKm && p.ultimoKm !== undefined && p.ultimoKm !== null) {
        const proximoKm = Number(p.ultimoKm) + Number(p.intervaloKm);
        kmRestantes = proximoKm - kmAtual;
        sev = severidadePorKm(kmRestantes);
        texto = `${titulo} ${textoKm(kmRestantes)}`;
      }

      const ultima = paraData(p.ultimaData);
      if (p.intervaloMeses && ultima) {
        data = somarMeses(ultima, p.intervaloMeses);
        dias = diasAte(data, hoje);
        const sevData = severidadePorDias(dias);
        // Fica o texto do critério mais urgente
        if (!texto || ORDEM[sevData] < ORDEM[sev]) texto = `${titulo} ${textoDias(dias)}`;
        sev = maisUrgente(sev, sevData);
      }

      if (!texto) continue; // plano sem critério calculável
      itens.push({
        id: `plano:${p.id || titulo}`,
        tipo: "manutencao",
        titulo,
        severidade: sev,
        texto,
        dias,
        kmRestantes,
        data,
        acao: "manutencao",
      });
    }

    // 3. Combustível (a partir das analytics já calculadas na app)
    if (analytics && analytics.alertaFuelNivel && analytics.alertaFuelNivel !== "none") {
      const critico = analytics.alertaFuelNivel === "critical";
      const km = analytics.kmAteReservaEstimado;
      itens.push({
        id: "combustivel",
        tipo: "combustivel",
        titulo: "Combustível",
        severidade: critico ? "critico" : "aviso",
        texto: critico
          ? "Na reserva: abasteça em breve"
          : km !== null && km !== undefined
            ? `Combustível baixo (~${formatarKm(km)} km até à reserva)`
            : "Combustível baixo",
        dias: null,
        kmRestantes: null,
        data: null,
        acao: "abastecer",
      });
    }

    // 4. Informação em falta / desatualizada (não muda o estado do carro)
    if (emFalta.length) {
      itens.push({
        id: "em-falta",
        tipo: "dados",
        titulo: "Datas em falta",
        severidade: "info",
        texto: `Falta a data de: ${emFalta.join(", ")}`,
        dias: null,
        kmRestantes: null,
        data: null,
        acao: "editar",
      });
    }

    const kmEm = paraData(v.odometroAtualizadoEm);
    if (kmEm) {
      const diasSem = -diasAte(kmEm, hoje);
      if (diasSem > LIMITES.diasKmDesatualizados) {
        itens.push({
          id: "km",
          tipo: "km",
          titulo: "Quilómetros",
          severidade: "info",
          texto: `Km não atualizados há ${diasSem} dias`,
          dias: null,
          kmRestantes: null,
          data: null,
          acao: "abastecer",
        });
      }
    }

    return itens.sort(compararItens);
  }

  function compararItens(a, b) {
    const s = ORDEM[a.severidade] - ORDEM[b.severidade];
    if (s) return s;
    const da = a.dias ?? Infinity;
    const db = b.dias ?? Infinity;
    if (da !== db) return da - db;
    return (a.kmRestantes ?? Infinity) - (b.kmRestantes ?? Infinity);
  }

  /**
   * Resume os itens num estado para o cartão do veículo.
   * @returns {{severidade: "critico"|"aviso"|"ok", principal, proximo, contagem}}
   *   principal: o item urgente a mostrar (crítico/aviso), ou null
   *   proximo:   o próximo prazo em dia (para "Tudo em dia · próximo: …"), ou null
   */
  function resumoVeiculo(itens) {
    const contagem = { critico: 0, aviso: 0, info: 0, ok: 0 };
    for (const i of itens) contagem[i.severidade]++;
    const severidade = contagem.critico ? "critico" : contagem.aviso ? "aviso" : "ok";
    const principal = itens.find((i) => i.severidade === "critico" || i.severidade === "aviso") || null;
    const proximo =
      itens
        .filter((i) => i.severidade === "ok" && i.dias !== null)
        .sort((a, b) => a.dias - b.dias)[0] || null;
    return { severidade, principal, proximo, contagem };
  }

  return {
    LIMITES,
    ORDEM,
    paraData,
    diasAte,
    somarMeses,
    textoDias,
    prazosDoVeiculo,
    resumoVeiculo,
    compararItens,
  };
});
