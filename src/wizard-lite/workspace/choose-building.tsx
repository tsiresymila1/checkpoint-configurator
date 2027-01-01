import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PlanFindings } from "@/warehouse-ai";
import { buildingsOf } from "../domain/plan";
import { fmt } from "../steps/step";

export type Choice = { index: number; name: string; /** The other buildings that become projects of their own. */ others: { index: number; name: string }[] };

/** Several buildings on one plan: which one this project is for, and a project for each of the others. */
export default function ChooseBuilding({ found, project, made, onChoose, onClose }: {
  found: PlanFindings; project: string; made: number[]; onChoose: (choice: Choice) => void; onClose: () => void;
}) {
  const buildings = buildingsOf(found),
    [chosen, setChosen] = useState(buildings[0].index),
    [names, setNames] = useState<Record<number, string>>(() => Object.fromEntries(buildings.map((b) => [b.index, `${project} - ${b.space.name || `Building ${b.index + 1}`}`.slice(0, 200)]))),
    [wanted, setWanted] = useState<Record<number, boolean>>(() => Object.fromEntries(buildings.map((b) => [b.index, !made.includes(b.index)])));
  const others = buildings.filter((b) => b.index !== chosen && wanted[b.index]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = (i: number) => names[i].trim() || project;
    onChoose({ index: chosen, name: others.length ? name(chosen) : project, others: others.map((b) => ({ index: b.index, name: name(b.index) })) });
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex max-h-[calc(100dvh-32px)] flex-col sm:max-w-[640px]">
        <DialogHeader><DialogTitle>{buildings.length} buildings on this plan</DialogTitle><DialogDescription>A project studies one building. Choose the one for this project; each of the others can have its own.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="flex min-h-0 flex-col">
          <DialogBody className="wl-form wl-buildings">
            {buildings.map(({ index, space: s, units }) => (
              <div key={index} data-chosen={chosen === index}>
                <label>
                  <input type="radio" name="building" checked={chosen === index} onChange={() => setChosen(index)} />
                  <span><strong>{s.name || `Building ${index + 1}`}</strong><small>{[s.width_ft && s.length_ft ? `${fmt(s.width_ft)} × ${fmt(s.length_ft)} ft` : "", s.area_sqft ? `${fmt(s.area_sqft)} sqft` : "", s.dock_doors ? `${s.dock_doors} dock doors` : "", units ? `${units} units` : ""].filter(Boolean).join(" · ") || "Sizes not found"}</small></span>
                </label>
                {chosen === index ? <em>This project</em> : (
                  <label className="wl-own-project"><input type="checkbox" checked={wanted[index]} onChange={(e) => setWanted((w) => ({ ...w, [index]: e.target.checked }))} /> {made.includes(index) ? "Create again" : "Create its project"}</label>
                )}
                {(chosen === index ? others.length > 0 : wanted[index]) && <Input aria-label={`Project name for ${s.name || `building ${index + 1}`}`} maxLength={200} value={names[index]} onChange={(e) => setNames((n) => ({ ...n, [index]: e.target.value }))} />}
              </div>
            ))}
            <p>The pallets and the operation of this project are copied to the others. A single unit can be chosen later, in Building, Plan.</p>
          </DialogBody>
          <DialogFooter className="mt-6"><Button type="button" variant="outline" onClick={onClose}>Not now</Button><Button>{others.length ? `Draw it and create ${others.length} ${others.length > 1 ? "projects" : "project"}` : "Draw this building"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
