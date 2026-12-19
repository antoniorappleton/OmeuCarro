const test = require("node:test");
const assert = require("node:assert/strict");
const P = require("../../public/js/domain/prazos.js");

const HOJE = new Date(2026, 11, 19); // 19/12/2026
const ts = (y, m, d) => ({ toDate: () => new Date(y, m - 1, d) }); // Timestamp falso

function carro(extra = {}) {
  return {
    nome: "Clio",
    odometroAtual: 100000,
    seguro: { validade: ts(2027, 6, 1) },
    inspecao: { proximaData: ts(2027, 9, 1) },
    iuc: { dataLimite: ts(2027, 4, 30) },
    ...extra,
  };
}

test("aceita Timestamp, Date, segundos e texto AAAA-MM-DD", () => {
  const esperado = new Date(2027, 0, 5).getTime();
  assert.equal(P.paraData(ts(2027, 1, 5)).getTime(), esperado);
  assert.equal(P.paraData(new Date(2027, 0, 5)).getTime(), esperado);
  assert.equal(P.paraData("2027-01-05").getTime(), esperado);
  assert.equal(P.paraData({ seconds: esperado / 1000 }).getTime(), esperado);
  assert.equal(P.paraData(""), null);
  assert.equal(P.paraData("lixo"), null);
});

test("carro com tudo em dia fica 'ok' e indica o próximo prazo", () => {
  const itens = P.prazosDoVeiculo(carro(), { hoje: HOJE });
  const r = P.resumoVeiculo(itens);
  assert.equal(r.severidade, "ok");
  assert.equal(r.principal, null);
  assert.equal(r.proximo.tipo, "iuc");
  assert.match(r.proximo.texto, /^IUC vence daqui a 4 meses$/);
});

test("seguro a 20 dias é aviso; a 5 dias é crítico; vencido é crítico", () => {
  const a = P.prazosDoVeiculo(carro({ seguro: { validade: ts(2027, 1, 8) } }), { hoje: HOJE });
  assert.equal(a[0].tipo, "seguro");
  assert.equal(a[0].severidade, "aviso");
  assert.equal(a[0].texto, "Seguro vence em 20 dias");

  const c = P.prazosDoVeiculo(carro({ seguro: { validade: ts(2026, 12, 24) } }), { hoje: HOJE });
  assert.equal(c[0].severidade, "critico");

  const v = P.prazosDoVeiculo(carro({ seguro: { validade: ts(2026, 12, 16) } }), { hoje: HOJE });
  assert.equal(v[0].severidade, "critico");
  assert.equal(v[0].texto, "Seguro venceu há 3 dias");
});

test("textos de hoje, amanhã e ontem", () => {
  assert.equal(P.textoDias(0), "vence hoje");
  assert.equal(P.textoDias(1), "vence amanhã");
  assert.equal(P.textoDias(-1), "venceu ontem");
});

test("o mais urgente vem primeiro e define o estado do carro", () => {
  const itens = P.prazosDoVeiculo(
    carro({
      seguro: { validade: ts(2027, 1, 10) }, // aviso (22 dias)
      inspecao: { proximaData: ts(2026, 12, 1) }, // crítico (vencida)
    }),
    { hoje: HOJE },
  );
  const r = P.resumoVeiculo(itens);
  assert.equal(r.severidade, "critico");
  assert.equal(r.principal.tipo, "inspecao");
  assert.deepEqual(itens.slice(0, 2).map((i) => i.tipo), ["inspecao", "seguro"]);
  assert.equal(r.contagem.critico, 1);
  assert.equal(r.contagem.aviso, 1);
});

test("datas em falta geram um item 'info' que não muda o estado", () => {
  const itens = P.prazosDoVeiculo({ odometroAtual: 5000, seguro: {}, inspecao: null }, { hoje: HOJE });
  const falta = itens.find((i) => i.tipo === "dados");
  assert.equal(falta.severidade, "info");
  assert.equal(falta.texto, "Falta a data de: Seguro, Inspeção, IUC");
  assert.equal(P.resumoVeiculo(itens).severidade, "ok");
});

test("manutenção por km: aviso a 800 km, crítico quando passou", () => {
  const plano = { id: "p1", titulo: "Revisão", intervaloKm: 15000, ultimoKm: 85800 };
  const [a] = P.prazosDoVeiculo(carro(), { hoje: HOJE, planos: [plano] }).filter((i) => i.tipo === "manutencao");
  assert.equal(a.severidade, "aviso");
  assert.equal(a.kmRestantes, 800);
  assert.equal(a.texto, "Revisão daqui a 800 km");

  const [c] = P.prazosDoVeiculo(carro({ odometroAtual: 101500 }), { hoje: HOJE, planos: [plano] }).filter(
    (i) => i.tipo === "manutencao",
  );
  assert.equal(c.severidade, "critico");
  assert.equal(c.texto, "Revisão passou 700 km do limite");
});

test("manutenção por tempo e km: fica o critério mais urgente", () => {
  const plano = {
    titulo: "Óleo",
    intervaloKm: 20000,
    ultimoKm: 95000, // faltam 15 000 km → ok
    intervaloMeses: 12,
    ultimaData: "2025-12-25", // vence 25/12/2026 → crítico (6 dias)
  };
  const [m] = P.prazosDoVeiculo(carro(), { hoje: HOJE, planos: [plano] }).filter((i) => i.tipo === "manutencao");
  assert.equal(m.severidade, "critico");
  assert.equal(m.texto, "Óleo vence em 6 dias");
});

test("somar meses não salta o fim do mês (31 jan + 1 = 28 fev)", () => {
  const r = P.somarMeses(new Date(2027, 0, 31), 1);
  assert.equal(r.getMonth(), 1);
  assert.equal(r.getDate(), 28);
});

test("reserva de combustível vinda das analytics", () => {
  const itens = P.prazosDoVeiculo(carro(), {
    hoje: HOJE,
    analytics: { alertaFuelNivel: "warning", kmAteReservaEstimado: 1234 },
  });
  const f = itens.find((i) => i.tipo === "combustivel");
  assert.equal(f.severidade, "aviso");
  assert.equal(f.texto, "Combustível baixo (~1 234 km até à reserva)");
  assert.equal(f.acao, "abastecer");
});

test("km desatualizados há mais de 30 dias geram 'info'", () => {
  const itens = P.prazosDoVeiculo(carro({ odometroAtualizadoEm: ts(2026, 10, 1) }), { hoje: HOJE });
  const k = itens.find((i) => i.tipo === "km");
  assert.equal(k.severidade, "info");
  assert.equal(k.texto, "Km não atualizados há 79 dias");
});
