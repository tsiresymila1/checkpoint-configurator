/** Feet, square feet, inches and pounds from metres, square metres, centimetres, millimetres and kilograms; feet to inches and back; tons and thousands. */
const FACTORS = [1, 3.28084, 10.7639, 39.3701, 0.393701, 2.20462, 2204.62, 12, 1 / 12, 1000, 2000, 1 / 25.4];
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.51, Math.abs(b) * 0.01);

/** The numbers written in a text: "50 000", "50,000" and "1,5" are 50000, 50000 and 1.5. */
export const numbersIn = (text: string) =>
  [...text.replace(/\b3pl\b/gi, "").replace(/(\d)[\s,\u00a0\u202f](?=\d{3}(?!\d))/g, "$1").matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => Number(m[0].replace(",", ".")));

/** The numbers of a request found in none of the phrases made from it, as written, converted, or added to a figure of the study: a person must
 *  look at them, since the AI may have left one out or changed it. */
export function lostNumbers(text: string, phrases: string[], figures: number[]): number[] {
  const got = numbersIn(phrases.join(" ; "));
  return numbersIn(text).filter((n) => !got.some((g) => FACTORS.some((f) => near(g, n * f)) || figures.some((v) => v && (near(g, v + n) || near(g, v - n) || near(g, v * n)))));
}
