import { useId } from "react";

type Chart = {
  type: "bar" | "line" | "pie";
  title: string;
  labels: string[];
  series: { name: string; values: number[] }[];
};
export function parseChart(source: string): Chart | null {
  try {
    const data = JSON.parse(source);
    if (
      !["bar", "line", "pie"].includes(data.type) ||
      typeof data.title !== "string" ||
      !Array.isArray(data.labels) ||
      !data.labels.length ||
      data.labels.length > 60 ||
      !data.labels.every((x: unknown) => typeof x === "string") ||
      !Array.isArray(data.series) ||
      !data.series.length ||
      data.series.length > 4
    )
      return null;
    if (
      !data.series.every(
        (s: any) =>
          typeof s.name === "string" &&
          Array.isArray(s.values) &&
          s.values.length === data.labels.length &&
          s.values.every(
            (v: unknown) =>
              typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 1e15,
          ),
      )
    )
      return null;
    if (
      data.type === "pie" &&
      (data.labels.length > 4 ||
        data.series.length !== 1 ||
        data.series[0].values.some((v: number) => v < 0) ||
        !data.series[0].values.some((v: number) => v > 0))
    )
      return null;
    return data;
  } catch {
    return null;
  }
}
const colors = ["#258b83", "#475b68", "#a3afb4", "#c8cecf"];
export default function ChartView({ source }: { source: string }) {
  const id = useId(),
    chart = parseChart(source);
  if (!chart)
    return (
      <pre className="chat-code">
        <code>{source}</code>
      </pre>
    );
  const width = 640,
    height = 290,
    left = 64,
    top = 22,
    bottom = 238,
    plot = 552;
  const values = chart.series.flatMap((s) => s.values),
    min = Math.min(0, ...values),
    max = Math.max(0, ...values),
    range = max - min || 1;
  const y = (v: number) => bottom - ((v - min) / range) * (bottom - top);
  let angle = -Math.PI / 2;
  const total = chart.series[0].values.reduce((a, b) => a + b, 0);
  return (
    <figure className="chat-chart">
      <figcaption id={id}>{chart.title}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={id}>
        {chart.type === "pie" ? (
          chart.series[0].values.map((value, i) => {
            if (!value) return null;
            const start = angle;
            angle += (value / total) * Math.PI * 2;
            const x1 = width / 2 + 105 * Math.cos(start),
              y1 = 135 + 105 * Math.sin(start),
              x2 = width / 2 + 105 * Math.cos(angle),
              y2 = 135 + 105 * Math.sin(angle);
            return value === total ? (
              <circle
                key={i}
                cx={width / 2}
                cy={135}
                r={105}
                fill={colors[i % 4]}
              />
            ) : (
              <path
                key={i}
                d={`M320 135 L${x1} ${y1} A105 105 0 ${value / total > 0.5 ? 1 : 0} 1 ${x2} ${y2} Z`}
                fill={colors[i % 4]}
                stroke="white"
              >
                <title>
                  {chart.labels[i]}: {value}
                </title>
              </path>
            );
          })
        ) : (
          <>
            {[0, 0.25, 0.5, 0.75, 1].map((t) => (
              <g key={t}>
                <line
                  x1={left}
                  x2={616}
                  y1={y(min + t * range)}
                  y2={y(min + t * range)}
                  stroke="#e6e9ea"
                />
                <text
                  x={left - 8}
                  y={y(min + t * range) + 4}
                  textAnchor="end"
                  fontSize={11}
                  fill="#626c70"
                >
                  {(min + t * range).toLocaleString(undefined, {
                    maximumFractionDigits: 1,
                    notation: "compact",
                  })}
                </text>
              </g>
            ))}
            {chart.series.map((s, j) =>
              chart.type === "line" ? (
                <polyline
                  key={j}
                  fill="none"
                  stroke={colors[j]}
                  strokeWidth={2}
                  points={s.values
                    .map(
                      (v, i) =>
                        `${left + (plot * (i + 0.5)) / chart.labels.length},${y(v)}`,
                    )
                    .join(" ")}
                />
              ) : (
                s.values.map((v, i) => {
                  const band = plot / chart.labels.length,
                    bar = (band * 0.75) / chart.series.length;
                  return (
                    <rect
                      key={`${j}-${i}`}
                      x={left + i * band + band * 0.125 + j * bar}
                      y={Math.min(y(0), y(v))}
                      width={bar}
                      height={Math.max(0.5, Math.abs(y(v) - y(0)))}
                      fill={colors[j]}
                    >
                      <title>
                        {chart.labels[i]} · {s.name}: {v}
                      </title>
                    </rect>
                  );
                })
              ),
            )}
            {chart.labels.map(
              (label, i) =>
                i % Math.max(1, Math.ceil(chart.labels.length / 7)) === 0 && (
                  <text
                    key={i}
                    x={left + (plot * (i + 0.5)) / chart.labels.length}
                    y={260}
                    textAnchor="middle"
                    fontSize={11}
                    fill="#626c70"
                  >
                    {label.slice(0, 18)}
                  </text>
                ),
            )}
          </>
        )}
      </svg>
      <div className="chat-chart-legend">
        {(chart.type === "pie"
          ? chart.labels
          : chart.series.map((s) => s.name)
        ).map((label, i) => (
          <span key={i}>
            <i style={{ background: colors[i % 4] }} />
            {label}
          </span>
        ))}
      </div>
      <details>
        <summary>View data</summary>
        <div className="chat-table">
          <table>
            <thead>
              <tr>
                <th>Label</th>
                {chart.series.map((s, i) => (
                  <th key={i}>{s.name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chart.labels.map((label, i) => (
                <tr key={i}>
                  <td>{label}</td>
                  {chart.series.map((s, j) => (
                    <td key={j}>{s.values[i].toLocaleString()}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
