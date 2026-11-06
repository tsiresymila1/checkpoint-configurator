import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { level, niceScale, type Chart } from "./analysis-model";

// Charts are plain SVG sized to their box. Colours come only from CSS variables
// (--an-c1.. and the app tokens), so light, dark and system themes apply on their own.

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });

function useBox(): [RefObject<HTMLDivElement | null>, { w: number; h: number }] {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setBox({ w: Math.round(width), h: Math.round(height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, box];
}

function useTip() {
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  return {
    show: (event: { clientX: number; clientY: number }, text: string) =>
      setTip({ x: event.clientX, y: event.clientY, text }),
    hide: () => setTip(null),
    node:
      tip &&
      createPortal(
        <div
          className="an-tip"
          role="tooltip"
          style={{
            left: Math.min(tip.x + 14, window.innerWidth - 190),
            top: tip.y + 14,
          }}
        >
          {tip.text}
        </div>,
        document.body,
      ),
  };
}

function Plot({
  label,
  children,
}: {
  label: string;
  children: (w: number, h: number) => ReactNode;
}) {
  const [ref, box] = useBox();
  return (
    <div className="an-plot" ref={ref}>
      {box.w > 40 && box.h > 40 && (
        <svg viewBox={`0 0 ${box.w} ${box.h}`} role="img" aria-label={label}>
          {children(box.w, box.h)}
        </svg>
      )}
    </div>
  );
}

function Grid({
  m,
  w,
  h,
  ticks,
  max,
  format,
}: {
  m: { l: number; r: number; t: number; b: number };
  w: number;
  h: number;
  ticks: number[];
  max: number;
  format: (v: number) => string;
}) {
  return (
    <>
      {ticks.map((v) => {
        const y = m.t + (h - m.t - m.b) * (1 - v / max);
        return (
          <g key={v}>
            <line className="an-grid" x1={m.l} x2={w - m.r} y1={y} y2={y} />
            <text x={m.l - 8} y={y + 4} textAnchor="end">
              {format(v)}
            </text>
          </g>
        );
      })}
    </>
  );
}

const colour = (index: number) => `var(--an-c${(index % 3) + 1})`;

export function GroupedBars({
  categories,
  series,
}: Extract<Chart, { kind: "bars" }>) {
  const tip = useTip();
  return (
    <>
      <Plot label="Grouped bars">
        {(w, h) => {
          const m = { l: 42, r: 8, t: 18, b: 22 },
            iw = w - m.l - m.r,
            ih = h - m.t - m.b,
            scale = niceScale(Math.max(...series.flatMap((s) => s.values))),
            y = (v: number) => m.t + ih - (v / scale.max) * ih,
            group = iw / categories.length,
            bw = Math.max(6, Math.min(30, (group - 16) / series.length - 2)),
            total = series.length * bw + (series.length - 1) * 2;
          return (
            <>
              <Grid m={m} w={w} h={h} ticks={scale.ticks} max={scale.max} format={fmt} />
              {categories.map((category, i) => {
                const cx = m.l + group * (i + 0.5);
                return (
                  <g key={category}>
                    {series.map((s, j) => {
                      const x = cx - total / 2 + j * (bw + 2),
                        v = s.values[i],
                        top = y(v),
                        base = m.t + ih,
                        r = Math.min(4, Math.max(0, (base - top) / 2)),
                        isMax = v === Math.max(...s.values);
                      return (
                        <g key={s.name}>
                          <path
                            className="an-bar"
                            fill={colour(j)}
                            style={{ animationDelay: `${(i * series.length + j) * 70}ms` }}
                            d={`M${x},${base}L${x},${top + r}Q${x},${top} ${x + r},${top}L${x + bw - r},${top}Q${x + bw},${top} ${x + bw},${top + r}L${x + bw},${base}Z`}
                            onMouseMove={(e) => tip.show(e, `${category} · ${s.name} ${fmt(v)}`)}
                            onMouseLeave={tip.hide}
                          />
                          {isMax && (
                            <text className="an-strong" x={x + bw / 2} y={top - 6} textAnchor="middle">
                              {fmt(v)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    <text x={cx} y={h - 5} textAnchor="middle">
                      {category}
                    </text>
                  </g>
                );
              })}
            </>
          );
        }}
      </Plot>
      {tip.node}
    </>
  );
}

export function LineSeries({ labels, values, unit }: Extract<Chart, { kind: "line" }>) {
  const tip = useTip(),
    [hover, setHover] = useState<number | null>(null);
  return (
    <>
      <Plot label={`${unit} by period`}>
        {(w, h) => {
          const m = { l: 40, r: 14, t: 18, b: 22 },
            iw = w - m.l - m.r,
            ih = h - m.t - m.b,
            n = values.length,
            scale = niceScale(Math.max(...values)),
            x = (i: number) => m.l + (n > 1 ? (i * iw) / (n - 1) : iw / 2),
            y = (v: number) => m.t + ih - (v / scale.max) * ih,
            shown = [...new Set([0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1])],
            last = n - 1;
          return (
            <>
              <Grid m={m} w={w} h={h} ticks={scale.ticks} max={scale.max} format={fmt} />
              <polyline
                className="an-line"
                points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
              />
              <circle className="an-dot" cx={x(last)} cy={y(values[last])} r="4" />
              <text className="an-strong" x={x(last)} y={y(values[last]) - 9} textAnchor="end">
                {fmt(values[last])}
              </text>
              {shown.map((i) => (
                <text key={i} x={x(i)} y={h - 5} textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}>
                  {labels[i]}
                </text>
              ))}
              {hover !== null && (
                <g>
                  <line className="an-cross" x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} />
                  <circle className="an-dot" cx={x(hover)} cy={y(values[hover])} r="4" />
                </g>
              )}
              <rect
                x={m.l}
                y={m.t}
                width={iw}
                height={ih}
                fill="transparent"
                onMouseMove={(e) => {
                  const box = e.currentTarget.getBoundingClientRect(),
                    i = Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last)));
                  setHover(i);
                  tip.show(e, `${labels[i]} · ${fmt(values[i])} ${unit.toLowerCase()}`);
                }}
                onMouseLeave={() => {
                  setHover(null);
                  tip.hide();
                }}
              />
            </>
          );
        }}
      </Plot>
      {tip.node}
    </>
  );
}

const OPACITY = [0.12, 0.28, 0.45, 0.62, 0.8, 1];

export function Heatmap({ rows, cols, values, unit }: Extract<Chart, { kind: "heat" }>) {
  const tip = useTip(),
    max = Math.max(...values.flat());
  return (
    <>
      <Plot label={`${unit} by ${rows.length} rows and ${cols.length} columns`}>
        {(w, h) => {
          const m = { l: 36, r: 2, t: 2, b: 20 },
            cw = (w - m.l - m.r) / cols.length,
            ch = (h - m.t - m.b) / rows.length;
          return (
            <>
              {rows.map((row, i) => (
                <g key={row}>
                  <text x={m.l - 8} y={m.t + ch * i + ch / 2 + 4} textAnchor="end">
                    {row}
                  </text>
                  {cols.map((col, j) => (
                    <rect
                      key={col}
                      className="an-cell"
                      x={m.l + cw * j + 1}
                      y={m.t + ch * i + 1}
                      width={Math.max(1, cw - 2)}
                      height={Math.max(1, ch - 2)}
                      rx="4"
                      fillOpacity={OPACITY[level(values[i][j], max)]}
                      onMouseMove={(e) => tip.show(e, `${row} · ${col} · ${fmt(values[i][j])} ${unit.toLowerCase()}`)}
                      onMouseLeave={tip.hide}
                    />
                  ))}
                </g>
              ))}
              {cols.map((col, j) => (
                <text key={col} x={m.l + cw * j + cw / 2} y={h - 5} textAnchor="middle">
                  {col}
                </text>
              ))}
            </>
          );
        }}
      </Plot>
      {tip.node}
    </>
  );
}

export function Curve({ points, zones, highlight }: Extract<Chart, { kind: "curve" }>) {
  return (
    <Plot label="Cumulative share of volume">
      {(w, h) => {
        const m = { l: 40, r: 14, t: 18, b: 22 },
          iw = w - m.l - m.r,
          ih = h - m.t - m.b,
          x = (p: number) => m.l + (p / 100) * iw,
          y = (c: number) => m.t + ih - (c / 100) * ih;
        return (
          <>
            <Grid m={m} w={w} h={h} ticks={[0, 50, 100]} max={100} format={(v) => `${v}%`} />
            {zones.map((zone, i) => {
              const from = i ? zones[i - 1].at : 0;
              return (
                <g key={zone.label}>
                  {zone.at < 100 && (
                    <line className="an-cross" x1={x(zone.at)} x2={x(zone.at)} y1={m.t} y2={m.t + ih} />
                  )}
                  <text className="an-strong" x={x((from + zone.at) / 2)} y={m.t + ih - 10} textAnchor="middle">
                    {zone.label}
                  </text>
                </g>
              );
            })}
            <polyline className="an-line" points={points.map(([p, c]) => `${x(p)},${y(c)}`).join(" ")} />
            <circle className="an-dot" cx={x(highlight.x)} cy={y(highlight.y)} r="4" />
            <text className="an-strong" x={x(highlight.x) + 10} y={y(highlight.y) + 16}>
              {highlight.label}
            </text>
            <text x={x(0)} y={h - 5}>0%</text>
            <text x={x(50)} y={h - 5} textAnchor="middle">50% of items</text>
            <text x={x(100)} y={h - 5} textAnchor="end">100%</text>
          </>
        );
      }}
    </Plot>
  );
}

export function ChartView({ chart }: { chart: Chart }) {
  switch (chart.kind) {
    case "bars":
      return <GroupedBars {...chart} />;
    case "line":
      return <LineSeries {...chart} />;
    case "heat":
      return <Heatmap {...chart} />;
    case "curve":
      return <Curve {...chart} />;
  }
}
