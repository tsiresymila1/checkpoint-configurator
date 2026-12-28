import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import FileRow from "@/features/jobs/files/file-row";
import UploadForm from "@/features/jobs/files/upload-form";
import Panel, { Empty } from "@/features/jobs/page/panel";
import type { JobFile } from "@/features/jobs/types";
import { useAction } from "@/features/jobs/use-action";

type Props = { jobId: string; files: JobFile[]; onChange: (files: JobFile[]) => void };

/** The documents, videos and 3D models. The client sees only the published ones. */
export default function FilesPanel({ jobId, files, onChange }: Props) {
  const [adding, setAdding] = useState(false);
  const { busy, error, run } = useAction(onChange);
  const add = (
    <Button variant="ghost" size="sm" disabled={busy} onClick={() => setAdding(true)}>
      <Plus /> Add files
    </Button>
  );
  return (
    <Panel title="Files" action={add} error={error}>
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
