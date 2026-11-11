import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { niceScale, type Chart, type Series } from "./analysis-model";

// Charts are plain SVG sized to their box. Colours come only from CSS variables
// (--an-c1.. and the app tokens), so light, dark and system themes apply on their own.

const fmt = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 1 });

function useBox(): [
  RefObject<HTMLDivElement | null>,
  { w: number; h: number },
] {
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
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(
    null,
  );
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

export const SERIES_COLOURS = 6;
export const colour = (index: number) =>
  `var(--an-c${(index % SERIES_COLOURS) + 1})`;

type Data = { categories: string[]; series: Series[] };

/** Every n-th category label, so labels never overlap. */
function labelEvery(count: number, width: number) {
  const fits = Math.max(1, Math.floor(width / 64));
  return Math.max(1, Math.ceil(count / fits));
}

export function GroupedBars({ categories, series }: Data) {
  const tip = useTip();
  return (
    <>
      <Plot label="Grouped bars">
        {(w, h) => {
          const m = { l: 46, r: 8, t: 18, b: 22 },
            iw = w - m.l - m.r,
            ih = h - m.t - m.b,
            scale = niceScale(Math.max(...series.flatMap((s) => s.values))),
            y = (v: number) => m.t + ih - (v / scale.max) * ih,
            group = iw / categories.length,
            bw = Math.max(2, Math.min(30, (group - 8) / series.length - 2)),
            total = series.length * bw + (series.length - 1) * 2,
            every = labelEvery(categories.length, iw);
          return (
            <>
              <Grid
                m={m}
                w={w}
                h={h}
                ticks={scale.ticks}
                max={scale.max}
                format={fmt}
              />
              {categories.map((category, i) => {
                const cx = m.l + group * (i + 0.5);
                return (
                  <g key={i}>
                    {series.map((s, j) => {
                      const x = cx - total / 2 + j * (bw + 2),
                        v = s.values[i],
                        top = y(v),
                        base = m.t + ih,
                        r = Math.min(4, Math.max(0, (base - top) / 2)),
                        isMax =
                          categories.length <= 12 &&
                          v === Math.max(...s.values);
                      return (
                        <g key={s.name}>
                          <path
                            className="an-bar"
                            fill={colour(j)}
                            style={{
                              animationDelay: `${Math.min(i, 20) * 40 + j * 40}ms`,
                            }}
                            d={`M${x},${base}L${x},${top + r}Q${x},${top} ${x + r},${top}L${x + bw - r},${top}Q${x + bw},${top} ${x + bw},${top + r}L${x + bw},${base}Z`}
                            onMouseMove={(e) =>
                              tip.show(e, `${category} · ${s.name} ${fmt(v)}`)
                            }
                            onMouseLeave={tip.hide}
                          />
                          {isMax && (
                            <text
                              className="an-strong"
                              x={x + bw / 2}
                              y={top - 6}
                              textAnchor="middle"
                            >
                              {fmt(v)}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    {i % every === 0 && (
                      <text x={cx} y={h - 5} textAnchor="middle">
                        {category}
                      </text>
                    )}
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

export function StackedBars({ categories, series }: Data) {
  const tip = useTip(),
    totals = categories.map((_, i) =>
      series.reduce((sum, s) => sum + s.values[i], 0),
    );
  return (
    <>
      <Plot label="Stacked bars">
        {(w, h) => {
          const m = { l: 46, r: 8, t: 18, b: 22 },
            iw = w - m.l - m.r,
            ih = h - m.t - m.b,
            scale = niceScale(Math.max(...totals)),
            y = (v: number) => m.t + ih - (v / scale.max) * ih,
            group = iw / categories.length,
            bw = Math.max(3, Math.min(44, group - 6)),
            every = labelEvery(categories.length, iw);
          return (
            <>
              <Grid
                m={m}
                w={w}
                h={h}
                ticks={scale.ticks}
                max={scale.max}
                format={fmt}
              />
              {categories.map((category, i) => {
                const cx = m.l + group * (i + 0.5);
                let acc = 0;
                return (
                  <g key={i}>
                    {series.map((s, j) => {
                      const from = y(acc),
                        to = y(acc + s.values[i]);
                      acc += s.values[i];
                      return (
                        <rect
                          key={s.name}
                          className="an-bar"
                          x={cx - bw / 2}
                          y={to}
                          width={bw}
                          height={Math.max(0, from - to)}
                          fill={colour(j)}
                          onMouseMove={(e) =>
                            tip.show(
                              e,
                              `${category} · ${s.name} ${fmt(s.values[i])} (total ${fmt(totals[i])})`,
                            )
                          }
                          onMouseLeave={tip.hide}
                        />
                      );
                    })}
                    {i % every === 0 && (
                      <text x={cx} y={h - 5} textAnchor="middle">
                        {category}
                      </text>
                    )}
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

export function MultiLine({ categories, series }: Data) {
  const tip = useTip(),
    [hover, setHover] = useState<number | null>(null),
    last = categories.length - 1;
  return (
    <>
      <Plot label="Lines over time">
        {(w, h) => {
          const m = { l: 46, r: 14, t: 18, b: 22 },
            iw = w - m.l - m.r,
            ih = h - m.t - m.b,
            n = categories.length,
            scale = niceScale(Math.max(...series.flatMap((s) => s.values))),
            x = (i: number) => m.l + (n > 1 ? (i * iw) / (n - 1) : iw / 2),
            y = (v: number) => m.t + ih - (v / scale.max) * ih,
            every = labelEvery(n, iw);
          return (
            <>
              <Grid
                m={m}
                w={w}
                h={h}
                ticks={scale.ticks}
                max={scale.max}
                format={fmt}
              />
              {series.map((s, j) => (
                <g key={s.name}>
                  <polyline
                    className="an-line"
                    style={{ stroke: colour(j) }}
                    points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
                  />
                  {series.length === 1 && (
                    <>
                      <circle
                        className="an-dot"
                        style={{ fill: colour(j) }}
                        cx={x(last)}
                        cy={y(s.values[last])}
                        r="4"
                      />
                      <text
                        className="an-strong"
                        x={x(last)}
                        y={y(s.values[last]) - 9}
                        textAnchor="end"
                      >
                        {fmt(s.values[last])}
                      </text>
                    </>
                  )}
                </g>
              ))}
              {categories.map(
                (label, i) =>
                  i % every === 0 && (
                    <text
                      key={i}
                      x={x(i)}
                      y={h - 5}
                      textAnchor={
                        i === 0 ? "start" : x(i) > w - 36 ? "end" : "middle"
                      }
                    >
                      {label}
                    </text>
                  ),
              )}
              {hover !== null && (
                <g>
                  <line
                    className="an-cross"
                    x1={x(hover)}
                    x2={x(hover)}
                    y1={m.t}
                    y2={m.t + ih}
                  />
                  {series.map((s, j) => (
                    <circle
                      key={s.name}
                      className="an-dot"
                      style={{ fill: colour(j) }}
                      cx={x(hover)}
                      cy={y(s.values[hover])}
                      r="4"
                    />
                  ))}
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
                    i = Math.max(
                      0,
                      Math.min(
                        last,
                        Math.round(((e.clientX - box.left) / box.width) * last),
                      ),
                    );
                  setHover(i);
                  tip.show(
                    e,
                    `${categories[i]} · ${series.map((s) => `${s.name} ${fmt(s.values[i])}`).join(" · ")}`,
                  );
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

export function Donut({ categories, series, unit }: Data & { unit: string }) {
  const values = series[0].values,
    total = values.reduce((a, b) => a + b, 0),
    radius = 38,
    circumference = 2 * Math.PI * radius;
  let offset = 0;
  return (
    <div className="an-donut">
      <svg
        viewBox="0 0 100 100"
        role="img"
        aria-label={`Share of ${unit || "total"}`}
      >
        {values.map((v, i) => {
          const length = total ? (v / total) * circumference : 0,
            piece = (
              <circle
                key={i}
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={colour(i)}
                strokeWidth="14"
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 50 50)"
              >
                <title>{`${categories[i]} · ${fmt(v)}`}</title>
              </circle>
            );
          offset += length;
          return piece;
        })}
        <text
          className="an-strong"
          x="50"
          y="51"
          textAnchor="middle"
          style={{ fontSize: 11 }}
        >
          {fmt(total)}
        </text>
        <text x="50" y="62" textAnchor="middle" style={{ fontSize: 5.5 }}>
          {unit || "total"}
        </text>
      </svg>
      <ul>
        {values.map((v, i) => (
          <li key={i}>
            <i style={{ background: colour(i) }} />
            <span>{categories[i]}</span>
            <b>{total ? Math.round((v / total) * 100) : 0}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChartView({ chart, unit }: { chart: Chart; unit: string }) {
  switch (chart.kind) {
    case "bars":
      return <GroupedBars {...chart} />;
    case "stacked":
      return <StackedBars {...chart} />;
    case "lines":
      return <MultiLine {...chart} />;
    case "donut":
      return <Donut {...chart} unit={unit} />;
  }
}
