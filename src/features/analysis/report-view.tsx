import { useMemo, useState, type ReactNode } from "react";
import { Download, Table2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChartView, colour } from "./charts";
import { Info } from "./info";
import {
  chartTable,
  toCsv,
  type AnalysisResult,
  type ReportBlock,
} from "./analysis-model";

type Block<T extends ReportBlock["type"]> = Extract<ReportBlock, { type: T }>;

function save(name: string, table: { head: string[]; body: string[][] }) {
  const url = URL.createObjectURL(
    new Blob(["﻿" + toCsv(table)], { type: "text/csv" }), // the mark lets Excel read the accents
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileName = (title: string) =>
  (title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // é stays an e in the file name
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

function ChartCard({ block, wide }: { block: Block<"chart">; wide: boolean }) {
  const [table, setTable] = useState(false);
  const data = useMemo(() => chartTable(block.chart), [block.chart]);
  const { chart } = block;
  return (
    <article className={wide ? "an-chart an-wide" : "an-chart"}>
      <div className="an-head">
        <h2>
          {block.title}
          {block.insight && <Info label="What to notice">{block.insight}</Info>}
        </h2>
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
    <article className="an-chart an-wide">
      <div className="an-head">
        <h2>
          {block.title}
          {block.total_rows > block.rows.length && (
            <Info label="Rows shown">
              Showing {block.rows.length} of{" "}
              {block.total_rows.toLocaleString("en-US")} rows.
            </Info>
          )}
        </h2>
        <span />
        <Tools
          onDownload={() =>
            save(fileName(block.title), { head: block.head, body: block.rows })
          }
        />
      </div>
      <DataTable head={block.head} rows={block.rows} />
    </article>
  );
}

export function ReportView({
  result,
  meta,
  actions,
}: {
  result: AnalysisResult;
  /** The line under the title (files, queries, model, age); the default describes the files read. */
  meta?: ReactNode;
  actions?: ReactNode;
}) {
  const { report } = result;
  const kpis = report.blocks.filter((b): b is Block<"kpi"> => b.type === "kpi");
  // A dashboard: the charts side by side, then the tables, then the notes. A lone chart, or the
  // odd one out, takes the whole row.
  const charts = report.blocks.filter(
      (b): b is Block<"chart"> => b.type === "chart",
    ),
    tables = report.blocks.filter(
      (b): b is Block<"table"> => b.type === "table",
    ),
    texts = report.blocks.filter((b): b is Block<"text"> => b.type === "text"),
    unavailable = report.blocks.filter(
      (b): b is Block<"unavailable"> => b.type === "unavailable",
    );
  const hasDetails =
    texts.length > 0 ||
    report.questions.length > 0 ||
    report.assumptions.length > 0 ||
    report.queries.length > 0;
  return (
    <article className="an-report">
      <div className="an-report-head">
        <div>
          <h2>
            {report.title}
            <Info label="About this analysis">
              {meta ?? (
                <ul className="an-facts">
                  <li>
                    <b>Files</b>
                    {result.files.join(", ")}
                  </li>
                  {result.usage && (
                    <li>
                      <b>Queries</b>
                      {result.usage.queries}
                    </li>
                  )}
                  {result.model && (
                    <li>
                      <b>Model</b>
                      {result.model}
                    </li>
                  )}
                </ul>
              )}
            </Info>
          </h2>
        </div>
        {actions && <div className="an-report-actions">{actions}</div>}
      </div>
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
      <div className="an-cards">
        {charts.map((block, i) => (
          <ChartCard
            key={`c${i}`}
            block={block}
            wide={charts.length % 2 === 1 && i === charts.length - 1}
          />
        ))}
        {tables.map((block, i) => (
          <TableCard key={`t${i}`} block={block} />
        ))}
        {unavailable.map((block, i) => (
          <section key={i} className="an-unavailable an-wide" role="note">
            <TriangleAlert aria-hidden="true" />
            <div>
              <b>{block.what}</b>
              <p>{block.why}</p>
            </div>
          </section>
        ))}
      </div>
      {hasDetails && (
        <details className="an-more">
          <summary>
            <span>Details</span>
            <span className="an-more-counts">
              {report.questions.length > 0 && (
                <em data-warn>{report.questions.length} to confirm</em>
              )}
              {report.assumptions.length > 0 && (
                <em>{report.assumptions.length} assumptions</em>
              )}
              {report.queries.length > 0 && (
                <em>{report.queries.length} queries</em>
              )}
            </span>
          </summary>
          {texts.map((block, i) => (
            <section key={i} className="an-note">
              {block.heading && <h3>{block.heading}</h3>}
              <p>{block.body}</p>
            </section>
          ))}
          {report.questions.length > 0 && (
            <section className="an-confirm">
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
            </section>
          )}
          {report.assumptions.length > 0 && (
            <section className="an-confirm">
              <h3>Assumptions</h3>
              <ul>
                {report.assumptions.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </section>
          )}
          {report.queries.length > 0 && (
            <section className="an-confirm">
              <h3>How it was computed</h3>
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
            </section>
          )}
        </details>
      )}
    </article>
  );
}
