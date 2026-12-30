import assert from "node:assert/strict";
import { test } from "node:test";
import { themePreference, applyTheme, setTheme } from "../src/lib/theme.ts";

test("light is the default, and the system is followed only when chosen", () => {
  let saved = null,
    systemDark = false;
  const root = {
    dataset: {},
    classList: {
      toggle(name, value) {
        root.classDark = value;
      },
    },
  };
  globalThis.localStorage = {
    getItem: () => saved,
    setItem: (_, value) => {
      saved = value;
    },
  };
  globalThis.matchMedia = () => ({ matches: systemDark });
  globalThis.document = { documentElement: root };
  assert.equal(themePreference(), "light");
  systemDark = true;
  applyTheme();
  assert.equal(root.dataset.theme, "light");
  saved = "system";
  assert.equal(themePreference(), "system");
  applyTheme();
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.classDark, true);
  setTheme("light");
  assert.equal(saved, "light");
  assert.equal(root.dataset.theme, "light");
  applyTheme();
  assert.equal(root.dataset.theme, "light");
  setTheme("system");
  assert.equal(root.dataset.theme, "dark");
  systemDark = false;
  applyTheme();
  assert.equal(root.dataset.theme, "light");
  saved = "invalid";
  assert.equal(themePreference(), "light");
});
test("theme choice still applies when storage is blocked", () => {
  globalThis.localStorage = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("blocked");
    },
  };
  assert.equal(themePreference(), "light");
  setTheme("dark");
  assert.equal(document.documentElement.dataset.theme, "dark");
});
