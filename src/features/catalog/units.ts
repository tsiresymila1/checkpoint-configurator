/** Lengths of the Solution Browser: feet for what is large (a building, a rack, an aisle, a lift) and inches for what is
 *  small (a pallet load). The rules of the recommendation work in metres, as the client's file does: the conversion is
 *  made when a figure is shown or typed. A specification keeps the unit its value was written in. */
export const FEET_PER_METER = 3.28084;
export const INCHES_PER_METER = 39.3701;
export const SQFT_PER_SQM = 10.7639;

export type LengthUnit = "mm" | "cm" | "m" | "in" | "ft";
const METERS: Record<LengthUnit, number> = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048 };

/** The length unit a text says ("ft", "feet", "in", "inches", "m", "mm"), or null when it is not one. */
export function lengthUnit(text: string): LengthUnit | null {
  const t = text.trim().toLowerCase().replace(/\.$/, "");
  if (["ft", "feet", "foot", "'"].includes(t)) return "ft";
  if (["in", "inch", "inches", '"'].includes(t)) return "in";
  if (["m", "meter", "meters", "metre", "metres"].includes(t)) return "m";
  if (["mm", "millimeter", "millimeters", "millimetre", "millimetres"].includes(t)) return "mm";
  if (["cm", "centimeter", "centimeters", "centimetre", "centimetres"].includes(t)) return "cm";
  return null;
}

export const toMeters = (value: number, unit: LengthUnit) => value * METERS[unit];
export const feet = (meters: number) => meters * FEET_PER_METER;
export const inches = (meters: number) => meters * INCHES_PER_METER;

/** A number with one decimal at most, without a useless ".0" ("32.8", "33", "1,250"). */
export function nice(value: number): string {
  const digits = Math.abs(value) >= 100 ? 0 : 1;
  return value.toLocaleString("en-CA", { minimumFractionDigits: 0, maximumFractionDigits: digits });
}
export const formatFeet = (meters: number) => `${nice(feet(meters))} ft`;
export const formatInches = (meters: number) => `${Math.round(inches(meters)).toLocaleString("en-CA")} in`;
export const formatSqFt = (squareMeters: number) => `${Math.round(squareMeters * SQFT_PER_SQM).toLocaleString("en-CA")} sq ft`;
