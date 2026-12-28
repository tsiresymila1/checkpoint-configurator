import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "@/api";
import { lite, type ProjectCard } from "../api";
import { written } from "../domain/summary";
import type { Saved } from "../domain/types";

export type Titles = { customer: string; location: string };
export type SaveState = "saved" | "saving" | "offline" | "conflict";
const WAIT = 900, RETRY = 5000;

/** The study on the screen, and its copy on the server: each change is saved a moment later, one save at a time.
 *  Nothing is said to be saved before the server answered. */
export function useAutosave(card: ProjectCard, first: Saved) {
  const [saved, setSaved] = useState(first),
    [titles, setTitles] = useState<Titles>({ customer: card.customer, location: card.location }),
    [state, setState] = useState<SaveState>("saved"),
    [why, setWhy] = useState("");
  const live = useRef({ saved: first, titles: { customer: card.customer, location: card.location }, revision: card.revision, dirty: false, stopped: false }),
    timer = useRef<ReturnType<typeof setTimeout>>(undefined),
    running = useRef<Promise<void> | null>(null);

  const push = useCallback(async () => {
    const l = live.current;
    if (!l.dirty || l.stopped) return;
    l.dirty = false;
    setState("saving");
    try {
      l.revision = (await lite.save(card.id, { ...written(l.saved, l.titles), revision: l.revision })).revision;
      if (!l.dirty) setState("saved");
    } catch (e) {
      l.dirty = true;
      if (e instanceof ApiError && e.status === 409) (l.stopped = true, setState("conflict"));
      else {
        setState("offline");
        setWhy((e as Error).message);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => void flush(), RETRY);
      }
    }
  }, [card.id]);
  /** Saves at once what is not saved yet. True when nothing is left to save. */
  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (running.current) await running.current;
    running.current = push().finally(() => { running.current = null; });
    await running.current;
    return !live.current.dirty;
  }, [push]);
  const later = useCallback(() => {
    live.current.dirty = true;
    if (!live.current.stopped) setState("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), WAIT);
  }, [flush]);
  const change = useCallback((next: Saved) => { live.current.saved = next; setSaved(next); later(); }, [later]);
  const rename = useCallback((next: Titles) => { live.current.titles = next; setTitles(next); later(); }, [later]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (live.current.dirty || running.current) e.preventDefault(); };
    addEventListener("beforeunload", warn);
    // Leaving the project saves the last change.
    return () => { removeEventListener("beforeunload", warn); void flush(); };
  }, [flush]);
  return { saved, titles, state, why, change, rename, flush };
}
