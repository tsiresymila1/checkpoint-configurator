import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import DriveButton from "@/features/jobs/files/drive-button";
import FileRow from "@/features/jobs/files/file-row";
import UploadForm from "@/features/jobs/files/upload-form";
import Panel, { Empty } from "@/features/jobs/page/panel";
import type { JobFile } from "@/features/jobs/types";
import { useAction } from "@/features/jobs/use-action";

type Props = { jobId: string; fromZoho: boolean; files: JobFile[]; onChange: (files: JobFile[]) => void };

/** The documents, videos and 3D models. The client sees only the published ones. */
export default function FilesPanel({ jobId, fromZoho, files, onChange }: Props) {
  const [adding, setAdding] = useState(false);
  const [found, setFound] = useState("");
  const { busy, error, run } = useAction(onChange);
  const add = (
    <div className="flex flex-wrap justify-end">
      {fromZoho && <DriveButton jobId={jobId} busy={busy} run={run} onResult={setFound} />}
      <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAdding(true)}>
        <Plus /> Add files
      </Button>
    </div>
  );
  return (
    <Panel title="Files" action={add} error={error}>
      {found && <p role="status" className="pt-3 text-sm break-words text-muted-foreground">{found}</p>}
      {!files.length && <Empty>No file yet. A new file stays hidden from the client until you publish it.</Empty>}
      <ul>
        {files.map((file) => (
          <FileRow key={file.id} jobId={jobId} file={file} busy={busy} run={run} onChange={onChange} />
        ))}
      </ul>
      {adding && <UploadForm jobId={jobId} onSaved={onChange} onClose={() => setAdding(false)} />}
    </Panel>
  );
}
