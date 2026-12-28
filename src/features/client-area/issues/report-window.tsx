import { useState } from "react";
import type { Field } from "@/components/form-field";
import { useArea } from "@/features/client-area/area";
import { fileLink, reportProblem, UPLOADS, type MyJob } from "@/features/client-area/client-api";
import { isDrawing } from "@/features/client-area/documents/file-kinds";
import Drawing, { type Spot } from "@/features/client-area/issues/drawing";
import { useLanguage } from "@/features/client-area/language";
import ActionWindow from "@/features/client-area/ui/action-window";
import { useNotice } from "@/features/client-area/ui/notice";
import { sendPieces } from "@/features/jobs/files/send-pieces";

const PHOTO: Field = { name: "photo", label: "Photo (optional)", type: "file", accept: ".jpg,.jpeg,.png,.webp", single: true };

export default function ReportWindow({ jobs, onClose }: { jobs: MyJob[]; onClose: () => void }) {
  const { t } = useLanguage();
  const { files, change } = useArea();
  const notify = useNotice();
  const [jobId, setJobId] = useState(jobs[0].id);
  const [drawingId, setDrawingId] = useState("");
  const [spot, setSpot] = useState<Spot>();
  const drawings = files.filter((file) => file.job_id === jobId && isDrawing(file));
  const drawing = drawings.find((file) => file.id === drawingId);

  function chooseJob(id: string) {
    setJobId(id);
    chooseDrawing("");
  }
  function chooseDrawing(id: string) {
    setDrawingId(id);
    setSpot(undefined);
  }
  async function send({ zone, text }: Record<string, string>, form: FormData) {
    const photo = form.get("photo") as File;
    const upload = photo.size ? await sendPieces(UPLOADS, photo) : undefined;
    change(await reportProblem(jobId, { zone, text, photo: upload, file_id: drawing?.id, ...(drawing && spot) }));
    notify("Thank you. Your Checkpoint team sees your report in the portal.");
  }

  const project: Field = {
    name: "project",
    label: "Project",
    type: "select",
    value: jobId,
    onChange: chooseJob,
    options: jobs.map((job) => ({ value: job.id, label: [job.name, job.city].filter(Boolean).join(", ") })),
  };
  const drawingField: Field = {
    name: "drawing",
    label: "Related drawing (optional)",
    type: "select",
    value: drawingId,
    onChange: chooseDrawing,
    options: [{ value: "", label: "None" }, ...drawings.map((file) => ({ value: file.id, label: file.name }))],
  };
  return (
    <ActionWindow
      title="Report a problem"
      text="Your Checkpoint team follows it up in the portal."
      submit="Send report"
      wide={Boolean(drawing)}
      onSubmit={send}
      onClose={onClose}
      fields={[
        ...(jobs.length > 1 ? [project] : []),
        { name: "zone", label: "Where? (aisle, bay, zone)", placeholder: "Aisle 4, bay 2" },
        { name: "text", label: "What is the problem?", type: "textarea", required: true },
        PHOTO,
        ...(drawings.length ? [drawingField] : []),
      ]}
    >
      {drawing && (
        <div className="grid gap-2">
          <p className="text-sm font-medium">{t("Mark the spot")}</p>
          <Drawing key={drawing.id} src={fileLink(drawing.id)} name={drawing.name} spot={spot} onPick={setSpot} />
          <p className="text-xs text-muted-foreground">
            {t(spot ? "Position saved. Click again to move it." : "Click on the drawing where the problem is (optional).")}
          </p>
        </div>
      )}
    </ActionWindow>
  );
}
