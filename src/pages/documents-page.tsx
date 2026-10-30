import { useEffect, useRef, useState } from "react";
import { FileText, Save, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProject } from "@/features/projects/project-provider";
export default function DocumentsPage() {
  const { project, busy, save, upload, remove } = useProject(),
    [name, setName] = useState(""),
    file = useRef<HTMLInputElement>(null);
  useEffect(() => setName(project?.name ?? ""), [project?.name]);
  return (
    <div className="main-content">
      <div className="page-heading">
        <div>
          <h1>Project documents</h1>
          <label htmlFor="project-name" className="sr-only">
            Project name
          </label>
          <Input
            id="project-name"
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Button
          variant="outline"
          disabled={busy || !name.trim() || name === project?.name}
          onClick={() => void save(name.trim())}
        >
          <Save size={16} /> Save
        </Button>
      </div>
      <section className="panel documents-page">
        <div className="panel-heading">
          <h2>Project files</h2>
          <Button
            variant="outline"
            disabled={busy || !project}
            onClick={() => file.current?.click()}
          >
            <Upload size={16} /> Add documents
          </Button>
        </div>
        <p className="panel-description">
          Reference files for this project. PDF, TXT or CAD · 10 MB per file.
        </p>
        {project?.documents.map((d) => (
          <div className="document-row" key={d.id}>
            <FileText size={20} />
            <div className="document-info">
              <strong>{d.name}</strong>
              <span>
                {d.kind} · {Math.ceil(d.bytes / 1024)} KB
              </span>
              <small>{d.detail}</small>
            </div>
            <Button
              variant="ghost"
              disabled={busy}
              aria-label={"Remove " + d.name}
              onClick={() => void remove(d.id)}
            >
              <Trash2 size={16} />
            </Button>
          </div>
        ))}
        {!project?.documents.length && (
          <div className="empty-documents">
            <h3>No documents uploaded</h3>
            <p>Add a brief, specification or warehouse plan.</p>
          </div>
        )}
      </section>
      <input
        ref={file}
        type="file"
        accept=".pdf,.txt,.dwg,.dxf,.ifc,.step,.stp"
        multiple
        hidden
        onChange={(e) => {
          void upload(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </div>
  );
}
