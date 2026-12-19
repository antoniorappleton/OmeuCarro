// nav.js — navegação única do L100.
// Telemóvel: barra inferior  Início · Veículos · ＋ · Alertas · Mais
// Desktop:   barra lateral com "＋ Registar", secções e Sair.
// Preenche o <footer> e o <aside class="app-sidebar"> que a página já tiver.
// Depende de ui.js (window.L100UI).
(function () {
  "use strict";

  const { icon, esc, abrirFolha, opcaoFolha } = window.L100UI;

  const PAGINA = (location.pathname.split("/").pop() || "dashboard.html").replace(/\.html$/, "");

  // Página → item ativo da navegação
  const ATIVO = {
    dashboard: "inicio",
    veiculos: "veiculos",
    veiculo: "veiculos",
    abastecer: "veiculos",
    alertas: "alertas",
    mapa: "mapa",
    estatisticas: "estatisticas",
    perfil: "perfil",
    "viagem-ao-vivo": "viagem",
  }[PAGINA];

  const ITENS = {
    inicio: { href: "dashboard.html", icone: "home", rotulo: "Início" },
    veiculos: { href: "veiculos.html", icone: "car", rotulo: "Veículos" },
    alertas: { href: "alertas.html", icone: "bell", rotulo: "Alertas" },
    mapa: { href: "mapa.html", icone: "map", rotulo: "Mapa" },
    estatisticas: { href: "estatisticas.html", icone: "dashboard", rotulo: "Estatísticas" },
    viagem: { href: "viagem-ao-vivo.html", icone: "activity", rotulo: "Viagem ao vivo" },
    perfil: { href: "perfil.html", icone: "settings", rotulo: "Definições" },
  };

  function contador() {
    return window.L100Frota ? window.L100Frota.contadorAlertas() : Number(localStorage.getItem("l100_alertas_contador")) || 0;
  }

  function distintivo() {
    const n = contador();
    return n > 0 ? `<span class="ui-badge" aria-label="${n} alertas">${n > 99 ? "99+" : n}</span>` : "";
  }

  // Veículo em contexto: o da página atual, ou o último aberto
  function veiculoContexto() {
    const id = new URLSearchParams(location.search).get(PAGINA === "abastecer" ? "vid" : "id");
    let ultimo = null;
    try {
      ultimo = JSON.parse(localStorage.getItem("l100_ultimo_veiculo") || "null");
    } catch (_) {
      ultimo = null;
    }
    if (PAGINA === "veiculo" && id) {
      return { id, nome: ultimo && ultimo.id === id ? ultimo.nome : null };
    }
    return ultimo;
  }

  // ---------- Folha "Registar" ----------
  function abrirRegistar() {
    const v = veiculoContexto();
    const vid = v ? encodeURIComponent(v.id) : null;
    const doCarro = v && v.nome ? `Em ${v.nome}` : null;
    const html = `
      <div class="ui-sheet-options">
        ${opcaoFolha({
          href: vid ? `abastecer.html?vid=${vid}` : "abastecer.html",
          icone: "fuel",
          titulo: "Abastecimento",
          sub: "Litros, preço e quilómetros",
        })}
        ${opcaoFolha({
          href: vid ? `veiculo.html?id=${vid}#nova-reparacao` : "veiculos.html",
          icone: "wrench",
          titulo: "Reparação ou manutenção",
          sub: doCarro || "Escolha o veículo",
        })}
        ${opcaoFolha({
          href: vid ? `veiculo.html?id=${vid}#novo-documento` : "veiculos.html",
          icone: "file-text",
          titulo: "Documento",
          sub: doCarro || "Seguro, inspeção, faturas…",
        })}
        ${opcaoFolha({
          href: vid ? `veiculo.html?id=${vid}#novo-debito` : "veiculos.html",
          icone: "wallet",
          titulo: "Débito direto",
          sub: doCarro || "Seguro, crédito, Via Verde…",
        })}
        ${opcaoFolha({
          href: "veiculos.html?novo=1",
          icone: "car",
          titulo: "Novo veículo",
          sub: "Adicionar um carro",
        })}
      </div>`;
    abrirFolha({ titulo: "Registar", conteudo: html });
  }

  // ---------- Folha "Mais" ----------
  function abrirMais() {
    const html = `
      <div class="ui-sheet-options">
        ${["mapa", "estatisticas", "viagem", "perfil"]
          .map((k) => opcaoFolha({ href: ITENS[k].href, icone: ITENS[k].icone, titulo: ITENS[k].rotulo }))
          .join("")}
        ${opcaoFolha({ icone: "logout", titulo: "Sair", attrs: "data-l100-sair" })}
      </div>`;
    abrirFolha({ titulo: "Mais", conteudo: html });
  }

  async function sair() {
    try {
      await window.auth.signOut();
    } finally {
      try {
        localStorage.removeItem("l100_alertas_contador");
        localStorage.removeItem("l100_ultimo_veiculo");
      } catch (_) {
        /* ignora */
      }
      window.location.replace("auth.html");
    }
  }

  // ---------- Barra inferior ----------
  function itemInferior(chave) {
    const it = ITENS[chave];
    const ativo = ATIVO === chave;
    return `
      <a class="ui-nav-item${ativo ? " is-active" : ""}" href="${it.href}"${ativo ? ' aria-current="page"' : ""}>
        <span class="ui-nav-icon">${icon(it.icone)}${chave === "alertas" ? distintivo() : ""}</span>
        <span>${esc(it.rotulo)}</span>
      </a>`;
  }

  function montarInferior(footer) {
    const maisAtivo = ["mapa", "estatisticas", "viagem", "perfil"].includes(ATIVO);
    footer.className = "ui-bottomnav";
    footer.setAttribute("aria-label", "Navegação principal");
    footer.innerHTML = `
      ${itemInferior("inicio")}
      ${itemInferior("veiculos")}
      <button type="button" class="ui-nav-fab" data-l100-registar aria-label="Registar">${icon("plus")}</button>
      ${itemInferior("alertas")}
      <button type="button" class="ui-nav-item${maisAtivo ? " is-active" : ""}" data-l100-mais>
        <span class="ui-nav-icon">${icon("more")}</span><span>Mais</span>
      </button>`;
  }

  // ---------- Barra lateral ----------
  function montarLateral(aside) {
    const link = (chave) => {
      const it = ITENS[chave];
      const ativo = ATIVO === chave;
      return `
        <a href="${it.href}" class="sidebar-link${ativo ? " active" : ""}"${ativo ? ' aria-current="page"' : ""}>
          ${icon(it.icone)}<span>${esc(it.rotulo)}</span>${chave === "alertas" ? distintivo() : ""}
        </a>`;
    };
    aside.innerHTML = `
      <div class="sidebar-brand">
        <div>
          <span class="sidebar-brand-mark">L<span>100</span></span>
          <div class="sidebar-tagline">Gestão de veículos</div>
        </div>
      </div>
      <button type="button" class="ui-btn ui-btn--primary ui-sidebar-cta" data-l100-registar>${icon("plus")} Registar</button>
      <nav class="sidebar-nav" aria-label="Navegação principal">
        ${["inicio", "veiculos", "alertas"].map(link).join("")}
        <div style="height:12px"></div>
        ${["mapa", "estatisticas", "viagem", "perfil"].map(link).join("")}
      </nav>
      <div class="sidebar-footer">
        <button type="button" class="sidebar-link sidebar-logout" data-l100-sair>
          ${icon("logout")}<span>Sair</span>
        </button>
      </div>`;
  }

  function iniciar() {
    const footer = document.querySelector("body > footer");
    const aside = document.querySelector("aside.app-sidebar");
    if (footer) montarInferior(footer);
    if (aside) montarLateral(aside);

    document.addEventListener("click", (e) => {
      if (e.target.closest("[data-l100-registar]")) {
        e.preventDefault();
        abrirRegistar();
      } else if (e.target.closest("[data-l100-mais]")) {
        e.preventDefault();
        abrirMais();
      } else if (e.target.closest("[data-l100-sair]")) {
        e.preventDefault();
        sair();
      }
    });

    // Na página do veículo, guardar o contexto para o "Registar"
    if (PAGINA === "veiculo") {
      const v = veiculoContexto();
      if (v && v.id) window.L100UI.lembrarVeiculo(v.id, v.nome);
    }
  }

  // Atualiza os distintivos quando os dados são recalculados (ex.: Início)
  function atualizarDistintivos() {
    document.querySelectorAll('a[href="alertas.html"]').forEach((a) => {
      a.querySelectorAll(".ui-badge").forEach((b) => b.remove());
      const alvo = a.querySelector(".ui-nav-icon") || a;
      alvo.insertAdjacentHTML("beforeend", distintivo());
    });
  }

  window.L100Nav = { abrirRegistar, abrirMais, atualizarDistintivos };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
