// debitos.js — débitos diretos associados a um veículo (seguro, IUC, crédito, Via Verde…).
//
// Lógica pura (sem Firebase nem DOM): próxima cobrança, custo por mês/ano e estado.
// Funciona no browser (window.L100Debitos) e em Node (require).
//
// Um débito guardado em veiculos/{id}/debitos/{debitoId}:
//   tipo          "seguro" | "iuc" | "credito" | "viaverde" | "assistencia" | "estacionamento" | "outro"
//   entidade      texto (ex.: "Fidelidade")
//   valor         número em euros, por cobrança
//   periodicidade "mensal" | "trimestral" | "semestral" | "anual"
//   dataCobranca  "AAAA-MM-DD": uma data de cobrança conhecida (a próxima ou uma já passada)
//   dataFim       "AAAA-MM-DD" opcional: fim do contrato / última cobrança
//   conta         texto opcional (ex.: "CGD terminada em 1234")
//   referencia    texto opcional (nº de apólice, referência da autorização de débito)
//   notas         texto opcional
//   ativo         booleano (false = cancelado, fica no histórico)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.L100Debitos = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const DIA_MS = 24 * 60 * 60 * 1000;

  const TIPOS = {
    seguro: { rotulo: "Seguro", icone: "shield" },
    iuc: { rotulo: "IUC", icone: "receipt" },
    credito: { rotulo: "Crédito / leasing", icone: "wallet" },
    viaverde: { rotulo: "Via Verde / portagens", icone: "navigation" },
    assistencia: { rotulo: "Assistência em viagem", icone: "wrench" },
    estacionamento: { rotulo: "Estacionamento", icone: "pin" },
    outro: { rotulo: "Outro", icone: "file-text" },
  };

  const PERIODICIDADES = {
    mensal: { meses: 1, rotulo: "Mensal", curto: "mês" },
    trimestral: { meses: 3, rotulo: "Trimestral", curto: "trimestre" },
    semestral: { meses: 6, rotulo: "Semestral", curto: "semestre" },
    anual: { meses: 12, rotulo: "Anual", curto: "ano" },
  };

  const DIAS_AVISO = 7; // cobrança nos próximos 7 dias → "em breve"
  const DIAS_FIM_AVISO = 30; // contrato acaba nos próximos 30 dias → aviso

  function paraData(v) {
    if (v === null || v === undefined || v === "") return null;
    let d = null;
    if (typeof v.toDate === "function") d = v.toDate();
    else if (v instanceof Date) d = new Date(v.getTime());
    else if (typeof v === "string") {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
      d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    }
    return d && !isNaN(d.getTime()) ? d : null;
  }

  function inicioDoDia(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  /** Soma meses mantendo o dia (31 jan + 1 mês → 28/29 fev). */
  function somarMeses(data, meses, dia = data.getDate()) {
    const alvo = new Date(data.getFullYear(), data.getMonth() + meses, 1);
    const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
    alvo.setDate(Math.min(dia, ultimo));
    return alvo;
  }

  function mesesDe(debito) {
    return (PERIODICIDADES[debito && debito.periodicidade] || PERIODICIDADES.mensal).meses;
  }

  /**
   * Próxima cobrança a partir de hoje (inclusive), ou null se o débito está
   * inativo, não tem data, ou o contrato já acabou.
   */
  function proximaCobranca(debito, hoje = new Date()) {
    if (!debito || debito.ativo === false) return null;
    const base = paraData(debito.dataCobranca);
    if (!base) return null;
    const ref = inicioDoDia(hoje);
    const passo = mesesDe(debito);
    const dia = base.getDate();
    let d = base;
    // Avança até chegar a hoje (limite de segurança: 100 anos de cobranças)
    for (let n = 1; d < ref && n <= 1200; n++) d = somarMeses(base, passo * n, dia);
    const fim = paraData(debito.dataFim);
    if (fim && d > fim) return null;
    return d;
  }

  function custoMensal(debito) {
    const v = Number(debito && debito.valor);
    if (!isFinite(v) || v <= 0) return 0;
    return v / mesesDe(debito);
  }

  function custoAnual(debito) {
    return custoMensal(debito) * 12;
  }

  /**
   * Estado para mostrar na lista:
   *   "inativo"  cancelado
   *   "terminado" já passou a data de fim
   *   "breve"    cobrança nos próximos 7 dias
   *   "fim"      o contrato acaba nos próximos 30 dias
   *   "ok"       ativo, sem nada a assinalar
   */
  function estado(debito, hoje = new Date()) {
    if (!debito || debito.ativo === false) return { codigo: "inativo", proxima: null, dias: null };
    const proxima = proximaCobranca(debito, hoje);
    const ref = inicioDoDia(hoje);
    const fim = paraData(debito.dataFim);
    if (!proxima && fim && fim < ref) return { codigo: "terminado", proxima: null, dias: null };
    const dias = proxima ? Math.round((proxima - ref) / DIA_MS) : null;
    if (dias !== null && dias <= DIAS_AVISO) return { codigo: "breve", proxima, dias };
    if (fim && (fim - ref) / DIA_MS <= DIAS_FIM_AVISO) return { codigo: "fim", proxima, dias };
    return { codigo: "ok", proxima, dias };
  }

  /** Totais dos débitos ativos e a próxima cobrança de todos eles. */
  function resumo(lista, hoje = new Date()) {
    let mensal = 0;
    let ativos = 0;
    let proxima = null;
    for (const d of lista || []) {
      const e = estado(d, hoje);
      if (e.codigo === "inativo" || e.codigo === "terminado") continue;
      ativos++;
      mensal += custoMensal(d);
      if (e.proxima && (!proxima || e.proxima < proxima.data)) proxima = { data: e.proxima, debito: d };
    }
    return { ativos, mensal, anual: mensal * 12, proxima };
  }

  /** Ordem da lista: ativos por próxima cobrança; depois terminados e cancelados. */
  function comparar(a, b, hoje = new Date()) {
    const pa = proximaCobranca(a, hoje);
    const pb = proximaCobranca(b, hoje);
    if (pa && pb) return pa - pb;
    if (pa) return -1;
    if (pb) return 1;
    return String(a.entidade || "").localeCompare(String(b.entidade || ""), "pt");
  }

  /** Valida e normaliza o que vem do formulário. Devolve { ok, erro, dados }. */
  function normalizar(entrada) {
    const tipo = TIPOS[entrada.tipo] ? entrada.tipo : "outro";
    const periodicidade = PERIODICIDADES[entrada.periodicidade] ? entrada.periodicidade : "mensal";
    const valor = Number(String(entrada.valor ?? "").replace(",", "."));
    if (!isFinite(valor) || valor <= 0) return { ok: false, erro: "Indica o valor de cada cobrança." };
    const dataCobranca = String(entrada.dataCobranca || "").trim();
    if (!paraData(dataCobranca)) return { ok: false, erro: "Indica a data de uma cobrança (a próxima ou a última)." };
    const dataFim = String(entrada.dataFim || "").trim();
    if (dataFim && !paraData(dataFim)) return { ok: false, erro: "A data de fim não é válida." };
    if (dataFim && paraData(dataFim) < paraData(dataCobranca)) {
      return { ok: false, erro: "A data de fim é anterior à data da cobrança." };
    }
    const texto = (v, max = 200) => String(v || "").trim().slice(0, max);
    return {
      ok: true,
      dados: {
        tipo,
        entidade: texto(entrada.entidade, 80),
        valor: Math.round(valor * 100) / 100,
        periodicidade,
        dataCobranca,
        dataFim: dataFim || null,
        conta: texto(entrada.conta, 80),
        referencia: texto(entrada.referencia, 80),
        notas: texto(entrada.notas, 500),
        ativo: entrada.ativo !== false,
      },
    };
  }

  return {
    TIPOS,
    PERIODICIDADES,
    paraData,
    somarMeses,
    proximaCobranca,
    custoMensal,
    custoAnual,
    estado,
    resumo,
    comparar,
    normalizar,
  };
});
