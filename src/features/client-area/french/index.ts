import { data } from "./data.ts";
import { errors } from "./errors.ts";
import { files } from "./files.ts";
import { frame } from "./frame.ts";
import { issues } from "./issues.ts";
import { people } from "./people.ts";
import { projects } from "./projects.ts";

/** The client area in French. The key is the English text of the screen. */
export const FRENCH: Record<string, string> = { ...frame, ...people, ...projects, ...issues, ...files, ...data, ...errors };
