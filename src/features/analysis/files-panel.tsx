import { FileSpreadsheet, FileText, FolderOpen, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ClientData } from "@/types";
import {
  describeProfile,
  isAnalyzable,
  type FileProfile,
  type SourceFile,
} from "./analysis-model";
import { MAX_FILES, type SampleSet } from "./analysis-client";

export type ProfileState = {
  state: "loading" | "done" | "error";
  profile?: FileProfile;
  error?: string;
};

function FileIcon({ ext }: { ext: string }) {
  const e = ext.toLowerCase();
  if (["xlsx", "xlsm", "xls"].includes(e))
    return <img className="an-file-icon" src="/brand/file-xlsx.svg" alt="" />;
  if (e === "pdf")
    return <img className="an-file-icon" src="/brand/file-pdf.svg" alt="" />;
  return e === "csv" || e === "tsv" ? (
    <FileSpreadsheet className="an-file-icon an-glyph" aria-hidden="true" />
  ) : (
    <FileText className="an-file-icon an-glyph" aria-hidden="true" />
  );
}

export function emptyFolders(scan: ClientData | null) {
  if (!scan) return [];
  const used = new Set(scan.files.map((f) => f.folder));
  return (
    scan.folders
      .map((f) => f.path)
      // Working folders such as .codex-build are not client data.
      .filter((path) => !path.split("/").some((part) => part.startsWith(".")))
      .filter(
        (path) =>
          ![...used].some(
            (folder) => folder === path || folder.startsWith(path + "/"),
          ),
      )
      .slice(0, 6)
  );
}

/** The files to analyze, in a column of their own so the answers stay at the top of the screen. */
export function FilesPanel({
  files,
  empty,
  selected,
  chosen,
  profiles,
  scan,
  hasDeal,
  sample,
  sets,
  setId,
  running,
  onToggle,
  onClear,
  onRead,
  onSample,
  onSet,
}: {
  files: SourceFile[];
  empty: string[];
  selected: Set<string>;
  chosen: SourceFile[];
  profiles: Record<string, ProfileState>;
  scan: ClientData | null;
  hasDeal: boolean;
  sample: boolean;
  sets: SampleSet[];
  setId: string;
  running: boolean;
  onToggle: (id: string) => void;
  onClear: () => void;
  onRead: () => void;
  onSample: (on: boolean) => void;
  onSet: (id: string) => void;
}) {
  const groups = new Map<string, SourceFile[]>();
  for (const file of files) {
    const folder = file.folder || "Client Data";
    groups.set(folder, [...(groups.get(folder) ?? []), file]);
  }
  const loading = chosen.some((f) => profiles[f.id]?.state === "loading");
  return (
    <aside className="an-side" aria-label="Data sources">
      <header>
        <h2>Files</h2>
        {files.length > 0 && (
          <span data-over={chosen.length > MAX_FILES}>
            {chosen.length} selected · max {MAX_FILES}
          </span>
        )}
      </header>
      {sample && (
        <div
          className="an-samples"
          role="radiogroup"
          aria-label="Sample data set"
        >
          {sets.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={item.id === setId}
              data-on={item.id === setId}
              disabled={running}
              onClick={() => onSet(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {!files.length && (
        <div className="an-empty">
          <p>
            {!scan
              ? "Client Data has not been scanned yet."
              : scan.status === "found"
                ? "No files yet. Folders appear as files are added to Client Data."
                : scan.message}
          </p>
          {!scan && !hasDeal && (
            <p>A CRM deal is needed to locate the project folder.</p>
          )}
          {sets.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => onSample(true)}>
              Use sample data
            </Button>
          )}
        </div>
      )}
      {[...groups].map(([folder, list]) => (
        <section key={folder} className="an-group">
          <h3 title={folder}>{folder}</h3>
          {list.map((file) => {
            const ok = isAnalyzable(file),
              on = selected.has(file.id) && ok,
              state = profiles[file.id];
            return (
              <div key={file.id} className="an-file-wrap">
                <button
                  type="button"
                  className="an-file"
                  data-on={on}
                  disabled={!ok || running}
                  aria-pressed={ok ? on : undefined}
                  onClick={() => onToggle(file.id)}
                >
                  <FileIcon ext={file.ext} />
                  <span>
                    <b title={file.name}>{file.name}</b>
                    <small>
                      {!ok
                        ? "Not analyzed yet"
                        : state?.state === "loading"
                          ? "Reading..."
                          : state?.state === "error"
                            ? state.error
                            : state?.profile
                              ? describeProfile(state.profile)
                              : file.ext.toUpperCase()}
                    </small>
                  </span>
                  <i className="an-check" aria-hidden="true" />
                </button>
                {state?.profile && (
                  <details className="an-cols">
                    <summary>Columns</summary>
                    {state.profile.tables.map((table) => (
                      <div key={table.name}>
                        {state.profile!.tables.length > 1 && (
                          <b>{table.name}</b>
                        )}
                        <ul>
                          {table.columns.map((column) => (
                            <li key={column.name}>
                              <span>{column.name}</span>
                              <em>{column.type}</em>
                              {column.nulls > 0 && (
                                <small>
                                  {column.nulls.toLocaleString("en-US")} empty
                                </small>
                              )}
                            </li>
                          ))}
                        </ul>
                        {table.truncated && (
                          <small>Only the first rows were read.</small>
                        )}
                      </div>
                    ))}
                  </details>
                )}
              </div>
            );
          })}
        </section>
      ))}
      {empty.map((folder) => (
        <div key={folder} className="an-file an-off">
          <FolderOpen className="an-file-icon an-glyph" aria-hidden="true" />
          <span>
            <b>{folder}</b>
            <small>Empty for now</small>
          </span>
          <i />
        </div>
      ))}
      <div className="an-source-actions">
        {chosen.length > 0 && (
          <>
            <Button
              variant="ghost"
              size="sm"
              disabled={loading || running}
              onClick={onRead}
            >
              {loading ? <Loader2 className="an-spin" /> : <FileSpreadsheet />}
              {chosen.every((f) => profiles[f.id]?.state === "done")
                ? "Read again"
                : "Read files"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={running}
              onClick={onClear}
            >
              Clear
            </Button>
          </>
        )}
        {sample ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={running}
            onClick={() => onSample(false)}
          >
            Leave sample data
          </Button>
        ) : (
          files.length > 0 &&
          sets.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              disabled={running}
              onClick={() => onSample(true)}
            >
              Use sample data
            </Button>
          )
        )}
      </div>
    </aside>
  );
}
