/** Each tool of CPG Studio has its own version, shown next to its name in the top bar and on what it produces.
 *  Raise a tool's number when that tool changes in a way its users should know about. */
export const TOOL_VERSIONS = {
  "SKU Wizard": "1.0",
  "WH Wizard": "1.0",
  "Budget Hub": "1.0",
  "System Configurator": "1.0",
  "Data & Operation Analysis": "1.0",
  "Solution Browser": "1.0",
} as const;

/** The version of the tool a page title belongs to (the catalog page counts as the Solution Browser), if it has one. */
export function toolVersion(title: string | null | undefined): string | undefined {
  if (!title) return undefined;
  const name = (Object.keys(TOOL_VERSIONS) as (keyof typeof TOOL_VERSIONS)[]).find((k) => title === k || title.startsWith(k + " "));
  return name ? TOOL_VERSIONS[name] : undefined;
}
