const MM_PER_INCH = 25.4;
const KG_PER_LB = 0.45359237;

/** The full load drawn as a block on its pallet, with the measures asked and their live values. */
export default function FullLoadDiagram({
  width,
  depth,
  totalHeight,
  weight,
  palletWidth,
  palletDepth,
  metric = false,
}: {
  /** All lengths in mm, the weight in kg. */
  width: number;
  depth: number;
  totalHeight: number;
  weight: number;
  palletWidth: number;
  palletDepth: number;
  metric?: boolean;
}) {
  const inch = (mm: number) => (Number.isFinite(mm) ? `${(mm / MM_PER_INCH).toLocaleString("en", { maximumFractionDigits: 1 })} in` : "—");
  const wt = Number.isFinite(weight) ? `${(metric ? weight : weight / KG_PER_LB).toLocaleString("en", { maximumFractionDigits: 0 })} ${metric ? "kg" : "lb"}` : "—";
  return (
    <svg className="full-load-diagram" viewBox="0 0 340 270" role="img" aria-label="Full load: load width, load depth, load height plus pallet, weight, pallet width and pallet depth">
      <g strokeLinejoin="round" strokeWidth="1.2">
        <polygon points="80,84 180,114 260,80 160,50" fill="#e6d5bb" stroke="#99764a" />
        <polygon points="80,84 180,114 180,204 80,174" fill="#d7bd8e" stroke="#99764a" />
        <polygon points="180,114 260,80 260,170 180,204" fill="#c4a574" stroke="#99764a" />
        <polygon points="80,174 180,204 180,224 80,194" fill="#b5966c" stroke="#7a5a35" />
        <polygon points="180,204 260,170 260,190 180,224" fill="#a07f55" stroke="#7a5a35" />
      </g>
      <g fontSize="11" fill="currentColor" textAnchor="middle">
        <text x="168" y="86" fontWeight="600">Weight</text>
        <text x="168" y="99" fontSize="10">{wt}</text>
        <text x="100" y="46">Load depth</text>
        <text x="100" y="58" fontWeight="600">{inch(depth)}</text>
        <text x="262" y="50">Load width</text>
        <text x="262" y="62" fontWeight="600">{inch(width)}</text>
        <text x="52" y="238">Pallet width</text>
        <text x="52" y="250" fontWeight="600">{inch(palletWidth)}</text>
        <text x="282" y="238">Pallet depth</text>
        <text x="282" y="250" fontWeight="600">{inch(palletDepth)}</text>
        <text transform="translate(22 140) rotate(-90)">Load height plus pallet</text>
        <text transform="translate(36 140) rotate(-90)" fontWeight="600">{inch(totalHeight)}</text>
      </g>
      <g stroke="currentColor" strokeWidth="1" fill="none" opacity=".6">
        <path d="M60 84v110M56 84h8M56 194h8" />
      </g>
    </svg>
  );
}
