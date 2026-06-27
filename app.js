const defaultScope = [
  "610 m watermain replacement",
  "430 m sanitary sewer renewal",
  "315 m storm sewer installation",
  "24 service connections",
  "14 utility structures",
  "5,860 m2 pavement restoration",
];

const defaultQuantities = [
  { item: "Watermain 200 mm DI", quantity: 610, unit: "m", confidence: 94 },
  { item: "Sanitary sewer 250 mm PVC", quantity: 430, unit: "m", confidence: 91 },
  { item: "Storm sewer 300 mm PVC", quantity: 315, unit: "m", confidence: 83 },
  { item: "Service connections", quantity: 24, unit: "ea", confidence: 88 },
  { item: "Manholes and catch basins", quantity: 14, unit: "ea", confidence: 96 },
  { item: "Valves and hydrants", quantity: 19, unit: "ea", confidence: 93 },
  { item: "Excavation", quantity: 4920, unit: "m3", confidence: 86 },
  { item: "Asphalt restoration", quantity: 5860, unit: "m2", confidence: 90 },
];

const methods = [
  {
    label: "Open trench",
    title: "Primary pipe installation",
    body: "Selected for watermain, sewer, storm, and service tie-ins where depth is below 3.2 m.",
    bullets: ["Crew: 7 workers", "Rate: 42 m/day", "Includes trench boxes"],
  },
  {
    label: "Dewatering",
    title: "Groundwater control",
    body: "Required from STA 0+260 to 0+480 based on geotechnical appendix and profile depths.",
    bullets: ["Wellpoint allowance", "Discharge monitoring", "Contingency included"],
  },
  {
    label: "Traffic staging",
    title: "Urban road work",
    body: "Two-stage lane closures and night work at the arterial crossing reduce productivity.",
    bullets: ["Traffic subcontractor", "Flagging crew", "Night premium applied"],
  },
  {
    label: "Conflict review",
    title: "Existing utilities",
    body: "Gas and telecom crossings require daylighting, slower excavation, and engineer hold points.",
    bullets: ["6 vacuum excavation days", "Utility owner coordination", "Risk flagged"],
  },
];

const defaultEstimate = [
  { item: "Pipe installation crew", quantity: 36, unit: "days", rate: 18500 },
  { item: "Excavation and trench support", quantity: 4920, unit: "m3", rate: 74 },
  { item: "Pipe, fittings, valves, hydrants", quantity: 1, unit: "lot", rate: 1078000 },
  { item: "Structures and manholes", quantity: 14, unit: "ea", rate: 22500 },
  { item: "Traffic management subcontractor", quantity: 1, unit: "lot", rate: 186000 },
  { item: "Testing, CCTV, commissioning", quantity: 1, unit: "lot", rate: 94000 },
  { item: "Pavement restoration", quantity: 5860, unit: "m2", rate: 118 },
  { item: "General conditions", quantity: 1, unit: "lot", rate: 260000 },
];

const defaultRisks = [
  {
    level: "high",
    title: "Groundwater and disposal uncertainty",
    text: "Geotechnical appendix indicates groundwater at 2.1 m and possible unsuitable material disposal.",
    owner: "Estimator review",
  },
  {
    level: "high",
    title: "Drawing and BOQ storm pipe mismatch",
    text: "Drawing C-104 shows 46 m more 300 mm PVC than the submitted bill of quantities.",
    owner: "Clarification",
  },
  {
    level: "medium",
    title: "Traffic management productivity impact",
    text: "Staged lane closures and night crossing work lower expected installation rate by 18%.",
    owner: "Method review",
  },
  {
    level: "medium",
    title: "Existing utility conflict zone",
    text: "Gas crossing near STA 0+410 adds daylighting, inspection, and slower excavation allowance.",
    owner: "Utility locate",
  },
  {
    level: "low",
    title: "Hydrant lead time",
    text: "Supplier quote is older than 30 days and should be refreshed before final bid lock.",
    owner: "Procurement",
  },
];

const storageKey = "pipebid-ai-mvp";

const initialState = {
  project: {
    name: "Riverside Utility Reconstruction",
    region: "North America",
    dueDate: "",
  },
  files: [],
  processed: false,
  backendReady: false,
  cloudStorageReady: false,
  importedBoq: "",
  confidence: 0,
  scope: [],
  quantities: [],
  estimate: defaultEstimate,
  risks: [],
};

let state = loadState();

const els = {
  projectForm: document.querySelector("#projectForm"),
  projectName: document.querySelector("#projectName"),
  projectRegion: document.querySelector("#projectRegion"),
  bidDueDate: document.querySelector("#bidDueDate"),
  tenderFiles: document.querySelector("#tenderFiles"),
  fileCards: document.querySelector("#fileCards"),
  processingLabel: document.querySelector("#processingLabel"),
  processingPercent: document.querySelector("#processingPercent"),
  processingFill: document.querySelector("#processingFill"),
  backendStatus: document.querySelector("#backendStatus"),
  filesAnalyzed: document.querySelector("#filesAnalyzed"),
  scopeConfidence: document.querySelector("#scopeConfidence"),
  riskCount: document.querySelector("#riskCount"),
  recommendedBid: document.querySelector("#recommendedBid"),
  scopeList: document.querySelector("#scopeList"),
  estimatorNote: document.querySelector("#estimatorNote"),
  quantityRows: document.querySelector("#quantityRows"),
  methodCards: document.querySelector("#methodCards"),
  estimateRows: document.querySelector("#estimateRows"),
  directCost: document.querySelector("#directCost"),
  contingencyCost: document.querySelector("#contingencyCost"),
  markupCost: document.querySelector("#markupCost"),
  estimatePill: document.querySelector("#estimatePill"),
  bidDecision: document.querySelector("#bidDecision"),
  riskScorePill: document.querySelector("#riskScorePill"),
  riskScoreValue: document.querySelector("#riskScoreValue"),
  riskMeter: document.querySelector("#riskMeter"),
  riskSummary: document.querySelector("#riskSummary"),
  riskList: document.querySelector("#riskList"),
  toast: document.querySelector("#toast"),
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return saved ? { ...initialState, ...saved } : structuredClone(initialState);
  } catch {
    return structuredClone(initialState);
  }
}

function saveState() {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function formatCurrency(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  window.clearTimeout(showToast.timeout);
  showToast.timeout = window.setTimeout(() => els.toast.classList.remove("show"), 2800);
}

function classifyFile(file) {
  const extension = file.name.split(".").pop().toUpperCase();
  if (["XLS", "XLSX", "CSV"].includes(extension)) return "BOQ";
  if (["DWG", "DXF"].includes(extension)) return "DWG";
  if (["DOC", "DOCX"].includes(extension)) return "DOC";
  if (["PNG", "JPG", "JPEG", "TIF", "TIFF"].includes(extension)) return "SCAN";
  return extension || "FILE";
}

function runAnalysis() {
  state.processed = true;
  state.confidence = state.files.length ? 92 : 84;
  state.scope = [...defaultScope];
  state.quantities = defaultQuantities.map((row) => ({ ...row }));
  state.risks = defaultRisks.map((risk) => ({ ...risk }));
  els.processingLabel.textContent = "Processing tender package";

  let progress = 0;
  const timer = window.setInterval(() => {
    progress += 20;
    updateProcessing(progress);
    if (progress >= 100) {
      window.clearInterval(timer);
      els.processingLabel.textContent = "Analysis complete";
      saveState();
      render();
      showToast("AI estimate draft created. Quantities, risks, and pricing are ready for estimator review.");
    }
  }, 180);
}

function updateProcessing(percent) {
  els.processingPercent.textContent = `${percent}%`;
  els.processingFill.style.width = `${percent}%`;
}

async function checkBackend() {
  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    const payload = await response.json();
    state.backendReady = response.ok;
    state.cloudStorageReady = Boolean(payload.supabaseConfigured);
  } catch {
    state.backendReady = false;
    state.cloudStorageReady = false;
  }

  els.backendStatus.textContent = state.backendReady
    ? `Workbook service ready. ${state.cloudStorageReady ? "Cloud project storage is connected." : "Cloud project storage will connect after Supabase env vars are added."}`
    : "Open through the local server to enable CSV/XLSX import and Excel workbook export.";
}

function isBoqFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  return ["csv", "tsv", "txt", "xlsx", "xlsm"].includes(extension);
}

async function importBoqFile(file) {
  const extension = file.name.split(".").pop().toLowerCase();
  const content =
    ["csv", "tsv", "txt"].includes(extension) ? await file.text() : await readFileAsBase64(file);
  const response = await fetch("/api/import-boq", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: file.name,
      content,
      encoding: ["csv", "tsv", "txt"].includes(extension) ? "text" : "base64",
    }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(payload.error || "BOQ import failed.");
  }
  return payload;
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("File could not be read."));
    reader.readAsDataURL(file);
  });
}

function calculateTotals() {
  const direct = state.estimate.reduce((sum, row) => sum + Number(row.quantity || 0) * Number(row.rate || 0), 0);
  const riskScore = calculateRiskScore();
  const contingency = direct * (riskScore >= 65 ? 0.075 : 0.05);
  const markup = (direct + contingency) * 0.18;
  const bid = direct + contingency + markup;
  return { direct, contingency, markup, bid, riskScore };
}

function calculateRiskScore() {
  const weights = { high: 22, medium: 12, low: 5 };
  const score = state.risks.reduce((sum, risk) => sum + weights[risk.level], 0);
  return Math.min(100, score);
}

function renderProject() {
  els.projectName.value = state.project.name;
  els.projectRegion.value = state.project.region;
  els.bidDueDate.value = state.project.dueDate;
}

function renderStatus() {
  const totals = calculateTotals();
  els.filesAnalyzed.textContent = state.files.length;
  els.scopeConfidence.textContent = state.processed ? `${state.confidence}%` : "Ready";
  els.riskCount.textContent = state.risks.length;
  els.recommendedBid.textContent = formatCurrency(totals.bid);
}

function renderFiles() {
  if (!state.files.length) {
    els.fileCards.innerHTML = `
      <div class="doc-card empty-card">
        <span>Files</span>
        <strong>No tender files loaded</strong>
        <p>Add a tender package to create a project-specific estimate draft.</p>
      </div>
    `;
    return;
  }

  els.fileCards.innerHTML = state.files
    .map(
      (file) => `
        <div class="doc-card">
          <span>${file.type}</span>
          <strong>${file.name}</strong>
          <p>${file.size} stored in this browser session for MVP review.</p>
        </div>
      `,
    )
    .join("");
}

function renderScope() {
  const scope = state.scope.length ? state.scope : ["Run analysis to populate detected construction scope."];
  els.scopeList.innerHTML = scope
    .map((item) => `<label><input type="checkbox" checked /> ${item}</label>`)
    .join("");
  els.estimatorNote.textContent = state.processed
    ? "AI found a mismatch between drawing C-104 and BOQ item 33 for 300 mm PVC storm pipe. Difference: 46 m."
    : "Upload a tender package, then run the analysis to generate review notes.";
}

function renderQuantities() {
  const rows = state.quantities.length ? state.quantities : defaultQuantities;
  els.quantityRows.innerHTML = rows
    .map(
      (row, index) => `
        <tr>
          <td>${row.item}</td>
          <td><input class="table-input" data-quantity-index="${index}" value="${row.quantity}" inputmode="decimal" /></td>
          <td>${row.unit}</td>
          <td>${row.confidence}%</td>
        </tr>
      `,
    )
    .join("");
}

function renderMethods() {
  els.methodCards.innerHTML = methods
    .map(
      (method) => `
        <div class="method-card">
          <span>${method.label}</span>
          <strong>${method.title}</strong>
          <p>${method.body}</p>
          <ul>
            ${method.bullets.map((bullet) => `<li>${bullet}</li>`).join("")}
          </ul>
        </div>
      `,
    )
    .join("");
}

function renderEstimate() {
  els.estimateRows.innerHTML = state.estimate
    .map((row, index) => {
      const total = Number(row.quantity || 0) * Number(row.rate || 0);
      return `
        <tr>
          <td>${row.item}</td>
          <td><input class="table-input" data-estimate-field="quantity" data-estimate-index="${index}" value="${row.quantity}" inputmode="decimal" /></td>
          <td>${row.unit}</td>
          <td><input class="table-input" data-estimate-field="rate" data-estimate-index="${index}" value="${row.rate}" inputmode="decimal" /></td>
          <td>${formatCurrency(total)}</td>
        </tr>
      `;
    })
    .join("");

  const totals = calculateTotals();
  els.directCost.textContent = formatCurrency(totals.direct);
  els.contingencyCost.textContent = formatCurrency(totals.contingency);
  els.markupCost.textContent = formatCurrency(totals.markup);
  els.estimatePill.textContent = formatCurrency(totals.bid);
  els.bidDecision.textContent = totals.riskScore >= 65 ? "Pursue with qualifications" : "Pursue";
}

function renderRisks() {
  if (!state.risks.length) {
    els.riskList.innerHTML = `
      <div class="risk-item">
        <span class="risk-tag low">ready</span>
        <div>
          <strong>No risk register yet</strong>
          <p>Run analysis to identify missing information, contract risk, productivity risk, and conflicts.</p>
        </div>
        <button type="button">Waiting</button>
      </div>
    `;
  } else {
    els.riskList.innerHTML = state.risks
      .map(
        (risk) => `
          <div class="risk-item">
            <span class="risk-tag ${risk.level}">${risk.level}</span>
            <div>
              <strong>${risk.title}</strong>
              <p>${risk.text}</p>
            </div>
            <button type="button" data-risk="${risk.title}">${risk.owner}</button>
          </div>
        `,
      )
      .join("");
  }

  const score = calculateRiskScore();
  els.riskScorePill.textContent = `${score} / 100 risk`;
  els.riskScoreValue.textContent = score;
  els.riskMeter.style.background = `radial-gradient(circle at center, #ffffff 58%, transparent 59%), conic-gradient(var(--amber) 0 ${score}%, #e5e8e4 ${score}% 100%)`;
  els.riskSummary.textContent = state.processed
    ? "Moderate-high risk due to groundwater, utility conflicts, and traffic staging requirements."
    : "Risk score will update after tender analysis.";
}

function render() {
  renderProject();
  renderStatus();
  renderFiles();
  renderScope();
  renderQuantities();
  renderMethods();
  renderEstimate();
  renderRisks();
  updateProcessing(state.processed ? 100 : 0);
  els.processingLabel.textContent = state.processed ? "Analysis complete" : "Waiting for files";
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function workbookPayload() {
  const totals = calculateTotals();
  return {
    project: state.project,
    files: state.files,
    estimate: state.estimate,
    quantities: state.quantities.length ? state.quantities : defaultQuantities,
    risks: state.risks,
    totals,
  };
}

async function saveProjectToCloud() {
  const response = await fetch("/api/save-project", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(workbookPayload()),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Cloud save failed.");
  return payload;
}

async function exportWorkbook() {
  const response = await fetch("/api/export-workbook", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(workbookPayload()),
  });

  if (!response.ok) {
    let message = "Workbook export failed.";
    try {
      const payload = await response.json();
      message = payload.error || message;
    } catch {
      // Keep the default message when the server response is not JSON.
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  await downloadBlob("pipebid-estimate-workbook.xlsx", blob);
}

function exportEstimateCsv() {
  const rows = [["Cost item", "Quantity", "Unit", "Rate", "Total"]];
  state.estimate.forEach((row) => {
    rows.push([row.item, row.quantity, row.unit, row.rate, Number(row.quantity || 0) * Number(row.rate || 0)]);
  });
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
  downloadFile("pipebid-estimate.csv", csv, "text/csv");
}

function exportQuantitiesCsv() {
  const rows = [["Item", "Quantity", "Unit", "Confidence"]];
  const quantities = state.quantities.length ? state.quantities : defaultQuantities;
  quantities.forEach((row) => rows.push([row.item, row.quantity, row.unit, `${row.confidence}%`]));
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\n");
  downloadFile("pipebid-quantity-takeoff.csv", csv, "text/csv");
}

function exportSummaryJson() {
  const totals = calculateTotals();
  const payload = {
    project: state.project,
    files: state.files,
    bid: {
      directCost: Math.round(totals.direct),
      contingency: Math.round(totals.contingency),
      markup: Math.round(totals.markup),
      recommendedBid: Math.round(totals.bid),
      decision: els.bidDecision.textContent,
    },
    scope: state.scope,
    risks: state.risks,
  };
  downloadFile("pipebid-executive-summary.json", JSON.stringify(payload, null, 2), "application/json");
}

function exportTrainingJson() {
  const payload = {
    project: state.project,
    estimate: state.estimate,
    quantities: state.quantities,
    note: "MVP feedback payload for future actual-cost and production-rate learning.",
  };
  downloadFile("pipebid-learning-feedback.json", JSON.stringify(payload, null, 2), "application/json");
}

document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    const sectionId = button.dataset.section;
    document.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
    document.querySelectorAll(".section-panel").forEach((panel) => panel.classList.remove("active"));
    button.classList.add("active");
    document.querySelector(`#${sectionId}`).classList.add("active");
  });
});

els.projectForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  state.project = {
    name: els.projectName.value.trim() || "Untitled Utility Estimate",
    region: els.projectRegion.value,
    dueDate: els.bidDueDate.value,
  };
  saveState();
  if (!window.location.protocol.startsWith("http")) {
    showToast("Project details saved in this browser.");
    return;
  }

  try {
    const payload = await saveProjectToCloud();
    showToast(payload.stored ? "Project saved to cloud workspace." : "Project saved locally. Add Supabase env vars to enable cloud storage.");
  } catch (error) {
    showToast(`${error.message} Project still saved locally.`);
  }
});

els.tenderFiles.addEventListener("change", async (event) => {
  const files = [...event.target.files];
  state.files = files.map((file) => ({
    name: file.name,
    type: classifyFile(file),
    size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
  }));
  state.processed = false;
  state.confidence = 0;
  state.scope = [];
  state.quantities = [];
  state.risks = [];
  state.importedBoq = "";

  const boqFile = files.find(isBoqFile);
  if (boqFile && window.location.protocol.startsWith("http")) {
    try {
      els.processingLabel.textContent = "Importing BOQ spreadsheet";
      updateProcessing(35);
      const payload = await importBoqFile(boqFile);
      state.estimate = payload.estimate;
      state.importedBoq = payload.source;
      updateProcessing(70);
      showToast(`Imported ${payload.estimate.length} BOQ row(s) from ${payload.source}.`);
    } catch (error) {
      showToast(error.message);
    }
  } else if (boqFile) {
    showToast("Open the app through the local server to import CSV/XLSX BOQ files.");
  } else {
    showToast(`${state.files.length} file(s) added. Run analysis to build the estimate draft.`);
  }

  saveState();
  render();
});

document.querySelector("#runAnalysis").addEventListener("click", runAnalysis);

document.querySelector("#exportEstimate").addEventListener("click", async () => {
  try {
    if (window.location.protocol.startsWith("http")) {
      await exportWorkbook();
      showToast("Excel estimate workbook downloaded.");
    } else {
      exportEstimateCsv();
      showToast("Estimate workbook CSV downloaded.");
    }
  } catch (error) {
    exportEstimateCsv();
    showToast(`${error.message} Downloaded CSV fallback.`);
  }
});

els.quantityRows.addEventListener("input", (event) => {
  const index = event.target.dataset.quantityIndex;
  if (index === undefined || !state.quantities[index]) return;
  state.quantities[index].quantity = Number(event.target.value || 0);
  saveState();
});

els.estimateRows.addEventListener("input", (event) => {
  const { estimateIndex, estimateField } = event.target.dataset;
  if (estimateIndex === undefined || !estimateField) return;
  state.estimate[estimateIndex][estimateField] = Number(event.target.value || 0);
  saveState();
  renderEstimate();
  renderStatus();
});

els.riskList.addEventListener("click", (event) => {
  if (event.target.matches("button") && event.target.dataset.risk) {
    showToast(`Review task opened for ${event.target.dataset.risk}.`);
  }
});

document.querySelectorAll(".report-action").forEach((button) => {
  button.addEventListener("click", async () => {
    const exportType = button.dataset.export;
    if (exportType === "workbook") {
      try {
        await exportWorkbook();
      } catch (error) {
        exportEstimateCsv();
        showToast(`${error.message} Downloaded CSV fallback.`);
        return;
      }
    }
    if (exportType === "quantities") exportQuantitiesCsv();
    if (exportType === "summary") exportSummaryJson();
    if (exportType === "data") exportTrainingJson();
    showToast("Report exported from the current estimate.");
  });
});

render();
checkBackend();
