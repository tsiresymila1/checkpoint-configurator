import { defaults } from "./criteria.ts";
import type { Answers } from "./engine.ts";

/** Where the answers of the guided search are kept in the browser (the rule editor can test with them). */
export const ANSWERS_STORE = "catalog.find.answers.v1";

/** Four example operations (those of the client's Qualifier): a quick way to see what the search does. */
export const PRESETS: { id: string; label: string; answers: Answers }[] = [
  { id: "p3pl", label: "3PL pallet + case",
    answers: { ind: "3pl", horizon: 0, shifts: 2, hPallet: true, hCase: true, hTote: false, hEach: false, pPos: 6000, pSkus: 1500, pIn: 50, pOut: 60, pWeight: 1000, pHeight: 1.5, fifo: 1, cSkus: 1200, cLines: 350, H: 10, floor: 1, temp: "ambient", newBuild: 0, velo: 1, growth: 25, labor: 1, appetite: 2, budget: 1 } },
  { id: "ecom", label: "E-com piece pick",
    answers: { ind: "ecom", horizon: 1, shifts: 2, hPallet: true, hCase: false, hTote: true, hEach: true, pPos: 2500, pSkus: 1200, pIn: 30, pOut: 25, pWeight: 600, pHeight: 1.6, fifo: 0, cSkus: 800, cLines: 250, eSkus: 25000, eLines: 1500, itemSize: 1, H: 12, floor: 1, temp: "ambient", newBuild: 0, velo: 2, growth: 40, labor: 2, appetite: 2, budget: 2 } },
  { id: "frozen", label: "Frozen food DC",
    answers: { ind: "food", horizon: 2, shifts: 3, hPallet: true, hCase: true, hTote: false, hEach: false, pPos: 12000, pSkus: 600, pIn: 70, pOut: 90, pWeight: 1100, pHeight: 1.6, fifo: 2, cSkus: 500, cLines: 600, H: 24, floor: 2, temp: "frozen", newBuild: 1, velo: 2, growth: 20, labor: 2, appetite: 2, budget: 2 } },
  { id: "pharma", label: "Pharma small parts",
    answers: { ind: "pharma", horizon: 2, shifts: 1, hPallet: true, hCase: true, hTote: true, hEach: true, pPos: 1200, pSkus: 900, pIn: 12, pOut: 10, pWeight: 700, pHeight: 1.4, fifo: 2, cSkus: 900, cLines: 120, eSkus: 6000, eLines: 150, itemSize: 0, H: 8.5, floor: 2, temp: "ambient", newBuild: 0, velo: 0, growth: 15, labor: 1, appetite: 1, budget: 1 } },
];

/** An example on top of the starting answers, so every question has a value. */
export const presetAnswers = (preset: Answers): Answers => ({ ...defaults(), ...preset });
