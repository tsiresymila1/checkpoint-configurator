import { Printer } from "lucide-react";
import { toString } from "qrcode";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import Window from "@/features/client-area/ui/window";
import { printElement } from "@/features/jobs/labels/print-element";
import type { Job, Label } from "@/features/jobs/types";

type Props = { label: Label; job: Job; onClose: () => void };

/** The label as it is printed. Its styles are on the elements, so the printed page has them too. */
export default function LabelWindow({ label, job, onClose }: Props) {
  const paper = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState("");
  const address = `${window.location.origin}/q/${label.id}`;
  useEffect(() => {
    void toString(address, { type: "svg", margin: 0, errorCorrectionLevel: "M" }).then(setCode);
  }, [address]);
  return (
    <Window title="Label to print" text={address} onClose={onClose}>
      <div
        ref={paper}
        style={{ background: "#fff", color: "#0f2a43", padding: 24, textAlign: "center", fontFamily: "Arial, sans-serif" }}
      >
        <div style={{ width: 200, margin: "0 auto 16px" }} dangerouslySetInnerHTML={{ __html: code }} />
        <p style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{label.place}</p>
        <p style={{ margin: "4px 0 12px", fontSize: 13 }}>{job.name}</p>
        <p style={{ margin: 0, fontSize: 13 }}>Scan for the documents and instructions</p>
        <p style={{ margin: 0, fontSize: 13 }}>Scannez pour les documents et les consignes</p>
      </div>
      <Button size="lg" disabled={!code} onClick={() => printElement(paper.current!)}>
        <Printer aria-hidden /> Print the label
      </Button>
    </Window>
  );
}
