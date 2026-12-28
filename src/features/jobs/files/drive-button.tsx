import { FolderSync } from "lucide-react";
import { useState } from "react";
import { api, json } from "@/api";
import { Button } from "@/components/ui/button";
import type { JobFile } from "@/features/jobs/types";

type Answer = { added: number; updated: number; removed: number; skipped: string[]; files: JobFile[] };

type Props = {
  jobId: string;
  busy: boolean;
  run: (change: Promise<JobFile[]>) => Promise<void>;
  /** What was found, to show under the title. */
  onResult: (text: string) => void;
};

/** Takes the as-built drawings, the manuals and the spare parts lists from the WorkDrive folder of the deal. */
export default function DriveButton({ jobId, busy, run, onResult }: Props) {
  const [reading, setReading] = useState(false);
  async function read() {
    onResult("");
    const answer = await api<Answer>(`/jobs/${jobId}/drive`, json({}));
    onResult(summary(answer));
    return answer.files;
  }
  const start = () => {
    setReading(true);
    void run(read()).finally(() => setReading(false));
  };
  return (
    <Button variant="ghost" size="sm" disabled={busy} onClick={start}>
      <FolderSync /> {reading ? "Reading WorkDrive..." : "Check WorkDrive"}
    </Button>
  );
}

function summary({ added, updated, removed, skipped }: Answer) {
  const found = [added && `${added} new, to accept`, updated && `${updated} updated`, removed && `${removed} no longer there, now hidden`];
  const text = found.filter(Boolean).join(", ") || "Nothing new in WorkDrive";
  return `${text}.${skipped.length ? ` Not taken (too large, or a type that is not accepted): ${skipped.join(", ")}.` : ""}`;
}
