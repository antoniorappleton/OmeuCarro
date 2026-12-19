// inicio.js — ecrã Início (dashboard.html).
// Ordem: o que precisa de atenção → números do mês → veículos.
(function () {
  "use strict";

  const UI = window.L100UI;
  const $ = (id) => document.getElementById(id);

  function saudacao(nome) {
    const h = new Date().getHours();
    const s = h < 6 ? "Boa noite" : h < 13 ? "Bom dia" : h < 20 ? "Boa tarde" : "Boa noite";
    const primeiro = (nome || "").trim().split(/\s+/)[0];
    return primeiro ? `${s}, ${primeiro}` : s;
  }

  function hojeExtenso() {
    const t = new Intl.DateTimeFormat("pt-PT", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function kpi(rotulo, valor, dica, classeDica = "") {
    return `
      <div class="ui-kpi">
        <p class="ui-kpi-label">${UI.esc(rotulo)}</p>
        <p class="ui-kpi-value">${valor}</p>
        ${dica ? `<p class="ui-kpi-hint ${classeDica}">${UI.esc(dica)}</p>` : ""}
      </div>`;
  }

  function renderKpis(d) {
    const k = d.kpis;
    let dica = "";
    let classe = "";
    if (k.gastoMesAnterior > 0) {
      const delta = ((k.gastoMes - k.gastoMesAnterior) / k.gastoMesAnterior) * 100;
      if (Math.abs(delta) >= 1) {
        dica = `${delta > 0 ? "▲" : "▼"} ${UI.numero(Math.abs(delta))}% vs. mês passado`;
        classe = delta > 0 ? "ui-kpi-hint--sobe" : "ui-kpi-hint--desce";
      } else {
        dica = "Igual ao mês passado";
      }
    } else {
      dica = "Combustível este mês";
    }
    const alertas = k.criticos + k.avisos;
    $("inicio-kpis").innerHTML = [
      kpi("Gasto este mês", UI.dinheiro(k.gastoMes, d.moeda), dica, classe),
      kpi("Litros este mês", `${UI.numero(k.litrosMes, 1)} L`, ""),
      kpi("Consumo médio", k.consumoMedio ? `${UI.numero(k.consumoMedio, 1)} L/100` : "—", k.consumoMedio ? "Média dos veículos" : "Faltam abastecimentos completos"),
      kpi(
        "Alertas",
        String(alertas),
        alertas ? `${k.criticos} urgente${k.criticos === 1 ? "" : "s"} · ${k.avisos} a vencer` : "Nada pendente",
        k.criticos ? "ui-kpi-hint--sobe" : "",
      ),
    ].join("");
  }

  function renderAtencao(d) {
    const sec = $("inicio-atencao");
    const lista = $("inicio-atencao-lista");
    lista.innerHTML = "";
    if (!d.veiculos.length) {
      sec.hidden = true;
      return;
    }
    sec.hidden = false;
    if (!d.atencao.length) {
      lista.outerHTML = `<div id="inicio-atencao-lista" class="ui-all-clear">${UI.icon("check")} Tudo em dia. Nenhum prazo nos próximos 30 dias.</div>`;
      return;
    }
    const ul = document.createElement("ul");
    ul.id = "inicio-atencao-lista";
    ul.className = "ui-list";
    d.atencao.slice(0, 5).forEach((item) => ul.appendChild(UI.linhaAlerta(item)));
    lista.replaceWith(ul);
    $("inicio-atencao-todos").hidden = d.atencao.length <= 5;
  }

  function renderVeiculos(d) {
    const grelha = $("inicio-veiculos");
    grelha.innerHTML = "";
    if (!d.veiculos.length) {
      grelha.outerHTML = `
        <div id="inicio-veiculos" class="ui-empty">
          ${UI.icon("car")}
          <h3>Ainda não tem veículos</h3>
          <p>Adicione o primeiro para acompanhar consumos, gastos e prazos.</p>
          <a class="ui-btn ui-btn--primary" href="veiculos.html?novo=1">${UI.icon("plus")} Adicionar veículo</a>
        </div>`;
      return;
    }
    d.veiculos.forEach((vm) => grelha.appendChild(UI.cartaoVeiculo(vm, { moeda: d.moeda })));
  }

  async function carregar(user) {
    $("inicio-saudacao").textContent = saudacao(user.displayName);
    $("inicio-data").textContent = hojeExtenso();
    try {
      const d = await window.L100Frota.carregar();
      renderAtencao(d);
      renderKpis(d);
      renderVeiculos(d);
      if (window.L100Nav) window.L100Nav.atualizarDistintivos();
    } catch (err) {
      console.error("[Início] erro ao carregar:", err);
      $("inicio-veiculos").innerHTML = `<div class="ui-empty"><h3>Não foi possível carregar os dados</h3><p>Verifique a ligação e tente novamente.</p><button class="ui-btn ui-btn--soft" onclick="location.reload()">Tentar novamente</button></div>`;
    }
  }

  // Notificações push (mantém o comportamento do painel antigo)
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

  window.addEventListener("load", () => {
    $("inicio-veiculos").innerHTML = UI.esqueletos(2);
    const parar = auth.onAuthStateChanged((user) => {
      if (!user) return;
      parar();
      carregar(user);
      notificacoes();
    });
  });
})();
