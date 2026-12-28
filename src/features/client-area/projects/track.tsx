import type { MyStage } from "@/features/client-area/client-api";
import { useLanguage } from "@/features/client-area/language";
import StageTrack from "@/features/jobs/stages/stage-track";

/** The whole life of the project on one line. On a small screen, one sentence says the same. */
export default function Track({ stages }: { stages: MyStage[] }) {
  const { t } = useLanguage();
  if (!stages.length) return <p className="text-sm text-muted-foreground">{t("The stages will appear here.")}</p>;
  const index = stages.findIndex((stage) => stage.state === "current");
  const place = { n: index + 1, total: stages.length, name: t(stages[index]?.name ?? "") };
  const share = `${(100 * stages.filter((stage) => stage.done_on).length) / stages.length}%`;
  return (
    <>
      <div className="lg:hidden">
        <p className="text-sm">{index < 0 ? t("All stages are finished") : t("Stage {n} of {total}: {name}", place)}</p>
        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-border" aria-hidden>
          <div className="h-full bg-[#258f89]" style={{ width: share }} />
        </div>
      </div>
      <div className="hidden lg:block">
        <StageTrack label={t("Progress")} stages={stages.map((stage) => ({ ...stage, name: t(stage.name) }))} />
      </div>
    </>
  );
}
