import type { Criterion } from "./criteria.ts";

/** A number question has a slider from 0 to 1000. Where the range spans orders of magnitude ("pow") the first part
 *  of the slider is given to the small values, as the client's Qualifier does. */
export function sliderPosition(c: Criterion, value: number): number {
  const [min, max, curve] = c.range!;
  let t = Math.min(1, Math.max(0, (value - min) / (max - min)));
  if (curve === "pow") t = Math.sqrt(t);
  return Math.round(t * 1000);
}

export function sliderValue(c: Criterion, position: number): number {
  const [min, max, curve] = c.range!;
  let t = position / 1000;
  if (curve === "pow") t = t * t;
  const step = c.step || 1;
  let value = Math.round((min + (max - min) * t) / step) * step;
  if (curve === "pow" && value >= 100) {
    const m = Math.pow(10, Math.floor(Math.log10(value)) - 1);
    value = Math.round(value / m) * m; // round to two significant figures: 4,000 rather than 3,987
  }
  return +value.toFixed(2);
}
