import { useMemo, useState } from "react";
import { Download, Table2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChartView, colour } from "./charts";
import {
  chartTable,
  toCsv,
  type AnalysisResult,
  type ReportBlock,
} from "./analysis-model";

type Block<T extends ReportBlock["type"]> = Extract<ReportBlock, { type: T }>;

function save(name: string, table: { head: string[]; body: string[][] }) {
  const url = URL.createObjectURL(
    new Blob([toCsv(table)], { type: "text/csv" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileName = (title: string) =>
  (title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "chart") + ".csv";

function Tools({
  table,
  onToggle,
  onDownload,
}: {
  table?: boolean;
  onToggle?: () => void;
  onDownload: () => void;
}) {
  return (
    <div className="an-tools">
      {onToggle && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={table ? "Show chart" : "Show table"}
          aria-pressed={table}
          title={table ? "Show chart" : "Show table"}
          onClick={onToggle}
        >
          <Table2 />
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Download CSV"
        title="Download CSV"
        onClick={onDownload}
      >
        <Download />
      </Button>
    </div>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="an-table-wrap">
      <table className="an-table">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((value, j) => (
                <td key={j}>{value}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChartCard({ block, main }: { block: Block<"chart">; main: boolean }) {
  const [table, setTable] = useState(false);
  const data = useMemo(() => chartTable(block.chart), [block.chart]);
  const { chart } = block;
  return (
    <article className="an-chart" data-main={main}>
      <div className="an-head">
        <h2>{block.title}</h2>
        {chart.kind !== "donut" && chart.series.length > 1 ? (
          <div className="an-legend" aria-label="Legend">
            {chart.series.map((s, i) => (
              <span key={s.name}>
                <i style={{ background: colour(i) }} />
                {s.name}
              </span>
            ))}
          </div>
        ) : (
          <span />
        )}
        <Tools
          table={table}
          onToggle={() => setTable((v) => !v)}
          onDownload={() => save(fileName(block.title), data)}
        />
      </div>
      {block.insight && <p className="an-why">{block.insight}</p>}
      {table ? (
        <DataTable head={data.head} rows={data.body} />
      ) : (
        <ChartView chart={chart} unit={block.unit} />
      )}
    </article>
  );
}

function TableCard({ block }: { block: Block<"table"> }) {
  return (
    <article className="an-chart">
      <div className="an-head">
        <h2>{block.title}</h2>
        <span />
        <Tools
          onDownload={() =>
            save(fileName(block.title), { head: block.head, body: block.rows })
          }
        />
      </div>
      <DataTable head={block.head} rows={block.rows} />
      {block.total_rows > block.rows.length && (
        <p className="an-why">
          Showing {block.rows.length} of{" "}
          {block.total_rows.toLocaleString("en-US")} rows.
        </p>
      )}
    </article>
  );
}

export function ReportView({ result }: { result: AnalysisResult }) {
  const { report } = result;
  const kpis = report.blocks.filter((b): b is Block<"kpi"> => b.type === "kpi");
  const others = report.blocks.filter((b) => b.type !== "kpi");
  return (
    <article className="an-report">
      <h2>{report.title}</h2>
      <p className="an-meta">
        From {result.files.length} file{result.files.length === 1 ? "" : "s"}
        {result.usage ? ` · ${result.usage.queries} queries` : ""}
        {result.model ? ` · ${result.model}` : ""}
        {result.sample ? " · sample numbers, not from your files" : ""}
      </p>
      <p className="an-summary">{report.summary}</p>
      {kpis.length > 0 && (
        <div className="an-nums">
          {kpis.map((kpi, i) => (
            <div key={i}>
              <small>{kpi.label}</small>
              <span className="an-num">{kpi.value}</span>
              {kpi.note && <small>{kpi.note}</small>}
            </div>
          ))}
        </div>
      )}
      {others.map((block, i) => {
        if (block.type === "chart") {
          return <ChartCard key={i} block={block} main={i === 0} />;
        }
        if (block.type === "table") return <TableCard key={i} block={block} />;
        if (block.type === "text")
          return (
            <section key={i} className="an-note">
              {block.heading && <h3>{block.heading}</h3>}
              <p>{block.body}</p>
            </section>
          );
        if (block.type === "unavailable")
          return (
            <section key={i} className="an-unavailable" role="note">
              <TriangleAlert aria-hidden="true" />
              <div>
                <b>{block.what}</b>
                <p>{block.why}</p>
              </div>
            </section>
          );
        return null;
      })}
      {(report.questions.length > 0 || report.assumptions.length > 0) && (
        <section className="an-confirm">
          {report.questions.length > 0 && (
            <>
              <h3>To confirm</h3>
              <ul>
                {report.questions.map((q) => (
                  <li key={q.topic + q.question}>
                    <b>{q.question}</b>
                    <small>
                      Assumed: {q.assumed}
                      {q.options.length
                        ? ` · Options: ${q.options.join(", ")}`
                        : ""}
                    </small>
                  </li>
                ))}
              </ul>
            </>
          )}
          {report.assumptions.length > 0 && (
            <>
              <h3>Assumptions</h3>
              <ul>
                {report.assumptions.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
      {report.queries.length > 0 && (
        <details className="an-how">
          <summary>
            How it was computed
            <span>{report.queries.length} queries</span>
          </summary>
          <ol className="an-queries">
            {report.queries.map((q) => (
              <li key={q.id}>
                <b>{q.purpose}</b>
                <small>
                  {q.row_count.toLocaleString("en-US")} rows · {q.ms} ms
                </small>
                <pre>{q.sql}</pre>
              </li>
            ))}
          </ol>
        </details>
      )}
    </article>
  );
}
