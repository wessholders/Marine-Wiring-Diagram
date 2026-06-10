const STORAGE_KEY = "marine-wiring-planner:v1";

const loadTemplates = [
  { id: "nav-lights", name: "Navigation Lights", amps: 3, control: "switched", color: "gray", category: "Lighting" },
  { id: "anchor-light", name: "Anchor Light", amps: 2, control: "switched", color: "gray", category: "Lighting" },
  { id: "bilge-pump", name: "Bilge Pump", amps: 5, control: "switched", color: "brown", category: "Pump" },
  { id: "auto-bilge", name: "Auto Bilge Float", amps: 5, control: "unswitched", color: "brown", category: "Pump" },
  { id: "horn", name: "Horn", amps: 8, control: "switched", color: "red", category: "Safety" },
  { id: "chartplotter", name: "Chartplotter", amps: 4, control: "switched", color: "red", category: "Electronics" },
  { id: "vhf", name: "VHF Radio", amps: 6, control: "switched", color: "red", category: "Electronics" },
  { id: "stereo", name: "Stereo", amps: 10, control: "switched", color: "red", category: "Comfort" },
  { id: "usb", name: "USB Chargers", amps: 5, control: "switched", color: "red", category: "Comfort" },
  { id: "courtesy", name: "Courtesy Lights", amps: 3, control: "switched", color: "blue", category: "Lighting" },
  { id: "livewell", name: "Livewell Pump", amps: 5, control: "switched", color: "brown", category: "Pump" },
  { id: "deck-wash", name: "Washdown Pump", amps: 12, control: "switched", color: "brown", category: "Pump" },
];

const standardFuses = [3, 5, 7.5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100];
const defaultPlan = {
  bankName: "House Battery",
  voltage: 12,
  includeCharger: false,
  switchCount: 6,
  switchLabels: ["NAV", "ANCHOR", "BILGE", "HORN", "PLOTTER", "AUX"],
  selectedLoads: ["nav-lights", "anchor-light", "bilge-pump", "horn", "chartplotter", "usb"],
  viewMode: "technical",
  zoom: 1,
};

let plan = loadSavedPlan();
let hoverTarget = null;
let lockedTarget = null;

const els = {
  bankName: document.getElementById("bankName"),
  includeCharger: document.getElementById("includeCharger"),
  voltageOptions: document.getElementById("voltageOptions"),
  switchCount: document.getElementById("switchCount"),
  switchLabels: document.getElementById("switchLabels"),
  viewToggle: document.getElementById("viewToggle"),
  zoomOut: document.getElementById("zoomOut"),
  zoomIn: document.getElementById("zoomIn"),
  zoomReset: document.getElementById("zoomReset"),
  zoomLevel: document.getElementById("zoomLevel"),
  loadGrid: document.getElementById("loadGrid"),
  diagramTitle: document.getElementById("diagramTitle"),
  diagramSvg: document.getElementById("diagramSvg"),
  diagramCanvas: document.getElementById("diagramCanvas"),
  popover: document.getElementById("diagramPopover"),
  selectionDetail: document.getElementById("selectionDetail"),
  validationList: document.getElementById("validationList"),
  shoppingList: document.getElementById("shoppingList"),
  saveStatus: document.getElementById("saveStatus"),
  savePlan: document.getElementById("savePlan"),
  resetPlan: document.getElementById("resetPlan"),
  printPlan: document.getElementById("printPlan"),
};

function loadSavedPlan() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved) return clone(defaultPlan);
    return { ...clone(defaultPlan), ...saved };
  } catch {
    return clone(defaultPlan);
  }
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setDirty(isDirty = true) {
  els.saveStatus.textContent = isDirty ? "Unsaved changes" : "Saved locally";
}

function updatePlan(patch) {
  plan = normalizePlan({ ...plan, ...patch });
  setDirty();
  render();
}

function normalizePlan(nextPlan) {
  const switchCount = Math.max(1, Math.min(12, Number(nextPlan.switchCount) || 1));
  const zoom = Math.max(1, Math.min(2.8, Number(nextPlan.zoom) || 1));
  const labels = [...(nextPlan.switchLabels || [])];
  while (labels.length < switchCount) labels.push(`AUX ${labels.length + 1}`);
  return {
    ...nextPlan,
    viewMode: nextPlan.viewMode === "components" ? "components" : "technical",
    zoom,
    switchCount,
    switchLabels: labels.slice(0, switchCount),
    selectedLoads: [...new Set(nextPlan.selectedLoads || [])],
  };
}

function selectedLoadTemplates() {
  return plan.selectedLoads
    .map((id) => loadTemplates.find((load) => load.id === id))
    .filter(Boolean);
}

function recommendedFuse(amps) {
  const target = Math.max(amps * 1.25, amps + 1);
  return standardFuses.find((fuse) => fuse >= target) || standardFuses[standardFuses.length - 1];
}

function recommendedWire(amps) {
  if (amps <= 5) return "16 AWG";
  if (amps <= 10) return "14 AWG";
  if (amps <= 15) return "12 AWG";
  if (amps <= 25) return "10 AWG";
  if (amps <= 40) return "8 AWG";
  return "6 AWG";
}

function buildSystem() {
  const loads = selectedLoadTemplates();
  const switchedLoads = loads.filter((load) => load.control === "switched");
  const totalAmps = loads.reduce((sum, load) => sum + load.amps, 0);
  const nodes = [
    node("battery", plan.bankName, `${plan.voltage}V bank`, "Supply", 60, 205),
    node("disconnect", "Main Disconnect", "Battery isolation", "Protection", 255, 205),
    node("main-breaker", "Main Breaker", `${recommendedFuse(Math.max(totalAmps, 10))}A planning fuse`, "Protection", 450, 205),
    node("positive-bus", "Positive Bus", "Feeds distribution", "Bus", 645, 205),
    node("fuse-panel", "Fuse Panel", `${Math.max(loads.length, 1)} circuits`, "Distribution", 840, 205),
    node("switch-panel", "Switch Panel", `${plan.switchCount} positions`, "Control", 840, 375),
    node("negative-bus", "Negative Bus", "Returns to battery", "Bus", 645, 545),
  ];

  if (plan.includeCharger) {
    nodes.push(node("charger", "Charging Source", `${plan.voltage}V charger`, "Charging", 60, 75));
  }

  const loadNodes = loads.map((load, index) => {
    const row = index % 6;
    const column = Math.floor(index / 6);
    return node(
      `load-${load.id}`,
      load.name,
      `${load.amps}A | ${recommendedFuse(load.amps)}A fuse`,
      load.category,
      1065 + column * 190,
      85 + row * 96,
    );
  });

  nodes.push(...loadNodes);

  const wires = [
    wire("main-positive", "battery", "disconnect", "positive", "main"),
    wire("main-positive", "disconnect", "main-breaker", "positive", "main"),
    wire("main-positive", "main-breaker", "positive-bus", "positive", "main"),
    wire("main-positive", "positive-bus", "fuse-panel", "positive", "main"),
    wire("main-negative", "negative-bus", "battery", "negative", "main-return"),
  ];

  if (plan.includeCharger) {
    wires.push(wire("charge-positive", "charger", "battery", "positive", "charging"));
    wires.push(wire("charge-negative", "charger", "negative-bus", "negative", "charging"));
  }

  loads.forEach((load, index) => {
    const circuitId = circuitIdFor(load.id);
    const switchIndex = switchedLoads.findIndex((candidate) => candidate.id === load.id);
    if (load.control === "switched") {
      wires.push(wire(circuitId, "fuse-panel", "switch-panel", "positive", circuitId));
      wires.push(wire(circuitId, "switch-panel", `load-${load.id}`, "control", circuitId));
    } else {
      wires.push(wire(circuitId, "fuse-panel", `load-${load.id}`, "positive", circuitId));
    }
    wires.push(wire(`${circuitId}-return`, `load-${load.id}`, "negative-bus", "negative", circuitId));
    loadNodes[index].switchLabel = load.control === "switched" ? plan.switchLabels[switchIndex] || `SW ${switchIndex + 1}` : "Unswitched";
  });

  return { loads, nodes, switchedLoads, totalAmps, wires };
}

function node(id, title, meta, type, x, y) {
  return { id, title, meta, type, x, y, width: 150, height: 62 };
}

function wire(id, from, to, kind, circuitId) {
  return { id, from, to, kind, circuitId };
}

function circuitIdFor(loadId) {
  return `circuit-${loadId}`;
}

function circuitLabel(circuitId, system) {
  if (circuitId === "main") return "Main positive feed";
  if (circuitId === "main-return") return "Main negative return";
  if (circuitId === "charging") return "Charging circuit";
  const loadId = circuitId.replace("circuit-", "");
  const load = system.loads.find((item) => item.id === loadId);
  return load ? load.name : "Circuit";
}

function getCircuitLoad(circuitId, system) {
  const loadId = circuitId.replace("circuit-", "");
  return system.loads.find((item) => item.id === loadId);
}

function render() {
  els.bankName.value = plan.bankName;
  els.includeCharger.checked = plan.includeCharger;
  els.switchCount.value = plan.switchCount;
  els.diagramTitle.textContent = `${plan.bankName} DC System`;
  renderVoltageOptions();
  renderViewToggle();
  renderZoomControls();
  renderSwitchLabels();
  renderLoadGrid();
  const system = buildSystem();
  renderDiagram(system);
  renderSelection(system);
  renderValidation(system);
  renderShoppingList(system);
}

function renderViewToggle() {
  const options = [
    ["technical", "Technical Wire Diagram"],
    ["components", "Component View"],
  ];
  els.viewToggle.innerHTML = "";
  options.forEach(([mode, label]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.className = plan.viewMode === mode ? "active" : "";
    button.addEventListener("click", () => updatePlan({ viewMode: mode }));
    els.viewToggle.append(button);
  });
}

function renderZoomControls() {
  els.zoomLevel.textContent = `${Math.round(plan.zoom * 100)}%`;
}

function updateZoom(nextZoom) {
  updatePlan({ zoom: Math.max(1, Math.min(2.8, nextZoom)) });
}

function renderVoltageOptions() {
  els.voltageOptions.innerHTML = "";
  [12, 24, 36].forEach((voltage) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${voltage}V`;
    button.className = voltage === plan.voltage ? "active" : "";
    button.addEventListener("click", () => updatePlan({ voltage }));
    els.voltageOptions.append(button);
  });
}

function renderSwitchLabels() {
  els.switchLabels.innerHTML = "";
  plan.switchLabels.forEach((label, index) => {
    const row = document.createElement("label");
    row.className = "switch-label-row";
    row.innerHTML = `<span>SW ${index + 1}</span>`;
    const input = document.createElement("input");
    input.className = "switch-name";
    input.value = label;
    input.maxLength = 18;
    input.addEventListener("input", (event) => {
      const switchLabels = [...plan.switchLabels];
      switchLabels[index] = event.target.value;
      plan = normalizePlan({ ...plan, switchLabels });
      setDirty();
      const system = buildSystem();
      renderDiagram(system);
      renderSelection(system);
      renderValidation(system);
      renderShoppingList(system);
    });
    row.append(input);
    els.switchLabels.append(row);
  });
}

function renderLoadGrid() {
  els.loadGrid.innerHTML = "";
  loadTemplates.forEach((load) => {
    const active = plan.selectedLoads.includes(load.id);
    const card = document.createElement("label");
    card.className = `load-card${active ? " active" : ""}`;
    card.innerHTML = `
      <input type="checkbox" ${active ? "checked" : ""} />
      <span>
        <strong>${load.name}</strong>
        <small>${load.category} | ${load.control}</small>
      </span>
      <span class="amp-pill">${load.amps}A</span>
    `;
    card.querySelector("input").addEventListener("change", (event) => {
      const selectedLoads = event.target.checked
        ? [...plan.selectedLoads, load.id]
        : plan.selectedLoads.filter((id) => id !== load.id);
      updatePlan({ selectedLoads });
    });
    els.loadGrid.append(card);
  });
}

function renderDiagram(system) {
  els.diagramCanvas.classList.toggle("component-mode", plan.viewMode === "components");

  if (plan.viewMode === "components") {
    renderComponentDiagram(system);
    return;
  }

  const maxX = Math.max(...system.nodes.map((item) => item.x + item.width)) + 60;
  setDiagramViewBox(Math.max(maxX, 1240), 650);
  els.diagramSvg.innerHTML = "";

  const defs = svg("defs");
  defs.innerHTML = `
    <marker id="arrow-positive" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L0,6 L8,3 z" fill="#c43b2f"></path>
    </marker>
    <marker id="arrow-negative" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L0,6 L8,3 z" fill="#1d252b"></path>
    </marker>
    <marker id="arrow-control" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L0,6 L8,3 z" fill="#3565a6"></path>
    </marker>
  `;
  els.diagramSvg.append(defs);

  const nodeMap = Object.fromEntries(system.nodes.map((item) => [item.id, item]));
  const wireLayer = svg("g", { class: "wire-layer" });
  system.wires.forEach((item) => {
    const from = nodeMap[item.from];
    const to = nodeMap[item.to];
    if (!from || !to) return;
    const pathData = buildPath(from, to, item.kind);
    const visible = svg("path", {
      class: `wire ${item.kind}`,
      d: pathData,
      "data-circuit": item.circuitId,
      "data-part-from": item.from,
      "data-part-to": item.to,
      "marker-end": `url(#arrow-${item.kind})`,
    });
    const hit = svg("path", {
      class: "wire-hit",
      d: pathData,
      "data-circuit": item.circuitId,
    });
    attachWireEvents(hit, item.circuitId, system);
    wireLayer.append(visible, hit);
    addWireLabel(wireLayer, from, to, item, system);
  });
  els.diagramSvg.append(wireLayer);

  const nodeLayer = svg("g", { class: "node-layer" });
  system.nodes.forEach((item) => {
    const group = svg("g", {
      class: "diagram-node",
      transform: `translate(${item.x} ${item.y})`,
      "data-node": item.id,
    });
    group.classList.add("technical-node");
    const title = svg("title");
    title.textContent = `${item.title} - ${item.meta}`;
    group.append(title);
    group.append(svg("rect", { class: "node-box", width: item.width, height: item.height, rx: 7 }));
    group.append(svgText(item.type, 14, 20, "node-kicker"));
    group.append(svgText(item.title, 14, 39, "node-title"));
    group.append(svgText(item.switchLabel || item.meta, 14, 55, "node-meta"));
    attachNodeEvents(group, item.id, system);
    nodeLayer.append(group);
  });
  els.diagramSvg.append(nodeLayer);

  applyHighlight(system);
}

function renderComponentDiagram(system) {
  const componentNodes = layoutComponentNodes(system);
  const maxX = Math.max(...componentNodes.map((item) => item.x + item.width)) + 70;
  setDiagramViewBox(Math.max(maxX, 1280), 690);
  els.diagramSvg.innerHTML = "";

  const defs = svg("defs");
  defs.innerHTML = `
    <marker id="arrow-positive" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L0,6 L8,3 z" fill="#c43b2f"></path>
    </marker>
    <marker id="arrow-negative" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L0,6 L8,3 z" fill="#1d252b"></path>
    </marker>
    <marker id="arrow-control" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto" markerUnits="strokeWidth">
      <path d="M0,0 L0,6 L8,3 z" fill="#3565a6"></path>
    </marker>
  `;
  els.diagramSvg.append(defs);

  const nodeMap = Object.fromEntries(componentNodes.map((item) => [item.id, item]));
  const wireLayer = svg("g", { class: "wire-layer" });
  system.wires.forEach((item) => {
    const from = nodeMap[item.from];
    const to = nodeMap[item.to];
    if (!from || !to) return;
    const pathData = buildPath(from, to, item.kind);
    const visible = svg("path", {
      class: `wire ${item.kind}`,
      d: pathData,
      "data-circuit": item.circuitId,
      "data-part-from": item.from,
      "data-part-to": item.to,
      "marker-end": `url(#arrow-${item.kind})`,
    });
    const hit = svg("path", {
      class: "wire-hit",
      d: pathData,
      "data-circuit": item.circuitId,
    });
    attachWireEvents(hit, item.circuitId, system);
    wireLayer.append(visible, hit);
    addWireLabel(wireLayer, from, to, item, system);
  });
  els.diagramSvg.append(wireLayer);

  const nodeLayer = svg("g", { class: "node-layer" });
  componentNodes.forEach((item) => {
    const group = svg("g", {
      class: "diagram-node component-node",
      transform: `translate(${item.x} ${item.y})`,
      "data-node": item.id,
    });
    const title = svg("title");
    title.textContent = `${item.title} - ${item.meta}`;
    group.append(title);
    drawComponentNode(group, item);
    attachNodeEvents(group, item.id, system);
    nodeLayer.append(group);
  });
  els.diagramSvg.append(nodeLayer);

  applyHighlight(system);
}

function setDiagramViewBox(width, height) {
  const visibleWidth = width / plan.zoom;
  const visibleHeight = height / plan.zoom;
  const x = (width - visibleWidth) * 0.52;
  const y = (height - visibleHeight) * 0.46;
  els.diagramSvg.setAttribute("viewBox", `${x} ${y} ${visibleWidth} ${visibleHeight}`);
  els.diagramSvg.dataset.zoomDetail = plan.zoom >= 1.45 ? "fine" : "simple";
}

function addWireLabel(layer, from, to, item, system) {
  const start = anchor(from, to);
  const end = anchor(to, from);
  const x = start.x + (end.x - start.x) * 0.5;
  const y = start.y + (end.y - start.y) * 0.5 - 9;
  const label = item.kind === "negative" ? "- return" : item.kind === "positive" ? "+ feed" : circuitLabel(item.circuitId, system);
  const text = svg("text", { x, y, class: "wire-label fine-detail", "text-anchor": "middle" });
  text.textContent = compactLabel(label, 24);
  layer.append(text);
}

function layoutComponentNodes(system) {
  const byId = Object.fromEntries(system.nodes.map((item) => [item.id, { ...item }]));
  const placements = {
    battery: [45, 224, 210, 145],
    charger: [70, 70, 160, 96],
    disconnect: [280, 248, 134, 106],
    "main-breaker": [470, 248, 134, 106],
    "positive-bus": [665, 210, 150, 72],
    "negative-bus": [665, 455, 150, 72],
    "fuse-panel": [885, 170, 170, 170],
    "switch-panel": [885, 390, 170, 150],
  };

  Object.entries(placements).forEach(([id, [x, y, width, height]]) => {
    if (!byId[id]) return;
    byId[id] = { ...byId[id], x, y, width, height };
  });

  const loadNodes = system.nodes.filter((item) => item.id.startsWith("load-"));
  loadNodes.forEach((item, index) => {
    const row = index % 4;
    const column = Math.floor(index / 4);
    byId[item.id] = {
      ...byId[item.id],
      x: 1135 + column * 205,
      y: 65 + row * 145,
      width: 160,
      height: 108,
    };
  });

  return Object.values(byId);
}

function drawComponentNode(group, item) {
  if (item.id === "battery") return drawBattery(group, item);
  if (item.id === "disconnect") return drawDisconnect(group, item);
  if (item.id === "main-breaker") return drawBreaker(group, item);
  if (item.id === "positive-bus" || item.id === "negative-bus") return drawBusBar(group, item);
  if (item.id === "fuse-panel") return drawFusePanel(group, item);
  if (item.id === "switch-panel") return drawSwitchPanel(group, item);
  if (item.id === "charger") return drawCharger(group, item);
  group.classList.add("physical-load");
  return drawLoad(group, item);
}

function componentLabel(group, item, yOffset = 18) {
  group.append(svgText(item.title, 12, yOffset, "component-text"));
  group.append(svgText(item.switchLabel || item.meta, 12, yOffset + 18, "component-meta"));
}

function drawBattery(group, item) {
  group.append(svg("rect", { class: "component-shell", width: item.width, height: item.height, rx: 8 }));
  group.append(svg("rect", { class: "component-metal", x: 16, y: 72, width: 178, height: 54, rx: 6 }));

  [0, 1, 2].forEach((index) => {
    const x = 26 + index * 54;
    group.append(svg("rect", { class: "battery-case", x, y: 58, width: 46, height: 62, rx: 6 }));
    group.append(svg("rect", { class: "battery-top", x: x + 5, y: 50, width: 36, height: 13, rx: 3 }));
    group.append(svg("line", { class: "component-metal", x1: x + 23, y1: 70, x2: x + 23, y2: 110 }));
  });

  group.append(svg("path", { class: "component-link-positive", d: "M50 52 H80 V62 H96" }));
  group.append(svg("path", { class: "component-link-negative", d: "M160 52 H130 V62 H116" }));
  group.append(svg("circle", { class: "component-red", cx: 39, cy: 52, r: 12 }));
  group.append(svg("circle", { class: "component-black", cx: 171, cy: 52, r: 12 }));
  group.append(svgText("+", 35, 57, "polarity-label"));
  group.append(svgText("-", 168, 57, "polarity-label"));
  group.append(svgText("POS", 28, 137, "terminal-label fine-detail"));
  group.append(svgText("NEG", 160, 137, "terminal-label fine-detail"));
  componentLabel(group, item, 18);
}

function drawDisconnect(group, item) {
  group.append(svg("rect", { class: "component-shell", width: item.width, height: item.height, rx: 8 }));
  group.append(svg("circle", { class: "component-face", cx: 67, cy: 58, r: 30 }));
  group.append(svg("rect", { class: "component-dark", x: 62, y: 28, width: 10, height: 58, rx: 5, transform: "rotate(35 67 58)" }));
  componentLabel(group, item, 18);
}

function drawBreaker(group, item) {
  group.append(svg("rect", { class: "component-shell", width: item.width, height: item.height, rx: 8 }));
  group.append(svg("rect", { class: "component-face", x: 20, y: 39, width: 94, height: 42, rx: 6 }));
  group.append(svg("rect", { class: "component-red", x: 27, y: 49, width: 36, height: 22, rx: 4 }));
  group.append(svg("rect", { class: "component-dark", x: 70, y: 49, width: 36, height: 22, rx: 4 }));
  componentLabel(group, item, 18);
}

function drawBusBar(group, item) {
  const isPositive = item.id === "positive-bus";
  group.append(svg("rect", { class: "component-shell", width: item.width, height: item.height, rx: 8 }));
  group.append(svg("rect", { class: isPositive ? "component-red" : "component-black", x: 15, y: 34, width: 120, height: 12, rx: 6 }));
  [30, 58, 86, 114].forEach((x) => group.append(svg("circle", { class: "terminal", cx: x, cy: 40, r: 7 })));
  group.append(svgText(isPositive ? "+ distribution" : "- return", 35, 63, "wire-label fine-detail"));
  componentLabel(group, item, 18);
}

function drawFusePanel(group, item) {
  group.append(svg("rect", { class: "component-shell", width: item.width, height: item.height, rx: 8 }));
  componentLabel(group, item, 19);
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 2; col += 1) {
      group.append(svg("rect", { class: "fuse", x: 25 + col * 65, y: 55 + row * 32, width: 48, height: 19, rx: 4 }));
      group.append(svg("line", { class: "component-metal", x1: 31 + col * 65, y1: 64 + row * 32, x2: 67 + col * 65, y2: 64 + row * 32 }));
    }
  }
}

function drawSwitchPanel(group, item) {
  group.append(svg("rect", { class: "component-shell", width: item.width, height: item.height, rx: 8 }));
  componentLabel(group, item, 19);
  const slots = Math.min(plan.switchCount, 8);
  for (let index = 0; index < slots; index += 1) {
    const col = index % 4;
    const row = Math.floor(index / 4);
    const x = 18 + col * 36;
    const y = 58 + row * 38;
    group.append(svg("rect", { class: "switch-slot", x, y, width: 24, height: 30, rx: 5 }));
    group.append(svg("rect", { class: "switch-toggle", x: x + 7, y: y + 6, width: 10, height: 18, rx: 4 }));
  }
}

function drawCharger(group, item) {
  group.append(svg("rect", { class: "component-shell", width: item.width, height: item.height, rx: 8 }));
  group.append(svg("path", { class: "component-blue", d: "M78 34 L58 65 H76 L66 88 L99 54 H80 Z" }));
  componentLabel(group, item, 18);
}

function drawLoad(group, item) {
  group.append(svg("rect", { class: "component-shell", width: item.width, height: item.height, rx: 8 }));
  const loadType = loadTypeForNode(item);
  componentLabel(group, item, 18);
  if (loadType === "pump") {
    group.append(svg("circle", { class: "component-face", cx: 79, cy: 68, r: 24 }));
    group.append(svg("path", { class: "component-blue", d: "M69 68 C76 54 86 54 93 68 C87 82 75 82 69 68 Z" }));
  } else if (loadType === "light") {
    group.append(svg("circle", { class: "component-yellow", cx: 80, cy: 66, r: 18 }));
    group.append(svg("path", { class: "component-face", d: "M54 86 H106 L94 98 H66 Z" }));
  } else if (loadType === "electronics") {
    group.append(svg("rect", { class: "component-face", x: 47, y: 52, width: 66, height: 38, rx: 5 }));
    group.append(svg("rect", { class: "component-blue", x: 54, y: 59, width: 52, height: 20, rx: 3 }));
  } else {
    group.append(svg("circle", { class: "component-face", cx: 80, cy: 70, r: 25 }));
    group.append(svg("circle", { class: "component-dark", cx: 80, cy: 70, r: 10 }));
  }
}

function loadTypeForNode(item) {
  const title = item.title.toLowerCase();
  if (title.includes("pump") || title.includes("bilge")) return "pump";
  if (title.includes("light")) return "light";
  if (title.includes("radio") || title.includes("plotter") || title.includes("stereo") || title.includes("usb")) return "electronics";
  return "general";
}

function svg(tag, attrs = {}) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attrs).forEach(([key, value]) => el.setAttribute(key, value));
  return el;
}

function svgText(value, x, y, className) {
  const text = svg("text", { x, y, class: className });
  text.textContent = compactLabel(value, className === "node-title" ? 18 : 22);
  return text;
}

function compactLabel(value, maxLength) {
  const label = String(value);
  return label.length > maxLength ? `${label.slice(0, maxLength - 3)}...` : label;
}

function buildPath(from, to, kind) {
  const start = anchor(from, to);
  const end = anchor(to, from);
  if (Math.abs(start.y - end.y) < 12) {
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
  }
  const midX = start.x + (end.x - start.x) * 0.5;
  const bend = kind === "negative" ? 20 : -20;
  return `M ${start.x} ${start.y} C ${midX} ${start.y + bend}, ${midX} ${end.y + bend}, ${end.x} ${end.y}`;
}

function anchor(source, target) {
  const sourceCenter = { x: source.x + source.width / 2, y: source.y + source.height / 2 };
  const targetCenter = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
  const dx = targetCenter.x - sourceCenter.x;
  const dy = targetCenter.y - sourceCenter.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return {
      x: dx >= 0 ? source.x + source.width : source.x,
      y: sourceCenter.y,
    };
  }
  return {
    x: sourceCenter.x,
    y: dy >= 0 ? source.y + source.height : source.y,
  };
}

function attachWireEvents(element, circuitId, system) {
  element.addEventListener("mouseenter", (event) => {
    hoverTarget = { type: "circuit", id: circuitId };
    showCircuitPopover(event, circuitId, system);
    applyHighlight(system);
  });
  element.addEventListener("mousemove", (event) => positionPopover(event));
  element.addEventListener("mouseleave", () => {
    hoverTarget = null;
    hidePopover();
    applyHighlight(system);
  });
  element.addEventListener("click", () => {
    lockedTarget = { type: "circuit", id: circuitId };
    renderSelection(system);
    applyHighlight(system);
  });
}

function attachNodeEvents(element, nodeId, system) {
  element.addEventListener("mouseenter", (event) => {
    hoverTarget = { type: "node", id: nodeId };
    showNodePopover(event, nodeId, system);
    applyHighlight(system);
  });
  element.addEventListener("mousemove", (event) => positionPopover(event));
  element.addEventListener("mouseleave", () => {
    hoverTarget = null;
    hidePopover();
    applyHighlight(system);
  });
  element.addEventListener("click", () => {
    lockedTarget = { type: "node", id: nodeId };
    renderSelection(system);
    applyHighlight(system);
  });
}

function showCircuitPopover(event, circuitId, system) {
  const load = getCircuitLoad(circuitId, system);
  const title = circuitLabel(circuitId, system);
  const copy = load
    ? `${load.amps}A estimate | ${recommendedFuse(load.amps)}A fuse | ${recommendedWire(load.amps)} minimum`
    : `${system.totalAmps}A connected load estimate`;
  els.popover.innerHTML = `<h3>${escapeHtml(title)}</h3><p>${escapeHtml(copy)}</p>`;
  els.popover.hidden = false;
  positionPopover(event);
}

function showNodePopover(event, nodeId, system) {
  const nodeInfo = system.nodes.find((item) => item.id === nodeId);
  const circuits = circuitsForNode(nodeId, system);
  els.popover.innerHTML = `<h3>${escapeHtml(nodeInfo.title)}</h3><p>${escapeHtml(nodeInfo.meta)}. ${circuits.length} connected circuit${circuits.length === 1 ? "" : "s"}.</p>`;
  els.popover.hidden = false;
  positionPopover(event);
}

function positionPopover(event) {
  void event;
}

function hidePopover() {
  els.popover.hidden = true;
}

function activeTarget() {
  return lockedTarget || hoverTarget;
}

function applyHighlight(system) {
  const target = activeTarget();
  const activeCircuits = new Set();
  const activeNodes = new Set();

  if (target?.type === "circuit") {
    activeCircuits.add(target.id);
  }

  if (target?.type === "node") {
    activeNodes.add(target.id);
    circuitsForNode(target.id, system).forEach((id) => activeCircuits.add(id));
  }

  system.wires.forEach((item) => {
    if (activeCircuits.has(item.circuitId)) {
      activeNodes.add(item.from);
      activeNodes.add(item.to);
    }
  });

  els.diagramSvg.classList.toggle("diagram-muted", Boolean(target));
  els.diagramSvg.querySelectorAll(".wire").forEach((wireEl) => {
    wireEl.classList.toggle("active-wire", activeCircuits.has(wireEl.dataset.circuit));
  });
  els.diagramSvg.querySelectorAll(".diagram-node").forEach((nodeEl) => {
    nodeEl.classList.toggle("active-node", activeNodes.has(nodeEl.dataset.node));
  });
}

function circuitsForNode(nodeId, system) {
  return [
    ...new Set(
      system.wires
        .filter((item) => item.from === nodeId || item.to === nodeId)
        .map((item) => item.circuitId),
    ),
  ];
}

function renderSelection(system) {
  const target = lockedTarget;
  if (!target) {
    els.selectionDetail.innerHTML = `<p class="selection-empty">Hover a wire or component to trace it. Click to pin details here.</p>`;
    return;
  }

  if (target.type === "node") {
    const nodeInfo = system.nodes.find((item) => item.id === target.id);
    const circuits = circuitsForNode(target.id, system);
    els.selectionDetail.innerHTML = `
      <h3 class="detail-title">${escapeHtml(nodeInfo.title)}</h3>
      <p class="detail-copy">${escapeHtml(nodeInfo.type)} | ${escapeHtml(nodeInfo.meta)}</p>
      <div class="detail-grid">
        <div class="metric-row"><span>Connected circuits</span><strong>${circuits.length}</strong></div>
        <div class="metric-row"><span>Feeds</span><strong>${escapeHtml(circuits.map((id) => circuitLabel(id, system)).slice(0, 2).join(", ") || "None")}</strong></div>
      </div>
    `;
    return;
  }

  const load = getCircuitLoad(target.id, system);
  const title = circuitLabel(target.id, system);
  const rows = load
    ? [
        ["Load estimate", `${load.amps}A`],
        ["Fuse recommendation", `${recommendedFuse(load.amps)}A`],
        ["Wire recommendation", recommendedWire(load.amps)],
        ["Control", load.control],
      ]
    : [
        ["Connected loads", `${system.loads.length}`],
        ["Load estimate", `${system.totalAmps}A`],
        ["Main protection", `${recommendedFuse(Math.max(system.totalAmps, 10))}A`],
      ];

  els.selectionDetail.innerHTML = `
    <h3 class="detail-title">${escapeHtml(title)}</h3>
    <p class="detail-copy">Generated circuit path with source, protection, distribution, load, and return.</p>
    <div class="detail-grid">
      ${rows.map(([label, value]) => `<div class="metric-row"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`).join("")}
    </div>
  `;
}

function renderValidation(system) {
  const messages = [
    { level: "ok", text: `${plan.bankName} is connected through a main disconnect and main breaker.` },
    {
      level: system.loads.length ? "ok" : "danger",
      text: system.loads.length ? `${system.loads.length} load circuits are connected.` : "Add at least one load circuit.",
    },
    {
      level: system.switchedLoads.length <= plan.switchCount ? "ok" : "danger",
      text:
        system.switchedLoads.length <= plan.switchCount
          ? `${system.switchedLoads.length} switched loads fit the ${plan.switchCount}-position panel.`
          : `${system.switchedLoads.length} switched loads need more than ${plan.switchCount} switch positions.`,
    },
    {
      level: "warn",
      text: "Wire and fuse values are planning estimates until run length and final equipment specs are entered.",
    },
  ];

  els.validationList.innerHTML = messages
    .map(
      (item) => `
        <li class="status-${item.level}">
          <span class="status-dot"></span>
          <span>${escapeHtml(item.text)}</span>
        </li>
      `,
    )
    .join("");
}

function renderShoppingList(system) {
  const items = [
    ["1", `${plan.voltage}V ${plan.bankName}`],
    ["1", "Marine-rated main battery disconnect"],
    ["1", `${recommendedFuse(Math.max(system.totalAmps, 10))}A main fuse or breaker`],
    ["1", "Positive bus bar"],
    ["1", "Negative bus bar"],
    ["1", `${Math.max(system.loads.length, 1)}-circuit marine fuse panel`],
    ["1", `${plan.switchCount}-position switch panel`],
  ];

  if (plan.includeCharger) items.push(["1", `${plan.voltage}V marine charging source`]);

  system.loads.forEach((load) => {
    items.push(["1", `${load.name} circuit: ${recommendedFuse(load.amps)}A fuse, ${recommendedWire(load.amps)} wire min.`]);
  });

  els.shoppingList.innerHTML = items
    .map(([qty, text]) => `<li><span>${escapeHtml(text)}</span><strong>${escapeHtml(qty)}</strong></li>`)
    .join("");
}

els.bankName.addEventListener("input", (event) => updatePlan({ bankName: event.target.value || "House Battery" }));
els.includeCharger.addEventListener("change", (event) => updatePlan({ includeCharger: event.target.checked }));
els.switchCount.addEventListener("input", (event) => updatePlan({ switchCount: event.target.value }));
document.querySelectorAll("[data-adjust-switch]").forEach((button) => {
  button.addEventListener("click", () => {
    updatePlan({ switchCount: plan.switchCount + Number(button.dataset.adjustSwitch) });
  });
});

els.zoomOut.addEventListener("click", () => updateZoom(plan.zoom - 0.2));
els.zoomIn.addEventListener("click", () => updateZoom(plan.zoom + 0.2));
els.zoomReset.addEventListener("click", () => updateZoom(1));
els.diagramCanvas.addEventListener(
  "wheel",
  (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    updateZoom(plan.zoom + (event.deltaY > 0 ? -0.15 : 0.15));
  },
  { passive: false },
);

els.savePlan.addEventListener("click", () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plan));
    setDirty(false);
  } catch {
    els.saveStatus.textContent = "Save unavailable";
  }
});

els.resetPlan.addEventListener("click", () => {
  plan = clone(defaultPlan);
  lockedTarget = null;
  localStorage.removeItem(STORAGE_KEY);
  setDirty();
  render();
});

els.printPlan.addEventListener("click", () => window.print());

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    lockedTarget = null;
    const system = buildSystem();
    renderSelection(system);
    applyHighlight(system);
  }
});

render();
