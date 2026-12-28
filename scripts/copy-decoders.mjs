// After the build: puts next to the app the files that the PDF reader and the 3D reader download by themselves.
import { cpSync } from "node:fs";
import { DECODERS } from "../src/decoders.ts";

for (const [folder, source] of Object.entries(DECODERS))
  cpSync(`node_modules/${source}`, `dist/decoders/${folder}`, {
    recursive: true,
    filter: (file) => !file.includes("encoder"),
  });
