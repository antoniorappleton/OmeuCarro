// veiculo-separadores.js — separadores da página do veículo e atalhos do endereço.
//
// Resumo · Registos · Prazos · Documentos · Saúde. O conteúdo de cada separador
// continua a ser preenchido por js/modules/veiculo.js; aqui só se mostra/esconde,
// se lê o endereço (#abastecimentos, #nova-reparacao, …) e se desenham os prazos.
(function () {
  "use strict";

  const SEPARADORES = ["resumo", "registos", "prazos", "docs", "saude"];

  // Endereço → [separador, sub-separador de Registos, botão a abrir]
  const ATALHOS = {
    "#abastecimentos": ["registos", "fuel"],
    "#reparacoes": ["registos", "maint"],
    "#nova-reparacao": ["registos", "maint", "btn-add-maint"],
    "#manutencoes": ["prazos"],
    "#novo-plano": ["prazos", null, "btn-add-plan"],
    "#novo-documento": ["docs", null, "btn-add-doc"],
    "#debitos": ["docs"],
    "#novo-debito": ["docs", null, "btn-add-debito"],
  };

  const veiculoId = new URLSearchParams(location.search).get("id");
  let atual = null;
  let saudeCarregada = false;

  function mostrar(chave, { carregar = true, foco = false } = {}) {
    if (!SEPARADORES.includes(chave)) chave = "resumo";
    atual = chave;
    for (const k of SEPARADORES) {
      const botao = document.getElementById(`vt-tab-${k}`);
      const painel = document.getElementById(`vt-${k}`);
      const ativo = k === chave;
      if (botao) {
        botao.setAttribute("aria-selected", String(ativo));
        botao.tabIndex = ativo ? 0 : -1;
        botao.classList.toggle("is-active", ativo);
        if (ativo && foco) botao.focus();
      }
      if (painel) painel.classList.toggle("hidden", !ativo);
    }
    // A Saúde só pede dados (viagens, diagnósticos) quando é aberta
    if (chave === "saude" && carregar && !saudeCarregada) {
      saudeCarregada = true;
      const ativa = document.querySelector("#obd-modal .obd-tab.active") || document.querySelector("#obd-modal .obd-tab");
      if (ativa) ativa.click();
    }
    if (chave === "saude") saudeCarregada = true;
    // Fica no endereço para sobreviver a um recarregar
    const novo = `#${chave}`;
    if (location.hash !== novo) history.replaceState(null, "", location.pathname + location.search + novo);
  }

  function mostrarRegisto(tipo) {
    for (const b of document.querySelectorAll("#vt-registos [data-tab]")) {
      const ativo = b.dataset.tab === tipo;
      b.classList.toggle("is-active", ativo);
      b.setAttribute("aria-pressed", String(ativo));
    }
    document.getElementById("tab-fuel")?.classList.toggle("hidden", tipo !== "fuel");
    document.getElementById("tab-maint")?.classList.toggle("hidden", tipo !== "maint");
  }

  let pendente = null; // botão a abrir quando veiculo.js estiver pronto
  let pronto = false;

  function aplicarEndereco() {
    const hash = location.hash;
    const atalho = ATALHOS[hash];
    if (atalho) {
      const [sep, sub, botao] = atalho;
      if (sub) mostrarRegisto(sub);
      mostrar(sep);
      if (botao) {
        pendente = botao;
        if (pronto) abrirPendente();
      }
      return;
    }
    const chave = hash.replace("#", "");
    mostrar(SEPARADORES.includes(chave) ? chave : atual || "resumo");
  }

  function abrirPendente() {
    const id = pendente;
    pendente = null;
    if (id) document.getElementById(id)?.click();
  }

  // ---------- Prazos deste veículo ----------
  async function desenharPrazos() {
    const lista = document.getElementById("vt-prazos-lista");
    if (!lista || !veiculoId || !window.L100Frota?.carregarVeiculo) return;
    lista.innerHTML = L100UI.esqueletos(2);
    try {
      const vm = await L100Frota.carregarVeiculo(veiculoId);
      if (!vm) {
        lista.innerHTML = "";
        return;
      }
      const fmt = new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "long", year: "numeric" });
      const itens = [...vm.prazos].sort(L100Prazos.compararItens);
      lista.innerHTML = "";
      if (!itens.some((p) => p.severidade !== "ok")) {
        lista.innerHTML = `<li class="ui-all-clear">${L100UI.icon("check")} Tudo em dia. Nenhum prazo nos próximos 30 dias.</li>`;
      }
      for (const p of itens) {
        if (p.severidade === "ok") continue;
        const sub = p.data ? fmt.format(p.data) : "";
        lista.appendChild(L100UI.linhaAlerta({ ...p, veiculoId, sub }));
      }
      const urgentes = itens.filter((p) => p.severidade === "critico" || p.severidade === "aviso").length;
      const badge = document.getElementById("vt-prazos-badge");
      if (badge) {
        badge.textContent = String(urgentes);
        badge.classList.toggle("hidden", urgentes === 0);
        badge.classList.toggle("vt-tab-badge--critico", itens.some((p) => p.severidade === "critico"));
      }
    } catch (e) {
      console.error("[veiculo] prazos:", e);
      lista.innerHTML = `<li class="ui-list-sub">Não foi possível calcular os prazos.</li>`;
    }
  }

  function iniciar() {
    const tabs = Array.from(document.querySelectorAll(".vt-tab"));
    tabs.forEach((b, i) => {
      b.addEventListener("click", () => mostrar(b.dataset.vtab));
      // Setas esquerda/direita entre separadores (padrão WAI-ARIA)
      b.addEventListener("keydown", (e) => {
        const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!passo) return;
        e.preventDefault();
        const prox = tabs[(i + passo + tabs.length) % tabs.length];
        mostrar(prox.dataset.vtab, { foco: true });
      });
    });
    for (const b of document.querySelectorAll("#vt-registos [data-tab]")) {
      b.addEventListener("click", () => mostrarRegisto(b.dataset.tab));
    }

    const abastecer = document.getElementById("btn-abastecer");
    if (abastecer && veiculoId) abastecer.href = `abastecer.html?vid=${encodeURIComponent(veiculoId)}`;

    window.addEventListener("hashchange", aplicarEndereco);
    aplicarEndereco();
  }

  document.addEventListener("l100:veiculo-pronto", () => {
    pronto = true;
    abrirPendente();
    desenharPrazos();
  });

  window.L100Veiculo = { mostrar, mostrarRegisto, atualizarPrazos: desenharPrazos };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
