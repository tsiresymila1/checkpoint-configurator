import { Check, Info, Play } from "lucide-react";
import { Link } from "react-router";
import { useArea } from "@/features/client-area/area";
import FileRow from "@/features/client-area/documents/file-row";
import { newsOf, type News } from "@/features/client-area/home/news";
import { useLanguage } from "@/features/client-area/language";
import Card, { Quiet } from "@/features/client-area/ui/card";

export default function WhatIsNew() {
  const { t } = useLanguage();
  const area = useArea();
  const news = newsOf(area);
  return (
    <Card title="What is new">
      {!news.length && (
        <Quiet>{t("Documents, videos and instructions appear here as soon as your Checkpoint team shares them.")}</Quiet>
      )}
      {news.map((item) =>
        item.kind === "file" ? (
          <FileRow key={item.key} file={item.file!} job={area.jobs.length > 1 ? item.job : undefined} compact />
        ) : (
          <Line key={item.key} news={item} />
        ),
      )}
    </Card>
  );
}

const KINDS = {
  video: { icon: Play, tab: "videos" },
  note: { icon: Info, tab: "instructions" },
  stage: { icon: Check, tab: "summary" },
};

function Line({ news }: { news: News }) {
  const { t, date } = useLanguage();
  const { icon: Icon, tab } = KINDS[news.kind as keyof typeof KINDS];
  const title = news.kind === "video" ? news.title.replace(/\.\w+$/, "") : news.title;
  return (
    <Link
      to={`/my/projects/${news.job.id}?tab=${tab}`}
      className="flex items-center gap-3 border-t border-border py-3 first:border-t-0 hover:underline [h2+&]:border-t-0"
    >
      <Icon aria-hidden className="size-5 shrink-0 text-brand-aqua-ink" />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{news.kind === "stage" ? t("Stage finished: {name}", { name: t(title) }) : title}</span>
        <span className="text-xs text-muted-foreground">{news.job.name} · {date(news.day)}</span>
      </span>
    </Link>
  );
}
