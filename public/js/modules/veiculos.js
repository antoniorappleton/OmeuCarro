// ================================================
//   veiculos.js – Lógica da página "veiculos.html"
// ================================================

// REFERÊNCIAS DOS ELEMENTOS
const listEl = document.getElementById("vehicles-list");
const emptyEl = document.getElementById("vehicles-empty");
const btnAddVehicle = document.getElementById("btn-add-vehicle");
const btnAddFirstVehicle = document.getElementById("btn-add-first-vehicle");

const modalOverlay = document.getElementById("vehicle-modal-overlay");
const modalForm = document.getElementById("vehicle-modal-form");
const modalTitle = document.getElementById("vehicle-modal-title");

const inputName = document.getElementById("vehicle-name");
const inputBrand = document.getElementById("vehicle-brand");
const inputModel = document.getElementById("vehicle-model");
const inputPlate = document.getElementById("vehicle-plate");
const inputFuel = document.getElementById("vehicle-fuel");
const inputOdometer = document.getElementById("vehicle-odometer");
const modalMsg = document.getElementById("vehicle-modal-message");

let editingVehicleId = null; // null → criar; id → editar

// ================ MODAL ================
function openModal(editing = false, data = null) {
  modalOverlay.classList.add("is-open");
  document.body.classList.add("modal-open");

  modalMsg.textContent = "";

  if (!editing) {
    modalTitle.textContent = "Adicionar veículo";
    modalForm.reset();
    editingVehicleId = null;
    return;
  }

  modalTitle.textContent = "Editar veículo";
  editingVehicleId = data.id;

  // ===== CAMPOS EXISTENTES =====
  inputName.value = data.nome || "";
  inputBrand.value = data.marca || "";
  inputModel.value = data.modelo || "";
  inputPlate.value = data.matricula || "";
  inputFuel.value = data.combustivelPadrao || "";
  inputOdometer.value = data.odometroInicial || "";

  // 🔹 NOVO: Consumo Médio
  document.getElementById("vehicle-avg-consumption").value =
    data.consumoMedio ?? "";

  // ===== NOVOS CAMPOS TÉCNICOS =====
  document.getElementById("vehicle-year").value = data.ano ?? "";

  document.getElementById("vehicle-vin").value = data.vin ?? "";

  document.getElementById("vehicle-engine").value = data.cilindradaCc ?? "";

  document.getElementById("vehicle-power").value = data.potenciaCv ?? "";

  document.getElementById("vehicle-tank").value =
    data.capacidadeDepositoLitros ?? "";

  document.getElementById("vehicle-acquisition").value = data.dataAquisicao
    ? data.dataAquisicao.toDate().toISOString().split("T")[0]
    : "";

  // ===== SEGURO =====
  document.getElementById("vehicle-insurer").value =
    data.seguro?.seguradora ?? "";

  document.getElementById("vehicle-policy").value = data.seguro?.apolice ?? "";

  document.getElementById("vehicle-insurance-validity").value = data.seguro
    ?.validade
    ? data.seguro.validade.toDate().toISOString().split("T")[0]
    : "";

  // ===== INSPEÇÃO =====
  document.getElementById("vehicle-inspection-date").value = data.inspecao
    ?.proximaData
    ? data.inspecao.proximaData.toDate().toISOString().split("T")[0]
    : "";

  document.getElementById("vehicle-inspection-center").value =
    data.inspecao?.centro ?? "";

  // ===== IUC =====
  document.getElementById("vehicle-iuc-date").value = data.iuc?.dataLimite
    ? data.iuc.dataLimite.toDate().toISOString().split("T")[0]
    : "";

  document.getElementById("vehicle-iuc-value").value = data.iuc?.valor ?? "";
}

function closeModal() {
  modalOverlay.classList.remove("is-open");
  document.body.classList.remove("modal-open");
}

// botões modal
document.getElementById("btn-close-vehicle-modal").onclick = closeModal;
document.getElementById("btn-cancel-vehicle-modal").onclick = closeModal;

btnAddVehicle.onclick = () => openModal(false);
if (btnAddFirstVehicle) {
  btnAddFirstVehicle.onclick = () => openModal(false);
}

// ================ LISTAR VEÍCULOS ================
// Cartões novos (js/ui/ui.js) com estado, pesquisa e filtros.
let dadosFrota = null;
let filtroEstado = "todos";

function normalizar(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\s-]/g, "");
}

function aplicarFiltros() {
  if (!dadosFrota) return;
  const termo = normalizar(document.getElementById("vehicles-search")?.value);
  const visiveis = dadosFrota.veiculos.filter((vm) => {
    if (filtroEstado !== "todos" && vm.estado.severidade !== filtroEstado) return false;
    if (!termo) return true;
    return normalizar(`${vm.nome} ${vm.descricao} ${vm.matricula}`).includes(termo);
  });

  listEl.innerHTML = "";
  visiveis.forEach((vm) =>
    listEl.appendChild(L100UI.cartaoVeiculo(vm, { moeda: dadosFrota.moeda, gestao: true })),
  );
  document.getElementById("vehicles-noresults").hidden = visiveis.length > 0;
}

function resumoFrota(d) {
  const n = d.veiculos.length;
  const partes = [`${n} ${n === 1 ? "veículo" : "veículos"}`];
  if (d.kpis.criticos) partes.push(`${d.kpis.criticos} urgente${d.kpis.criticos === 1 ? "" : "s"}`);
  if (d.kpis.avisos) partes.push(`${d.kpis.avisos} a vencer`);
  return partes.join(" · ");
}

async function carregarVeiculos() {
  if (!dadosFrota) listEl.innerHTML = L100UI.esqueletos(2);
  let d;
  try {
    d = await L100Frota.carregar();
  } catch (err) {
    console.error("[Veículos] erro ao carregar:", err);
    listEl.innerHTML = `<div class="ui-empty"><h3>Não foi possível carregar os veículos</h3><p>Verifique a ligação e tente novamente.</p></div>`;
    return;
  }
  dadosFrota = d;
  if (window.L100Nav) L100Nav.atualizarDistintivos();

  const vazio = d.veiculos.length === 0;
  listEl.classList.toggle("hidden", vazio);
  emptyEl.classList.toggle("hidden", !vazio);
  document.getElementById("vehicles-toolbar").hidden = d.veiculos.length < 2;
  document.getElementById("vehicles-summary").textContent = vazio ? "" : resumoFrota(d);
  aplicarFiltros();
}

document.getElementById("vehicles-search")?.addEventListener("input", aplicarFiltros);
document.querySelectorAll("[data-filtro]").forEach((b) =>
  b.addEventListener("click", () => {
    filtroEstado = b.dataset.filtro;
    document.querySelectorAll("[data-filtro]").forEach((x) => {
      const ativo = x === b;
      x.classList.toggle("is-active", ativo);
      x.setAttribute("aria-pressed", String(ativo));
    });
    aplicarFiltros();
  }),
);

// Abrir o modal a partir do endereço: ?novo=1 ou ?editar=<id> (Registar, Alertas)
async function abrirPeloEndereco() {
  const p = new URLSearchParams(location.search);
  if (p.get("novo")) {
    openModal(false);
  } else if (p.get("editar")) {
    const veiculos = await getVeiculosDoUtilizador();
    const v = veiculos.find((x) => x.id === p.get("editar"));
    if (v) openModal(true, v);
  }
  if (p.get("novo") || p.get("editar")) history.replaceState(null, "", location.pathname);
}

// ================ EDITAR / ELIMINAR VEÍCULO ================
listEl.addEventListener("click", async (e) => {
  const editBtn = e.target.closest("[data-edit]");
  const delBtn = e.target.closest("[data-del]");

  if (editBtn) {
    e.stopPropagation();
    const id = editBtn.getAttribute("data-edit");
    const veiculos = await getVeiculosDoUtilizador();
    const v = veiculos.find((x) => x.id === id);
    if (v) openModal(true, v);
    return;
  }

  if (delBtn) {
    e.stopPropagation();
    const id = delBtn.getAttribute("data-del");
    if (!confirm("Eliminar este veículo? (isto não apaga abastecimentos)"))
      return;
    await deleteVeiculo(id);
    await carregarVeiculos();
  }

  const fuelBtn = e.target.closest("[data-fuel]");
  const maintBtn = e.target.closest("[data-maint]");
  const docsBtn = e.target.closest("[data-docs]");

  if (fuelBtn) {
    e.stopPropagation();
    const id = fuelBtn.getAttribute("data-fuel");
    window.location.href =
      "veiculo.html?id=" + encodeURIComponent(id) + "#abastecimentos";
    return;
  }

  if (maintBtn) {
    e.stopPropagation();
    const id = maintBtn.getAttribute("data-maint");
    window.location.href =
      "veiculo.html?id=" + encodeURIComponent(id) + "#manutencoes";
    return;
  }

  if (docsBtn) {
    e.stopPropagation();
    const id = docsBtn.getAttribute("data-docs");
    window.location.href =
      "veiculo.html?id=" + encodeURIComponent(id) + "#docs";
    return;
  }
  if (docsBtn) {
    e.stopPropagation();
    const id = docsBtn.getAttribute("data-docs");
    window.location.href =
      "veiculo.html?id=" + encodeURIComponent(id) + "#docs";
    return;
  }

  // (Código de edição inline removido a pedido)
});

// ================ SUBMETER MODAL ================
modalForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = {
    // EXISTENTES
    nome: inputName.value.trim(),
    marca: inputBrand.value.trim(),
    modelo: inputModel.value.trim(),
    matricula: inputPlate.value.trim(),
    combustivelPadrao: inputFuel.value,
    odometroInicial: Number(inputOdometer.value) || 0,
    consumoMedio:
      Number(document.getElementById("vehicle-avg-consumption").value) || null,

    // 🔹 NOVOS DADOS TÉCNICOS
    ano: Number(document.getElementById("vehicle-year")?.value) || null,
    vin: document.getElementById("vehicle-vin")?.value.trim() || "",
    tipoCombustivel: inputFuel.value || "",

    cilindradaCc:
      Number(document.getElementById("vehicle-engine")?.value) || null,

    potenciaCv: Number(document.getElementById("vehicle-power")?.value) || null,

    capacidadeDepositoLitros:
      Number(document.getElementById("vehicle-tank")?.value) || null,

    dataAquisicao: document.getElementById("vehicle-acquisition")?.value
      ? new Date(document.getElementById("vehicle-acquisition").value)
      : null,

    // 🔹 SEGURO
    seguro: {
      seguradora:
        document.getElementById("vehicle-insurer")?.value.trim() || "",
      apolice: document.getElementById("vehicle-policy")?.value.trim() || "",
      validade: document.getElementById("vehicle-insurance-validity")?.value
        ? new Date(document.getElementById("vehicle-insurance-validity").value)
        : null,
    },

    // 🔹 INSPEÇÃO
    inspecao: {
      proximaData: document.getElementById("vehicle-inspection-date")?.value
        ? new Date(document.getElementById("vehicle-inspection-date").value)
        : null,
      centro:
        document.getElementById("vehicle-inspection-center")?.value.trim() ||
        "",
    },

    // 🔹 IUC
    iuc: {
      dataLimite: document.getElementById("vehicle-iuc-date")?.value
        ? new Date(document.getElementById("vehicle-iuc-date").value)
        : null,
      valor:
        Number(document.getElementById("vehicle-iuc-value")?.value) || null,
    },
  };

  try {
    if (editingVehicleId) {
      await updateVeiculo(editingVehicleId, data);
    } else {
      await createVeiculo(data);
    }

    closeModal();
    carregarVeiculos();
  } catch (err) {
    modalMsg.textContent = err.message;
    modalMsg.style.color = "red";
  }
});

// ================ BOOTSTRAP ================
auth.onAuthStateChanged((user) => {
  if (!user) {
    window.location.href = "auth.html";
    return;
  }
  carregarVeiculos();
  abrirPeloEndereco();

  // --- NOVO: Listener de mensagens e refresh automático do token ---
  if (typeof window.listenToForegroundMessages === "function") {
    window.listenToForegroundMessages();
  }
  if ("Notification" in window && Notification.permission === "granted") {
    getUserSettings().then((settings) => {
      if (settings && settings.notificacoesAtivas !== false) {
        console.log("[Veículos] A atualizar token FCM...");
        window.requestNotificationPermissionAndSaveToken().catch(console.error);
      }
    });
  }
  // -----------------------------------------------------------------
});
