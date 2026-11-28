// Builds public/examples/images/*.svg: one clean technical illustration per kind of product of the catalog (a reach truck,
// a drive-in rack, a palletizing robot...). They are drawings, not photographs: the real photographs of a product come from
// WorkDrive. Same drawing style and brand colours (navy ground, teal accents) so the shop looks like one range.
// Run: node scripts/make_illustrations.mjs public/examples/images
import fs from "node:fs";
import path from "node:path";

const C = { navy: "#003144", deep: "#04202b", mid: "#0f4a62", teal: "#34bab0", tealDark: "#1f8a82", steel: "#9fb4c0", steelDark: "#6d8796", light: "#e1ecee", orange: "#e8772e", yellow: "#f2c230", wood: "#c9a26b", carton: "#b98a55", red: "#d2433a" };
const W = 800, H = 600, FLOOR = 470;

const r = (x, y, w, h, fill, rx = 0, extra = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const c = (x, y, rad, fill, extra = "") => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${fill}" ${extra}/>`;
const l = (x1, y1, x2, y2, stroke, w = 4, extra = "") => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const p = (pts, fill, extra = "") => `<polygon points="${pts.map((q) => q.join(",")).join(" ")}" fill="${fill}" ${extra}/>`;
const wheel = (x, y, rad = 22) => c(x, y, rad, C.deep) + c(x, y, rad * 0.45, C.steel);
const pallet = (x, y, w = 120, h = 18) => r(x, y, w, h, C.wood, 2) + [0.12, 0.45, 0.78].map((k) => r(x + w * k, y + h, w * 0.1, 12, C.wood, 1)).join("") + r(x, y + h, w, 5, C.wood, 1);
const box = (x, y, w, h, fill = C.carton) => r(x, y, w, h, fill, 3) + r(x + w * 0.42, y, w * 0.16, h, "#00000022");
const upright = (x, top, bottom = FLOOR, wd = 12) => r(x - wd / 2, top, wd, bottom - top, C.teal) + [...Array(Math.floor((bottom - top) / 28))].map((_, i) => r(x - wd / 2 + 3, top + 10 + i * 28, wd - 6, 7, C.deep, 3)).join("");
const beam = (x1, x2, y) => r(x1, y, x2 - x1, 10, C.orange, 2);

function scene(body, label) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="70 60 660 495" role="img" aria-label="${label}">
<defs><radialGradient id="g" cx="50%" cy="32%" r="80%"><stop offset="0" stop-color="${C.mid}"/><stop offset="0.7" stop-color="${C.navy}"/><stop offset="1" stop-color="${C.deep}"/></radialGradient></defs>
${r(-200, -200, W + 400, H + 400, "url(#g)")}
${r(-200, FLOOR, W + 400, 300, "#031a25")}${l(-200, FLOOR, W + 400, FLOOR, "#1d6682", 2)}
${r(120, FLOOR + 8, 560, 10, "#00000040", 5)}
${body}
</svg>
`;
}

// ---- vehicles -----------------------------------------------------------------------------
const truckBody = (x) => r(x, 330, 230, 100, C.teal, 10) + r(x + 20, 300, 120, 40, C.tealDark, 6);
const forks = (x, y, len = 150) => r(x, y, len, 10, C.steel, 2) + r(x, y - 60, 10, 70, C.steel, 2);
const art = {
  reach: () => upright(540, 90, FLOOR - 2, 14) + r(522, 90, 8, 380, C.steel) + truckBody(260) + r(262, 250, 70, 90, C.light, 4) + l(300, 250, 300, 200, C.steelDark, 6) + l(260, 200, 340, 200, C.steelDark, 6) + r(430, 430, 50, 8, C.steel) + forks(470, 410, 150) + wheel(330, 448) + wheel(470, 448, 18) + pallet(500, 392, 110) + box(515, 330, 80, 60) + box(515, 270, 80, 56, "#d3a56a"),
  counter: () => r(290, 360, 260, 70, C.teal, 12) + r(250, 330, 120, 100, C.tealDark, 14) + r(330, 210, 10, 150, C.steelDark) + r(450, 210, 10, 150, C.steelDark) + r(330, 205, 130, 10, C.steelDark, 3) + r(380, 275, 60, 60, C.light, 6) + r(560, 120, 12, 350, C.steel) + r(596, 120, 12, 350, C.steel) + r(556, 400, 100, 10, C.steel, 2) + wheel(520, 450, 32) + wheel(310, 456, 24) + pallet(540, 380, 120) + box(556, 316, 88, 62),
  vna: () => upright(250, 60, FLOOR - 2, 14) + upright(550, 60, FLOOR - 2, 14) + beam(250, 550, 210) + beam(250, 550, 330) + pallet(268, 175, 100) + box(280, 120, 70, 52) + pallet(432, 295, 100) + box(444, 244, 74, 50) + r(380, 60, 40, 400, C.steel, 4) + r(350, 230, 100, 80, C.light, 6) + r(340, 380, 120, 80, C.tealDark, 8) + wheel(366, 462, 18) + wheel(434, 462, 18) + l(450, 270, 520, 270, C.yellow, 6),
  picker: () => r(300, 410, 180, 40, C.teal, 8) + r(380, 80, 14, 340, C.steel) + r(340, 150, 90, 14, C.steelDark) + r(344, 90, 8, 62, C.steelDark) + r(420, 90, 8, 62, C.steelDark) + r(346, 120, 80, 14, C.steelDark) + c(386, 108, 12, C.light) + r(372, 118, 26, 34, C.orange, 6) + pallet(420, 150, 110) + box(434, 96, 80, 52) + wheel(330, 458, 20) + wheel(450, 458, 20),
  stacker: () => r(260, 400, 190, 50, C.teal, 8) + r(250, 260, 14, 190, C.steel) + r(470, 260, 12, 190, C.steel) + r(250, 260, 232, 10, C.steelDark) + forks(450, 436, 160) + r(300, 330, 14, 90, C.steelDark) + c(307, 322, 14, C.light) + wheel(300, 458, 18) + wheel(470, 458, 14) + pallet(468, 418, 130, 16) + box(484, 352, 100, 62),
  amr: () => r(250, 380, 260, 70, C.teal, 12) + r(290, 345, 160, 40, C.tealDark, 6) + c(370, 330, 14, C.light) + r(366, 300, 8, 32, C.steel) + p([[540, 400], [640, 400], [640, 410], [540, 410]], C.steel) + r(520, 260, 12, 200, C.steel) + r(535, 410, 110, 10, C.steel, 2) + wheel(300, 458, 18) + wheel(470, 458, 18) + pallet(540, 388, 120, 16) + box(556, 326, 88, 58) + `<path d="M345 305 q25 -30 50 0" fill="none" stroke="${C.light}" stroke-width="4"/>`,
  picking: () => r(300, 390, 190, 56, C.teal, 14) + r(330, 140, 140, 250, C.mid, 6, `stroke="${C.steel}" stroke-width="3"`) + [190, 250, 310].map((y) => r(340, y, 120, 8, C.steel) + box(348, y - 44, 44, 42) + box(398, y - 36, 52, 34, "#d3a56a")).join("") + c(330, 458, 18, C.deep) + c(460, 458, 18, C.deep) + r(390, 90, 22, 48, C.light, 4) + c(401, 74, 12, C.yellow),
  // ---- storage ---------------------------------------------------------------------------
  selective: () => [220, 400, 580].map((x) => upright(x, 90)).join("") + [380, 290, 200, 130].map((y) => beam(220, 580, y)).join("") + [[236, 340], [416, 340], [236, 250], [416, 250], [236, 160], [416, 160]].map(([x, y]) => pallet(x, y + 22, 150, 14) + box(x + 8, y - 20, 134, 42)).join("") + pallet(236, 430, 150, 14) + box(244, 394, 134, 38),
  drivein: () => [210, 590].map((x) => upright(x, 100)).join("") + [370, 260, 150].map((y) => r(210, y, 380, 8, C.orange, 2) + r(210, y + 10, 380, 4, C.steelDark)).join("") + [370, 260, 150].map((y) => [226, 316, 406, 496].map((x) => pallet(x, y - 42, 80, 12) + box(x + 4, y - 80, 72, 38)).join("")).join("") + l(150, 470, 250, 470, C.yellow, 5, 'stroke-dasharray="14 10"'),
  pushback: () => [210, 590].map((x) => upright(x, 90)).join("") + [380, 270, 160].map((y) => p([[210, y - 10], [590, y + 22], [590, y + 32], [210, y]], C.orange) + [0, 1, 2].map((i) => pallet(250 + i * 95, y - 6 + i * 8 - 28 + 28, 80, 12) + box(254 + i * 95, y - 46 + i * 8 + 28 - 28 + 4, 72, 36)).join("")).join(""),
  flow: () => [200, 600].map((x) => upright(x, 90)).join("") + [370, 250, 130].map((y) => p([[200, y - 20], [600, y + 30], [600, y + 42], [200, y - 8]], C.orange) + [...Array(11)].map((_, i) => c(220 + i * 36, y - 12 + i * 4.4, 5, C.light)).join("") + [0, 1, 2].map((i) => pallet(260 + i * 120, y - 22 + i * 14, 100, 12) + box(266 + i * 120, y - 62 + i * 14, 88, 40)).join("")).join(""),
  cantilever: () => [330, 520].map((x) => r(x - 10, 80, 20, 390, C.teal, 2)).join("") + [370, 280, 190].map((y) => r(250, y, 160, 10, C.orange, 2) + r(440, y, 160, 10, C.orange, 2)).join("") + [[250, 370], [440, 370], [250, 280], [440, 280]].map(([x, y], i) => [0, 1, 2].map((k) => r(x + 6, y - 20 - k * 13, 148, 11, i % 2 ? C.steel : C.light, 5)).join("")).join("") + r(240, 470 - 8, 380, 8, "#00000030"),
  shuttle: () => [220, 580].map((x) => upright(x, 120)).join("") + [250, 350].map((y) => r(220, y, 360, 10, C.orange) + [...Array(4)].map((_, i) => pallet(238 + i * 86, y - 34, 76, 12) + box(242 + i * 86, y - 70, 68, 36)).join("")).join("") + r(260, 232, 90, 18, C.teal, 4) + c(274, 254, 8, C.deep) + c(336, 254, 8, C.deep) + r(200, 120, 18, 350, C.steelDark) + l(100, 440, 220, 440, C.steelDark, 6),
  cube: () => r(140, 190, 520, 280, C.deep, 6, `stroke="${C.teal}" stroke-width="3"`) + [...Array(8)].map((_, i) => l(140 + (i + 1) * 65, 190, 140 + (i + 1) * 65, 470, C.teal, 2, 'opacity=".7"')).join("") + [...Array(4)].map((_, i) => l(140, 190 + (i + 1) * 56, 660, 190 + (i + 1) * 56, C.teal, 2, 'opacity=".7"')).join("") + [...Array(8)].map((_, i) => [...Array(5)].map((__, j) => ((i * 5 + j) % 3 === 0 ? r(146 + i * 65, 196 + j * 56, 53, 44, C.mid, 3) : r(146 + i * 65, 196 + j * 56, 53, 44, C.orange, 3, 'opacity=".85"'))).join("")).join("") + r(270, 150, 70, 36, C.teal, 6) + c(285, 190, 8, C.deep) + c(325, 190, 8, C.deep) + r(430, 150, 70, 36, C.light, 6),
  tote: () => [250, 550].map((x) => upright(x, 60)).join("") + [400, 330, 260, 190, 120].map((y) => r(250, y, 300, 6, C.steel) + [...Array(5)].map((_, i) => r(262 + i * 56, y - 36, 48, 34, i % 2 ? C.orange : C.light, 3)).join("")).join("") + r(300, 215, 60, 38, C.teal, 8) + c(312, 258, 7, C.deep) + c(348, 258, 7, C.deep) + r(580, 400, 130, 70, C.mid, 6, `stroke="${C.steel}" stroke-width="2"`) + r(596, 372, 60, 30, C.light, 4),
  miniload: () => [180, 620].map((x) => upright(x, 90)).join("") + [150, 230, 310, 390].map((y) => r(180, y, 440, 6, C.steel) + [...Array(8)].map((_, i) => r(192 + i * 52, y - 38, 44, 36, (i + y) % 3 ? C.carton : C.light, 3)).join("")).join("") + r(300, 270, 50, 30, C.teal, 5) + r(380, 90, 40, 380, C.steelDark, 3) + r(374, 330, 52, 36, C.teal, 6),
  conveyor: () => p([[120, 400], [680, 400], [700, 440], [140, 440]], C.steelDark) + r(120, 380, 560, 20, C.steel, 4) + [...Array(22)].map((_, i) => c(138 + i * 25, 390, 8, C.deep)).join("") + [150, 260, 400, 520].map((x, i) => box(x, 300 - (i % 2) * 6, 90 - i * 6, 80 + (i % 2) * 10)).join("") + [160, 340, 520, 640].map((x) => r(x, 440, 12, 30, C.steelDark)).join(""),
  belt: () => r(110, 370, 580, 34, "#1a2f39", 8) + r(110, 360, 580, 10, C.teal, 4) + c(120, 387, 24, C.steel) + c(680, 387, 24, C.steel) + [...Array(5)].map((_, i) => l(180 + i * 110, 372, 180 + i * 110, 402, "#0b1e27", 3)).join("") + [140, 300, 480].map((x, i) => box(x, 300 - i * 4, 90 - i * 10, 60 + i * 4, i === 1 ? "#d3a56a" : C.carton)).join("") + [160, 340, 520, 640].map((x) => r(x, 404, 12, 66, C.steelDark)).join("") + r(110, 340, 580, 6, C.yellow),
  palletizer: () => r(240, 440, 140, 30, C.steelDark, 4) + r(290, 380, 40, 64, C.teal, 6) + r(280, 350, 60, 40, C.tealDark, 8) + l(310, 360, 400, 220, C.teal, 22) + l(400, 220, 520, 200, C.tealDark, 18) + c(310, 358, 20, C.steel) + c(400, 220, 18, C.steel) + c(520, 200, 12, C.steel) + r(510, 200, 14, 60, C.steelDark) + r(490, 258, 56, 10, C.steelDark, 2) + box(494, 220, 48, 36) + pallet(520, 448, 160, 18) + [0, 1, 2].map((i) => [0, 1].map((k) => box(530 + k * 70, 398 - i * 44, 62, 42, i % 2 ? "#d3a56a" : C.carton)).join("")).join(""),
  // ---- safety ----------------------------------------------------------------------------
  barrier: () => [190, 400, 610].map((x) => r(x - 14, 300, 28, 170, C.yellow, 6) + r(x - 24, 462, 48, 10, C.steelDark, 2)).join("") + r(176, 322, 448, 26, C.yellow, 13) + r(176, 392, 448, 26, C.yellow, 13) + r(176, 322, 448, 6, "#ffffff33") + r(176, 392, 448, 6, "#ffffff33") + [...Array(8)].map((_, i) => r(210 + i * 52, 326, 22, 18, "#1c1c1c", 2, 'opacity=".75"')).join(""),
  rackprotector: () => r(330, 70, 26, 400, C.teal, 2) + r(444, 70, 26, 400, C.teal, 2) + beam(356, 444, 250) + r(300, 340, 100, 130, C.yellow, 12) + r(296, 360, 108, 14, "#1c1c1c", 4, 'opacity=".7"') + r(296, 420, 108, 14, "#1c1c1c", 4, 'opacity=".7"') + r(460, 400, 160, 60, C.steelDark, 8) + r(470, 380, 120, 24, C.light, 4) + wheel(490, 462, 14),
  rollerbarrier: () => r(120, 120, 150, 350, C.steelDark, 4) + r(330, 410, 280, 56, C.yellow, 20) + [...Array(3)].map((_, i) => r(350 + i * 80, 420, 60, 36, "#1c1c1c", 14, 'opacity=".55"')).join("") + r(300, 462, 340, 8, C.steel, 2) + r(430, 300, 190, 90, C.teal, 8) + wheel(470, 400, 20) + wheel(590, 400, 20) + r(500, 250, 20, 54, C.light, 4),
};

const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
const labels = {
  reach: "Reach truck", counter: "Counterbalance forklift", vna: "Turret truck in a very narrow aisle", picker: "Order picker", stacker: "Pallet stacker",
  amr: "Autonomous forklift", picking: "Picking robot", selective: "Selective pallet racking", drivein: "Drive-in pallet racking", pushback: "Push-back pallet racking",
  flow: "Pallet flow racking", cantilever: "Cantilever racking", shuttle: "Pallet shuttle system", cube: "Cube storage grid with robots", tote: "Tote robot rack",
  miniload: "Shuttle storage for totes", conveyor: "Roller conveyor", belt: "Belt conveyor", palletizer: "Palletizing robot", barrier: "Flexible safety barrier",
  rackprotector: "Rack column protector", rollerbarrier: "Roller deflection barrier",
};
for (const [name, draw] of Object.entries(art)) fs.writeFileSync(path.join(out, `${name}.svg`), scene(draw(), labels[name]));
console.log(Object.keys(art).length, "illustrations in", out);
