/** A warehouse floor drawn in line: docks, office, staging, then the rows of racking. */
export default function FloorArt() {
  const at = (x: number, y: number, z = 0) => `${(x - y) * 0.866},${(x + y) * 0.5 - z}`,
    flat = (x: number, y: number, w: number, d: number, z = 0) => [at(x, y, z), at(x + w, y, z), at(x + w, y + d, z), at(x, y + d, z)].join(" "),
    block = (x: number, y: number, w: number, d: number, h: number, key: string) => (
      <g key={key}>
        <polygon points={[at(x, y + d), at(x + w, y + d), at(x + w, y + d, h), at(x, y + d, h)].join(" ")} fill="#1c6f73" />
        <polygon points={[at(x + w, y), at(x + w, y + d), at(x + w, y + d, h), at(x + w, y, h)].join(" ")} fill="#145a62" />
        <polygon points={flat(x, y, w, d, h)} fill="#36b7ac" />
      </g>
    );
  return (
    <svg viewBox="-150 -40 300 220" aria-hidden="true">
      <polygon points={flat(0, 0, 160, 160)} fill="#0d4759" stroke="#5f93a0" strokeWidth={0.8} />
      <polygon points={flat(0, 0, 44, 30)} fill="#6c93cf" />
      <polygon points={flat(48, 0, 112, 30)} fill="#d9a94e" />
      {[58, 78, 98, 118, 138].map((x) => <polygon key={x} points={flat(x, -13, 11, 13)} fill="#dfe8ea" />)}
      {[42, 66, 90, 114, 138].flatMap((y, row) => [0, 1, 2, 3, 4, 5].map((i) => block(8 + i * 24.6, y, 21, 9, 20 + ((row * 3 + i) % 3) * 4, `${row}-${i}`)))}
    </svg>
  );
}
