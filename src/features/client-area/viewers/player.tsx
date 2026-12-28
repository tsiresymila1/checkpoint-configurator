import { useState } from "react";
import Waiting, { Failed } from "@/features/client-area/viewers/waiting";

/** The browser says when it waits for more; this adds the first loading and the failure. */
export default function Player({ src }: { src: string }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const ready = () => setState("ready");
  return (
    <div className="size-full">
      <video
        src={src}
        controls
        controlsList="nodownload noplaybackrate"
        disablePictureInPicture
        playsInline
        onLoadedData={ready}
        onSuspend={ready}
        onPlay={ready}
        onError={() => setState("error")}
        className="size-full"
      />
      {state === "loading" && <Waiting text="Loading the video…" className="text-white/90" />}
      {state === "error" && (
        <Failed text="This video could not be played. Check your connection, then open it again." className="bg-black text-white/90" />
      )}
    </div>
  );
}
