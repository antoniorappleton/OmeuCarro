// veiculo-debitos.js — notas sobre débitos diretos do veículo (separador Documentos).
//
// Guarda em veiculos/{id}/debitos. As contas (próxima cobrança, custo por mês)
// vivem em js/domain/debitos.js; aqui só se lê, escreve e desenha.
(function () {
  "use strict";

  const D = window.L100Debitos;
  const UI = window.L100UI;
  const veiculoId = new URLSearchParams(location.search).get("id");
  let debitos = [];
  let iniciado = false;

  const fmtDia = new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "long" });
  const fmtDiaAno = new Intl.DateTimeFormat("pt-PT", { day: "numeric", month: "long", year: "numeric" });
  const fmtData = { format: (d) => (d.getFullYear() === new Date().getFullYear() ? fmtDia : fmtDiaAno).format(d) };
  const euros = (v) => UI.dinheiro(v, "EUR", 2);

  function colecao() {
    return db.collection("veiculos").doc(veiculoId).collection("debitos");
  }

  async function carregar() {
    const snap = await colecao().get();
    debitos = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  // ---------- Lista ----------
  const SEVERIDADE = { breve: "aviso", fim: "aviso", ok: "ok", terminado: "info", inativo: "info" };

  function linha(debito, hoje) {
    const e = D.estado(debito, hoje);
    const tipo = D.TIPOS[debito.tipo] || D.TIPOS.outro;
    const per = D.PERIODICIDADES[debito.periodicidade] || D.PERIODICIDADES.mensal;
    const titulo = [tipo.rotulo, debito.entidade].filter(Boolean).join(" · ");

    const partes = [`${euros(debito.valor)} / ${per.curto}`];
    if (e.codigo === "inativo") partes.push("cancelado");
    else if (e.codigo === "terminado") partes.push("terminou");
    else if (e.proxima) {
      const quando = e.dias === 0 ? "hoje" : e.dias === 1 ? "amanhã" : fmtData.format(e.proxima);
      partes.push(`próxima ${quando}`);
    }
    if (debito.conta) partes.push(debito.conta);

    let chip = "";
    if (e.codigo === "breve") chip = UI.chip("aviso", e.dias <= 1 ? (e.dias === 0 ? "Hoje" : "Amanhã") : `Em ${e.dias} dias`);
    else if (e.codigo === "fim") chip = UI.chip("aviso", "Contrato a acabar");
    else if (e.codigo === "terminado") chip = UI.chip("info", "Terminado");
    else if (e.codigo === "inativo") chip = UI.chip("info", "Cancelado");

    const li = document.createElement("li");
    li.className = "ui-list-item" + (e.codigo === "inativo" || e.codigo === "terminado" ? " vt-debito--off" : "");
    li.innerHTML = `
      <button type="button" class="ui-list-link" data-debito="${UI.esc(debito.id)}">
        <span class="ui-list-icon ui-list-icon--${SEVERIDADE[e.codigo]}">${UI.icon(tipo.icone)}</span>
        <span class="ui-list-body">
          <p class="ui-list-title">${UI.esc(titulo)}</p>
          <p class="ui-list-sub">${UI.esc(partes.join(" · "))}</p>
        </span>
        <span class="ui-list-action">${chip || UI.icon("edit", "ui-icon--sm")}</span>
      </button>`;
    return li;
  }

  function desenhar() {
    const lista = document.getElementById("vt-debitos-lista");
    const resumoEl = document.getElementById("vt-debitos-resumo");
    if (!lista) return;
    const hoje = new Date();
    lista.innerHTML = "";

    if (!debitos.length) {
      resumoEl.textContent = "";
      lista.innerHTML = `<li class="ui-list-sub vt-debitos-vazio">Ainda não tens débitos diretos registados para este carro. Regista o seguro, o crédito ou a Via Verde para saberes quanto e quando sai da conta.</li>`;
      return;
    }

    const r = D.resumo(debitos, hoje);
    resumoEl.textContent = r.ativos
      ? `${r.ativos} ${r.ativos === 1 ? "ativo" : "ativos"} · cerca de ${euros(r.mensal)} por mês (${euros(r.anual)} por ano)`
      : "Nenhum débito ativo.";

    for (const d of [...debitos].sort((a, b) => D.comparar(a, b, hoje))) lista.appendChild(linha(d, hoje));
  }

  async function atualizar() {
    const lista = document.getElementById("vt-debitos-lista");
    if (lista) lista.innerHTML = UI.esqueletos(2);
    try {
      await carregar();
      desenhar();
    } catch (e) {
      console.error("[veiculo] débitos:", e);
      if (lista) lista.innerHTML = `<li class="ui-list-sub">Não foi possível carregar os débitos diretos.</li>`;
    }
  }

  // ---------- Formulário (criar / editar) ----------
  function opcoes(mapa, atual) {
    return Object.entries(mapa)
      .map(([k, v]) => `<option value="${k}"${k === atual ? " selected" : ""}>${UI.esc(v.rotulo)}</option>`)
      .join("");
  }

  function formulario(d) {
    const v = (campo) => UI.esc(d?.[campo] ?? "");
    const editar = !!d;
    return `
      <form class="ui-form vt-debito-form" novalidate>
        <div class="ui-field-row">
          <div class="ui-field">
            <label class="ui-label" for="deb-tipo">Tipo</label>
            <select class="ui-input" id="deb-tipo" name="tipo">${opcoes(D.TIPOS, d?.tipo || "seguro")}</select>
          </div>
          <div class="ui-field">
            <label class="ui-label" for="deb-entidade">Entidade</label>
            <input class="ui-input" id="deb-entidade" name="entidade" type="text" maxlength="80" placeholder="Ex.: Fidelidade" value="${v("entidade")}" autocomplete="off" />
          </div>
        </div>
        <div class="ui-field-row">
          <div class="ui-field">
            <label class="ui-label" for="deb-valor">Valor de cada cobrança</label>
            <div class="ui-input-wrap">
              <input class="ui-input" id="deb-valor" name="valor" type="number" inputmode="decimal" min="0" step="0.01" required value="${v("valor")}" autocomplete="off" />
              <span class="ui-input-suffix">€</span>
            </div>
          </div>
          <div class="ui-field">
            <label class="ui-label" for="deb-periodicidade">Periodicidade</label>
            <select class="ui-input" id="deb-periodicidade" name="periodicidade">${opcoes(D.PERIODICIDADES, d?.periodicidade || "mensal")}</select>
          </div>
        </div>
        <div class="ui-field-row">
          <div class="ui-field">
            <label class="ui-label" for="deb-data">Data de uma cobrança</label>
            <input class="ui-input" id="deb-data" name="dataCobranca" type="date" required value="${v("dataCobranca")}" />
            <p class="ui-hint">A próxima ou a última. A app calcula as seguintes.</p>
          </div>
          <div class="ui-field">
            <label class="ui-label" for="deb-fim">Fim do contrato <span class="ui-hint">(opcional)</span></label>
            <input class="ui-input" id="deb-fim" name="dataFim" type="date" value="${v("dataFim")}" />
          </div>
        </div>
        <div class="ui-field">
          <label class="ui-label" for="deb-conta">Conta ou cartão <span class="ui-hint">(opcional)</span></label>
          <input class="ui-input" id="deb-conta" name="conta" type="text" maxlength="80" placeholder="Ex.: CGD terminada em 1234" value="${v("conta")}" autocomplete="off" />
          <p class="ui-hint">Para saberes de onde sai. Não escrevas o IBAN completo.</p>
        </div>
        <div class="ui-field">
          <label class="ui-label" for="deb-ref">Referência <span class="ui-hint">(opcional)</span></label>
          <input class="ui-input" id="deb-ref" name="referencia" type="text" maxlength="80" placeholder="Nº da apólice ou da autorização de débito" value="${v("referencia")}" autocomplete="off" />
        </div>
        <div class="ui-field">
          <label class="ui-label" for="deb-notas">Notas <span class="ui-hint">(opcional)</span></label>
          <textarea class="ui-input" id="deb-notas" name="notas" rows="3" maxlength="500" placeholder="Ex.: inclui assistência em viagem; renova em maio">${v("notas")}</textarea>
        </div>
        ${
          editar
            ? `<label class="ui-switch">
                <input type="checkbox" name="ativo"${d.ativo === false ? "" : " checked"} />
                <span class="ui-switch-track" aria-hidden="true"></span>
                <span><strong>Débito ativo</strong><span class="ui-hint">Desliga se o cancelaste. Fica no histórico.</span></span>
              </label>`
            : ""
        }
        <p class="ui-form-error hidden" role="alert" data-erro></p>
        <div class="vt-debito-botoes">
          ${editar ? `<button type="button" class="ui-btn ui-btn--soft vt-debito-apagar" data-apagar>${UI.icon("trash", "ui-icon--sm")} Apagar</button>` : ""}
          <button type="submit" class="ui-btn ui-btn--primary">${editar ? "Guardar alterações" : "Guardar débito"}</button>
        </div>
      </form>`;
  }

  function abrirEditor(debito) {
    const folha = UI.abrirFolha({
      titulo: debito ? "Editar débito direto" : "Novo débito direto",
      conteudo: formulario(debito),
    });
    const form = folha.el.querySelector("form");
    const erro = form.querySelector("[data-erro]");
    const mostrarErro = (t) => {
      erro.textContent = t;
      erro.classList.toggle("hidden", !t);
    };

    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const f = new FormData(form);
      const r = D.normalizar({
        tipo: f.get("tipo"),
        entidade: f.get("entidade"),
        valor: f.get("valor"),
        periodicidade: f.get("periodicidade"),
        dataCobranca: f.get("dataCobranca"),
        dataFim: f.get("dataFim"),
        conta: f.get("conta"),
        referencia: f.get("referencia"),
        notas: f.get("notas"),
        ativo: debito ? f.get("ativo") === "on" : true,
      });
      if (!r.ok) return mostrarErro(r.erro);
      mostrarErro("");
      const botao = form.querySelector('[type="submit"]');
      botao.disabled = true;
      try {
        const agora = firebase.firestore.FieldValue.serverTimestamp();
        if (debito) await colecao().doc(debito.id).update({ ...r.dados, atualizadoEm: agora });
        else await colecao().add({ ...r.dados, userId: auth.currentUser?.uid || null, criadoEm: agora, atualizadoEm: agora });
        folha.fechar();
        window.showToast?.(debito ? "Débito atualizado" : "Débito guardado", "success");
        await atualizar();
      } catch (e) {
        console.error("[veiculo] guardar débito:", e);
        mostrarErro("Não foi possível guardar. Verifica a ligação e tenta de novo.");
        botao.disabled = false;
      }
    });

    form.querySelector("[data-apagar]")?.addEventListener("click", async () => {
      if (!confirm("Apagar este débito direto? Se só o cancelaste, desliga \"Débito ativo\" para o manteres no histórico.")) return;
      try {
        await colecao().doc(debito.id).delete();
        folha.fechar();
        window.showToast?.("Débito apagado", "success");
        await atualizar();
      } catch (e) {
        console.error("[veiculo] apagar débito:", e);
        mostrarErro("Não foi possível apagar. Tenta de novo.");
      }
    });

    setTimeout(() => form.querySelector(debito ? "#deb-valor" : "#deb-entidade")?.focus(), 50);
  }

  function iniciar() {
    if (iniciado || !veiculoId || !D || !UI) return;
    iniciado = true;
    document.getElementById("btn-add-debito")?.addEventListener("click", () => abrirEditor(null));
    document.getElementById("vt-debitos-lista")?.addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-debito]");
      if (!b) return;
      const d = debitos.find((x) => x.id === b.dataset.debito);
      if (d) abrirEditor(d);
    });
    atualizar();
  }

  // Só depois de veiculo.js confirmar que o carro existe e a sessão está ativa
  document.addEventListener("l100:veiculo-pronto", iniciar);
})();
