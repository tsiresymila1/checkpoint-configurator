import { CanvasTexture, SRGBColorSpace } from "three";

export function packagingTexture(kind: "wood" | "carton" | "top" | "bag") {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const c = canvas.getContext("2d")!;
  c.fillStyle =
    kind === "wood" ? "#b5966c" : kind === "bag" ? "#d7bd8e" : "#cba16f";
  c.fillRect(0, 0, 512, 512);
  // Deterministic grain avoids noisy flicker between regenerated previews.
  for (let i = 0; i < 160; i++) {
    const y = (i * 79) % 512;
    c.strokeStyle =
      kind === "wood" ? "rgba(75,47,24,.12)" : "rgba(100,65,30,.025)";
    c.lineWidth = kind === "wood" ? 1 + (i % 3) : 1;
    c.beginPath();
    c.moveTo(0, y);
    c.bezierCurveTo(130, y + (i % 9), 350, y - 3, 512, y + 2);
    c.stroke();
  }
  if (kind === "top") {
    c.fillStyle = "#dfba87";
    c.fillRect(225, 0, 62, 512);
    c.strokeStyle = "#a08054";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(256, 0);
    c.lineTo(256, 512);
    c.stroke();
    c.strokeStyle = "#b38b5c";
    c.strokeRect(3, 3, 506, 506);
  }
  if (kind === "carton") {
    c.fillStyle = "#dfba87";
    c.fillRect(225, 0, 62, 70);
    c.fillStyle = "#423a2b";
    c.font = "bold 56px Arial";
    c.fillText("↑↑", 36, 414);
    c.lineWidth = 4;
    c.strokeStyle = "#423a2b";
    c.beginPath();
    c.moveTo(152, 392);
    c.lineTo(152, 430);
    c.moveTo(130, 392);
    c.quadraticCurveTo(152, 355, 174, 392);
    c.closePath();
    c.stroke();
    c.fillStyle = "#eee7d7";
    c.fillRect(335, 330, 135, 105);
    c.fillStyle = "#3f3a32";
    for (let i = 0; i < 35; i++)
      c.fillRect(345 + i * 3.2, 350, 1 + (i % 3), 55);
    c.strokeStyle = "#b18a58";
    c.lineWidth = 3;
    c.strokeRect(2, 2, 508, 508);
  }
  if (kind === "bag") {
    c.fillStyle = "rgba(245,229,190,.5)";
    c.fillRect(0, 18, 512, 12);
    c.fillRect(0, 482, 512, 12);
    c.setLineDash([5, 4]);
    c.strokeStyle = "#94784f";
    c.lineWidth = 2;
    for (const y of [24, 488]) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(512, y);
      c.stroke();
    }
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}
