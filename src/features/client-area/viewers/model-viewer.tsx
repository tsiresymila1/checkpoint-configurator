import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/features/client-area/language";
import { toggleFullScreen } from "@/features/client-area/viewers/full-screen";
import { showModel, VIEWS, type Shown, type View } from "@/features/client-area/viewers/model/show-model";
import Waiting, { Failed } from "@/features/client-area/viewers/waiting";

const BUTTON = "bg-white text-slate-900 shadow-sm hover:bg-slate-100 aria-pressed:bg-brand-navy aria-pressed:text-white";

/** Drag to rotate, scroll to zoom, right-drag to move; ready-made views and full screen. */
export default function ModelViewer({ src, name }: { src: string; name: string }) {
  const { t } = useLanguage();
  const frame = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const shown = useRef<Shown>(undefined);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [percent, setPercent] = useState(0);
  const [turning, setTurning] = useState(false);

  useEffect(() => {
    let closed = false;
    const settle = (next: "ready" | "error") => () => void (!closed && setState(next));
    try {
      shown.current = showModel(host.current!, src, name, setPercent);
      shown.current.ready.then(settle("ready"), settle("error"));
    } catch {
      setState("error");
    }
    return () => {
      closed = true;
      shown.current?.close();
      shown.current = undefined;
    };
  }, [src, name]);

  function turn() {
    shown.current?.spin(!turning);
    setTurning(!turning);
  }

  return (
    <div>
      <div ref={frame} className="group/frame relative">
        <div
          ref={host}
          data-model={state}
          className="h-[60vh] w-full overflow-hidden rounded-md border border-border bg-[#e9eef3] group-fullscreen/frame:h-screen group-fullscreen/frame:rounded-none"
        />
        {state === "loading" && <Waiting text="Loading the 3D model…" percent={percent} className="text-slate-700" />}
        {state === "error" && (
          <Failed text="This 3D model could not be displayed. Download it to open it." className="text-slate-800" />
        )}
        {state === "ready" && (
          <div role="toolbar" aria-label={t("Views of the model")} className="absolute inset-x-3 bottom-3 flex flex-wrap justify-center gap-1.5">
            {(Object.keys(VIEWS) as View[]).map((view) => (
              <Button key={view} type="button" variant="secondary" size="sm" className={BUTTON} onClick={() => shown.current?.look(view)}>
                {t(view)}
              </Button>
            ))}
            <Button type="button" variant="secondary" size="sm" aria-pressed={turning} className={BUTTON} onClick={turn}>
              {t("Turn")}
            </Button>
            <Button type="button" variant="secondary" size="sm" className={BUTTON} onClick={() => toggleFullScreen(frame.current!)}>
              {t("Full screen")}
            </Button>
          </div>
        )}
      </div>
      {state === "ready" && (
        <p className="mt-2 text-xs text-muted-foreground">{t("Drag to rotate, scroll to zoom, right-drag to move.")}</p>
      )}
    </div>
  );
}
