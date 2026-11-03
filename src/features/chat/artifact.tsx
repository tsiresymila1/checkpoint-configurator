import { useState } from "react";
import { Download, Code2, Eye, Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogBody,
  DialogFooter,
} from "@/components/ui/dialog";

export function saveText(content: string, name: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function sandboxDocument(html: string) {
  const policy =
    "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'; frame-src 'none'";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:14px system-ui,sans-serif;margin:20px;color:#202627}*{box-sizing:border-box}img,svg,canvas{max-width:100%}</style></head><body>${html}</body></html>`;
}
export default function Artifact({ html }: { html: string }) {
  const [source, setSource] = useState(false),
    [large, setLarge] = useState(false);
  const frame = (
    <iframe
      title="Generated HTML preview"
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={sandboxDocument(html)}
    />
  );
  if (html.length > 200000)
    return (
      <p>HTML exceeds the preview limit. Ask for a smaller visualization.</p>
    );
  return (
    <section className="chat-artifact" aria-label="HTML artifact">
      <header>
        <span>
          <Code2 size={15} /> Interactive preview
        </span>
        <div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={source ? "Show preview" : "Show HTML source"}
            onClick={() => setSource(!source)}
          >
            {source ? <Eye size={15} /> : <Code2 size={15} />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Download HTML"
            onClick={() => saveText(html, "visualization.html", "text/html")}
          >
            <Download size={15} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Expand preview"
            onClick={() => setLarge(true)}
          >
            <Maximize2 size={15} />
          </Button>
        </div>
      </header>
      {source ? (
        <pre>
          <code>{html}</code>
        </pre>
      ) : (
        frame
      )}
      <Dialog open={large} onOpenChange={setLarge}>
        <DialogContent
          className="chat-artifact-modal"
          aria-describedby={undefined}
        >
          <DialogHeader>
            <DialogTitle>Interactive preview</DialogTitle>
          </DialogHeader>
          <DialogBody>{large && frame}</DialogBody>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>
    </section>
  );
}
