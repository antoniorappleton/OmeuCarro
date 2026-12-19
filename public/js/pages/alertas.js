// alertas.js — página Alertas: todos os prazos dos veículos, por urgência.
// Fase 2: calculados na app a partir dos dados atuais (L100Frota).
// Fase 3: passam a vir de espacos/{id}/alertas, com Tratar / Adiar.
(function () {
  "use strict";

  const UI = window.L100UI;
  const $ = (id) => document.getElementById(id);

  const GRUPOS = [
    { chave: "critico", titulo: "Urgente", desc: "Vencidos ou a vencer nos próximos 7 dias" },
    { chave: "aviso", titulo: "A vencer", desc: "Nos próximos 30 dias ou 1000 km" },
    { chave: "info", titulo: "Para completar", desc: "Informação em falta ou desatualizada" },
  ];

  function render(d) {
    const alvo = $("alertas-conteudo");
    alvo.innerHTML = "";

    if (!d.veiculos.length) {
      alvo.innerHTML = `
        <div class="ui-empty">
          ${UI.icon("car")}
          <h3>Sem veículos</h3>
          <p>Os prazos de seguro, inspeção, IUC e manutenções aparecem aqui.</p>
          <a class="ui-btn ui-btn--primary" href="veiculos.html?novo=1">${UI.icon("plus")} Adicionar veículo</a>
        </div>`;
      return;
    }

    const todos = [...d.atencao, ...d.info];
    if (!todos.length) {
      alvo.innerHTML = `<div class="ui-all-clear">${UI.icon("check")} Tudo em dia. Nenhum prazo nos próximos 30 dias.</div>`;
      return;
    }

    let total = 0;
    for (const g of GRUPOS) {
      const itens = todos.filter((i) => i.severidade === g.chave);
      if (!itens.length) continue;
      total += itens.length;
      const sec = document.createElement("section");
      sec.className = "ui-section";
      sec.setAttribute("aria-label", g.titulo);
      sec.innerHTML = `
        <div class="ui-section-head">
          <h2 class="ui-section-title">${UI.chip(g.chave, `${g.titulo} · ${itens.length}`)}</h2>
          <span class="ui-greeting-sub">${UI.esc(g.desc)}</span>
        </div>`;
      const ul = document.createElement("ul");
      ul.className = "ui-list";
      itens.forEach((i) => ul.appendChild(UI.linhaAlerta(i)));
      sec.appendChild(ul);
      alvo.appendChild(sec);
    }
    $("alertas-resumo").textContent = `${total} ${total === 1 ? "item" : "itens"} em ${d.veiculos.length} ${d.veiculos.length === 1 ? "veículo" : "veículos"}`;
  }

  window.addEventListener("load", () => {
    $("alertas-conteudo").innerHTML = `<div class="ui-skeleton" style="min-height:120px" aria-hidden="true"></div>`;
    const parar = auth.onAuthStateChanged(async (user) => {
      if (!user) return;
      parar();
      try {
        const d = await window.L100Frota.carregar();
        render(d);
        if (window.L100Nav) window.L100Nav.atualizarDistintivos();
      } catch (err) {
        console.error("[Alertas] erro:", err);
        $("alertas-conteudo").innerHTML = `<div class="ui-empty"><h3>Não foi possível carregar os alertas</h3><p>Verifique a ligação e tente novamente.</p><button class="ui-btn ui-btn--soft" onclick="location.reload()">Tentar novamente</button></div>`;
      }
    });
  });
})();
