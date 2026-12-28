import * as THREE from "three";

/** Every surface of the 3D warehouse is drawn here once, in a canvas: nothing to download, nothing to license. */
const made = new Map<string, THREE.CanvasTexture>();

/** A repeatable noise: the same warehouse looks the same at every visit. */
export function noise(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** The picture at every half size, down to one pixel. Made here rather than by the graphics card: some of them left the
 *  small sizes black, and a floor seen from far turned dark. */
function smaller(canvas: HTMLCanvasElement) {
  const all = [canvas];
  for (let last = canvas; last.width > 1 || last.height > 1; last = all.at(-1)!) {
    const next = document.createElement("canvas");
    next.width = Math.max(1, last.width >> 1);
    next.height = Math.max(1, last.height >> 1);
    next.getContext("2d", { willReadFrequently: true })!.drawImage(last, 0, 0, next.width, next.height);
    all.push(next);
  }
  return all;
}

function draw(key: string, width: number, height: number, paint: (g: CanvasRenderingContext2D, random: () => number) => void, color = true) {
  let texture = made.get(key);
  if (texture) return texture;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext("2d", { willReadFrequently: true })!, noise(key.length * 7919 + 17));
  texture = new THREE.CanvasTexture(canvas);
  texture.mipmaps = smaller(canvas);
  texture.generateMipmaps = false;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  made.set(key, texture);
  return texture;
}
const speckle = (g: CanvasRenderingContext2D, random: () => number, size: number, count: number, ink: (n: number) => string, most: number) => {
  for (let i = 0; i < count; i++) {
    g.fillStyle = ink(random());
    const r = random() * most;
    g.beginPath();
    g.arc(random() * size, random() * size, r, 0, Math.PI * 2);
    g.fill();
  }
};

/** Polished concrete with its saw cuts: one tile is one slab panel. */
export const concrete = () =>
  draw("concrete", 1024, 1024, (g, random) => {
    g.fillStyle = "#b9bab6";
    g.fillRect(0, 0, 1024, 1024);
    speckle(g, random, 1024, 260, (n) => (n > 0.5 ? "rgba(255,255,255,.035)" : "rgba(60,62,60,.035)"), 150);
    speckle(g, random, 1024, 9000, (n) => (n > 0.5 ? "rgba(255,255,255,.10)" : "rgba(50,50,48,.12)"), 1.6);
    g.strokeStyle = "rgba(70,72,70,.55)";
    g.lineWidth = 3;
    g.strokeRect(0, 0, 1024, 1024);
  });

export const asphalt = () =>
  draw("asphalt", 512, 512, (g, random) => {
    g.fillStyle = "#7d8285";
    g.fillRect(0, 0, 512, 512);
    speckle(g, random, 512, 9000, (n) => (n > 0.5 ? "rgba(255,255,255,.07)" : "rgba(20,22,24,.10)"), 1.8);
  });

/** Ribbed insulated panels: light from the side of each rib. */
export const panel = () =>
  draw("panel", 256, 64, (g) => {
    const step = 32;
    for (let x = 0; x < 256; x += step) {
      const shade = g.createLinearGradient(x, 0, x + step, 0);
      shade.addColorStop(0, "#d3d9dc");
      shade.addColorStop(0.12, "#f4f6f7");
      shade.addColorStop(0.8, "#eceff1");
      shade.addColorStop(1, "#bfc7cb");
      g.fillStyle = shade;
      g.fillRect(x, 0, step, 64);
    }
  });

export const deck = () =>
  draw("deck", 64, 64, (g) => {
    const shade = g.createLinearGradient(0, 0, 64, 0);
    shade.addColorStop(0, "#c9ced1");
    shade.addColorStop(0.45, "#e6e9ea");
    shade.addColorStop(0.55, "#9aa3a8");
    shade.addColorStop(1, "#c9ced1");
    g.fillStyle = shade;
    g.fillRect(0, 0, 64, 64);
  });

/** Steel seen through: the web of a roof joist, or the bracing of a rack frame. White where there is steel. */
const lattice = (key: string, paint: (g: CanvasRenderingContext2D) => void, width = 256, height = 128) =>
  draw(key, width, height, (g) => {
    g.clearRect(0, 0, width, height);
    g.strokeStyle = g.fillStyle = "#ffffff";
    paint(g);
  });
export const joist = () =>
  lattice("joist", (g) => {
    g.fillRect(0, 0, 256, 15);
    g.fillRect(0, 113, 256, 15);
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(0, 8);
    g.lineTo(128, 120);
    g.lineTo(256, 8);
    g.stroke();
  });
export const bracing = () =>
  lattice("bracing", (g) => {
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(0, 6);
    g.lineTo(128, 6);
    g.moveTo(0, 250);
    g.lineTo(128, 132);
    g.moveTo(128, 132);
    g.lineTo(0, 6);
    g.stroke();
  }, 128, 256);
export const mesh = () =>
  lattice("mesh", (g) => {
    g.lineWidth = 3;
    for (let i = 0; i <= 128; i += 16) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 128);
      if (i % 32 === 0) (g.moveTo(0, i), g.lineTo(128, i));
      g.stroke();
    }
  }, 128, 128);

/** One face of a load: cartons stacked and strapped, or the same under stretch film. */
export const cartons = (wrapped = false) =>
  draw(`cartons-${wrapped}`, 256, 256, (g, random) => {
    const rows = 5, columns = 3, h = 256 / rows, w = 256 / columns;
    for (let r = 0; r < rows; r++)
      for (let c = -1; c <= columns; c++) {
        const x = c * w + (r % 2 ? w / 2 : 0), tone = 214 + random() * 32;
        g.fillStyle = `rgb(${tone},${tone},${tone})`;
        g.fillRect(x, r * h, w, h);
        g.fillStyle = "rgba(255,255,255,.28)";
        g.fillRect(x, r * h + h / 2 - 4, w, 8);
        g.strokeStyle = "rgba(40,28,14,.6)";
        g.lineWidth = 2.5;
        g.strokeRect(x, r * h, w, h);
        if (random() > 0.45) {
          g.fillStyle = "rgba(255,255,255,.9)";
          g.fillRect(x + w * 0.55, r * h + h * 0.6, w * 0.28, h * 0.26);
        }
      }
    if (!wrapped) return;
    g.fillStyle = "rgba(236,243,247,.42)";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 26; i++) {
      g.strokeStyle = `rgba(255,255,255,${0.15 + random() * 0.4})`;
      g.lineWidth = 1 + random() * 5;
      const y = random() * 256;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(256, y - 24 + random() * 48);
      g.stroke();
    }
  });

/** A sectional dock door, with its number above. */
export const dockDoor = () =>
  draw("dock-door", 256, 256, (g) => {
    g.fillStyle = "#eef1f2";
    g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 51) {
      g.fillStyle = "rgba(90,104,112,.55)";
      g.fillRect(0, y, 256, 3);
      g.fillStyle = "rgba(255,255,255,.9)";
      g.fillRect(0, y + 3, 256, 3);
    }
    for (const x of [44, 156]) {
      g.fillStyle = "#33424b";
      g.fillRect(x, 66, 56, 26);
      g.fillStyle = "#cfe4ef";
      g.fillRect(x + 4, 70, 48, 18);
    }
  });

/** Yellow and black at 45 degrees. */
export const hazard = () =>
  draw("hazard", 64, 64, (g) => {
    g.fillStyle = "#f2b90c";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#24282b";
    for (const x of [-64, 0, 64]) {
      g.beginPath();
      g.moveTo(x, 64);
      g.lineTo(x + 32, 64);
      g.lineTo(x + 96, 0);
      g.lineTo(x + 64, 0);
      g.fill();
    }
  });

/** Text on a plate: the name of an area, a dock number, a row sign. */
export function plate(text: string, note = "", ink = "#ffffff", ground = "#0b3a4a") {
  return draw(`plate|${text}|${note}|${ink}|${ground}`, 512, note ? 192 : 128, (g) => {
    g.fillStyle = ground;
    g.beginPath();
    g.roundRect(4, 4, 504, (note ? 192 : 128) - 8, 22);
    g.fill();
    g.fillStyle = ink;
    g.textAlign = "center";
    g.textBaseline = "middle";
    let size = 74;
    do g.font = `600 ${(size -= 4)}px Lexend, Arial, sans-serif`;
    while (g.measureText(text).width > 460 && size > 20);
    g.fillText(text, 256, note ? 72 : 66);
    if (note) {
      g.font = "400 44px Lexend, Arial, sans-serif";
      g.globalAlpha = 0.8;
      g.fillText(note, 256, 142);
    }
  });
}

/** The same picture at another scale. The picture is shared, the scale is not. */
export function tiled(texture: THREE.Texture, x: number, y: number) {
  const copy = texture.clone();
  copy.repeat.set(x, y);
  copy.needsUpdate = true;
  return copy;
}
