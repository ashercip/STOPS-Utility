const CHECKLISTS = {
  setup: [
    { id: "verify-install", label: "Verify local STOPS installation and GIS linkage" },
    { id: "input-assembly", label: "Assemble census, MPO, skim, route count, and fare inputs" },
    { id: "forecast-year", label: "Define forecast year and growth assumptions" },
    { id: "gtfs-test", label: "Load and test GTFS feeds for existing/no-build/build" },
    { id: "station-specification", label: "Generate and verify station inputs" },
    { id: "district-definition", label: "Define districts, station groups, and zonal data" },
    { id: "stops-data-processing", label: "Run STOPS data processing steps" },
    { id: "initial-batch-run", label: "Run initial STOPS batch steps successfully" },
  ],
  calibration: [
    { id: "baseline-evaluation", label: "Review modeled vs observed baseline ridership" },
    { id: "factor-adjustment", label: "Adjust station group/route factors" },
    { id: "rerun-model", label: "Re-run STOPS with updated calibration factors" },
    { id: "metrics-documentation", label: "Record calibration metrics and thresholds" },
    { id: "calibration-lock", label: "Lock calibrated parameter set for project forecasting" },
  ],
  project: [
    { id: "project-gtfs", label: "Prepare project GTFS/editlist scenarios" },
    { id: "scenario-run", label: "Run no-build/build project scenarios" },
    { id: "impact-review", label: "Review ridership impacts and sensitivity checks" },
    { id: "report-package", label: "Generate report package and summary tables" },
    { id: "archive-scenario", label: "Archive calibrated run package for re-entry" },
  ],
};

const NAV_SHORT_LABELS = {
  "verify-install": "Verify STOPS Install",
  "input-assembly": "Assemble Core Inputs",
  "forecast-year": "Set Forecast Year",
  "gtfs-test": "Validate GTFS Feeds",
  "station-specification": "Prepare Station Inputs",
  "district-definition": "Define District Groups",
  "stops-data-processing": "STOPS Data Processing",
  "initial-batch-run": "Run Initial Batch",
  "baseline-evaluation": "Review Baseline Fit",
  "factor-adjustment": "Adjust Route Factors",
  "rerun-model": "Re-run Calibrated Model",
  "metrics-documentation": "Record Calibration Metrics",
  "calibration-lock": "Freeze Calibration Set",
  "project-gtfs": "Prepare Project GTFS",
  "scenario-run": "Run Build Scenarios",
  "impact-review": "Review Ridership Impacts",
  "report-package": "Generate Report Package",
  "archive-scenario": "Archive Scenario Package",
};

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","DC","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME","MD","MA",
  "MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX",
  "UT","VT","VA","WA","WV","WI","WY",
];

const state = {
  workspacePath: "",
  workspaceStatus: "Pending",
  activeMode: "setup",
  approach: null,
  controlFileComplete: false,
  showSetupQuiz: false,
  wizardPage: 1,
  wizardData: {
    project_name: "",
    system_name: "",
    geography_type: "A2",
    state_1: "",
    multi_state: false,
    state_2: "",
    state_3: "",
    mpo: "",
    gtfs_connections: "04",
    survey_recent_all: null,
    survey_select_services: null,
    survey_old_plus_counts: null,
    survey_origin_latlon: null,
  },
  controlDraft: null,
  controlDraftPath: null,
  checklists: { setup: {}, calibration: {}, project: {} },
  activeSteps: {
    setup: "verify-install",
    calibration: "baseline-evaluation",
    project: "project-gtfs",
  },
  modes: { setup_complete: false, calibration_complete: false, project_complete: false },
  processingSteps: {},
  referenceContext: null,
  guideContext: null,
};

const els = {
  workspacePath: document.getElementById("workspacePath"),
  browseWorkspaceBtn: document.getElementById("browseWorkspaceBtn"),
  loadWorkspaceBtn: document.getElementById("loadWorkspaceBtn"),
  initWorkspaceBtn: document.getElementById("initWorkspaceBtn"),
  workspaceMessage: document.getElementById("workspaceMessage"),
  workspaceStatusPill: document.getElementById("workspaceStatusPill"),
  modeButtons: Array.from(document.querySelectorAll(".mode-btn")),
  modeSelector: document.getElementById("modeSelector"),
  navStepTitle: document.getElementById("navStepTitle"),
  navStepList: document.getElementById("navStepList"),
  modePanels: Array.from(document.querySelectorAll(".mode-panel")),
  setupQuizSection: document.getElementById("setupQuizSection"),
  quizPages: Array.from(document.querySelectorAll(".quiz-page")),
  wizardError: document.getElementById("wizardError"),
  wizardBackBtn: document.getElementById("wizardBackBtn"),
  wizardNextBtn: document.getElementById("wizardNextBtn"),
  controlFileResult: document.getElementById("controlFileResult"),
  projectNameInput: document.getElementById("projectNameInput"),
  systemNameInput: document.getElementById("systemNameInput"),
  geographyTypeInput: document.getElementById("geographyTypeInput"),
  state1Input: document.getElementById("state1Input"),
  multiStateToggle: document.getElementById("multiStateToggle"),
  state2Field: document.getElementById("state2Field"),
  state3Field: document.getElementById("state3Field"),
  state2Input: document.getElementById("state2Input"),
  state3Input: document.getElementById("state3Input"),
  mpoInput: document.getElementById("mpoInput"),
  gtfsConnectionsInput: document.getElementById("gtfsConnectionsInput"),
  processingSection: document.getElementById("processingSection"),
  processingTaskList: document.getElementById("processingTaskList"),
  processingMessage: document.getElementById("processingMessage"),
  calibrationChecklist: document.getElementById("calibrationChecklist"),
  projectChecklist: document.getElementById("projectChecklist"),
  markCalibrationCompleteBtn: document.getElementById("markCalibrationCompleteBtn"),
  markProjectCompleteBtn: document.getElementById("markProjectCompleteBtn"),
  guideContextText: document.getElementById("guideContextText"),
  guideSourceBtn: document.getElementById("guideSourceBtn"),
};

function api(path, method = "GET", payload = null) {
  const options = { method, headers: {} };
  if (payload !== null) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(payload);
  }
  return fetch(path, options).then((r) => r.json());
}

function setMessage(msg, kind = "warn") {
  if (!els.workspaceMessage) return;
  els.workspaceMessage.textContent = msg || "";
  els.workspaceMessage.style.color = kind === "ok" ? "#8ad8a7" : "#f0bb75";
}

function setWizardError(msg = "") {
  if (!els.wizardError) return;
  els.wizardError.textContent = msg;
}

function setWorkspaceStatus(statusText) {
  if (!els.workspaceStatusPill) return;
  state.workspaceStatus = statusText || "Pending";
  els.workspaceStatusPill.textContent = `Status: ${state.workspaceStatus}`;
}

function setProcessingMessage(msg, kind = "warn") {
  if (!els.processingMessage) return;
  els.processingMessage.textContent = msg || "";
  els.processingMessage.style.color = kind === "ok" ? "#8ad8a7" : "#f0bb75";
}

function ensureChecklistDefaults() {
  for (const mode of Object.keys(CHECKLISTS)) {
    if (!state.checklists[mode]) state.checklists[mode] = {};
    for (const item of CHECKLISTS[mode]) {
      if (typeof state.checklists[mode][item.id] !== "boolean") state.checklists[mode][item.id] = false;
    }
  }
}

function ensureActiveStepDefaults() {
  for (const mode of Object.keys(CHECKLISTS)) {
    const available = CHECKLISTS[mode].map((item) => item.id);
    const current = state.activeSteps[mode];
    if (!available.includes(current)) {
      state.activeSteps[mode] = available[0] || null;
    }
  }
}

function ensureProcessingDefaults() {
  const tasks = state.referenceContext?.gis_tasks || {};
  for (const id of Object.keys(tasks)) {
    if (typeof state.processingSteps[id] !== "boolean") state.processingSteps[id] = false;
  }
}

function populateStateSelects() {
  [els.state1Input, els.state2Input, els.state3Input].filter(Boolean).forEach((sel) => {
    if (sel.options.length > 0) return;
    sel.innerHTML = `<option value="">Select</option>${US_STATES.map((s) => `<option value="${s}">${s}</option>`).join("")}`;
  });
}

function populateMpoSelect() {
  if (!els.mpoInput) return;
  const options = state.referenceContext?.mpo_options || [];
  const selected = state.wizardData.mpo || "";
  const items = options.map((opt) => {
    const value = opt.value || "";
    const label = opt.label || value;
    const isSelected = selected === value ? "selected" : "";
    return `<option value="${value}" ${isSelected}>${label}</option>`;
  });
  els.mpoInput.innerHTML = `<option value="">Select MPO</option>${items.join("")}`;
}

function toggleMultiStateFields() {
  const on = !!els.multiStateToggle?.checked;
  if (els.state2Field) els.state2Field.classList.toggle("hidden", !on);
  if (els.state3Field) els.state3Field.classList.toggle("hidden", !on);
}

function readWizardPage1() {
  state.wizardData.project_name = (els.projectNameInput?.value || "").trim();
  state.wizardData.system_name = (els.systemNameInput?.value || "").trim();
  state.wizardData.geography_type = (els.geographyTypeInput?.value || "A2").trim() || "A2";
  state.wizardData.state_1 = (els.state1Input?.value || "").trim();
  state.wizardData.multi_state = !!els.multiStateToggle?.checked;
  state.wizardData.state_2 = state.wizardData.multi_state ? (els.state2Input?.value || "").trim() : "";
  state.wizardData.state_3 = state.wizardData.multi_state ? (els.state3Input?.value || "").trim() : "";
  state.wizardData.mpo = (els.mpoInput?.value || "").trim();
  state.wizardData.gtfs_connections = (els.gtfsConnectionsInput?.value || "04").trim() || "04";
}

function getRadioValue(name) {
  const selected = document.querySelector(`input[name="${name}"]:checked`);
  return selected ? selected.value : null;
}

function setRadioValue(name, value) {
  if (!value) return;
  const node = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (node) node.checked = true;
}

function readWizardPage2() {
  state.wizardData.survey_recent_all = getRadioValue("q_recent_all");
  state.wizardData.survey_select_services = getRadioValue("q_select_services");
  state.wizardData.survey_old_plus_counts = getRadioValue("q_old_plus_counts");
  state.wizardData.survey_origin_latlon = getRadioValue("q_origin_latlon");
}

function hydrateWizardFields() {
  if (els.projectNameInput) els.projectNameInput.value = state.wizardData.project_name || "";
  if (els.systemNameInput) els.systemNameInput.value = state.wizardData.system_name || "";
  if (els.geographyTypeInput) els.geographyTypeInput.value = state.wizardData.geography_type || "A2";
  if (els.state1Input) els.state1Input.value = state.wizardData.state_1 || "";
  if (els.multiStateToggle) els.multiStateToggle.checked = !!state.wizardData.multi_state;
  if (els.state2Input) els.state2Input.value = state.wizardData.state_2 || "";
  if (els.state3Input) els.state3Input.value = state.wizardData.state_3 || "";
  if (els.mpoInput) els.mpoInput.value = state.wizardData.mpo || "";
  if (els.gtfsConnectionsInput) els.gtfsConnectionsInput.value = state.wizardData.gtfs_connections || "04";
  ["q_recent_all", "q_select_services", "q_old_plus_counts", "q_origin_latlon"].forEach((name) => {
    document.querySelectorAll(`input[name="${name}"]`).forEach((n) => (n.checked = false));
  });
  setRadioValue("q_recent_all", state.wizardData.survey_recent_all);
  setRadioValue("q_select_services", state.wizardData.survey_select_services);
  setRadioValue("q_old_plus_counts", state.wizardData.survey_old_plus_counts);
  setRadioValue("q_origin_latlon", state.wizardData.survey_origin_latlon);
  toggleMultiStateFields();
}

function validateWizardPage(page) {
  if (page === 1) {
    readWizardPage1();
    if (!state.wizardData.project_name) return "Enter Name of the Project.";
    if (!state.wizardData.system_name) return "Enter System Name.";
    if (!state.wizardData.state_1) return "Select Primary State.";
    if (!state.wizardData.mpo) return "Enter MPO.";
  }
  if (page === 2) {
    readWizardPage2();
    const req = [
      state.wizardData.survey_recent_all,
      state.wizardData.survey_select_services,
      state.wizardData.survey_old_plus_counts,
      state.wizardData.survey_origin_latlon,
    ];
    if (req.some((v) => v === null)) return "Answer all approach questions before continuing.";
  }
  return "";
}

function recommendApproachFromSurvey(d) {
  const recentAll = d.survey_recent_all === "yes";
  const selectServices = d.survey_select_services === "yes";
  const oldPlusCounts = d.survey_old_plus_counts === "yes";
  const hasLatLon = d.survey_origin_latlon === "yes";
  if (recentAll) {
    return {
      approach: "incremental",
      rationale: hasLatLon
        ? "Recent all-service onboard survey with origin coordinates supports a full incremental setup."
        : "Recent all-service onboard survey supports an incremental setup.",
    };
  }
  if (selectServices && oldPlusCounts) {
    return {
      approach: hasLatLon ? "special_markets_2" : "special_markets_1",
      rationale: hasLatLon
        ? "Partial survey coverage plus count-scaling and origin coordinates best matches Special Markets 2."
        : "Partial survey coverage with count-scaling best matches Special Markets 1.",
    };
  }
  if (selectServices) {
    return {
      approach: hasLatLon ? "special_markets_2" : "synthetic",
      rationale: hasLatLon
        ? "Select-service survey with origin coordinates supports Special Markets 2."
        : "Select-service survey without full coverage points to a synthetic setup.",
    };
  }
  if (oldPlusCounts) {
    return {
      approach: "incremental",
      rationale: "Legacy survey with recent route-level counts supports an incremental count-scaled setup.",
    };
  }
  return {
    approach: "synthetic",
    rationale: "Without suitable onboard survey support, synthetic STOPS is the recommended path.",
  };
}

function buildControlDraft() {
  const recommendation = recommendApproachFromSurvey(state.wizardData);
  state.approach = recommendation.approach;
  state.controlDraft = {
    project_name: state.wizardData.project_name,
    system_name: state.wizardData.system_name,
    geography_type: state.wizardData.geography_type || "A2",
    states: [state.wizardData.state_1, state.wizardData.state_2, state.wizardData.state_3].filter(Boolean),
    mpo: state.wizardData.mpo,
    gtfs_connections: state.wizardData.gtfs_connections || "04",
    approach_recommendation: recommendation.approach,
    approach_rationale: recommendation.rationale,
    survey_recent_all: state.wizardData.survey_recent_all,
    survey_select_services: state.wizardData.survey_select_services,
    survey_old_plus_counts: state.wizardData.survey_old_plus_counts,
    survey_origin_latlon: state.wizardData.survey_origin_latlon,
  };
  return { draft: state.controlDraft, recommendation };
}

function renderControlFileResult(draft, recommendation, savedPath = null) {
  if (!els.controlFileResult) return;
  const labels = {
    incremental: "Incremental",
    synthetic: "Synthetic",
    special_markets_1: "Special Markets 1",
    special_markets_2: "Special Markets 2",
    existing_control_file: "Existing Control File",
  };
  const rows = [
    ["Project Name", draft.project_name],
    ["System Name", draft.system_name],
    ["Geography Type", draft.geography_type],
    ["States", draft.states.join(", ") || "N/A"],
    ["MPO", draft.mpo],
    ["GTFS Connections", draft.gtfs_connections],
    ["Recommended Approach", labels[draft.approach_recommendation] || draft.approach_recommendation],
  ];
  els.controlFileResult.innerHTML = `
    <h3>Control File Selections</h3>
    <p>${recommendation.rationale}</p>
    <div class="preview-grid">
      ${rows.map(([k, v]) => `<div class="preview-row"><span>${k}</span><strong>${v}</strong></div>`).join("")}
    </div>
    ${savedPath ? `<p class="hint">Draft saved to <code>${savedPath}</code>.</p>` : ""}
  `;
}

async function saveControlDraftToWorkspace() {
  if (!state.workspacePath || !state.controlDraft) return null;
  const response = await api("/api/write-control-file-draft", "POST", {
    workspace_path: state.workspacePath,
    draft: state.controlDraft,
  });
  if (!response.ok) {
    setWizardError(response.error || "Failed to write control file draft.");
    return null;
  }
  state.controlDraftPath = response.path || null;
  return state.controlDraftPath;
}

function setWizardPage(page) {
  state.wizardPage = page;
  els.quizPages.forEach((node) => {
    node.classList.toggle("is-active", Number(node.dataset.page) === page);
  });
  if (els.wizardBackBtn) els.wizardBackBtn.classList.toggle("hidden", page === 1);
  if (els.wizardNextBtn) {
    els.wizardNextBtn.textContent =
      page === 1 ? "Continue to Next Page" : page === 2 ? "Continue to Results" : "Use These Selections";
  }
  setWizardError("");
}

function renderChecklist(mode, container) {
  if (!container) return;
  container.innerHTML = CHECKLISTS[mode]
    .map((item) => {
      const checked = state.checklists[mode][item.id] ? "checked" : "";
      return `
        <label class="checklist-item">
          <input type="checkbox" data-mode="${mode}" data-item="${item.id}" ${checked} />
          <span>${item.label}</span>
        </label>
      `;
    })
    .join("");
}

function checklistComplete(mode) {
  const entries = CHECKLISTS[mode].map((item) => state.checklists[mode][item.id]);
  return entries.length > 0 && entries.every(Boolean);
}

function renderNavSteps() {
  if (!els.navStepList || !els.navStepTitle) return;
  const activeChecklist = CHECKLISTS[state.activeMode] || [];
  const activeStep = state.activeSteps[state.activeMode];
  const modeLabel = state.activeMode === "setup" ? "Initial Setup" : state.activeMode === "calibration" ? "Calibration" : "Project";
  els.navStepTitle.textContent = `${modeLabel} Steps`;
  els.navStepList.innerHTML = activeChecklist
    .map((item, index) => {
      const complete = !!state.checklists[state.activeMode][item.id];
      const shortLabel = NAV_SHORT_LABELS[item.id] || item.label;
      return `
        <button class="nav-step ${complete ? "complete" : ""} ${item.id === activeStep ? "active" : ""}" data-nav-item="${item.id}">
          <span class="nav-step-square">${complete ? "✓" : index + 1}</span>
          <span class="nav-step-label">${shortLabel}</span>
        </button>
      `;
    })
    .join("");
}

function updateModeAccess() {
  const setupDone = state.modes.setup_complete || checklistComplete("setup");
  const calibrationDone = state.modes.calibration_complete || checklistComplete("calibration");
  if (setupDone) state.modes.setup_complete = true;
  if (calibrationDone) state.modes.calibration_complete = true;
  els.modeButtons.forEach((button) => {
    button.disabled = false;
  });
  if (els.markCalibrationCompleteBtn) els.markCalibrationCompleteBtn.disabled = false;
  if (els.markProjectCompleteBtn) els.markProjectCompleteBtn.disabled = false;
}

function updateSetupVisibility() {
  const setupStep = state.activeSteps.setup;
  const showQuiz =
    state.activeMode === "setup" &&
    setupStep === "verify-install" &&
    !!state.workspacePath &&
    !state.controlFileComplete &&
    state.showSetupQuiz;
  if (els.setupQuizSection) {
    els.setupQuizSection.classList.toggle("hidden", !showQuiz);
    els.setupQuizSection.classList.toggle("is-visible", showQuiz);
  }

  const showProcessing =
    state.activeMode === "setup" &&
    setupStep === "stops-data-processing" &&
    !!state.workspacePath &&
    !showQuiz &&
    (!!state.approach || state.controlFileComplete);
  if (els.processingSection) {
    els.processingSection.classList.toggle("hidden", !showProcessing);
  }
}

async function refreshGuideContext() {
  if (!els.guideContextText) return;
  const mode = state.activeMode;
  const stepId = state.activeSteps[mode] || "";
  if (!stepId) {
    els.guideContextText.textContent = "Select a workflow step to view contextual guidance.";
    if (els.guideSourceBtn) els.guideSourceBtn.classList.add("hidden");
    return;
  }
  try {
    const response = await api("/api/guide-step-context", "POST", {
      mode,
      step_id: stepId,
    });
    if (!response.ok) throw new Error(response.error || "Failed to load guide context.");
    state.guideContext = response.context || null;
    els.guideContextText.textContent =
      state.guideContext?.text ||
      "Guide context is unavailable for this step.";
    if (els.guideSourceBtn) {
      if (state.guideContext?.page) {
        els.guideSourceBtn.textContent = `Open Source Page (${state.guideContext.page})`;
        els.guideSourceBtn.classList.remove("hidden");
      } else {
        els.guideSourceBtn.classList.add("hidden");
      }
    }
  } catch (error) {
    els.guideContextText.textContent = `Guide context unavailable: ${error.message || error}`;
    if (els.guideSourceBtn) els.guideSourceBtn.classList.add("hidden");
  }
}

function activateMode(mode) {
  state.activeMode = mode;
  document.body.dataset.activeMode = mode;
  if (els.modeSelector) els.modeSelector.dataset.active = mode;
  els.modeButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.mode === mode));
  els.modePanels.forEach((panel) => panel.classList.toggle("active", panel.dataset.panel === mode));
  renderNavSteps();
  updateSetupVisibility();
  refreshGuideContext();
}

async function persistState() {
  if (!state.workspacePath) return;
  try {
    await api("/api/save-state", "POST", {
      workspace_path: state.workspacePath,
      state: {
        version: 1,
        workspace_path: state.workspacePath,
        active_mode: state.activeMode,
        workspace_status: state.workspaceStatus,
        approach: state.approach,
        control_file_complete: state.controlFileComplete,
        show_setup_quiz: state.showSetupQuiz,
        wizard_page: state.wizardPage,
        wizard_data: state.wizardData,
        control_draft: state.controlDraft,
        control_draft_path: state.controlDraftPath,
        checklists: state.checklists,
        active_steps: state.activeSteps,
        modes: state.modes,
        processing_steps: state.processingSteps,
      },
    });
  } catch (error) {
    setMessage(`Failed to save state: ${error.message || error}`);
  }
}

function mergeServerState(serverState) {
  if (!serverState) return;
  state.activeMode = serverState.active_mode || state.activeMode;
  state.workspaceStatus = serverState.workspace_status || state.workspaceStatus;
  state.approach = serverState.approach || state.approach;
  state.controlFileComplete = !!serverState.control_file_complete;
  state.showSetupQuiz = typeof serverState.show_setup_quiz === "boolean" ? serverState.show_setup_quiz : state.showSetupQuiz;
  state.wizardPage = Number(serverState.wizard_page) || state.wizardPage;
  if (serverState.wizard_data && typeof serverState.wizard_data === "object") {
    state.wizardData = { ...state.wizardData, ...serverState.wizard_data };
  }
  state.controlDraft = serverState.control_draft || state.controlDraft;
  state.controlDraftPath = serverState.control_draft_path || state.controlDraftPath;
  state.checklists = serverState.checklists || state.checklists;
  state.activeSteps = { ...state.activeSteps, ...(serverState.active_steps || {}) };
  state.modes = serverState.modes || state.modes;
  state.processingSteps = serverState.processing_steps || state.processingSteps;
  ensureChecklistDefaults();
  ensureActiveStepDefaults();
}

async function browseWorkspaceFolder() {
  const startPath = (els.workspacePath?.value || state.workspacePath || "").trim();
  const response = await api("/api/pick-folder", "POST", { start_path: startPath });
  if (!response.ok) {
    setMessage(response.error || "Unable to open folder browser.");
    return;
  }
  if (response.cancelled) return;
  if (response.selected_path && els.workspacePath) {
    els.workspacePath.value = response.selected_path;
    state.workspacePath = response.selected_path;
    setMessage("Folder selected. Use Load or Initialize From Baseline.", "ok");
  }
}

async function loadWorkspace(pathValue, initializing = false) {
  const cleanPath = (pathValue || "").trim();
  if (!cleanPath) {
    setMessage("Provide a workspace path first.");
    return;
  }
  state.workspacePath = cleanPath;
  if (els.workspacePath) els.workspacePath.value = cleanPath;
  setMessage("Loading workspace...", "ok");
  const response = await api("/api/inspect-workspace", "POST", { path: cleanPath });
  if (!response.ok) return setMessage(response.error || "Failed to inspect workspace.");
  const workspace = response.workspace;
  if (!workspace.exists) return setMessage(workspace.error || "Workspace not found.");

  if (workspace.state) {
    mergeServerState(workspace.state);
  } else {
    state.checklists = { setup: {}, calibration: {}, project: {} };
    state.modes = { setup_complete: false, calibration_complete: false, project_complete: false };
    state.processingSteps = {};
    state.approach = null;
    state.controlFileComplete = false;
    state.showSetupQuiz = false;
    state.wizardPage = 1;
    ensureChecklistDefaults();
  }

  if (workspace.phase?.modes) {
    state.modes.setup_complete = !!workspace.phase.modes.setup_complete;
    state.modes.calibration_complete = !!workspace.phase.modes.calibration_complete;
    state.modes.project_complete = !!workspace.phase.modes.project_complete;
  }

  const hasControl = !!workspace.phase?.flags?.setup?.has_control_file;
  state.controlFileComplete = hasControl;
  if (!hasControl && state.approach === "existing_control_file") state.approach = null;
  if (initializing) {
    state.showSetupQuiz = true;
    state.activeSteps.setup = "verify-install";
    setWorkspaceStatus("Project Created");
  } else {
    state.showSetupQuiz = !hasControl;
    state.activeSteps.setup = hasControl ? "input-assembly" : "verify-install";
    setWorkspaceStatus("Project Loaded");
  }
  if (hasControl && !state.approach) state.approach = "existing_control_file";

  renderAll();
  await persistState();
  setMessage(
    initializing
      ? "Workspace initialized and loaded."
      : `Workspace loaded. Missing core directories: ${(workspace.missing_core_dirs || []).join(", ") || "none"}.`,
    "ok"
  );
}

async function initializeWorkspace() {
  const target = (els.workspacePath?.value || "").trim();
  if (!target) return setMessage("Provide a target workspace path first.");
  setMessage("Initializing workspace from baseline install...", "ok");
  const response = await api("/api/init-workspace", "POST", { target_path: target, allow_existing: true });
  if (!response.ok) return setMessage(response.error || "Failed to initialize workspace.");
  await loadWorkspace(target, true);
}

function renderProcessingTasks() {
  if (!state.referenceContext || !els.processingTaskList) return;
  const tasks = state.referenceContext.gis_tasks || {};
  ensureProcessingDefaults();
  els.processingTaskList.innerHTML = Object.entries(tasks)
    .map(([id, task]) => {
      const done = !!state.processingSteps[id];
      const disabled = !state.workspacePath || (!state.approach && !state.controlFileComplete) ? "disabled" : "";
      return `<div class="task-card ${done ? "task-complete" : ""}"><h4>${task.title}</h4><p>${task.description}</p><button class="btn btn-secondary run-processing-btn" data-process-id="${id}" ${disabled}>${done ? "Run Again" : "Run Step"}</button></div>`;
    })
    .join("");
}

async function loadReferenceContext() {
  const response = await api("/api/background-context");
  if (!response.ok) return setMessage(response.error || "Failed to load background references.");
  state.referenceContext = response;
  ensureProcessingDefaults();
  populateMpoSelect();
  renderProcessingTasks();
  refreshGuideContext();
}

async function runProcessingStep(processId) {
  if (!state.workspacePath) return setProcessingMessage("Load a workspace before running STOPS processing steps.");
  setProcessingMessage("Running STOPS data processing step...", "ok");
  const response = await api("/api/run-gis-process", "POST", {
    workspace_path: state.workspacePath,
    process_id: processId,
    parameters: {},
  });
  if (!response.ok) return setProcessingMessage(response.error || "Processing step failed.");
  const result = response.result;
  const wasSuccessful = result.status === "success" || result.status === "stub";
  state.processingSteps[processId] = wasSuccessful;
  renderProcessingTasks();
  setProcessingMessage(`${result.process_title}: ${result.status}. ${result.message}`, wasSuccessful ? "ok" : "warn");
  setWorkspaceStatus("Data Processing Updated");
  await persistState();
}

function renderAll() {
  ensureChecklistDefaults();
  ensureActiveStepDefaults();
  populateStateSelects();
  populateMpoSelect();
  hydrateWizardFields();
  setWizardPage(state.wizardPage || 1);
  renderChecklist("calibration", els.calibrationChecklist);
  renderChecklist("project", els.projectChecklist);
  updateModeAccess();
  activateMode(state.activeMode);
  if (state.controlDraft) {
    renderControlFileResult(
      state.controlDraft,
      { rationale: state.controlDraft.approach_rationale || "Recommended approach generated from wizard responses." },
      state.controlDraftPath
    );
  }
  renderProcessingTasks();
  setWorkspaceStatus(state.workspaceStatus || "Pending");
  updateSetupVisibility();
  refreshGuideContext();
}

async function onWizardNext() {
  setWizardError("");
  if (state.wizardPage === 1) {
    const error = validateWizardPage(1);
    if (error) return setWizardError(error);
    setWizardPage(2);
    await persistState();
    return;
  }
  if (state.wizardPage === 2) {
    const error = validateWizardPage(2);
    if (error) return setWizardError(error);
    const { draft, recommendation } = buildControlDraft();
    const savedPath = await saveControlDraftToWorkspace();
    renderControlFileResult(draft, recommendation, savedPath);
    setWorkspaceStatus("Approach Recommended");
    setWizardPage(3);
    await persistState();
    return;
  }
  state.showSetupQuiz = false;
  state.controlFileComplete = true;
  state.checklists.setup["verify-install"] = true;
  state.activeSteps.setup = "input-assembly";
  setWorkspaceStatus("Control File Draft Confirmed");
  setWizardPage(1);
  updateSetupVisibility();
  renderNavSteps();
  refreshGuideContext();
  await persistState();
}

function onWizardBack() {
  if (state.wizardPage <= 1) return;
  setWizardPage(state.wizardPage - 1);
}

function wireEvents() {
  els.modeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      if (!button.disabled) {
        activateMode(button.dataset.mode);
        persistState();
      }
    });
  });

  if (els.browseWorkspaceBtn) {
    els.browseWorkspaceBtn.addEventListener("click", async () => {
      try {
        await browseWorkspaceFolder();
      } catch (error) {
        setMessage(`Browse failed: ${error.message || error}`);
      }
    });
  }

  if (els.loadWorkspaceBtn) {
    els.loadWorkspaceBtn.addEventListener("click", async () => {
      try {
        await loadWorkspace(els.workspacePath?.value, false);
      } catch (error) {
        setMessage(`Load failed: ${error.message || error}`);
      }
    });
  }

  if (els.initWorkspaceBtn) {
    els.initWorkspaceBtn.addEventListener("click", async () => {
      try {
        await initializeWorkspace();
      } catch (error) {
        setMessage(`Initialization failed: ${error.message || error}`);
      }
    });
  }

  if (els.multiStateToggle) {
    els.multiStateToggle.addEventListener("change", () => {
      toggleMultiStateFields();
      readWizardPage1();
      persistState();
    });
  }

  [els.projectNameInput, els.systemNameInput, els.geographyTypeInput, els.state1Input, els.state2Input, els.state3Input, els.mpoInput, els.gtfsConnectionsInput]
    .filter(Boolean)
    .forEach((node) => {
      node.addEventListener("change", () => {
        readWizardPage1();
        persistState();
      });
    });

  ["q_recent_all", "q_select_services", "q_old_plus_counts", "q_origin_latlon"].forEach((name) => {
    document.querySelectorAll(`input[name="${name}"]`).forEach((node) => {
      node.addEventListener("change", () => {
        readWizardPage2();
        persistState();
      });
    });
  });

  if (els.wizardNextBtn) {
    els.wizardNextBtn.addEventListener("click", async () => {
      await onWizardNext();
    });
  }
  if (els.wizardBackBtn) {
    els.wizardBackBtn.addEventListener("click", onWizardBack);
  }

  document.addEventListener("change", async (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const mode = target.dataset.mode;
    const item = target.dataset.item;
    if (mode && item) {
      state.checklists[mode][item] = target.checked;
      updateModeAccess();
      await persistState();
    }
  });

  if (els.markCalibrationCompleteBtn) {
    els.markCalibrationCompleteBtn.addEventListener("click", async () => {
      state.modes.calibration_complete = true;
      setWorkspaceStatus("Calibration Complete");
      await persistState();
    });
  }
  if (els.markProjectCompleteBtn) {
    els.markProjectCompleteBtn.addEventListener("click", async () => {
      state.modes.project_complete = true;
      setWorkspaceStatus("Project Complete");
      await persistState();
    });
  }

  if (els.processingTaskList) {
    els.processingTaskList.addEventListener("click", async (event) => {
      const target = event.target;
      if (!(target instanceof HTMLButtonElement)) return;
      if (target.classList.contains("run-processing-btn")) {
        await runProcessingStep(target.dataset.processId);
      }
    });
  }

  if (els.navStepList) {
    els.navStepList.addEventListener("click", async (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const button = target.closest("button.nav-step");
      if (!(button instanceof HTMLButtonElement)) return;
      const step = button.dataset.navItem;
      if (!step) return;
      state.activeSteps[state.activeMode] = step;
      renderNavSteps();
      updateSetupVisibility();
      await refreshGuideContext();
      await persistState();
    });
  }

  if (els.guideSourceBtn) {
    els.guideSourceBtn.addEventListener("click", async () => {
      const page = Number(state.guideContext?.page || 0);
      if (!page) return;
      const response = await api("/api/open-guide-page", "POST", { page });
      if (!response.ok) setMessage(response.error || "Failed to open guide page.");
    });
  }
}

async function boot() {
  ensureChecklistDefaults();
  populateStateSelects();
  renderAll();
  wireEvents();
  await loadReferenceContext();
}

boot();
