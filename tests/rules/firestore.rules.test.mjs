// Testes das regras do Firestore com dois utilizadores (Ana e Bruno) e um visitante.
// Garantem que ninguém lê ou altera os dados de outra pessoa.
// Correm no emulador: npm run test:emulador (a partir desta pasta).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, beforeEach, describe, test } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  setLogLevel,
  updateDoc,
  where,
} from "firebase/firestore";

const here = dirname(fileURLToPath(import.meta.url));
const rules = readFileSync(join(here, "..", "..", "firestore.rules"), "utf8");

const ANA = "ana";
const BRUNO = "bruno";
const CARRO_ANA = "carro-ana";

const SUBCOLECOES = [
  "documentos",
  "debitos",
  "reparacoes",
  "manutencoesPlaneadas",
  "analytics",
  "leiturasObd",
  "viagens",
  "diagnosticos",
];

let env;

before(async () => {
  setLogLevel("silent"); // as recusas esperadas não enchem o output
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
  env = await initializeTestEnvironment({
    projectId: "demo-omeucarro",
    firestore: { rules, host, port: Number(port) },
  });
});

after(async () => {
  await env?.cleanup();
});

// Estado inicial: a Ana tem um carro com um abastecimento e um registo em cada subcoleção.
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users", ANA), { nome: "Ana" });
    await setDoc(doc(db, "users", ANA, "settings", "general"), { moeda: "EUR" });
    await setDoc(doc(db, "veiculos", CARRO_ANA), { userId: ANA, nome: "Clio", ativo: true });
    await setDoc(doc(db, "veiculos", CARRO_ANA, "abastecimentos", "a1"), { userId: ANA, litros: 40 });
    for (const sub of SUBCOLECOES) {
      await setDoc(doc(db, "veiculos", CARRO_ANA, sub, "x1"), { userId: ANA });
    }
    await setDoc(doc(db, "veiculos", CARRO_ANA, "baselines", "b1"), { valor: 1 });
  });
});

const comoAna = () => env.authenticatedContext(ANA).firestore();
const comoBruno = () => env.authenticatedContext(BRUNO).firestore();
const comoVisitante = () => env.unauthenticatedContext().firestore();

describe("perfil em users/{uid}", () => {
  test("a Ana lê e escreve o seu perfil e as definições", async () => {
    const db = comoAna();
    await assertSucceeds(getDoc(doc(db, "users", ANA)));
    await assertSucceeds(setDoc(doc(db, "users", ANA, "settings", "general"), { moeda: "GBP" }));
  });

  test("o Bruno não lê nem altera o perfil da Ana", async () => {
    const db = comoBruno();
    await assertFails(getDoc(doc(db, "users", ANA)));
    await assertFails(setDoc(doc(db, "users", ANA), { nome: "x" }));
    await assertFails(getDoc(doc(db, "users", ANA, "settings", "general")));
    await assertFails(getDoc(doc(db, "users", ANA, "fcmTokens", "t1")));
  });

  test("um visitante sem sessão não lê perfis", async () => {
    await assertFails(getDoc(doc(comoVisitante(), "users", ANA)));
  });
});

describe("veículos", () => {
  test("a Ana lê, altera e lista os seus carros", async () => {
    const db = comoAna();
    await assertSucceeds(getDoc(doc(db, "veiculos", CARRO_ANA)));
    await assertSucceeds(updateDoc(doc(db, "veiculos", CARRO_ANA), { nome: "Clio 2" }));
    await assertSucceeds(
      getDocs(query(collection(db, "veiculos"), where("userId", "==", ANA))),
    );
  });

  test("a Ana cria um carro em seu nome", async () => {
    await assertSucceeds(
      setDoc(doc(comoAna(), "veiculos", "novo"), { userId: ANA, nome: "Novo" }),
    );
  });

  test("o Bruno não lê, altera nem apaga o carro da Ana", async () => {
    const db = comoBruno();
    await assertFails(getDoc(doc(db, "veiculos", CARRO_ANA)));
    await assertFails(updateDoc(doc(db, "veiculos", CARRO_ANA), { nome: "meu" }));
    await assertFails(deleteDoc(doc(db, "veiculos", CARRO_ANA)));
  });

  test("o Bruno não consegue 'roubar' o carro mudando o userId", async () => {
    await assertFails(
      updateDoc(doc(comoBruno(), "veiculos", CARRO_ANA), { userId: BRUNO }),
    );
  });

  test("o Bruno não cria carros em nome da Ana", async () => {
    await assertFails(
      setDoc(doc(comoBruno(), "veiculos", "falso"), { userId: ANA, nome: "x" }),
    );
  });

  test("o Bruno não lista os carros da Ana", async () => {
    const db = comoBruno();
    await assertFails(getDocs(query(collection(db, "veiculos"), where("userId", "==", ANA))));
    await assertFails(getDocs(collection(db, "veiculos")));
  });

  test("um visitante não lê carros", async () => {
    await assertFails(getDoc(doc(comoVisitante(), "veiculos", CARRO_ANA)));
  });
});

describe("abastecimentos", () => {
  test("a Ana regista e lê abastecimentos do seu carro", async () => {
    const db = comoAna();
    await assertSucceeds(
      setDoc(doc(db, "veiculos", CARRO_ANA, "abastecimentos", "a2"), { userId: ANA, litros: 30 }),
    );
    await assertSucceeds(getDocs(collection(db, "veiculos", CARRO_ANA, "abastecimentos")));
  });

  test("a Ana não cria abastecimentos com o userId de outra pessoa", async () => {
    await assertFails(
      setDoc(doc(comoAna(), "veiculos", CARRO_ANA, "abastecimentos", "a3"), { userId: BRUNO }),
    );
  });

  test("o Bruno não lê nem escreve abastecimentos no carro da Ana", async () => {
    const db = comoBruno();
    await assertFails(getDoc(doc(db, "veiculos", CARRO_ANA, "abastecimentos", "a1")));
    await assertFails(getDocs(collection(db, "veiculos", CARRO_ANA, "abastecimentos")));
    await assertFails(
      setDoc(doc(db, "veiculos", CARRO_ANA, "abastecimentos", "a4"), { userId: BRUNO }),
    );
    await assertFails(deleteDoc(doc(db, "veiculos", CARRO_ANA, "abastecimentos", "a1")));
  });
});

describe("restantes subcoleções do carro", () => {
  for (const sub of SUBCOLECOES) {
    test(`${sub}: a Ana tem acesso, o Bruno não`, async () => {
      await assertSucceeds(getDoc(doc(comoAna(), "veiculos", CARRO_ANA, sub, "x1")));
      await assertSucceeds(setDoc(doc(comoAna(), "veiculos", CARRO_ANA, sub, "x2"), { v: 1 }));
      await assertFails(getDoc(doc(comoBruno(), "veiculos", CARRO_ANA, sub, "x1")));
      await assertFails(setDoc(doc(comoBruno(), "veiculos", CARRO_ANA, sub, "x3"), { v: 1 }));
    });
  }

  test("baselines: só leitura para a Ana, escrita só pelas Cloud Functions", async () => {
    await assertSucceeds(getDoc(doc(comoAna(), "veiculos", CARRO_ANA, "baselines", "b1")));
    await assertFails(setDoc(doc(comoAna(), "veiculos", CARRO_ANA, "baselines", "b1"), { valor: 2 }));
    await assertFails(getDoc(doc(comoBruno(), "veiculos", CARRO_ANA, "baselines", "b1")));
  });
});

describe("coleções não previstas", () => {
  test("ninguém escreve fora das coleções definidas", async () => {
    await assertFails(setDoc(doc(comoAna(), "qualquer", "x"), { v: 1 }));
  });
});
