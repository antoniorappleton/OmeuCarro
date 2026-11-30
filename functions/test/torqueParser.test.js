const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeTimestamp,
  parseTorquePayload,
} = require("../torqueParser");

test("normaliza segundos uma vez, preserva milissegundos e usa fallback inválido", () => {
  assert.equal(normalizeTimestamp(1_700_000_000, 10), 1_700_000_000_000);
  assert.equal(normalizeTimestamp(1_700_000_000_000, 10), 1_700_000_000_000);
  assert.equal(normalizeTimestamp("inválido", 10), 10);
});

test("extrai PIDs padrão, fuzzy e valores zero sem inventar campos ausentes", () => {
  const { parsed } = parseTorquePayload({
    k0b: "101",
    k33: "99",
    k46: "18",
    k11: "35",
    k2c: "0",
    k2d: "-2",
    k7a: "0",
    k78: "410",
    k06: "-5",
    k07: "2",
    "Intake air temperature (C)": "31",
  });

  assert.equal(parsed.map, 101);
  assert.equal(parsed.baro, 99);
  assert.equal(parsed.ambientTemp, 18);
  assert.equal(parsed.throttle, 35);
  assert.equal(parsed.egrCmd, 0);
  assert.equal(parsed.egrErr, -2);
  assert.equal(parsed.dpfDiffPressure, 0);
  assert.equal(parsed.egt, 410);
  assert.equal(parsed.stft, -5);
  assert.equal(parsed.ltft, 2);
  assert.equal(parsed.intake, 31);
  assert.equal(parsed.boost, null);
});

test("pidMap explícito tem prioridade sobre o PID padrão", () => {
  const { parsed } = parseTorquePayload(
    { customMap: "87", k0b: "101" },
    { map: "customMap" },
  );
  assert.equal(parsed.map, 87);
});

test("reconhece os códigos enviados pela L100 Companion e o MAP do Torque", () => {
  const { parsed } = parseTorquePayload({
    kd: "62", kc: "1800", k4: "41.2", k10: "12.5", k0b: "101", k11: "18.4",
    k06: "-2.3", k07: "4.7", k5: "88", kf: "31", k2c: "12.2", k2d: "-0.8",
    k7a: "1.25", k2f: "55.3", k46: "18", k33: "100", a6: "123456.7", k42: "14.1",
  });
  assert.equal(parsed.speed, 62);
  assert.equal(parsed.map, 101);
  assert.equal(parsed.stft, -2.3);
  assert.equal(parsed.ltft, 4.7);
  assert.equal(parsed.throttle, 18.4);
  assert.equal(parsed.egrCmd, 12.2);
  assert.equal(parsed.egrErr, -0.8);
  assert.equal(parsed.dpfDiffPressure, 1.25);
  assert.equal(parsed.baro, 100);
  assert.equal(parsed.ambientTemp, 18);
  assert.equal(parsed.intake, 31);
  assert.equal(parsed.voltage, 14.1);
  assert.equal(parseTorquePayload({ kb: "140" }).parsed.map, 140);
  assert.equal(parseTorquePayload({ kc: "800" }).parsed.speed, null);
});

test("extrai pressão de rampa em kPa e mantém o campo ausente como null", () => {
  const { parsed } = parseTorquePayload({ k23: "17099" });
  assert.equal(parsed.railPressureKpa, 17099);
  assert.equal(parseTorquePayload({}).parsed.railPressureKpa, null);
});
