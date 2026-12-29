import { useState } from "react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { sendFile } from "@/features/jobs/files/file-api";
import { listJobs } from "@/features/jobs/job-api";

type Props = { deal: string; name: string; build: () => Promise<BlobPart> };

/** Adds the 3D model of a design to the files of its project. The client sees it once the team publishes it. */
export default function SendModel({ deal, name, build }: Props) {
  const [state, setState] = useState<{ busy?: boolean; error?: string; jobId?: string }>({});

  async function send() {
    const number = (deal || window.prompt("Deal number of the project (for example D-0570)") || "").trim();
    if (!number) return;
    setState({ busy: true });
    try {
      const { items } = await listJobs(number, 1, 100);
      const job = items.find((item) => item.deal.toLowerCase() === number.toLowerCase());
      if (!job) throw new Error(`No project ${number} is open to you.`);
      const file = new File([await build()], `${name} ${new Date().toISOString().slice(0, 10)}.glb`);
      await sendFile(job.id, file, { name: file.name, category: "3D models", published: false }, () => undefined);
      setState({ jobId: job.id });
    } catch (reason) {
      setState({ error: (reason as Error).message });
    }
  }

  return (
    <>
      <Button variant="outline" disabled={state.busy} title="Adds the 3D model to the files of the project" onClick={send}>
        {state.busy ? "Sending…" : "Send to project"}
      </Button>
      {state.error && <p className="form-error" role="alert">{state.error}</p>}
      {state.jobId && (
        <p className="study-note" role="status">
          Added to the project. Only the team sees it until you publish it. <Link to={`/projects/${state.jobId}`}>Open the project</Link>
        </p>
      )}
    </>
  );
}
