const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("../../public/js/domain/debitos.js");

const HOJE = new Date(2026, 11, 19); // 19/12/2026
const dia = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : null);

test("somar meses mantém o dia e encosta ao fim do mês", () => {
  assert.equal(dia(D.somarMeses(new Date(2027, 0, 31), 1)), "2027-02-28");
  assert.equal(dia(D.somarMeses(new Date(2028, 0, 31), 1)), "2028-02-29");
  assert.equal(dia(D.somarMeses(new Date(2027, 0, 31), 2)), "2027-03-31");
});

test("próxima cobrança mensal avança a partir de uma data passada", () => {
  const d = { valor: 30, periodicidade: "mensal", dataCobranca: "2026-03-08" };
  assert.equal(dia(D.proximaCobranca(d, HOJE)), "2027-01-08");
});

test("dia 31 não fica preso no 28 depois de fevereiro", () => {
  const d = { valor: 30, periodicidade: "mensal", dataCobranca: "2026-01-31" };
  assert.equal(dia(D.proximaCobranca(d, HOJE)), "2026-12-31");
});

test("cobrança hoje conta como próxima", () => {
  const d = { valor: 30, periodicidade: "mensal", dataCobranca: "2026-11-19" };
  assert.equal(dia(D.proximaCobranca(d, HOJE)), "2026-12-19");
});

test("data futura fica como está; anual e trimestral avançam pelo período", () => {
  assert.equal(dia(D.proximaCobranca({ periodicidade: "anual", dataCobranca: "2027-04-30" }, HOJE)), "2027-04-30");
  assert.equal(dia(D.proximaCobranca({ periodicidade: "anual", dataCobranca: "2025-04-30" }, HOJE)), "2027-04-30");
  assert.equal(dia(D.proximaCobranca({ periodicidade: "trimestral", dataCobranca: "2026-06-01" }, HOJE)), "2027-03-01");
  assert.equal(dia(D.proximaCobranca({ periodicidade: "trimestral", dataCobranca: "2026-06-25" }, HOJE)), "2026-12-25");
});

test("sem próxima cobrança se inativo, sem data ou depois do fim", () => {
  assert.equal(D.proximaCobranca({ ativo: false, dataCobranca: "2027-01-01" }, HOJE), null);
  assert.equal(D.proximaCobranca({ dataCobranca: "" }, HOJE), null);
  assert.equal(D.proximaCobranca({ periodicidade: "mensal", dataCobranca: "2026-01-05", dataFim: "2026-12-10" }, HOJE), null);
});

test("custo por mês e por ano", () => {
  assert.equal(D.custoMensal({ valor: 30, periodicidade: "mensal" }), 30);
  assert.equal(D.custoMensal({ valor: 120, periodicidade: "trimestral" }), 40);
  assert.equal(D.custoAnual({ valor: 240, periodicidade: "anual" }), 240);
  assert.equal(D.custoMensal({ valor: "x", periodicidade: "mensal" }), 0);
});

test("estado: em breve, fim do contrato, terminado e cancelado", () => {
  assert.equal(D.estado({ periodicidade: "mensal", dataCobranca: "2026-12-22" }, HOJE).codigo, "breve");
  assert.equal(D.estado({ periodicidade: "mensal", dataCobranca: "2026-12-22" }, HOJE).dias, 3);
  assert.equal(D.estado({ periodicidade: "mensal", dataCobranca: "2027-01-05", dataFim: "2027-01-10" }, HOJE).codigo, "fim");
  assert.equal(D.estado({ periodicidade: "mensal", dataCobranca: "2026-01-05", dataFim: "2026-11-30" }, HOJE).codigo, "terminado");
  assert.equal(D.estado({ ativo: false, dataCobranca: "2027-01-05" }, HOJE).codigo, "inativo");
  assert.equal(D.estado({ periodicidade: "anual", dataCobranca: "2027-05-05" }, HOJE).codigo, "ok");
});

test("resumo soma só os ativos e encontra a próxima cobrança", () => {
  const lista = [
    { id: "a", valor: 30, periodicidade: "mensal", dataCobranca: "2026-12-28" },
    { id: "b", valor: 240, periodicidade: "anual", dataCobranca: "2027-04-30" },
    { id: "c", valor: 99, periodicidade: "mensal", dataCobranca: "2026-12-20", ativo: false },
  ];
  const r = D.resumo(lista, HOJE);
  assert.equal(r.ativos, 2);
  assert.equal(r.mensal, 50);
  assert.equal(r.anual, 600);
  assert.equal(r.proxima.debito.id, "a");
});

test("normalizar valida valor e datas e aceita vírgula decimal", () => {
  assert.equal(D.normalizar({ valor: "", dataCobranca: "2027-01-01" }).ok, false);
  assert.equal(D.normalizar({ valor: "10", dataCobranca: "" }).ok, false);
  assert.equal(D.normalizar({ valor: "10", dataCobranca: "2027-02-01", dataFim: "2027-01-01" }).ok, false);
  const r = D.normalizar({ tipo: "seguro", valor: "32,456", periodicidade: "mensal", dataCobranca: "2027-01-08", entidade: "  Fidelidade " });
  assert.equal(r.ok, true);
  assert.equal(r.dados.valor, 32.46);
  assert.equal(r.dados.entidade, "Fidelidade");
  assert.equal(r.dados.dataFim, null);
  assert.equal(r.dados.ativo, true);
  assert.equal(D.normalizar({ tipo: "xpto", periodicidade: "xpto", valor: 1, dataCobranca: "2027-01-01" }).dados.tipo, "outro");
});
