import { useState } from "react";
import Waiting, { Failed } from "@/features/client-area/viewers/waiting";

type Props = {
  src: string;
  alt: string;
  /** The classes of the frame, which keeps its place while the picture is loading. */
  frame?: string;
  className?: string;
  /** Without words, for a small picture. */
  quiet?: boolean;
};

export default function Picture({ src, alt, frame = "", className = "", quiet }: Props) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const ready = state === "ready";
  return (
    <span className={`relative block ${ready ? "" : "bg-muted"} ${frame}`}>
      <img
        src={src}
        alt={state === "error" ? "" : alt}
        onLoad={() => setState("ready")}
        onError={() => setState("error")}
        className={`${className} transition-opacity duration-300 ${ready ? "" : "opacity-0"}`}
      />
      {state === "loading" && !quiet && <Waiting text="Loading the picture…" className="text-muted-foreground" />}
      {state === "error" && <Failed text="This picture could not be displayed." className="text-muted-foreground" />}
    </span>
  );
}
