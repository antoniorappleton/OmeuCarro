// abastecer.js — registo rápido de um abastecimento.
// Carro pré-escolhido (?vid=, último usado ou único) → km → litros + total → Guardar.
(function () {
  "use strict";

  const UI = window.L100UI;
  const $ = (id) => document.getElementById(id);

  const form = $("abs-form");
  const elVeiculos = $("abs-veiculos");
  const elKm = $("abs-km");
  const elKmDica = $("abs-km-dica");
  const elLitros = $("abs-litros");
  const elTotal = $("abs-total");
  const elPreco = $("abs-preco");
  const elCheio = $("abs-cheio");
  const elData = $("abs-data");
  const elComb = $("abs-combustivel");
  const elPosto = $("abs-posto");
  const elNotas = $("abs-notas");
  const elErro = $("abs-erro");
  const btn = $("abs-guardar");

  let veiculos = [];
  let escolhido = null;
  let moeda = "EUR";

  // combustivelPadrao do veículo → valor guardado em tipoCombustivel
  const COMBUSTIVEL = { gasolina: "Gasolina", diesel: "Gasóleo", gasoleo: "Gasóleo", gpl: "GPL", gnv: "GPL", eletrico: "Elétrico" };

  function hojeISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function kmAtual(v) {
    return Math.max(Number(v.odometroAtual) || 0, Number(v.odometroInicial) || 0);
  }

  function mostrarErro(msg) {
    elErro.textContent = msg || "";
    elErro.hidden = !msg;
  }

  function escolher(v) {
    escolhido = v;
    elVeiculos.querySelectorAll("[data-vid]").forEach((b) => {
      const ativo = b.dataset.vid === v.id;
      b.classList.toggle("is-active", ativo);
      b.setAttribute("aria-checked", String(ativo));
    });
    const km = kmAtual(v);
    elKm.placeholder = km ? UI.numero(km).replace(/\s/g, "") : "";
    elKm.min = String(km || 0);
    elKmDica.textContent = km ? `Último registo: ${UI.numero(km)} km` : "Primeiro registo deste carro";
    elComb.value = COMBUSTIVEL[String(v.combustivelPadrao || "").toLowerCase()] || "Gasolina";
    // Lembrar a última escolha de "depósito cheio" por carro
    try {
      const cheio = localStorage.getItem(`l100_cheio_${v.id}`);
      elCheio.checked = cheio === null ? true : cheio === "1";
    } catch (_) {
      elCheio.checked = true;
    }
    UI.lembrarVeiculo(v.id, v.nome);
  }

  function renderVeiculos() {
    if (!veiculos.length) {
      $("abs-veiculos-campo").innerHTML = `
        <div class="ui-empty">
          <h3>Ainda não tem veículos</h3>
          <p>Adicione um carro antes de registar abastecimentos.</p>
          <a class="ui-btn ui-btn--primary" href="veiculos.html?novo=1">Adicionar veículo</a>
        </div>`;
      btn.disabled = true;
      return;
    }
    elVeiculos.innerHTML = veiculos
      .map(
        (v) => `
        <button type="button" class="ui-choice" role="radio" aria-checked="false" data-vid="${UI.esc(v.id)}">
          ${UI.icon("car", "ui-icon--sm")}
          <span class="ui-choice-text">
            <strong>${UI.esc(v.nome || "Veículo")}</strong>
            <span>${UI.esc(v.matricula || [v.marca, v.modelo].filter(Boolean).join(" ") || "")}</span>
          </span>
        </button>`,
      )
      .join("");
    elVeiculos.querySelectorAll("[data-vid]").forEach((b) =>
      b.addEventListener("click", () => {
        escolher(veiculos.find((v) => v.id === b.dataset.vid));
        elKm.focus();
      }),
    );

    // Pré-escolha: ?vid= → último usado → único carro
    const pedido = new URLSearchParams(location.search).get("vid");
    let ultimo = null;
    try {
      ultimo = JSON.parse(localStorage.getItem("l100_ultimo_veiculo") || "null");
    } catch (_) {
      ultimo = null;
    }
    const inicial =
      veiculos.find((v) => v.id === pedido) ||
      (ultimo && veiculos.find((v) => v.id === ultimo.id)) ||
      (veiculos.length === 1 ? veiculos[0] : null);
    if (inicial) escolher(inicial);
    // Com um só carro, a escolha não precisa de ocupar espaço
    $("abs-veiculos-campo").classList.toggle("ui-fieldset--compacto", veiculos.length === 1);
  }

  function atualizarPreco() {
    const l = Number(elLitros.value);
    const t = Number(elTotal.value);
    if (l > 0 && t > 0) {
      const ppl = t / l;
      const suspeito = ppl < 0.5 || ppl > 4;
      elPreco.textContent = `${UI.dinheiro(ppl, moeda, 3)} por litro${suspeito ? " — confirme os valores" : ""}`;
      elPreco.classList.toggle("ui-hint--aviso", suspeito);
    } else {
      elPreco.innerHTML = "&nbsp;";
      elPreco.classList.remove("ui-hint--aviso");
    }
  }

  function validar() {
    if (!escolhido) return "Escolha o veículo.";
    const km = Number(elKm.value);
    const l = Number(elLitros.value);
    const t = Number(elTotal.value);
    if (!elKm.value || !(km > 0)) return "Indique os quilómetros do painel.";
    if (!(l > 0)) return "Indique os litros.";
    if (!(t > 0)) return "Indique o total pago.";
    const data = elData.value || hojeISO();
    if (data >= hojeISO() && km < kmAtual(escolhido)) {
      return `Os quilómetros (${UI.numero(km)}) não podem ser inferiores ao último registo (${UI.numero(kmAtual(escolhido))} km).`;
    }
    return null;
  }

  async function guardar(e) {
    e.preventDefault();
    mostrarErro(null);
    const erro = validar();
    if (erro) {
      mostrarErro(erro);
      return;
    }
    const litros = Number(elLitros.value);
    const total = Number(elTotal.value);

    btn.disabled = true;
    btn.querySelector("span").textContent = "A guardar…";
    try {
      await createAbastecimento(escolhido.id, {
        data: elData.value || hojeISO(),
        tipoCombustivel: elComb.value,
        litros,
        precoPorLitro: Number((total / litros).toFixed(3)),
        odometro: Number(elKm.value),
        posto: elPosto.value.trim(),
        observacoes: elNotas.value.trim(),
        completo: elCheio.checked,
      });
      try {
        localStorage.setItem(`l100_cheio_${escolhido.id}`, elCheio.checked ? "1" : "0");
      } catch (_) {
        /* ignora */
      }
      window.location.href = `veiculo.html?id=${encodeURIComponent(escolhido.id)}#abastecimentos`;
    } catch (err) {
      console.error("[Abastecer] erro ao guardar:", err);
      mostrarErro(err && err.message ? err.message : "Não foi possível guardar. Tente novamente.");
      btn.disabled = false;
      btn.querySelector("span").textContent = "Guardar abastecimento";
    }
  }

  function notificacoes() {
    if (window.listenToForegroundMessages) window.listenToForegroundMessages();
    if ("Notification" in window && Notification.permission === "granted" && window.requestNotificationPermissionAndSaveToken) {
      getUserSettings()
        .then((s) => {
          if (!s || s.notificacoesAtivas !== false) window.requestNotificationPermissionAndSaveToken().catch(console.error);
        })
        .catch(console.error);
    }
  }

  // ---------- Arranque ----------
  const hoje = new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  $("abs-hoje").textContent = hoje.charAt(0).toUpperCase() + hoje.slice(1);
  elData.value = hojeISO();
  elData.max = hojeISO();

  $("btn-voltar").addEventListener("click", () => {
    if (history.length > 1) history.back();
    else location.href = "dashboard.html";
  });
  elLitros.addEventListener("input", atualizarPreco);
  elTotal.addEventListener("input", atualizarPreco);
  form.addEventListener("submit", guardar);

  const parar = auth.onAuthStateChanged(async (user) => {
    if (!user) return;
    parar();
    try {
      const [lista, settings] = await Promise.all([getVeiculosDoUtilizador(), getUserSettings().catch(() => null)]);
      veiculos = lista.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt"));
      moeda = (settings && settings.moeda) || "EUR";
      $("abs-moeda").textContent = UI.dinheiro(0, moeda).replace(/[\d\s,.]/g, "") || moeda;
      renderVeiculos();
      if (escolhido) elKm.focus();
    } catch (err) {
      console.error("[Abastecer] erro ao carregar veículos:", err);
      mostrarErro("Não foi possível carregar os veículos. Verifique a ligação.");
    }
    notificacoes();
  });
})();
