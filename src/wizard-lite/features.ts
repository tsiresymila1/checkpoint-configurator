import { isStaff, useAuth, type User } from "@/features/auth/auth-provider";
import FEATURES from "../../backend/features/lite/features.json";

/** What each level of account can do in Lite. features.json gives the lowest level of each function, for the screens and the
 *  server alike: moving a function to another level is one line of it. Nobody has "advanced" yet. */
export type Feature = keyof typeof FEATURES;
const LEVELS = ["lite", "advanced", "full"];
const levelOf = (user: User | null) => (user && isStaff(user) ? "full" : "lite");

export function useMay() {
  const level = LEVELS.indexOf(levelOf(useAuth().user));
  return (feature: Feature) => level >= LEVELS.indexOf(FEATURES[feature]);
}
