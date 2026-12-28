import { Lock, Play } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/features/auth/auth-provider";
import { useArea } from "@/features/client-area/area";
import { fileLink, jobPicture, type MyFile } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import Window from "@/features/client-area/ui/window";
import Player from "@/features/client-area/viewers/player";

/** A video, which plays in a window with the address of the person on it. */
export default function VideoCard({ file }: { file: MyFile }) {
  const { user } = useAuth();
  const { t, date } = useLanguage();
  const job = useArea().jobs.find((item) => item.id === file.job_id)!;
  const [open, setOpen] = useState(false);
  const title = file.name.replace(/\.\w+$/, "");
  const facts = [job.name, file.published_on && date(file.published_on)].filter(Boolean).join(" · ");
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group overflow-hidden rounded-lg border border-border bg-card text-left transition hover:-translate-y-0.5 hover:border-ring"
      >
        <span className="relative block aspect-[3/2] overflow-hidden">
          <img src={jobPicture(job)} alt="" className="size-full object-cover brightness-75 transition duration-500 group-hover:scale-[1.03]" />
          <span className="absolute inset-0 m-auto grid size-13 place-items-center rounded-full bg-white text-brand-navy">
            <Play aria-hidden className="size-5" />
          </span>
        </span>
        <span className="block p-4">
          <span className="block font-heading text-base font-semibold break-words">{title}</span>
          <span className="text-xs text-muted-foreground">{facts}</span>
        </span>
      </button>
      {open && (
        <Window title={title} text={facts} width="medium" onClose={() => setOpen(false)}>
          <div className="relative aspect-video overflow-hidden rounded-md bg-black" onContextMenu={(event) => event.preventDefault()}>
            <Player src={fileLink(file.id)} />
            <span className="pointer-events-none absolute top-[14%] right-[6%] text-xs text-white/60">{user!.email}</span>
          </div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Lock aria-hidden className="size-4" /> {t("Plays only inside the portal, for signed-in users.")}
          </p>
        </Window>
      )}
    </>
  );
}
