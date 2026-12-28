import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { FRENCH } from "../src/features/client-area/french/index.ts";

const SCREENS = ["src/features/client-area", "src/features/welcome"];
const TEXTS = /(?:\bt\(|(?:title|text|label|placeholder|submit|done|confirm|kind)(?:=|: ))"([A-Z{][^"]*)"/g;

const sources = SCREENS.flatMap((folder) =>
  readdirSync(folder, { recursive: true })
    .filter((name) => /\.tsx?$/.test(name) && !name.includes("french"))
    .map((name) => readFileSync(`${folder}/${name}`, "utf8")),
);

test("every text of the client area exists in French", () => {
  const texts = sources.flatMap((source) => [...source.matchAll(TEXTS)].map(([, text]) => text));
  assert.ok(texts.length > 150);
  assert.deepEqual([...new Set(texts)].filter((text) => !(text in FRENCH)), []);
});

test("a translation keeps the values of the English text", () => {
  const values = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const [english, french] of Object.entries(FRENCH)) assert.deepEqual(values(french), values(english), english);
});
