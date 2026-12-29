export type ThemePreference = "light" | "dark" | "system";
export function themePreference(): ThemePreference {
  try {
    const value = localStorage.getItem("checkpoint.theme");
    if (value === "light" || value === "dark" || value === "system") return value;
  } catch {
    /* Use the light theme without storage. */
  }
  return "light";
}
export function applyTheme(preference: ThemePreference = themePreference()) {
  const dark =
    preference === "dark" ||
    (preference === "system" &&
      matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.classList.toggle("dark", dark);
}
export function setTheme(preference: ThemePreference) {
  try {
    localStorage.setItem("checkpoint.theme", preference);
  } catch {
    /* Apply the choice even when storage is unavailable. */
  }
  applyTheme(preference);
}
