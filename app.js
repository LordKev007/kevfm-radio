import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { STEPS, WIRES, WIRE_GROUPS, PALETTE, FILAMENTS } from "./steps.js?v=20261212b";

window.__appStarted = true;   // tells the load watchdog in index.html we got this far
const $ = (s) => document.querySelector(s);
const STORE = "kevfm-build-v1";
const NEW_GLOW = new THREE.Color("#ff7a1a");

/* ---------------- radios (profiles) ---------------- */
const colourHex = (c) => (c && c.startsWith("#") ? c : (PALETTE.find((p) => p[0] === c) || FILAMENTS.find((p) => p[0] === c) || [0, "#999"])[1]);
const colourName = (c) => (c && c.startsWith("#") ? "custom" : c);

function newRadio(name) {
  const wires = {};
  for (const [id, w] of Object.entries(WIRES)) wires[id] = w.def;
  return { id: Math.random().toString(36).slice(2, 9), name, body: "blue", accent: "blue", wires, done: [], step: 0, updated: 0, so: 2 };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.radios && s.radios.length) return s;
  } catch (e) { /* first visit or storage blocked */ }
  return { radios: [newRadio("Radio 1")], current: 0 };
}
let db = load();
// a radio's "updated" time moves only when its name, colours or ticks change (not just by looking at steps)
const sigOf = (r) => JSON.stringify([r.name, r.body, r.accent, r.wires, [...r.done].sort((a, b) => a - b)].concat(r.base ? [r.base] : []));
// Claude ai - added 11-Dec-2026: the case top and bottom can be different colours; "body" is the top, "base" the bottom (unset = same as the top)
const baseOf = (r) => r.base || r.body;
// Claude ai - added 12-Dec-2026: step order 2 moved the speaker after the encoder (old 11-14 -> new 14,11,12,13); keep old ticks on the same steps
const REORDER2 = { 11: 14, 12: 11, 13: 12, 14: 13 };
function fixOrder(r) {
  if (r.so >= 2) return;
  r.done = (r.done || []).map((i) => (i in REORDER2 ? REORDER2[i] : i));
  if (REORDER2[r.step] !== undefined) r.step = REORDER2[r.step];
  r.so = 2;
}
db.radios.forEach(fixOrder);
db.deleted = db.deleted || {};
for (const r of db.radios) if (r._sig === undefined) r._sig = sigOf(r);
const save = () => {
  let changed = false;
  for (const r of db.radios) { const g = sigOf(r); if (g !== r._sig) { r._sig = g; r.updated = Date.now(); changed = true; } }
  try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) { /* private mode */ }
  if (changed) Sync.soon();
};
const radio = () => db.radios[db.current];

// share link: #radio=<base64 json>
function shareCode(r) {
  const j = JSON.stringify({ n: r.name, b: r.body, bb: r.base, a: r.accent, w: r.wires });
  return btoa(unescape(encodeURIComponent(j))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function importFromHash() {
  const m = location.hash.match(/radio=([A-Za-z0-9_-]+)/);
  if (!m) return;
  try {
    const j = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))));
    const r = newRadio(j.n || "Shared radio");
    Object.assign(r, { body: j.b || r.body, accent: j.a || r.accent }); if (j.bb) r.base = j.bb;
    Object.assign(r.wires, j.w || {});
    const same = db.radios.findIndex((x) => x.name === r.name && JSON.stringify(x.wires) === JSON.stringify(r.wires));
    if (same >= 0) db.current = same;
    else { db.radios.push(r); db.current = db.radios.length - 1; toast(`Added “${r.name}” from the link`); }
    save();
  } catch (e) { toast("That radio link didn't work"); }
  history.replaceState(null, "", location.pathname + location.search);
}

/* ---------------- sync between devices (Cloudflare Worker + KV) ---------------- */
const SYNC_URL = location.hostname === "localhost" ? "http://localhost:8787" : "https://kevfm-build-sync.battlesim.workers.dev";
const SYNC_KEY = "kevfm-sync-v1";
const Sync = {
  code: null, last: 0, busy: false, err: "", timer: null,
  init() { try { this.code = localStorage.getItem(SYNC_KEY); } catch (e) {} },
  setCode(c) { this.code = c; try { c ? localStorage.setItem(SYNC_KEY, c) : localStorage.removeItem(SYNC_KEY); } catch (e) {} },
  newCode() {
    const a = "abcdefghjkmnpqrstuvwxyz23456789", rnd = crypto.getRandomValues(new Uint8Array(12));
    const ch = [...rnd].map((b) => a[b % a.length]).join("");
    return `radio-${ch.slice(0, 4)}-${ch.slice(4, 8)}-${ch.slice(8)}`;
  },
  clean: (c) => c.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
  soon() { if (!this.code) return; clearTimeout(this.timer); this.timer = setTimeout(() => this.now(), 1500); },
  async now(first) {
    if (!this.code || this.busy) return;
    this.busy = true; this.err = "";
    try {
      const res = await fetch(`${SYNC_URL}/sync/${this.code}`, { cache: "no-store" });
      if (!res.ok) throw new Error("server " + res.status);
      const remote = await res.json();
      const changedHere = merge(remote, first);
      const mine = { radios: db.radios.map(({ _sig, ...r }) => r), deleted: db.deleted };
      const theirs = { radios: remote.radios || [], deleted: remote.deleted || {} };
      if (JSON.stringify(mine) !== JSON.stringify(theirs)) {
        const put = await fetch(`${SYNC_URL}/sync/${this.code}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(mine) });
        if (!put.ok) throw new Error("server " + put.status);
      }
      this.last = Date.now();
      if (changedHere && Object.keys(nodes).length) { applyColours(); showStep(first ? radio().step || 0 : idx, true); }
    } catch (e) { this.err = "Couldn't reach the sync server"; console.warn(e); }
    this.busy = false;
    if (!$("#sheet-radios").hidden) renderRadios();
  },
};
// newest copy of each radio wins; deletions win over anything older; untouched starter radios give way to synced ones
function merge(remote, first) {
  const before = JSON.stringify(db.radios.map((r) => r._sig));
  const curId = radio() && radio().id;
  const del = { ...(remote.deleted || {}) };
  for (const [k, v] of Object.entries(db.deleted)) del[k] = Math.max(v, del[k] || 0);
  const byId = new Map();
  let local = db.radios;
  if ((remote.radios || []).length) local = local.filter((r) => r.updated > 0);   // fresh device: drop the blank "Radio 1"
  for (const r of [...local, ...(remote.radios || [])]) {
    const have = byId.get(r.id);
    if (!have || (r.updated || 0) > (have.updated || 0)) byId.set(r.id, r);
  }
  let radios = [...byId.values()].filter((r) => !(del[r.id] >= (r.updated || 0)));
  radios.forEach(fixOrder);
  if (!radios.length) radios = [newRadio("Radio 1")];
  for (const r of radios) r._sig = sigOf(r);
  db.radios = radios; db.deleted = del;
  const ci = radios.findIndex((r) => r.id === curId);
  db.current = ci >= 0 ? ci : 0;
  try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) {}
  return first || JSON.stringify(radios.map((r) => r._sig)) !== before;
}
Sync.init();
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") Sync.now(); });
setInterval(() => { if (document.visibilityState === "visible") Sync.now(); }, 30000);

/* ---------------- three.js scene ---------------- */
const canvas = $("#three");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, 1, 1, 5000);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.8;
// soft studio reflections (Claude ai - added 11-Dec-2026)
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa7c0, 1.0));
const key = new THREE.DirectionalLight(0xffffff, 1.9); key.position.set(150, 260, 200); scene.add(key);
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.7); fill.position.set(-220, 80, -120); scene.add(fill);
const root = new THREE.Group(); scene.add(root);           // flips for upside-down steps

let meta = null;
const nodes = {};     // id -> { obj, mats, home, kind, colorKey }

function makeMaterial(n) {
  if (n.kind === "screw") return new THREE.MeshStandardMaterial({ color: n.color, metalness: 0.85, roughness: 0.32 });
  if (n.kind === "insert") return new THREE.MeshStandardMaterial({ color: n.color, metalness: 0.9, roughness: 0.28 });
  if (n.kind === "clear") return new THREE.MeshStandardMaterial({ color: "#eef5ff", roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false });
  if (n.kind === "wire") return new THREE.MeshStandardMaterial({ color: "#999", roughness: 0.6, toneMapped: false });
  return new THREE.MeshStandardMaterial({ color: n.color.startsWith("#") ? n.color : "#888", roughness: n.color === "body" || n.color === "accent" ? 0.62 : 0.5, metalness: 0.02 });
}

async function loadModel() {
  meta = await (await fetch("model/radio.json?v=20261212b")).json();
  const gltf = await new GLTFLoader().loadAsync("model/radio.glb?v=20261212b");
  root.add(gltf.scene);
  for (const n of meta.nodes) {
    const obj = gltf.scene.getObjectByName(n.id);
    if (!obj) { console.warn("missing node", n.id); continue; }
    const mat = makeMaterial(n);
    mat.envMapIntensity = n.kind === "screw" || n.kind === "insert" ? 1.0 : 0.55;
    mat.userData.baseOpacity = mat.opacity;
    const mats = [mat], subMats = {};
    // Claude ai - added 11-Dec-2026: detailed parts are a group of pieces ("esp32__can"), each with its own finish from radio.json "sub"
    const pieceMat = (suf) => {
      if (subMats[suf]) return subMats[suf];
      const f = n.sub[suf] || {};
      const m = new THREE.MeshStandardMaterial({ color: f.c === "node" || !f.c ? n.color : f.c, metalness: f.m ?? 0.05, roughness: f.r ?? 0.5,
        transparent: f.o != null, opacity: f.o ?? 1, depthWrite: f.o == null });
      m.envMapIntensity = (f.m ?? 0) > 0.5 ? 1.0 : 0.55;
      m.userData.baseOpacity = m.opacity; m.userData.baseTransparent = f.o != null;
      mats.push(m); return (subMats[suf] = m);
    };
    obj.traverse((o) => {
      if (o.isMesh) {
        if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
        // Claude ai - added 11-Dec-2026: smooth curved surfaces but keep sharp edges crisp (outlines keep the old fully-smoothed shape)
        if (n.kind !== "wire") { o.userData.hullGeo = o.geometry; o.geometry = toCreasedNormals(o.geometry, THREE.MathUtils.degToRad(40)); }
        const suf = n.sub && o.name.includes("__") ? o.name.split("__").pop() : null;
        o.material = suf ? pieceMat(suf) : mat;
        if (suf && !(n.sub[suf] || {}).ol) o.userData.noOutline = true;   // outline only the big pieces, not every pin
        o.renderOrder = n.kind === "clear" ? 2 : 0;
      }
    });
    nodes[n.id] = { id: n.id, obj, mat, mats: n.sub ? mats.slice(1) : mats, home: obj.position.clone(), kind: n.kind, colorKey: n.color, wire: n.wire, baseOpacity: mat.opacity };
  }
  addRims();
  applyColours();
}

function applyColours() {
  const r = radio();
  for (const n of Object.values(nodes)) {
    if (n.colorKey === "body") n.mat.color.set(colourHex(n.id === "case_base" ? baseOf(r) : r.body));
    else if (n.colorKey === "accent") n.mat.color.set(colourHex(r.accent));
    else if (n.kind === "wire") { const c = new THREE.Color(colourHex(r.wires[n.wire])); n.mat.color.copy(c).multiplyScalar(0.62); if (n.rim) { const hsl = {}; c.getHSL(hsl); n.rim.color.set(hsl.l < 0.3 ? 0xe8ecf2 : hsl.l > 0.75 ? 0x3a4252 : 0x10141c); } n.baseEm = c.multiplyScalar(0.42); n.mat.emissive.copy(n.baseEm); }
  }
  $("#radio-name").textContent = r.name;
  $("#radio-swatch").style.background = colourHex(r.body);
}

/* ---------------- new-part outline (inverted hull) ---------------- */
const outlineMat = new THREE.MeshBasicMaterial({ color: NEW_GLOW, side: THREE.BackSide, transparent: true, opacity: 0.9, depthWrite: false });
outlineMat.onBeforeCompile = (sh) => {
  sh.uniforms.grow = { value: 0.9 };
  outlineMat.userData.shader = sh;
  sh.vertexShader = "uniform float grow;\n" + sh.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position + normal * grow;");
};
const outlineXray = outlineMat.clone();
outlineXray.depthTest = false;
outlineXray.onBeforeCompile = (sh) => { sh.uniforms.grow = { value: 1.2 }; outlineXray.userData.shader = sh;
  sh.vertexShader = "uniform float grow;\n" + sh.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position + normal * grow;"); };
const XRAY = new Set(["grille", "cap_power", "cap_sleep", "knob", "amp_washers", "spk_washers", "led", "mx_sleep", "mx_power", "bumpons"]);
let outlines = [];
// thin contrasting rim on every wire: light on dark wires, dark on light ones (black over the ESP32, white over a white case)
function makeRim() {
  const m = new THREE.MeshBasicMaterial({ color: 0xe8ecf2, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position + normal * 0.3;"); };
  return m;
}
function addRims() {
  for (const n of Object.values(nodes)) {
    if (n.kind !== "wire") continue;
    n.rim = makeRim();
    const ms = []; n.obj.traverse((o) => { if (o.isMesh) ms.push(o); });
    for (const o of ms) { const r = new THREE.Mesh(o.geometry, n.rim); r.userData.rim = true; o.add(r); }
  }
}
function clearOutlines() { for (const o of outlines) o.parent && o.parent.remove(o); outlines = []; }
function addOutline(n) {
  const meshes = [];
  n.obj.traverse((o) => { if (o.isMesh && !o.userData.rim && !o.userData.noOutline && o.material !== outlineMat && o.material !== outlineXray) meshes.push(o); });
  const small = n.kind === "insert" || n.kind === "screw" || XRAY.has(n.id);
  for (const o of meshes) {
    const hull = o.userData.hullGeo || o.geometry;
    const m = new THREE.Mesh(hull, outlineMat);
    m.renderOrder = 3; o.add(m); outlines.push(m);
    if (small) { const x = new THREE.Mesh(hull, outlineXray); x.renderOrder = 4; o.add(x); outlines.push(x); }
  }
}

/* ---------------- step state ---------------- */
let idx = 0, newIds = [], anim = null, camAnim = null, spin = false;
const ease = (t) => 1 - Math.pow(1 - t, 3);

function worldBox(ids) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const id of ids) {
    const n = nodes[id];
    if (!n) continue;
    const save = n.obj.position.clone();
    n.obj.position.copy(n.home); n.obj.updateMatrixWorld(true);
    box.expandByObject(n.obj);
    n.obj.position.copy(save); n.obj.updateMatrixWorld(true);
  }
  return box;
}

function frame(step, instant) {
  const ids = step.focus || (step.new && step.new.length ? [...step.new] : step.show);
  const box = worldBox(ids);
  const all = worldBox(step.show);
  const center = box.getCenter(new THREE.Vector3());
  let radius = box.getSize(new THREE.Vector3()).length() / 2;
  radius = Math.max(radius, all.getSize(new THREE.Vector3()).length() / 2 * 0.55, 26);
  const dir = new THREE.Vector3(...step.view.dir).normalize();
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const aspectFix = Math.max(1, 1.15 / camera.aspect);
  const dist = (radius / Math.sin(fov / 2)) * 1.05 * aspectFix;
  const to = center.clone().addScaledVector(dir, dist);
  if (instant) { camera.position.copy(to); controls.target.copy(center); controls.update(); return; }
  camAnim = { t0: performance.now(), dur: 750, fromPos: camera.position.clone(), fromTgt: controls.target.clone(), toPos: to, toTgt: center };
}

function offsetFor(step, id) {
  const f = step.from;
  let v = [0, 25, 0];
  if (Array.isArray(f)) v = f; else if (f && f[id]) v = f[id];
  else if (nodes[id] && nodes[id].kind === "wire") v = [0, 0, 0];
  // display offset -> root-local (root may be flipped)
  return new THREE.Vector3(...v).applyQuaternion(root.quaternion.clone().invert());
}

function playIn(step) {
  newIds = (step.new || []).filter((id) => nodes[id]);
  clearOutlines();
  for (const id of newIds) if (nodes[id].kind !== "wire") addOutline(nodes[id]);
  anim = { t0: performance.now() + 450, dur: 1000, items: newIds.map((id) => ({ n: nodes[id], off: offsetFor(step, id) })) };
  for (const it of anim.items) {
    it.n.obj.position.copy(it.n.home).add(it.off);
    if (it.n.kind === "wire") { it.n.mat.transparent = true; it.n.mat.opacity = 0; }
  }
}

function showStep(i, instant) {
  closePicker();
  idx = Math.max(0, Math.min(STEPS.length - 1, i));
  const step = STEPS[idx];
  radio().step = idx; save();
  const show = new Set(step.show), ghost = new Set(step.ghost || []);
  root.rotation.set(step.flip ? Math.PI : 0, 0, 0);
  root.updateMatrixWorld(true);
  for (const [id, n] of Object.entries(nodes)) {
    n.stepVis = show.has(id) || (n.kind === "plug" && show.has("wire_" + n.wire));
    n.obj.position.copy(n.home);
    n.mat.emissive && (n.baseEm ? n.mat.emissive.copy(n.baseEm) : n.mat.emissive.set(0x000000));
    const g = ghost.has(id);
    for (const m of n.mats) {   // Claude ai - added 11-Dec-2026: every piece of a detailed part ghosts together
      const see = m.userData.baseTransparent || n.kind === "clear";
      m.transparent = g || see;
      m.opacity = g ? 0.16 : m.userData.baseOpacity;
      m.depthWrite = !(g || see);
      m.needsUpdate = true;
    }
  }
  spin = !!step.spin;
  controls.autoRotate = spin; controls.autoRotateSpeed = 1.2;
  applyHidden();
  frame(step, instant);
  playIn(step);
  renderPanel(step);
}

/* ---------------- hide parts (and the wires that reach them) ---------------- */
const HIDE_GROUPS = [
  { key: "top", label: "Top", ids: ["case_top", "case_ring", "grille", "ins_top_m3", "ins_enc_m2", "spk_washers", "scr_spk_m3x8", "scr_enc_m2x4"], ends: [] },
  { key: "speaker", label: "Speaker", ids: ["speaker"], ends: ["spk"] },
  { key: "encoder", label: "Encoder", ids: ["encoder", "knob"], ends: ["enc"] },
  { key: "buttons", label: "Buttons", ids: ["mx_sleep", "mx_power", "cap_sleep", "cap_power"], ends: ["sw"] },
  { key: "led", label: "LED", ids: ["led"], ends: ["led"] },
  { key: "esp32", label: "ESP32", ids: ["esp32", "scr_esp_m2x4", "scr_esp_m2x10"], ends: ["esp"] },
  { key: "amp", label: "Amp", ids: ["amp", "scr_amp_m2x6", "amp_washers"], ends: ["amp", "term"] },
];
const hidden = new Set();
function isHidden(n) {
  for (const g of HIDE_GROUPS) {
    if (!hidden.has(g.key)) continue;
    if (g.ids.includes(n.id)) return true;
    if ((n.kind === "wire" || n.kind === "plug") && WIRES[n.wire] && (g.ends.includes(WIRES[n.wire].a[0]) || g.ends.includes(WIRES[n.wire].b[0]))) return true;
  }
  return false;
}
function applyHidden() {
  for (const n of Object.values(nodes)) n.obj.visible = !!n.stepVis && !isHidden(n);
  const bar = $("#hidebar"), on = HIDE_GROUPS.filter((g) => g.ids.some((i) => nodes[i] && nodes[i].stepVis));
  bar.hidden = on.length < 2;
  bar.innerHTML = `<span class="hb-label">Show</span>` + on.map((g) => `<button class="hb ${hidden.has(g.key) ? "off" : ""}" data-hide="${g.key}">${g.label}</button>`).join("");
}
$("#hidebar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-hide]"); if (!b) return;
  const k = b.dataset.hide; hidden.has(k) ? hidden.delete(k) : hidden.add(k);
  closePicker(); applyHidden();
});

/* ---------------- panel ---------------- */
const ICONS = {
  insert3: `<rect x="15" y="10" width="18" height="28" rx="3" fill="#d4ad34" stroke="#8a6d12" stroke-width="2"/><path d="M15 16h18M15 22h18M15 28h18M15 34h18" stroke="#8a6d12" stroke-width="1.6"/><ellipse cx="24" cy="10" rx="9" ry="3" fill="#e9c75a" stroke="#8a6d12" stroke-width="2"/><ellipse cx="24" cy="10" rx="4" ry="1.4" fill="#5a470d"/><text x="24" y="47" font-size="9" text-anchor="middle" font-weight="900" fill="#18223a">M3</text>`,
  insert2: `<rect x="17" y="14" width="14" height="22" rx="3" fill="#d4ad34" stroke="#8a6d12" stroke-width="2"/><path d="M17 20h14M17 26h14M17 32h14" stroke="#8a6d12" stroke-width="1.6"/><ellipse cx="24" cy="14" rx="7" ry="2.5" fill="#e9c75a" stroke="#8a6d12" stroke-width="2"/><text x="24" y="47" font-size="9" text-anchor="middle" font-weight="900" fill="#18223a">M2</text>`,
  screw: `<rect x="14" y="4" width="20" height="9" rx="2" fill="#aab3bd" stroke="#4c5560" stroke-width="2"/><rect x="20" y="13" width="8" height="28" fill="#c3cad2" stroke="#4c5560" stroke-width="2"/><path d="M20 18l8 3M20 23l8 3M20 28l8 3M20 33l8 3" stroke="#4c5560" stroke-width="1.5"/>`,
  screw2: `<rect x="16" y="8" width="16" height="7" rx="2" fill="#aab3bd" stroke="#4c5560" stroke-width="2"/><rect x="21" y="15" width="6" height="14" fill="#c3cad2" stroke="#4c5560" stroke-width="2"/><path d="M21 19l6 2M21 23l6 2" stroke="#4c5560" stroke-width="1.4"/>`,
  screw2l: `<rect x="16" y="3" width="16" height="7" rx="2" fill="#aab3bd" stroke="#4c5560" stroke-width="2"/><rect x="21" y="10" width="6" height="33" fill="#c3cad2" stroke="#4c5560" stroke-width="2"/><path d="M21 15l6 2M21 20l6 2M21 25l6 2M21 30l6 2M21 35l6 2" stroke="#4c5560" stroke-width="1.4"/>`,
  washer: `<circle cx="24" cy="24" r="15" fill="var(--accentc,#2f63d6)" stroke="#18223a" stroke-width="2"/><circle cx="24" cy="24" r="6" fill="#f3f6fb" stroke="#18223a" stroke-width="2"/>`,
  board: `<rect x="6" y="12" width="36" height="24" rx="3" fill="#2b3a33" stroke="#111" stroke-width="2"/><rect x="18" y="18" width="12" height="12" rx="1.5" fill="#1a1a1a"/><path d="M9 12v-4M14 12v-4M19 12v-4M24 12v-4M29 12v-4M34 12v-4M39 12v-4" stroke="#c9a227" stroke-width="2.2"/>`,
  switch: `<rect x="10" y="18" width="28" height="20" rx="3" fill="#ddd" stroke="#555" stroke-width="2"/><rect x="18" y="8" width="12" height="11" rx="2" fill="#f2cf3c" stroke="#8b6f0f" stroke-width="2"/><path d="M17 38v6M30 38v6" stroke="#c9a227" stroke-width="2.2"/>`,
  cap: `<ellipse cx="24" cy="30" rx="18" ry="7" fill="var(--accentc,#2f63d6)" stroke="#18223a" stroke-width="2"/><rect x="6" y="20" width="36" height="10" fill="var(--accentc,#2f63d6)"/><ellipse cx="24" cy="20" rx="18" ry="7" fill="var(--accentc,#2f63d6)" stroke="#18223a" stroke-width="2"/><path d="M24 15v5" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><path d="M19.5 17.5a6 5 0 1 0 9 0" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`,
  knob: `<ellipse cx="24" cy="32" rx="17" ry="7" fill="var(--accentc,#2f63d6)" stroke="#18223a" stroke-width="2"/><rect x="7" y="16" width="34" height="16" fill="var(--accentc,#2f63d6)"/><ellipse cx="24" cy="16" rx="17" ry="7" fill="var(--accentc,#2f63d6)" stroke="#18223a" stroke-width="2"/>`,
  grille: `<circle cx="24" cy="24" r="19" fill="var(--accentc,#2f63d6)" stroke="#18223a" stroke-width="2"/><path d="M12 17h24M10 22h28M10 27h28M12 32h24" stroke="#f3f6fb" stroke-width="2.4"/>`,
  speaker: `<rect x="5" y="5" width="38" height="38" rx="8" fill="#4a4d55" stroke="#222" stroke-width="2"/><circle cx="24" cy="24" r="14" fill="#30333a" stroke="#777" stroke-width="2"/><circle cx="24" cy="24" r="5" fill="#666"/>`,
  led: `<path d="M17 26v-9a7 7 0 0 1 14 0v9z" fill="#f4f1d0" stroke="#999" stroke-width="2"/><rect x="15" y="25" width="18" height="4" fill="#e9e5c0" stroke="#999" stroke-width="2"/><path d="M20 29v15M28 29v10" stroke="#9aa3ad" stroke-width="2.2"/>`,
  resistor: `<path d="M4 24h9M35 24h9" stroke="#9aa3ad" stroke-width="2.4"/><rect x="13" y="17" width="22" height="14" rx="6" fill="#e3c99a" stroke="#8a6d3a" stroke-width="2"/><path d="M19 17v14M24 17v14" stroke="#d8342c" stroke-width="2.6"/><path d="M29 17v14" stroke="#7b4a2a" stroke-width="2.6"/>`,
  wire: `<path d="M8 40c8-20 24-8 32-30" fill="none" stroke="#2f6be0" stroke-width="4" stroke-linecap="round"/><rect x="34" y="4" width="9" height="12" rx="2" fill="#222"/><rect x="5" y="34" width="9" height="12" rx="2" fill="#222"/>`,
  bumpon: `<ellipse cx="24" cy="28" rx="15" ry="6" fill="#3b3b3b"/><ellipse cx="24" cy="24" rx="15" ry="6" fill="#555" stroke="#222" stroke-width="2"/>`,
  iron: `<path d="M8 40l18-18" stroke="#d8342c" stroke-width="7" stroke-linecap="round"/><path d="M26 22l12-12" stroke="#9aa3ad" stroke-width="3.5" stroke-linecap="round"/>`,
  solder: `<path d="M8 40l18-18" stroke="#2f6be0" stroke-width="7" stroke-linecap="round"/><path d="M26 22l12-12" stroke="#9aa3ad" stroke-width="3" stroke-linecap="round"/><circle cx="39" cy="9" r="2.5" fill="#f08a1c"/>`,
  hex: `<path d="M10 12h22l6 6v24" fill="none" stroke="#4c5560" stroke-width="5" stroke-linejoin="round"/>`,
  pliers: `<path d="M10 42l12-16M38 42l-12-16" stroke="#d8342c" stroke-width="6" stroke-linecap="round"/><path d="M22 26l2-20M26 26l-2-20" stroke="#4c5560" stroke-width="4" stroke-linecap="round"/>`,
  usb: `<rect x="17" y="6" width="14" height="14" rx="3" fill="#ddd" stroke="#555" stroke-width="2"/><rect x="21" y="10" width="6" height="3" rx="1" fill="#555"/><path d="M24 20v24" stroke="#333" stroke-width="5" stroke-linecap="round"/>`,
  tape: `<circle cx="24" cy="24" r="16" fill="#f0eccd" stroke="#a49e6e" stroke-width="2"/><circle cx="24" cy="24" r="8" fill="#f3f6fb" stroke="#a49e6e" stroke-width="2"/>`,
  screwdriver: `<path d="M8 40l14-14" stroke="#d8342c" stroke-width="8" stroke-linecap="round"/><path d="M22 26l18-18" stroke="#9aa3ad" stroke-width="3" stroke-linecap="round"/>`,
};
const icon = (k) => `<svg viewBox="0 0 48 48">${ICONS[k] || ICONS.board}</svg>`;

function endText(e) {
  const [k, p] = e;
  if (k === "esp") return `ESP32 ${p.replace("R_", "")}${p === "GND" ? " (left)" : p === "R_GND" ? " (right)" : ""}`;
  if (k === "amp") return `amp ${p}`;
  if (k === "term") return `amp terminal ${p}`;
  if (k === "spk") return `speaker ${p} tab`;
  if (k === "enc") return `encoder ${p}`;
  if (k === "sw") return `${p} switch`;
  if (k === "led") return p === "+" ? "220 Ω → LED long leg" : "LED short leg";
  return p;
}

function wireCards(ids) {
  const r = radio();
  return `<div class="wires">${ids.map((wid) => {
    const id = wid.replace("wire_", ""), w = WIRES[id], c = r.wires[id];
    const cut = meta ? (meta.wires.find((x) => x.id === id) || {}).cut : null;
    return `<div class="wire" data-pick="${id}"><button class="stripe" style="background:${colourHex(c)}" aria-label="change colour"><span>🎨</span></button>
      <div><div class="ends">${endText(w.a)}<span class="arrow">→</span>${endText(w.b)}</div>
      <div class="meta"><span class="cname">${colourName(c)}</span>${cut ? ` · cut ${cut} mm` : ""}</div></div></div>`;
  }).join("")}</div>`;
}

// ESP32 as you see it in the base: pins up, USB-C at the back (top of the drawing)
function espBoard(ids) {
  if (!meta) return "";
  const r = radio(), P = meta.pins.esp32;
  const used = {}, wid_ = {};
  for (const wid of ids) { const id = wid.replace("wire_", ""), w = WIRES[id]; if (w.a[0] === "esp") { used[w.a[1]] = colourHex(r.wires[id]); wid_[w.a[1]] = id; } }
  if (!Object.keys(used).length) return "";
  const [[x0, y0], [x1, y1]] = meta.pins.esp_outline;
  const Y = (y) => (y1 - y) + 4;   // back at top
  let s = `<svg class="board" viewBox="-35 -2 70 ${y1 - y0 + 14}" font-family="Nunito, sans-serif">`;
  s += `<rect x="${x0}" y="${Y(y1)}" width="${x1 - x0}" height="${y1 - y0}" rx="2" fill="#1f4fa0"/>`;   // Claude ai - added 11-Dec-2026: the ESP32 is blue
  s += `<rect x="-4.6" y="${Y(y1) - 1.6}" width="9.2" height="4" rx="1.4" fill="#b9c0c9"/>`;
  s += `<text x="0" y="${Y(y1) + 7.5}" font-size="3" fill="#cfd6e0" text-anchor="middle" font-weight="800">USB-C · back</text>`;
  s += `<text x="0" y="${Y(y0) - 3}" font-size="3" fill="#cfd6e0" text-anchor="middle" font-weight="800">front</text>`;
  for (const [key, p] of Object.entries(P)) {
    const [x, y] = p.xy, c = used[key], left = x < 0;
    const lx = left ? x - 3.4 : x + 3.4;
    if (c) {
      s += `<g class="pin-pick" data-pick="${wid_[key]}">`;
      s += `<rect x="${left ? lx - 15 : x - 2}" y="${Y(y) - 1.3}" width="${15.6 + 3.4}" height="2.6" fill="transparent" transform="translate(${left ? 0 : 0} 0)"/>`;
      s += `<circle cx="${x}" cy="${Y(y)}" r="1.45" fill="${c}" stroke="#fff" stroke-width=".6"/>`;
      s += `<rect x="${left ? lx - 15 : lx - 0.6}" y="${Y(y) - 1.22}" width="15.6" height="2.44" rx="1.22" fill="${c}" stroke="rgba(0,0,0,.3)" stroke-width=".3"/>`;
      const light = ["#f5f5f5", "#f4d22a", "#9a9da3", "#33c3d8", "#f07ab8"].includes(c) || /^#[ef]/i.test(c);
      s += `<text x="${left ? lx - 7.2 : lx + 7.2}" y="${Y(y) + 0.8}" font-size="2.2" font-weight="900" text-anchor="middle" fill="${light ? "#18223a" : "#fff"}">${p.name} 🎨</text></g>`;
    } else {
      s += `<circle cx="${x}" cy="${Y(y)}" r="0.9" fill="#c9a227"/>`;
      s += `<text x="${left ? lx : lx}" y="${Y(y) + 0.9}" font-size="2.3" fill="#8b93a3" text-anchor="${left ? "end" : "start"}">${p.name}</text>`;
    }
  }
  return `<div class="board-title">ESP32 from above (pins up)</div>` + s + `</svg>`;
}

function ampBoard(ids) {
  if (!meta) return "";
  const r = radio(), used = {}, wid_ = {};
  for (const wid of ids) { const id = wid.replace("wire_", ""), w = WIRES[id]; if (w.b[0] === "amp") { used[w.b[1]] = colourHex(r.wires[id]); wid_[w.b[1]] = id; } }
  if (!Object.keys(used).length) return "";
  const P = meta.pins.amp, [[x0, y0], [x1, y1]] = meta.pins.amp_outline;
  const Y = (y) => (y1 - y) + 9;
  let s = `<svg class="board amp" viewBox="${x0 - 3} 0 ${x1 - x0 + 6} ${y1 - y0 + 15}" font-family="Nunito, sans-serif">`;
  s += `<rect x="${x0}" y="${Y(y1)}" width="${x1 - x0}" height="${y1 - y0}" rx="1.5" fill="#2f8f4e"/>`;
  s += `<rect x="${(x0 + x1) / 2 - 4}" y="${Y(y0) - 5}" width="8" height="5" rx=".8" fill="#2f6be0"/>`;
  s += `<text x="${(x0 + x1) / 2}" y="${Y(y0) + 4}" font-size="2.4" text-anchor="middle" fill="#5b6782" font-weight="800">terminal · front</text>`;
  for (const [n, p] of Object.entries(P)) {
    const [x, y] = p.xy, c = used[n];
    if (c) s += `<g class="pin-pick" data-pick="${wid_[n]}"><rect x="${x - 2}" y="${Y(y) - 8}" width="4" height="10" fill="transparent"/>`;
    s += `<circle cx="${x}" cy="${Y(y)}" r="${c ? 1.25 : 0.7}" fill="${c || "#c9a227"}" stroke="${c ? "#fff" : "none"}" stroke-width=".5"/>`;
    // Claude ai - added 11-Dec-2026: smaller, steeper labels that start at their own pin, so neighbours (2.54 mm apart) don't overlap
    const ly = Y(y) - 1.9, lx = x - 0.35;
    s += `<text x="${lx}" y="${ly}" font-size="${c ? 1.75 : 1.5}" text-anchor="start" dominant-baseline="middle" font-weight="${c ? 900 : 700}" fill="${c ? "#18223a" : "#8b93a3"}" transform="rotate(-68 ${lx} ${ly})">${n}</text>${c ? "</g>" : ""}`;
  }
  return `<div class="board-title">Amp from above (Vin on the left)</div>` + s + `</svg>`;
}

function encBoard(ids) {
  const r = radio(), used = {}, wid_ = {};
  for (const wid of ids) { const id = wid.replace("wire_", ""), w = WIRES[id]; if (w.b[0] === "enc") { used[w.b[1]] = colourHex(r.wires[id]); wid_[w.b[1]] = id; } }
  if (!Object.keys(used).length) return "";
  const order = ["GND", "+", "SW", "DT", "CLK"];
  let s = `<svg class="board" viewBox="0 0 80 34" font-family="Nunito, sans-serif"><rect x="6" y="4" width="68" height="16" rx="2" fill="#c94a46"/>`;
  order.forEach((n, i) => {
    const x = 16 + i * 12, c = used[n] || "#c9a227";
    const pk = wid_[n] ? ` class="pin-pick" data-pick="${wid_[n]}"` : "";
    s += `<g${pk}><rect x="${x - 5}" y="5" width="10" height="26" fill="transparent"/><rect x="${x - 3}" y="16" width="6" height="12" rx="1" fill="${c}" stroke="#18223a" stroke-width=".5"/>`;
    s += `<text x="${x}" y="13" font-size="4" text-anchor="middle" fill="#fff" font-weight="900">${n}</text></g>`;
  });
  return `<div class="board-title">Encoder pins (names as printed on the board)</div>` + s + `</svg>`;
}

function renderPanel(step, keepScroll) {
  const r = radio();
  $("#badge-num").textContent = idx === 0 ? "★" : idx;
  $("#sec").textContent = step.sec;
  $("#title").textContent = step.title;
  document.documentElement.style.setProperty("--accentc", colourHex(r.accent));
  $("#need").innerHTML = (step.need || []).map(([k, n, l]) => `<div class="part">${icon(k)}<span class="n">${n}×</span><span class="l">${l}</span></div>`).join("");
  let html = step.body || "";
  const ids = (step.wires || []).map((x) => (x.startsWith("wire_") ? x : "wire_" + x));
  html = html.replace("{{wires}}", ids.length ? `<div class="hint">🎨 Tap a colour stripe, a coloured pin, or a wire in the picture to change its colour.</div>` + wireCards(ids) : "").replace("{{boards}}", espBoard(ids) + ampBoard(ids) + encBoard(ids));
  if (step.checks) {
    html += `<ul class="checks">${step.checks.map((c, i) => `<li><input type="checkbox" id="ck${i}"><label for="ck${i}">${c}</label></li>`).join("")}</ul>`;
  }
  if (step.video) html += `<a class="video" href="${step.video.url}" target="_blank" rel="noopener"><span class="play">▶</span>${step.video.title}<span class="len">${step.video.len}</span></a>`;
  $("#body").innerHTML = html;
  if (!keepScroll) $("#panel").scrollTop = 0;
  $("#btn-prev").disabled = idx === 0;
  $("#btn-next").textContent = idx === STEPS.length - 1 ? "✓" : "›";
  // Claude ai - added 11-Dec-2026: the bar follows the page you're on (it used to count ticked steps, so it never moved going back and forth)
  $("#fill").style.width = `${(idx / (STEPS.length - 1)) * 100}%`;
  $("#count").textContent = idx === 0 ? `${STEPS.length - 1} steps` : `Step ${idx} of ${STEPS.length - 1}`;
}

/* ---------------- sheets ---------------- */
function openSheet(id) { $(id).hidden = false; }
document.querySelectorAll(".sheet").forEach((s) => s.addEventListener("click", (e) => { if (e.target === s || e.target.closest("[data-close]")) s.hidden = true; }));

let confirmReset = false;
function renderStepList() {
  const done = new Set(radio().done);
  let html = `<div class="steps-top"><span class="steps-count"><b>${done.size}</b> of ${STEPS.length - 1} done · ${escapeHtml(radio().name)}</span>
    ${confirmReset ? `<span class="confirm">Clear all ticks for ${escapeHtml(radio().name)}? <button class="btn danger" data-reset="yes">Yes, start over</button><button class="btn" data-reset="no">Keep them</button></span>`
      : `<button class="btn" data-reset="ask">↺ Start over</button>`}</div>
    <div class="hint">Next ticks a step off. Tap a tick box to tick or untick it yourself.</div>`, sec = "";
  STEPS.forEach((s, i) => {
    if (s.sec !== sec) { sec = s.sec; html += `<div class="list-sec">${sec}</div>`; }
    html += `<button class="step-row ${i === idx ? "on" : ""} ${done.has(i) ? "done" : ""}" data-i="${i}"><span class="num" ${i ? `data-tick="${i}"` : ""}>${done.has(i) ? "✓" : i === 0 ? "★" : i}</span>${s.title}</button>`;
  });
  $("#step-list").innerHTML = html;
}
$("#step-list").addEventListener("click", (e) => {
  const r = radio(), tk = e.target.closest("[data-tick]"), rs = e.target.closest("[data-reset]");
  if (rs) {
    const v = rs.dataset.reset;
    if (v === "ask") confirmReset = true;
    else if (v === "no") confirmReset = false;
    else { r.done = []; r.step = 0; confirmReset = false; save(); showStep(0, true); toast(`${r.name}: starting fresh`); }
    renderStepList(); return;
  }
  if (tk) {
    const i = +tk.dataset.tick, k = r.done.indexOf(i);
    k >= 0 ? r.done.splice(k, 1) : r.done.push(i);
    save(); renderStepList(); renderPanel(STEPS[idx], true); return;
  }
  const b = e.target.closest("[data-i]"); if (b) { $("#sheet-steps").hidden = true; showStep(+b.dataset.i); }
});
$("#btn-steps").onclick = () => { confirmReset = false; renderStepList(); openSheet("#sheet-steps"); };

let openPal = null, confirmDel = false, renaming = false;
function renderColours() {
  const r = radio();
  const chip = (c, sel, attr) => `<button class="pc ${sel ? "sel" : ""}" style="background:${c[1]}" title="${c[0]}" ${attr}="${c[0]}"></button>`;
  const custom = (cur, attr) => `<label class="pc custom ${cur.startsWith("#") ? "sel" : ""}" title="any colour"><input type="color" value="${cur.startsWith("#") ? cur : "#888888"}" ${attr}></label>`;
  let h = `<div class="for-radio"><span class="swatch" style="background:${colourHex(r.body)}"></span>Colours for <b>${escapeHtml(r.name)}</b><button class="btn" data-act="radios">Switch or add a radio</button></div>`;

  const row = (key, what, sub, cur, list, attr) => {
    const open = openPal === key;
    return `<div class="crow"><div class="what">${what}${sub ? `<small>${sub}</small>` : ""}</div>
      <button class="cur" style="background:${colourHex(cur)}" data-open="${key}" aria-label="change colour"></button>
      ${open ? `<div class="palette">${list.map((c) => chip(c, cur === c[0], attr)).join("")}${custom(cur, attr + "-custom")}</div>` : ""}</div>`;
  };
  h += `<div class="cgroup">Case</div>`;
  h += row("body", "Top", "the part with the grille and knob", r.body, FILAMENTS, "data-body");
  h += row("base", "Bottom", "the base with the clear ring", baseOf(r), FILAMENTS, "data-base");
  h += row("accent", "Grille, knob, caps, washers", "", r.accent, FILAMENTS, "data-accent");
  for (const g of WIRE_GROUPS) {
    h += `<div class="cgroup">${g} wires</div>`;
    for (const [id, w] of Object.entries(WIRES)) if (w.group === g)
      h += row("w:" + id, `${endText(w.a)} → ${endText(w.b)}`, colourName(r.wires[id]), r.wires[id], PALETTE, `data-wire="${id}" data-c`);
  }
  $("#colour-ui").innerHTML = h;
}
function renderRadios() {
  const r = radio(), n = STEPS.length - 1;
  let h = `<div class="hint">Each radio keeps its own colours and its own ticks.</div><div class="rcards">`;
  db.radios.forEach((x, i) => {
    const on = i === db.current;
    h += `<div class="rcard ${on ? "on" : ""}">
      <button class="rpick" data-radio="${i}"><span class="swatch big" style="background:${colourHex(x.body)}"></span>
        <span><b>${escapeHtml(x.name)}</b><small>${x.done.length} of ${n} steps done${on ? " · building now" : ""}</small></span>${on ? `<span class="badge-on">✓</span>` : ""}</button>`;
    if (on) {
      if (renaming) h += `<div class="row-tools"><input class="namebox" id="namebox" value="${escapeHtml(x.name)}"><button class="btn primary" data-act="rename-ok">Save name</button></div>`;
      else h += `<div class="row-tools"><button class="btn" data-act="rename">✏️ Rename</button><button class="btn" data-act="copy">⧉ Duplicate</button><button class="btn" data-act="share">🔗 Copy link</button><button class="btn" data-act="colours">🎨 Colours</button>${db.radios.length > 1 ? `<button class="btn danger" data-act="del">Delete</button>` : ""}</div>`;
      if (confirmDel) h += `<div class="confirm">Delete “${escapeHtml(x.name)}” and its progress? <button class="btn danger" data-act="del-ok">Yes, delete</button><button class="btn" data-act="del-no">Keep it</button></div>`;
    }
    h += `</div>`;
  });
  h += `<button class="radio-chip add bigadd" data-act="new">+ New radio</button></div>`;
  h += `<div class="cgroup">Sync between devices</div><div class="syncbox">`;
  if (Sync.code) {
    const ago = Sync.last ? Math.max(0, Math.round((Date.now() - Sync.last) / 60000)) : null;
    h += `<div class="sync-on">☁️ Syncing with code</div><div class="code">${escapeHtml(Sync.code)}</div>
      <div class="sync-st ${Sync.err ? "bad" : ""}">${Sync.err || (Sync.busy ? "Syncing…" : ago === null ? "Not synced yet" : ago < 1 ? "Up to date" : `Last synced ${ago} min ago`)}</div>
      <div class="row-tools"><button class="btn" data-sync="copy">Copy code</button><button class="btn" data-sync="now">Sync now</button><button class="btn" data-sync="off">Stop syncing here</button></div>
      <div class="hint">On your other device: open this site, tap the radio button, then “I have a code” and type the code above.</div>`;
  } else if (Sync.joining) {
    h += `<div class="row-tools"><input class="namebox" id="codebox" placeholder="radio-xxxx-xxxx-xxxx" autocapitalize="off" autocomplete="off" spellcheck="false"><button class="btn primary" data-sync="join-ok">Use this code</button><button class="btn" data-sync="cancel">Cancel</button></div>`;
  } else {
    h += `<div class="hint">Right now your radios live only in this browser. Turn on sync to have the same radios, colours and ticks on your PC and iPad.</div>
      <div class="row-tools"><button class="btn primary" data-sync="start">☁️ Start syncing (new code)</button><button class="btn" data-sync="join">I have a code</button></div>`;
  }
  h += `</div>`;
  $("#radio-ui").innerHTML = h;
  if (Sync.joining && !Sync.code) $("#codebox").focus();
  if (renaming) { const nb = $("#namebox"); nb.focus(); nb.select(); }
}
function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

function radiosClick(e) {
  const t = e.target.closest("button"); if (!t) return;
  const r = radio();
  if (t.dataset.radio) { db.current = +t.dataset.radio; confirmDel = renaming = false; save(); applyColours(); showStep(radio().step || 0, true); }
  else if (t.dataset.open) openPal = openPal === t.dataset.open ? null : t.dataset.open;
  else if (t.dataset.body) r.body = t.dataset.body;
  else if (t.dataset.base) r.base = t.dataset.base;
  else if (t.dataset.accent) r.accent = t.dataset.accent;
  else if (t.dataset.wire) r.wires[t.dataset.wire] = t.dataset.c;
  else if (t.dataset.act === "new") { db.radios.push(newRadio(`Radio ${db.radios.length + 1}`)); db.current = db.radios.length - 1; renaming = true; showStep(0, true); }
  else if (t.dataset.act === "copy") { const c = JSON.parse(JSON.stringify(r)); c.id = newRadio("x").id; c.name = r.name + " copy"; c.done = []; c.step = 0; db.radios.push(c); db.current = db.radios.length - 1; renaming = true; }
  else if (t.dataset.act === "rename") renaming = true;
  else if (t.dataset.act === "rename-ok") { const v = $("#namebox").value.trim(); if (v) r.name = v; renaming = false; }
  else if (t.dataset.act === "del") confirmDel = true;
  else if (t.dataset.act === "del-no") confirmDel = false;
  else if (t.dataset.act === "del-ok") { db.deleted[radio().id] = Date.now(); Sync.soon(); db.radios.splice(db.current, 1); db.current = 0; confirmDel = false; showStep(radio().step || 0, true); }
  else if (t.dataset.act === "radios") { $("#sheet-colours").hidden = true; openRadios(); return; }
  else if (t.dataset.act === "colours") { $("#sheet-radios").hidden = true; openColours(); return; }
  else if (t.dataset.act === "share") {
    const url = location.origin + location.pathname + "#radio=" + shareCode(r);
    navigator.clipboard.writeText(url).then(() => toast("Link copied: open it on another device to get this radio's colours"), () => prompt("Copy this link", url));
  }
  if (t.dataset.body || t.dataset.base || t.dataset.accent || t.dataset.wire) openPal = null;
  save(); applyColours(); renderColours(); renderRadios(); renderPanel(STEPS[idx]);
}
$("#colour-ui").addEventListener("click", radiosClick);
$("#radio-ui").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sync]"); if (!b) return radiosClick(e);
  const v = b.dataset.sync;
  if (v === "start") { Sync.setCode(Sync.newCode()); Sync.now(); toast("Sync is on: use the code on your other device"); }
  else if (v === "join") Sync.joining = true;
  else if (v === "cancel") Sync.joining = false;
  else if (v === "join-ok") {
    const c = Sync.clean($("#codebox").value);
    if (c.length < 12) { toast("That code looks too short"); return; }
    Sync.joining = false; Sync.setCode(c); Sync.now(true); toast("Getting your radios…");
  }
  else if (v === "now") Sync.now();
  else if (v === "off") { Sync.setCode(null); toast("Sync is off on this device (your radios stay here)"); }
  else if (v === "copy") navigator.clipboard.writeText(Sync.code).then(() => toast("Code copied"), () => prompt("Your sync code", Sync.code));
  renderRadios();
});
$("#colour-ui").addEventListener("input", (e) => {
  const t = e.target; if (t.type !== "color") return;
  const r = radio();
  if (t.hasAttribute("data-body-custom")) r.body = t.value;
  else if (t.hasAttribute("data-base-custom")) r.base = t.value;
  else if (t.hasAttribute("data-accent-custom")) r.accent = t.value;
  else if (t.hasAttribute("data-wire-custom")) r.wires[t.closest(".crow").querySelector("[data-open]").dataset.open.slice(2)] = t.value;
  save(); applyColours(); renderPanel(STEPS[idx]);
  t.closest(".crow").querySelector(".cur").style.background = t.value;
});
$("#radio-ui").addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "codebox") $("[data-sync=join-ok]").click(); if (e.key === "Enter" && e.target.id === "namebox") $("[data-act=rename-ok]").click(); });
const openColours = () => { openPal = null; confirmDel = renaming = false; renderColours(); openSheet("#sheet-colours"); };
$("#btn-colours").onclick = openColours;
const openRadios = () => { confirmDel = renaming = false; renderRadios(); openSheet("#sheet-radios"); };
$("#btn-radio").onclick = openRadios;

/* ---------------- nav ---------------- */
function next() {
  const r = radio();
  if (idx > 0 && !r.done.includes(idx)) r.done.push(idx);
  save();
  if (idx < STEPS.length - 1) showStep(idx + 1); else { renderPanel(STEPS[idx]); toast("All done! 📻"); }
}
$("#btn-next").onclick = next;
$("#btn-prev").onclick = () => showStep(idx - 1);
$("#btn-replay").onclick = () => { root.updateMatrixWorld(true); playIn(STEPS[idx]); };
$("#btn-reset").onclick = () => frame(STEPS[idx]);
addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT") return;
  if (e.key === "ArrowRight") next(); else if (e.key === "ArrowLeft") showStep(idx - 1);
});
controls.addEventListener("start", () => { camAnim = null; if (spin) controls.autoRotate = false; });

/* ---------------- wire colour picker (tap a wire in 3D or a wire card) ---------------- */
let pickedId = null;
const picker = document.createElement("div");
picker.className = "picker"; picker.hidden = true;
document.body.appendChild(picker);

function openPicker(id, x, y) {
  const r = radio(), w = WIRES[id], cur = r.wires[id];
  pickedId = id;
  picker.innerHTML = `<div class="pk-head"><span class="pk-cur" style="background:${colourHex(cur)}"></span>
      <div><div class="pk-title">${endText(w.a)} → ${endText(w.b)}</div><div class="pk-sub">${w.group} · ${colourName(cur)}</div></div>
      <button class="icon-btn pk-x" data-pkclose>✕</button></div>
    <div class="palette">${PALETTE.map((c) => `<button class="pc ${cur === c[0] ? "sel" : ""}" style="background:${c[1]}" title="${c[0]}" data-pk="${c[0]}"></button>`).join("")}
      <label class="pc custom ${cur.startsWith("#") ? "sel" : ""}" title="any colour"><input type="color" value="${cur.startsWith("#") ? cur : "#888888"}" data-pkcustom></label></div>`;
  picker.hidden = false;
  const W = Math.min(340, innerWidth - 24), H = picker.offsetHeight;
  picker.style.width = W + "px";
  picker.style.left = Math.max(12, Math.min(innerWidth - W - 12, x - W / 2)) + "px";
  picker.style.top = (y + 18 + H > innerHeight - 12 ? Math.max(12, y - H - 18) : y + 18) + "px";
}
function closePicker() { picker.hidden = true; if (pickedId && nodes["wire_" + pickedId]) { const n = nodes["wire_" + pickedId]; n.mat.emissive.copy(n.baseEm); } pickedId = null; }
function setWire(id, c) {
  radio().wires[id] = c; save(); applyColours(); renderPanel(STEPS[idx], true);
}
picker.addEventListener("click", (e) => {
  const b = e.target.closest("[data-pk]");
  if (b) { setWire(pickedId, b.dataset.pk); toast(`${colourName(b.dataset.pk)} saved for this radio`); closePicker(); }
  else if (e.target.closest("[data-pkclose]")) closePicker();
});
picker.addEventListener("change", (e) => { if (e.target.matches("[data-pkcustom]")) { setWire(pickedId, e.target.value); closePicker(); } });
addEventListener("pointerdown", (e) => { if (!picker.hidden && !picker.contains(e.target) && !e.target.closest("[data-pick]") && e.target !== canvas) closePicker(); });

$("#body").addEventListener("click", (e) => {
  const card = e.target.closest("[data-pick]"); if (!card) return;
  const st = card.querySelector(".stripe");
  if (st) { const rc = st.getBoundingClientRect(); openPicker(card.dataset.pick, rc.left + rc.width / 2 + 150, rc.top + rc.height / 2); }
  else openPicker(card.dataset.pick, e.clientX, e.clientY);
});

// tap in 3D: nearest visible wire (or its plugs) in screen space, so thin wires are easy to hit
let downAt = null;
canvas.addEventListener("pointerdown", (e) => { downAt = { x: e.clientX, y: e.clientY, t: performance.now() }; });
canvas.addEventListener("pointerup", (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8 || performance.now() - downAt.t > 450) return;
  const rect = canvas.getBoundingClientRect(), px = e.clientX - rect.left, py = e.clientY - rect.top;
  const targets = [];
  for (const n of Object.values(nodes)) {
    if ((n.kind !== "wire" && n.kind !== "plug") || !n.obj.visible) continue;
    n.obj.traverse((o) => { if (o.isMesh && o.material !== outlineMat && o.material !== outlineXray) { o.userData.wire = n.wire; targets.push(o); } });
  }
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let best = null;
  // fat tap: try the exact point, then rings out to ~26 px, nearest ring first
  outer: for (const r of [0, 6, 12, 18, 26]) {
    const steps = r === 0 ? 1 : 12;
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2, x = px + r * Math.cos(a), y = py + r * Math.sin(a);
      ndc.set((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObjects(targets, false)[0];
      if (hit) { best = hit.object.userData.wire; break outer; }
    }
  }
  if (best) openPicker(best, e.clientX, e.clientY); else closePicker();
});

let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2800); }

/* ---------------- loop ---------------- */
function resize() {
  const v = $("#viewer"), w = v.clientWidth, h = v.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(() => { resize(); }).observe($("#viewer"));

function tick(now) {
  requestAnimationFrame(tick);
  if (camAnim) {
    const t = Math.min(1, (now - camAnim.t0) / camAnim.dur), k = ease(t);
    camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, k);
    controls.target.lerpVectors(camAnim.fromTgt, camAnim.toTgt, k);
    if (t >= 1) camAnim = null;
  }
  if (anim) {
    const t = Math.max(0, Math.min(1, (now - anim.t0) / anim.dur)), k = ease(t);
    for (const it of anim.items) {
      it.n.obj.position.copy(it.n.home).addScaledVector(it.off, 1 - k);
      if (it.n.kind === "wire") it.n.mat.opacity = k;
    }
    if (t >= 1) { for (const it of anim.items) if (it.n.kind === "wire") { it.n.mat.transparent = false; it.n.mat.opacity = 1; } anim = null; }
  }
  const pulse = 0.5 + 0.5 * Math.sin(now / 240);
  outlineMat.opacity = 0.45 + 0.5 * pulse;
  if (outlineMat.userData.shader) outlineMat.userData.shader.uniforms.grow.value = 0.45 + 0.55 * pulse;
  outlineXray.opacity = 0.12 + 0.22 * pulse;
  if (outlineXray.userData.shader) outlineXray.userData.shader.uniforms.grow.value = 0.8 + 0.7 * pulse;
  if (pickedId && nodes["wire_" + pickedId]) { const n = nodes["wire_" + pickedId]; n.mat.emissive.setScalar(0.2 + 0.3 * pulse).add(n.baseEm); }
  controls.update();
  renderer.render(scene, camera);
}

(async function start() {
  importFromHash();
  resize();
  renderPanel(STEPS[0]);
  try {
    await loadModel();
    $("#loading").hidden = true;
  } catch (e) {
    $("#loading").textContent = "Couldn't load the 3D radio. Check the internet connection and reload.";
    console.error(e);
  }
  showStep(radio().step || 0, true);
  Sync.now(true);
  window.goStep = (i) => showStep(i);   // handy for testing
  requestAnimationFrame(tick);
})();
