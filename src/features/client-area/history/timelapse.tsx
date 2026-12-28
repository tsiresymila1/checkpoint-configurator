import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Line } from "@/features/client-area/history/lines";
import { useLanguage } from "@/features/client-area/language";

const EACH = 1400;

/** The photos one after the other, the oldest first: play, or drag the slider to go through time. */
export default function Timelapse({ photos }: { photos: Line[] }) {
  const { t, date } = useLanguage();
  const last = photos.length - 1;
  const [index, setIndex] = useState(last);
  const [playing, setPlaying] = useState(false);
  const shown = photos[Math.min(index, last)];

  useEffect(() => {
    if (!playing) return;
    if (index >= last) return setPlaying(false);
    const timer = setTimeout(() => setIndex(index + 1), EACH);
    return () => clearTimeout(timer);
  }, [playing, index, last]);

  function toggle() {
    if (!playing && index >= last) setIndex(0);
    setPlaying(!playing);
  }

  return (
    <figure>
      <div className="relative aspect-[16/9] overflow-hidden rounded-lg bg-muted">
        {photos.map((photo) => (
          <img
            key={photo.key}
            src={photo.photo}
            alt={photo === shown ? t(photo.title) : ""}
            aria-hidden={photo !== shown}
            className={`absolute inset-0 size-full object-cover transition-opacity duration-700 motion-reduce:transition-none ${photo === shown ? "" : "opacity-0"}`}
          />
        ))}
        <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-5 pt-12 pb-4 text-white">
          <span className="block text-sm opacity-90">{date(shown.day)}</span>
          <span className="block font-heading text-lg font-semibold">{t(shown.title)}</span>
        </figcaption>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button size="lg" className="px-4" onClick={toggle}>
          {playing ? <Pause aria-hidden /> : <Play aria-hidden />} {t(playing ? "Pause" : "Play the timelapse")}
        </Button>
        <input
          type="range"
          min={0}
          max={last}
          value={index}
          aria-label={t("Date of the photo")}
          aria-valuetext={date(shown.day)}
          onChange={(event) => {
            setPlaying(false);
            setIndex(Number(event.target.value));
          }}
          className="h-10 min-w-24 flex-1 cursor-pointer accent-brand-aqua"
        />
        <span className="text-sm text-muted-foreground tabular-nums">{index + 1} / {photos.length}</span>
      </div>
    </figure>
  );
}
