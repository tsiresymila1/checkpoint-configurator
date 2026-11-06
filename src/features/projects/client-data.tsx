import { useState } from "react";
import { Download, Eye, FolderOpen, Loader2, RefreshCw } from "lucide-react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import type {
  ClientData,
  ClientDataFile,
  ZohoDeal,
  ZohoLink,
} from "@/types";

type Preview = {
  name: string;
  size: number;
  kind: "csv" | "xlsx" | "other";
  message?: string;
  rows?: string[][];
  total_rows?: number;
  sheets?: { name: string; total_rows: number; rows: string[][] }[];
};

const size = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1048576
      ? `${(bytes / 1024).toFixed(1)} KB`
      : `${(bytes / 1048576).toFixed(1)} MB`;

export function DealSummary({ deal }: { deal?: ZohoDeal | null }) {
  if (!deal) return <p>No CRM deal is linked to this project.</p>;
  const rows: [string, string | null][] = [
    ["Deal", deal.name],
    ["Deal number", deal.number],
    ["Pipeline", deal.pipeline],
    ["Stage", deal.stage],
    ["Account", deal.account],
    ["Owner", deal.owner],
    ["CRM ID", deal.id],
  ];
  return (
    <dl className="zoho-identifiers">
      {rows
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <div key={label} style={{ display: "contents" }}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
    </dl>
  );
}

function Rows({ rows }: { rows: string[][] }) {
  return (
    <div className="client-data-table">
      <table>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ClientDataSection({
  projectId,
  data,
  canRead,
  hasDeal,
  onScanned,
  onLink,
}: {
  projectId: string;
  data?: ClientData | null;
  canRead: boolean;
  hasDeal: boolean;
  onScanned: (value: ClientData) => void;
  /** Called with the project's refreshed Zoho link when scanning had to look the CRM deal up. */
  onLink?: (link: ZohoLink) => void;
}) {
  const [scanning, setScanning] = useState(false),
    [error, setError] = useState(""),
    [opening, setOpening] = useState(""),
    [preview, setPreview] = useState<Preview | null>(null);
  const base = `/projects/${projectId}/zoho/client-data`;
  async function scan() {
    setScanning(true);
    setError("");
    try {
      const value = await api<ClientData>(base + "/refresh", json({}));
      onScanned(value);
      if (!hasDeal && onLink)
        onLink(await api<ZohoLink>(`/projects/${projectId}/zoho`));
      // Other screens showing this project's Client Data (Data Analysis) stay in sync.
      window.dispatchEvent(
        new CustomEvent("client-data:scanned", { detail: { projectId, value } }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setScanning(false);
    }
  }
  async function open(file: ClientDataFile) {
    setOpening(file.id);
    setError("");
    setPreview(null);
    try {
      setPreview(
        await api<Preview>(`${base}/files/${encodeURIComponent(file.id)}/preview`),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOpening("");
    }
  }
  const folders = [...new Set((data?.files ?? []).map((f) => f.folder))];
  const emptyFolders = (data?.folders ?? [])
    .map((f) => f.path)
    .filter((path) => !folders.includes(path));
  return (
    <section>
      <h3>Client Data</h3>
      {!canRead ? (
        <p>Reading Client Data requires the Data & Operation Analysis tool on your account.</p>
      ) : (
        <>
          {data?.path && (
            <p
              className="form-note"
              style={{ display: "flex", alignItems: "center", gap: 6 }}
            >
              <FolderOpen size={13} aria-hidden="true" />
              {data.path.join(" / ")}
            </p>
          )}
          {data && <p>{data.message}</p>}
          {!data && !scanning && (
            <p>
              {hasDeal
                ? "Not scanned yet."
                : "No CRM deal is linked yet. Scanning looks it up in Zoho first."}
            </p>
          )}
          {scanning && (
            <div className="zoho-loading" role="status" aria-live="polite">
              <Loader2 size={16} className="spin" aria-hidden="true" />
              <span>Scanning WorkDrive (this can take up to 30 seconds)...</span>
            </div>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          {folders.map((folder) => (
            <div key={folder || "."} className="client-data-folder">
              <strong>{folder || "Client Data"}</strong>
              <ul className="zoho-references">
                {data!.files
                  .filter((f) => f.folder === folder)
                  .map((file) => (
                    <li key={file.id}>
                      <div>
                        <span>{file.name}</span>
                      </div>
                      <span className="client-data-actions">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Preview ${file.name}`}
                          title="Read and preview"
                          disabled={!!opening}
                          onClick={() => void open(file)}
                        >
                          {opening === file.id ? (
                            <Loader2 size={15} className="spin" />
                          ) : (
                            <Eye size={15} />
                          )}
                        </Button>
                        <a
                          className="client-data-download"
                          aria-label={`Download ${file.name}`}
                          title="Download"
                          href={`/api${base}/files/${encodeURIComponent(file.id)}/download`}
                        >
                          <Download size={15} />
                        </a>
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
          {emptyFolders.length > 0 && (
            <p className="form-note">Empty folders: {emptyFolders.join(", ")}</p>
          )}
          {data?.truncated && (
            <p className="form-note">
              The scan reached its size limit; some folders or files are not
              listed.
            </p>
          )}
          {preview && (
            <div className="client-data-preview" aria-label="File preview">
              <strong>
                {preview.name} <small>({size(preview.size)})</small>
              </strong>
              {preview.kind === "csv" && preview.rows && (
                <>
                  <small>
                    {preview.total_rows} row(s); first {preview.rows.length}{" "}
                    shown
                  </small>
                  <Rows rows={preview.rows} />
                </>
              )}
              {preview.kind === "xlsx" &&
                preview.sheets?.map((sheet) => (
                  <div key={sheet.name}>
                    <small>
                      Sheet {sheet.name}: {sheet.total_rows} row(s); first{" "}
                      {sheet.rows.length} shown
                    </small>
                    <Rows rows={sheet.rows} />
                  </div>
                ))}
              {preview.kind === "other" && <p>{preview.message}</p>}
            </div>
          )}
          <div>
            <Button
              type="button"
              variant="outline"
              disabled={scanning}
              onClick={() => void scan()}
            >
              <RefreshCw size={15} />{" "}
              {data ? "Scan Client Data again" : "Scan Client Data"}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
