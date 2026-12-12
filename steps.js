// KevFM radio build steps (case v3.3). Node ids come from model/radio.json (site_export.py).

export const PALETTE = [
  ["black", "#232323"], ["brown", "#7b4a2a"], ["red", "#d8342c"], ["orange", "#f08a1c"],
  ["yellow", "#f4d22a"], ["green", "#2f9e4f"], ["blue", "#2f6be0"], ["purple", "#8a4bd2"],
  ["grey", "#9a9da3"], ["white", "#f5f5f5"], ["pink", "#f07ab8"], ["cyan", "#33c3d8"],
];
export const FILAMENTS = [
  ["blue", "#2f63d6"], ["white", "#f1f1ee"], ["light grey", "#c3c8cf"], ["dark grey", "#55595f"],
  ["black", "#26272a"], ["red", "#c8302b"], ["orange", "#ee7d22"], ["yellow", "#f2c62c"],
  ["green", "#3a9a52"], ["teal", "#1f9a9a"], ["purple", "#7d4bc6"], ["pink", "#ea83b5"],
];

// every wire: where each end goes (a = ESP32 / amp end, b = the part), its group, and Radio 1's colour
export const WIRES = {
  amp_vin:   { group: "Amp", a: ["esp", "VIN"],   b: ["amp", "Vin"],  def: "brown" },
  amp_gnd:   { group: "Amp", a: ["esp", "GND"],   b: ["amp", "GND"],  def: "red" },
  amp_sd:    { group: "Amp", a: ["esp", "R_D21"], b: ["amp", "SD"],   def: "orange" },
  amp_din:   { group: "Amp", a: ["esp", "D27"],   b: ["amp", "DIN"],  def: "yellow" },
  amp_bclk:  { group: "Amp", a: ["esp", "D26"],   b: ["amp", "BCLK"], def: "green" },
  amp_lrc:   { group: "Amp", a: ["esp", "D25"],   b: ["amp", "LRC"],  def: "blue" },
  spk_pos:   { group: "Speaker", a: ["term", "+"], b: ["spk", "+"], def: "grey" },
  spk_neg:   { group: "Speaker", a: ["term", "−"], b: ["spk", "−"], def: "purple" },
  enc_gnd:   { group: "Encoder", a: ["esp", "R_D22"], b: ["enc", "GND"], def: "purple" },
  enc_vcc:   { group: "Encoder", a: ["esp", "R_3V3"], b: ["enc", "+"],   def: "blue" },
  enc_sw:    { group: "Encoder", a: ["esp", "D14"],   b: ["enc", "SW"],  def: "green" },
  enc_dt:    { group: "Encoder", a: ["esp", "D33"],   b: ["enc", "DT"],  def: "grey" },
  enc_clk:   { group: "Encoder", a: ["esp", "D32"],   b: ["enc", "CLK"], def: "yellow" },
  power_sig: { group: "Power button", a: ["esp", "R_D4"],  b: ["sw", "power"], def: "red" },
  power_gnd: { group: "Power button", a: ["esp", "R_GND"], b: ["sw", "power"], def: "orange" },
  sleep_sig: { group: "Sleep button", a: ["esp", "D13"],   b: ["sw", "sleep"], def: "white" },
  sleep_gnd: { group: "Sleep button", a: ["esp", "R_D18"], b: ["sw", "sleep"], def: "black" },
  led_pos:   { group: "LED", a: ["esp", "R_D2"],  b: ["led", "+"], def: "white" },
  led_neg:   { group: "LED", a: ["esp", "R_D19"], b: ["led", "−"], def: "black" },
};
export const WIRE_GROUPS = ["Amp", "Speaker", "Encoder", "Power button", "Sleep button", "LED"];

// node sets
const TOP = ["case_top"], BASE = ["case_base", "case_ring"];
const TOP_INS = ["ins_top_m3", "ins_enc_m2"];
const BASE_INS = ["ins_esp_top_m2", "ins_amp_m2", "ins_esp_floor_m2"];
const SPK = ["speaker", "spk_washers", "scr_spk_m3x8"];
const SWITCHES = ["mx_sleep", "mx_power", "cap_sleep", "cap_power"];
const ENC = ["encoder", "scr_enc_m2x4", "knob"];
const ESP = ["esp32", "scr_esp_m2x4", "scr_esp_m2x10"];
const AMP = ["amp", "amp_washers", "scr_amp_m2x6"];
const TOP_DONE = [...TOP, ...TOP_INS, ...SPK, "grille", ...SWITCHES, ...ENC];
const BASE_DONE = [...BASE, ...BASE_INS, ...ESP, ...AMP, "led"];
const ghostTop = (...keep) => TOP_DONE.filter((i) => !keep.includes(i));
const w = (...ids) => ids.map((i) => "wire_" + i);
const AMP_W = w("amp_vin", "amp_gnd", "amp_sd", "amp_din", "amp_bclk", "amp_lrc");
const SPK_W = w("spk_pos", "spk_neg");
const ENC_W = w("enc_gnd", "enc_vcc", "enc_sw", "enc_dt", "enc_clk");
const BTN_W = w("power_sig", "power_gnd", "sleep_sig", "sleep_gnd");
const LED_W = w("led_pos", "led_neg");

const YT = (id, title, len) => ({ url: "https://www.youtube.com/watch?v=" + id, title, len });

// view: camera direction in the displayed scene (y up, +z = the radio's front), flip = top body upside down
export const STEPS = [
  {
    sec: "Start", title: "Build a KevFM radio",
    show: [...TOP_DONE, ...BASE_DONE], view: { dir: [0.9, 0.55, 1.2] }, spin: true,
    body: `<p>One step at a time: the picture shows what to add, <b style="color:var(--new)">glowing orange</b> is new.
      Spin the radio with a finger; pinch to zoom.</p>
      <p>Tap <b>🎨 Colours</b> first and set this radio's case colours and the colour of each jumper you'll use.
      Every wire picture follows your choices.</p>
      <div class="tip">Building another radio? Make a new radio in Colours; each one remembers its own colours and progress.</div>`,
  },
  {
    sec: "Get ready", title: "Check a button cap",
    show: ["mx_power", "cap_power"], new: ["cap_power"], view: { dir: [0.8, 0.7, 1] }, from: [0, 30, 0],
    need: [["cap", 1, "button cap"], ["switch", 1, "Sea Salt switch"]],
    body: `<p>Push a cap onto a switch and press it all the way down. It must <b>spring straight back up</b>.</p>
      <p>The cap's round post sits between the two walls of the switch's yellow stem without spreading them.</p>
      <img class="pic" src="img/caps_final.jpg" alt="Power and moon caps, top and underside">`,
  },
  {
    sec: "Body top", title: "4 corner inserts",
    show: [...TOP, "ins_top_m3"], new: ["ins_top_m3"], flip: true, view: { dir: [0.75, 1.1, 0.9] }, from: [0, 25, 0],
    need: [["insert3", 4, "M3 insert"], ["iron", 1, "insert press"]],
    body: `<ol><li>Clean the four corner holes on the open rim; pull the tree supports out of the knob recess.</li>
      <li>Open side up. Stand an M3 insert upright in each corner's little pocket.</li>
      <li>Press straight down until <b>flush</b>. Go slowly at the end.</li></ol>
      <div class="tip">Let each insert cool a minute before a screw goes in.</div>`,
    video: YT("P7nHyI1TwKY", "Markforged: heat-set inserts", "5:19"),
  },
  {
    sec: "Body top", title: "2 inserts in the encoder posts",
    show: [...TOP, ...TOP_INS], new: ["ins_enc_m2"], flip: true, view: { dir: [0.35, 1.2, 0.55] }, focus: ["ins_enc_m2", "ins_top_m3"], from: [0, 20, 0],
    need: [["insert2", 2, "M2 insert"], ["iron", 1, "soldering iron + M2 tip (by hand)"]],
    // Claude ai - added 12-Dec-2026: the post ends are ~80 mm below the rim, too deep for the insert press
    body: `<p>The two short posts hang under the knob recess, beside the centre hole.</p>
      <div class="warn">These two are about <b>80 mm down</b> from the rim, too deep for the insert press. Take the iron out of the stand and do them <b>by hand</b>.</div>
      <ol><li>Rest an <b>M2</b> insert on the end of a post and touch the hot M2 tip into it.</li>
      <li>Hold the iron straight up and down and let it sink in under its own weight. Barely push.</li>
      <li>Stop when it's flush. While it's still soft, press something flat and metal on top to level it.</li></ol>`,
  },
  {
    sec: "Bottom", title: "4 inserts from the top",
    show: [...BASE, "ins_esp_top_m2", "ins_amp_m2"], new: ["ins_esp_top_m2", "ins_amp_m2"], view: { dir: [0.5, 1.3, 0.9] }, from: [0, 25, 0],
    need: [["insert2", 4, "M2 insert"]],
    body: `<ul><li><b>2 ESP32 posts</b> near the middle of the floor.</li>
      <li><b>2 amp posts</b> at the front left.</li></ul><p>Straight down until flush.</p>`,
  },
  {
    sec: "Bottom", title: "2 inserts from underneath",
    show: [...BASE, "ins_esp_top_m2", "ins_amp_m2", "ins_esp_floor_m2"], new: ["ins_esp_floor_m2"], flip: true, view: { dir: [0.35, 1.25, -0.9] }, focus: ["case_base"], from: [0, 25, 0],
    need: [["insert2", 2, "M2 insert"]],
    body: `<p>Turn the base upside down. Near the back edge, by the USB-C slot, are two holes in the floor.</p>
      <p>Press an M2 insert into each until <b>flush with the bottom face</b>.</p>`,
  },
  {
    sec: "Bench", title: "Flash the ESP32",
    show: ["esp32"], new: [], view: { dir: [-0.7, -1.1, 0.9] },   // Claude ai - added 11-Dec-2026: look at the chip side (it faces down in the case)
    need: [["board", 1, "ESP32"], ["usb", 1, "USB-C data cable"]],
    body: `<p>Put the KevFM firmware on the board <b>before</b> it goes in the case.</p>
      <p>Follow the flashing steps in the <a href="https://github.com/LordKev007/kevfm-radio" target="_blank" rel="noopener">kevfm-radio README</a>.</p>
      <div class="tip">Use a real data cable. A charge-only USB-C cable lights the board but the PC never sees it.</div>`,
  },
  {
    sec: "Bench", title: "Amp: header and terminal",
    show: ["amp"], new: [], view: { dir: [0.4, 1, 1] },
    need: [["board", 1, "MAX98357A amp"], ["solder", 1, "soldering iron"]],
    body: `<ol><li>Short ends of the 7-pin header through the board from the chip side, so the <b>long pins point up</b>.</li>
      <li>Solder one end pin, check it's straight, then the rest. <b>GAIN</b> stays empty.</li>
      <li>Solder the blue 2-pin screw terminal into its two holes, openings facing out over the edge.</li></ol>
      <img class="pic" src="img/s04_amp_v2.jpg" alt="Amp with header and terminal">`,
    video: YT("Z0joOKaQ43A", "Adafruit: How to solder headers", "5:31"),
  },
  {
    sec: "Bench", title: "LED and its resistor",
    show: ["led"], new: [], view: { dir: [1, 0.6, 0.6] }, wires: ["led_pos", "led_neg"],
    need: [["led", 1, "5 mm LED"], ["resistor", 1, "220 Ω resistor"], ["wire", 2, "jumpers, one plug cut off"]],
    body: `<ol><li>Clear LED? Sand the dome cloudy with 400–600 grit.</li>
      <li><b>Long leg = +</b>. Trim it to ~8 mm and solder the 220 Ω resistor to it.</li>
      <li>Heat-shrink on first, then solder a jumper to the resistor's free end and one to the short leg.</li></ol>
      {{wires}}
      <img class="pic" src="img/led_resistor.svg" alt="LED, resistor and heat-shrink">`,
    video: YT("hQsnxNG3IXM", "Soldering LED inline resistors", "13:04"),
  },
  {
    sec: "Bench", title: "Switch wires",
    show: ["mx_sleep"], new: [], view: { dir: [0.8, 0.5, 1] }, wires: ["sleep_sig", "sleep_gnd", "power_sig", "power_gnd"],
    need: [["switch", 2, "Sea Salt switch"], ["wire", 4, "jumpers, one plug cut off"]],
    body: `<ol><li>Snip the two small plastic pegs off the bottom of each switch, flush. Keep the metal pins and centre post.</li>
      <li>Strip ~3 mm, tin, and solder one wire to each metal pin. <b>Either pin is fine.</b></li></ol>
      {{wires}}
      <img class="pic" src="img/switch_prep_v2.svg" alt="Switch prep">`,
    video: YT("DM6rqVRMxXs", "Soldering a wire to a terminal", "3:17"),
  },
  {
    sec: "Bench", title: "Bend the encoder pins",
    show: ["encoder"], new: [], view: { dir: [1.1, 0.4, 0.6] },
    need: [["board", 1, "KY-040 encoder"], ["pliers", 1, "flat pliers"]],
    body: `<ol><li>Grip all 5 pins with flat pliers right at the board edge.</li>
      <li>Bend them 90° <b>away from the shaft side</b>, so they point straight down past the edge. Bend once only.</li></ol>
      <div class="tip">Good time for a bench test: plug the ESP32, amp and speaker together with any jumpers and check it plays.</div>`,
  },
  {
    sec: "Body top", title: "Grille",
    show: [...TOP, ...TOP_INS, "grille"], new: ["grille"], view: { dir: [0.5, 0.35, 1.2] }, focus: ["grille", "case_top"], from: [0, 0, 60],
    need: [["grille", 1, "grille"]],
    body: `<p>The little tab on top of the grille goes in the <b>notch at 12 o'clock</b>. It only fits that way, slots level.</p>
      <p>Push it in from the front until the border sits flat. Loose? Three dots of glue behind the border.</p>`,
  },
  {
    sec: "Body top", title: "Switches and caps",
    show: [...TOP, ...TOP_INS, "grille", ...SWITCHES], new: SWITCHES, ghost: ["case_top", "grille"], view: { dir: [0.5, 1.0, 1.0] }, focus: ["mx_sleep", "mx_power", "cap_sleep", "cap_power", "knob"],
    from: { mx_sleep: [0, -35, 0], mx_power: [0, -35, 0], cap_sleep: [0, 30, 0], cap_power: [0, 30, 0] },
    need: [["switch", 2, "switches (wired)"], ["cap", 2, "power + moon caps"]],
    body: `<ol><li>Clip each switch <b>up</b> into its square hole from inside until it clicks.</li>
      <li>Press the caps on from outside: <b>power on the right, moon on the left</b>.</li></ol>
      <p>The cross fits four ways, so turn the moon until it looks right.</p>`,
  },
  {
    sec: "Body top", title: "Encoder and knob",
    show: [...TOP, ...TOP_INS, "grille", ...SWITCHES, ...ENC], new: ENC, flip: true, view: { dir: [-0.3, 1.2, 0.75] }, focus: ["encoder", "mx_sleep", "mx_power"],
    from: { encoder: [0, 22, 0], scr_enc_m2x4: [0, 32, 0], knob: [0, -30, 0] },
    need: [["board", 1, "encoder"], ["screw2", 2, "M2 × 4"], ["knob", 1, "knob"]],
    body: `<ol><li>Shaft up through the centre hole from below, <b>bent pins toward the sleep (left) switch</b>, board holes over the two posts.</li>
      <li>Screw 2 × M2 × 4 up through the board into the posts. Snug: the posts set it level.</li>
      <li>Press the knob onto the shaft from outside.</li></ol>`,
  },
  {
    // Claude ai - added 12-Dec-2026: speaker goes in last - the encoder can't get in once it's there
    sec: "Body top", title: "Speaker",
    show: [...TOP, ...TOP_INS, "grille", ...SWITCHES, ...ENC, ...SPK], new: SPK, flip: true, view: { dir: [0.55, 1.0, -0.9] }, focus: SPK, from: [0, 0, -45],
    need: [["speaker", 1, "PC83-4"], ["washer", 4, "printed 3.5 mm washer"], ["screw", 4, "M3 × 8"], ["hex", 1, "2.5 mm hex key"]],
    wires: ["spk_pos", "spk_neg"],
    body: `<ol><li>From inside, set the speaker on the 4 posts behind the grille hole, <b>solder tabs toward the rim</b>.</li>
      <li>Each screw goes through a printed washer. Snug, not crushing.</li>
      <li>Solder a lead to each tab:</li></ol>
      {{wires}}
      <div class="warn">Always use the washers. Without them the screws push through the front of the case.</div>`,
  },
  {
    sec: "Bottom", title: "ESP32, upside down",
    show: [...BASE, ...BASE_INS, ...ESP], new: ESP, view: { dir: [0.45, 1.25, 0.8] }, focus: ESP, from: [0, 30, 0],
    need: [["board", 1, "ESP32 (flashed)"], ["screw2", 2, "M2 × 4"], ["screw2l", 2, "M2 × 10"]],
    body: `<ol><li><b>Chips down, pins up</b>, USB-C in the back opening.</li>
      <li>Front (antenna) end: 2 × <b>M2 × 4</b>.</li>
      <li>USB end: 2 × <b>M2 × 10</b>, down through the posts into the floor inserts.</li></ol>
      <p>Snug only. Check EN and BOOT still click, and a USB-C cable plugs in fully from outside.</p>`,
  },
  {
    sec: "Bottom", title: "Amp",
    show: [...BASE, ...BASE_INS, ...ESP, ...AMP], new: AMP, view: { dir: [-0.2, 1.3, 0.9] }, focus: AMP,
    from: { amp: [0, 25, 0], amp_washers: [0, 38, 0], scr_amp_m2x6: [0, 50, 0] },
    need: [["board", 1, "amp"], ["washer", 2, "printed amp washer"], ["screw2", 2, "M2 × 6"]],
    body: `<ol><li>Front left: <b>header toward the back, terminal toward the front</b>, on the two side rails.</li>
      <li>Each M2 × 6 goes through a printed washer (the holes are as big as the screw heads). Snug.</li></ol>`,
  },
  {
    sec: "Bottom", title: "LED in its clip",
    show: [...BASE_DONE], new: ["led"], view: { dir: [0.9, 0.9, 0.8] }, focus: ["led", "case_ring"], from: [0, 0, -20],
    need: [["led", 1, "LED (wired)"], ["tape", 1, "tape"]],
    body: `<p>Wrap the LED in one turn of tape and push it into the angled clip at the front centre, <b>dome toward the front</b>.</p>`,
  },
  {
    sec: "Wiring", title: "Amp wires",
    show: [...BASE_DONE, ...AMP_W], new: AMP_W, ghost: [], view: { dir: [-0.3, 1.2, 0.8] }, focus: ["amp", "esp32"], wires: AMP_W,
    need: [["wire", 6, "F-F jumpers"]],
    body: `<p>Six jumpers from the ESP32 to the amp's header. <b>GAIN stays empty.</b></p>{{wires}}{{boards}}`,
  },
  {
    sec: "Wiring", title: "Speaker wires",
    show: [...BASE_DONE, ...TOP_DONE, ...AMP_W, ...SPK_W], new: SPK_W, ghost: ghostTop("speaker"), view: { dir: [-1.15, 0.55, 0.45] }, focus: ["amp", "wire_spk_pos", "wire_spk_neg"], wires: SPK_W,
    need: [["screwdriver", 1, "small screwdriver"]],
    body: `<p>The speaker leads go into the amp's blue screw terminal. Tighten each screw on its wire.</p>{{wires}}
      <div class="tip">The top has to lift off and sit beside the base: leave slack in every wire that goes up to it.</div>`,
  },
  {
    sec: "Wiring", title: "Encoder wires",
    show: [...BASE_DONE, ...TOP_DONE, ...AMP_W, ...SPK_W, ...ENC_W], new: ENC_W, ghost: ghostTop("encoder"), view: { dir: [0.9, 0.8, -0.9] }, focus: ["encoder", "esp32"], wires: ENC_W,
    need: [["wire", 5, "F-F jumpers"]],
    body: `<p>Up the back wall to the encoder's bent-down pins. Plugs push on from below.</p>{{wires}}{{boards}}`,
  },
  {
    sec: "Wiring", title: "Button wires",
    show: [...BASE_DONE, ...TOP_DONE, ...AMP_W, ...SPK_W, ...ENC_W, ...BTN_W], new: BTN_W, ghost: ghostTop("mx_sleep", "mx_power"), view: { dir: [0.9, 0.8, -0.9] }, focus: ["mx_sleep", "mx_power", "esp32"], wires: BTN_W,
    body: `<p>Plug the switch wires onto the ESP32.</p>{{wires}}{{boards}}
      <div class="tip">The power button needs a <b>real GND</b> pin (the right-hand one) so it can wake the radio.</div>`,
  },
  {
    sec: "Wiring", title: "LED wires",
    show: [...BASE_DONE, ...TOP_DONE, ...AMP_W, ...SPK_W, ...ENC_W, ...BTN_W, ...LED_W], new: LED_W, ghost: ghostTop(), view: { dir: [0.55, 1.5, 1.1] }, focus: ["led", "esp32", "wire_led_pos", "wire_led_neg"], wires: LED_W,
    body: `<p>Under the speaker to the LED at the front.</p>{{wires}}{{boards}}
      <div class="tip">Once everything works, a dab of hot glue where each row of plugs meets its pins stops them working loose.</div>`,
  },
  {
    sec: "Finish", title: "Test before closing",
    show: [...BASE_DONE, ...TOP_DONE, ...AMP_W, ...SPK_W, ...ENC_W, ...BTN_W, ...LED_W], new: [], ghost: ghostTop(), view: { dir: [0.9, 0.7, 1.1] },
    checks: ["Plug in USB-C: it joins Wi-Fi and plays KevFM.", "Knob turns the volume; pressing it changes the light mode.",
      "Right button sleeps and wakes the radio; left button sets the sleep timer.", "The light ring glows evenly; both caps spring back up."],
  },
  {
    sec: "Finish", title: "Close it up",
    show: [...BASE_DONE, ...TOP_DONE, "scr_m3x10", "bumpons"], new: ["scr_m3x10", "bumpons"], flip: true, view: { dir: [0.7, 1.1, 0.9] }, from: [0, 28, 0],
    need: [["screw", 4, "M3 × 10"], ["bumpon", 4, "bumpon feet"]],
    body: `<ol><li>Lower the top onto the base, tucking the wires in.</li>
      <li>Drive 4 × M3 × 10 <b>up through the corner holes</b> in the bottom into the inserts.</li>
      <li>Stick a bumpon into each of the four pockets underneath.</li></ol>`,
  },
  {
    sec: "Finish", title: "Done!",
    show: [...BASE_DONE, ...TOP_DONE], new: [], view: { dir: [0.9, 0.55, 1.2] }, spin: true,
    body: `<p>Plug it in and enjoy KevFM. 📻</p><p>Hold <b>both buttons</b> for about 1.5 seconds and the radio says its IP address, for the settings page.</p>`,
  },
];
