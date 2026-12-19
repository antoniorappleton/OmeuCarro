// ui.js — componentes partilhados do L100 (window.L100UI).
// Cartão do veículo, linha de alerta, matrícula, chips, folha inferior e formatação.
(function () {
  "use strict";

  const SPRITE = "../assets/icons/icons-unified.svg";

  const ESTADO = {
    critico: { rotulo: "Urgente", icone: "alert-triangle" },
    aviso: { rotulo: "A vencer", icone: "calendar" },
    ok: { rotulo: "Em dia", icone: "check" },
    info: { rotulo: "Info", icone: "edit" },
  };

  const ICONE_TIPO = {
    seguro: "shield",
    inspecao: "clipboard",
    iuc: "receipt",
    manutencao: "wrench",
    combustivel: "fuel",
    dados: "edit",
    km: "odometer",
  };

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  function icon(nome, cls = "") {
    return `<svg class="ui-icon ${cls}" aria-hidden="true"><use href="${SPRITE}#icon-${nome}"></use></svg>`;
  }

  function dinheiro(valor, moeda = "EUR", casas = 0) {
    try {
      return new Intl.NumberFormat("pt-PT", {
        style: "currency",
        currency: moeda,
        minimumFractionDigits: casas,
        maximumFractionDigits: casas,
      }).format(valor || 0);
    } catch (_) {
      return `${Number(valor || 0).toFixed(casas)} ${moeda}`;
    }
  }

  function numero(valor, casas = 0) {
    return new Intl.NumberFormat("pt-PT", {
      minimumFractionDigits: casas,
      maximumFractionDigits: casas,
    }).format(valor || 0);
  }

  function matricula(m) {
    if (!m) return `<span class="ui-plate ui-plate--vazia"><span class="ui-plate-num">Sem matrícula</span></span>`;
    return `<span class="ui-plate" aria-label="Matrícula ${esc(m)}"><span class="ui-plate-eu" aria-hidden="true">P</span><span class="ui-plate-num">${esc(m.toUpperCase())}</span></span>`;
  }

  function chip(severidade, texto) {
    return `<span class="ui-chip ui-chip--${severidade}">${esc(texto || ESTADO[severidade].rotulo)}</span>`;
  }

  // Para onde leva cada tipo de ação de um prazo
  function urlAcao(item, veiculoId) {
    const id = encodeURIComponent(veiculoId);
    switch (item.acao) {
      case "manutencao":
        return `veiculo.html?id=${id}#manutencoes`;
      case "abastecer":
        return `abastecer.html?vid=${id}`;
      default:
        return `veiculos.html?editar=${id}`;
    }
  }

  function rotuloAcao(item) {
    if (item.acao === "abastecer") return item.tipo === "km" ? "Registar" : "Abastecer";
    if (item.acao === "manutencao") return "Ver";
    return item.tipo === "dados" ? "Completar" : "Atualizar";
  }

  function lembrarVeiculo(id, nome) {
    try {
      localStorage.setItem("l100_ultimo_veiculo", JSON.stringify({ id, nome }));
    } catch (_) {
      /* sem armazenamento */
    }
  }

  /**
   * Cartão do veículo.
   * @param {object} vm      modelo vindo de L100Frota.carregar()
   * @param {object} opts    { moeda, gestao: mostra editar/eliminar }
   */
  function cartaoVeiculo(vm, opts = {}) {
    const moeda = opts.moeda || "EUR";
    const est = vm.estado;
    const el = document.createElement("article");
    el.className = `vcard vcard--${est.severidade}`;
    el.dataset.veiculoId = vm.id;

    const avatar = vm.fotoUrl
      ? `<img src="${esc(vm.fotoUrl)}" alt="" loading="lazy">`
      : icon("car");

    let estado;
    if (est.principal) {
      const extra = est.contagem.critico + est.contagem.aviso - 1;
      estado = `
        <div class="vcard-status vcard-status--${est.principal.severidade}">
          ${icon(ICONE_TIPO[est.principal.tipo] || "alert-triangle")}
          <span class="vcard-status-text">${esc(est.principal.texto)}${
            extra > 0 ? ` <span class="vcard-status-more">· +${extra}</span>` : ""
          }</span>
        </div>`;
    } else {
      estado = `
        <div class="vcard-status vcard-status--ok">
          ${icon("check")}
          <span class="vcard-status-text">Tudo em dia${
            est.proximo ? ` <span class="vcard-status-more">· ${esc(est.proximo.texto)}</span>` : ""
          }</span>
        </div>`;
    }

    const emFalta = vm.prazos.find((p) => p.tipo === "dados");
    const consumo = vm.consumo ? `${numero(vm.consumo, 1)} <small>L/100</small>` : "—";

    el.innerHTML = `
      <a class="vcard-link" href="veiculo.html?id=${encodeURIComponent(vm.id)}" aria-label="Abrir ${esc(vm.nome)}"></a>
      <header class="vcard-head">
        <div class="vcard-avatar">${avatar}</div>
        <div class="vcard-title">
          <h3 class="vcard-name">${esc(vm.nome)}</h3>
          <p class="vcard-desc">${esc(vm.descricao || "Sem marca/modelo")}</p>
          <div class="vcard-meta">
            ${matricula(vm.matricula)}
            ${vm.combustivel ? `<span class="vcard-fuel">${esc(vm.combustivel)}</span>` : ""}
          </div>
        </div>
        ${chip(est.severidade)}
      </header>
      ${estado}
      ${emFalta ? `<p class="vcard-info">${esc(emFalta.texto)}</p>` : ""}
      <dl class="vcard-metrics">
        <div><dt>Quilómetros</dt><dd>${numero(vm.kmAtual)}</dd></div>
        <div><dt>Consumo</dt><dd>${consumo}</dd></div>
        <div><dt>Este mês</dt><dd>${dinheiro(vm.gastoMes, moeda)}</dd></div>
      </dl>
      <div class="vcard-actions">
        <a class="ui-btn ui-btn--soft ui-btn--sm" href="abastecer.html?vid=${encodeURIComponent(vm.id)}">
          ${icon("fuel", "ui-icon--sm")} Abastecer
        </a>
        ${
          opts.gestao
            ? `<button type="button" class="ui-icon-btn" data-edit="${esc(vm.id)}" aria-label="Editar ${esc(vm.nome)}">${icon("edit", "ui-icon--sm")}</button>
               <button type="button" class="ui-icon-btn ui-icon-btn--danger" data-del="${esc(vm.id)}" aria-label="Eliminar ${esc(vm.nome)}">${icon("trash", "ui-icon--sm")}</button>`
            : ""
        }
      </div>`;

    el.querySelector(".vcard-link").addEventListener("click", () => lembrarVeiculo(vm.id, vm.nome));
    return el;
  }

  /** Linha de alerta/prazo (lista "Precisa de atenção" e página Alertas). */
  function linhaAlerta(item) {
    const li = document.createElement("li");
    li.className = "ui-list-item";
    const sub = item.sub ?? [item.veiculoNome, item.matricula].filter(Boolean).join(" · ");
    li.innerHTML = `
      <a class="ui-list-link" href="${urlAcao(item, item.veiculoId)}">
        <span class="ui-list-icon ui-list-icon--${item.severidade}">${icon(ICONE_TIPO[item.tipo] || "bell")}</span>
        <span class="ui-list-body">
          <p class="ui-list-title">${esc(item.texto)}</p>
          <p class="ui-list-sub">${esc(sub)}</p>
        </span>
        <span class="ui-list-action">${esc(rotuloAcao(item))}</span>
      </a>`;
    return li;
  }

  function esqueletos(n) {
    return Array.from({ length: n }, () => `<div class="ui-skeleton" aria-hidden="true"></div>`).join("");
  }

  /**
   * Folha inferior em telemóvel / diálogo no desktop.
   * @param {{titulo: string, conteudo: string|HTMLElement}} cfg
   * @returns {{fechar: Function, el: HTMLElement}}
   */
  function abrirFolha({ titulo, conteudo }) {
    const anterior = document.activeElement;
    const fundo = document.createElement("div");
    fundo.className = "ui-sheet-backdrop";
    fundo.innerHTML = `
      <div class="ui-sheet" tabindex="-1" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
        <div class="ui-sheet-grip" aria-hidden="true"></div>
        <div class="ui-sheet-head">
          <h2 class="ui-sheet-title">${esc(titulo)}</h2>
          <button type="button" class="ui-icon-btn" data-fechar aria-label="Fechar">${icon("close", "ui-icon--sm")}</button>
        </div>
        <div class="ui-sheet-body"></div>
      </div>`;
    const corpo = fundo.querySelector(".ui-sheet-body");
    if (typeof conteudo === "string") corpo.innerHTML = conteudo;
    else if (conteudo) corpo.appendChild(conteudo);

    function fechar() {
      fundo.classList.remove("is-open");
      document.body.classList.remove("ui-sheet-open");
      document.removeEventListener("keydown", tecla);
      setTimeout(() => fundo.remove(), 220);
      if (anterior && anterior.focus) anterior.focus();
    }
    function tecla(e) {
      if (e.key === "Escape") fechar();
    }

    fundo.addEventListener("click", (e) => {
      if (e.target === fundo || e.target.closest("[data-fechar]")) fechar();
    });
    document.addEventListener("keydown", tecla);
    document.body.appendChild(fundo);
    document.body.classList.add("ui-sheet-open");
    requestAnimationFrame(() => fundo.classList.add("is-open"));
    // Foco no diálogo (leitores de ecrã anunciam o título; Tab chega às opções)
    fundo.querySelector(".ui-sheet").focus();
    return { fechar, el: fundo };
  }

  /** Opção de uma folha (ícone + título + descrição). */
  function opcaoFolha({ href, icone, titulo, sub, attrs = "" }) {
    const tag = href ? "a" : "button";
    const destino = href ? `href="${esc(href)}"` : `type="button"`;
    return `
      <${tag} class="ui-sheet-option" ${destino} ${attrs}>
        <span class="ui-sheet-option-icon">${icon(icone)}</span>
        <span><strong>${esc(titulo)}</strong>${sub ? `<span class="ui-sheet-option-sub">${esc(sub)}</span>` : ""}</span>
      </${tag}>`;
  }

  window.L100UI = {
    esc,
    icon,
    dinheiro,
    numero,
    matricula,
    chip,
    cartaoVeiculo,
    linhaAlerta,
    esqueletos,
    abrirFolha,
    opcaoFolha,
    lembrarVeiculo,
    urlAcao,
  };
})();
