// Clicks through the warehouse tools in a real browser, with a real mouse (3D included).
//
//   npm run build && node scripts/ui-test.mjs          local: starts its own server and throwaway database
//   UI_GREP="mirror|exact" node scripts/ui-test.mjs lite   only the checks whose name matches
//   UI_URL=https://host node scripts/ui-test.mjs lite  a deployed site, public Warehouse Wizard Lite only
//   UI_URL=... UI_EMAIL=... UI_PASSWORD=... node scripts/ui-test.mjs      a deployed site, Studio too
//
// The projects it creates are deleted at the end. Screenshots and downloads go to UI_OUT (a temp folder).
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";

const remote = process.env.UI_URL?.replace(/\/$/, "");
const only = process.argv[2];
const PORT = 8010;
const BASE = remote ?? `http://127.0.0.1:${PORT}`;
const OUT = process.env.UI_OUT ?? mkdtempSync(join(tmpdir(), "cpg-ui-"));
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
async function check(name, run) {
  // UI_GREP=text: only the checks whose name matches (for work on one of them; the later ones may need the earlier ones).
  if (process.env.UI_GREP && !new RegExp(process.env.UI_GREP, "i").test(name)) return;
  try {
    await run();
    results.push([true, name]);
    console.log("PASS", name);
  } catch (error) {
    results.push([false, name, error.message.split("\n")[0]]);
    console.log("FAIL", name, "-", error.message.split("\n")[0]);
    await current?.screenshot({ path: join(OUT, `fail-${results.length}.png`) }).catch(() => {});
  }
}
const expect = (ok, what) => { if (!ok) throw new Error(what); };
let current;

let server;
async function startServer() {
  const data = mkdtempSync(join(tmpdir(), "cpg-ui-data-"));
  const python = process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python";
  server = spawn(existsSync(python) ? python : "python", ["-m", "granian", "--interface", "asgi", "--factory", "--host", "127.0.0.1", "--port", String(PORT), "backend.app:create_app"], {
    env: { ...process.env, CHECKPOINT_DATA_DIR: data, DATABASE_URL: `sqlite:///${data.replaceAll("\\", "/")}/studio.sqlite`, ALLOWED_ORIGINS: BASE, CHECKPOINT_SETUP_ENABLED: "true", COOKIE_SECURE: "false" },
    stdio: "ignore",
  });
  for (let i = 0; i < 90; i++) {
    if (await fetch(`${BASE}/api/auth/status`).then((r) => r.ok, () => false)) return;
    await sleep(1000);
  }
  throw new Error("The test server did not start.");
}

// On Windows the listener is a child process: the whole tree goes, or the port stays taken.
function stopServer() {
  if (!server) return;
  if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"]);
  else server.kill();
}

/** A page of its own, with the errors it logs. */
async function openPage(browser) {
  const context = await browser.newContext({ viewport: { width: 1800, height: 1000 }, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  page.setDefaultTimeout(20000);
  current = page;
  return page;
}

const api = async (page, method, path, data) => {
  const response = await page.request.fetch(BASE + path, { method, data, headers: { "X-Requested-With": "checkpoint", Origin: BASE } });
  if (!response.ok()) throw new Error(`${method} ${path}: ${response.status()} ${(await response.text()).slice(0, 200)}`);
  return response.json().catch(() => null);
};

const step = (page, name) => page.locator(".study-steps button", { hasText: name }).click();
const view = async (page, name) => { await page.locator(".study-viewer button", { hasText: new RegExp(`^${name.replace("+", "\\+")}$`) }).click(); await sleep(1200); };
const rowRect = (page, i) => page.locator(".plan-editor > g > rect:first-child").nth(i);
const card = (page) => page.locator(".study-baycard");
const tool = (page, name) => page.getByRole("button", { name, exact: true }).click();
const near = (a, b) => Math.abs(a - b) < 0.02;

async function download(page, click, least = 1000) {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), click()]);
  const path = join(OUT, file.suggestedFilename());
  await file.saveAs(path);
  expect(statSync(path).size > least, `${file.suggestedFilename()} is empty`);
  return path;
}

/** Pixels of the snap-guide colour (#d6249f) in the 3D view: the guide lines are drawn without depth test, so they show over everything. */
async function guidePixels(page) {
  const png = await page.locator(".study-viewer canvas").first().screenshot();
  return page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(await (await fetch("data:image/png;base64," + b64)).blob());
    const c = new OffscreenCanvas(bitmap.width, bitmap.height), g = c.getContext("2d");
    g.drawImage(bitmap, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 214) < 24 && Math.abs(d[i + 1] - 36) < 30 && Math.abs(d[i + 2] - 159) < 30) n++;
    return n;
  }, png.toString("base64"));
}

/** What a PDF says: its pages and its text, read back with pdf.js. */
async function pdfRead(path) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await getDocument({ data: new Uint8Array(readFileSync(path)), useSystemFonts: true }).promise;
  let text = "";
  for (let i = 1; i <= doc.numPages; i++) text += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(" ") + "\n";
  return { pages: doc.numPages, text };
}

/** What a GLB holds: a valid header, its nodes, meshes and triangles, and the size of the model in metres. */
function glbRead(path) {
  const b = readFileSync(path), json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const a of json.accessors.filter((x) => x.type === "VEC3" && x.min)) a.min.forEach((v, i) => { min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], a.max[i]); });
  return {
    magic: b.toString("ascii", 0, 4), version: b.readUInt32LE(4), whole: b.readUInt32LE(8) === b.length,
    nodes: json.nodes?.length ?? 0, meshes: json.meshes?.length ?? 0,
    triangles: json.accessors.filter((x) => x.type === "SCALAR").reduce((n, x) => n + x.count / 3, 0), size: max.map((v, i) => v - min[i]),
  };
}

/** Where a row is on the 2D plan: screen centre of its rectangle. */
async function rowPoint(page, i, along = 0.33) {
  await page.locator(".plan-editor").evaluate((e) => e.closest("svg").scrollIntoView({ block: "center" }));
  const box = await rowRect(page, i).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height * along };
}

async function drag(page, from, dx, dy) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 12 });
  await page.mouse.up();
}

/** A point of the named row in the 3D view. Scanned from the bottom up: the foot of a rack is clear of its nodes. */
async function rackIn3d(page, name) {
  const canvas = page.locator(".study-viewer canvas").first();
  await canvas.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await sleep(1500);
  const box = await canvas.boundingBox();
  for (let fy = 0.76; fy >= 0.3; fy -= 0.025)
    for (let fx = 0.68; fx >= 0.3; fx -= 0.012) {
      const at = { x: box.x + box.width * fx, y: box.y + box.height * fy };
      await page.mouse.click(at.x, at.y);
      await sleep(80);
      if (await card(page).count()) {
        const row = await card(page).locator("header button").first().innerText();
        await card(page).getByRole("button", { name: "Close" }).click();
        await sleep(450); // not read as a double click with the next try
        if (row === name) return at;
      }
    }
  throw new Error(`${name} was not found in the 3D view.`);
}

/** The design tools, the same in Studio and in Lite. `saved` reads the study as it was kept. */
async function designTools(page, label, saved) {
  const rows = async () => (await saved()).rows;
  const until = async (test, what) => {
    for (let i = 0; i < 40; i++) {
      if (test(await rows())) return;
      await sleep(250);
    }
    throw new Error(what);
  };
  let last;

  await check(`${label}: storage step draws the rows`, async () => {
    await step(page, "Storage System");
    await view(page, "Plan");
    await until((r) => r?.length > 3, "No rows were saved.");
    last = (await rows()).length - 1;
    expect((await page.locator(".plan-editor > g > rect:first-child").count()) === last + 1, "The plan does not show every row.");
  });

  await check(`${label}: one click on the plan opens the elevation, on screen`, async () => {
    const at = await rowPoint(page, last);
    await page.mouse.click(at.x, at.y);
    const figure = card(page).locator(".study-elevation svg");
    await figure.waitFor();
    const box = await figure.boundingBox();
    expect(box.y + box.height < 1000 && box.width > 120, `Elevation out of sight or tiny (${Math.round(box.y)}, ${Math.round(box.width)}).`);
  });

  await check(`${label}: move by a typed distance, the four ways`, async () => {
    const field = page.locator(".study-move input");
    await field.fill("4");
    await field.press("Tab");
    for (const [name, dx, dz] of [["Right", 4, 0], ["Back", 0, 4], ["Left", -4, 0], ["Front", 0, -4]]) {
      const before = (await rows())[last];
      await page.locator(".study-move button", { hasText: name }).click();
      await until((r) => near(r[last].x, before.x + dx) && near(r[last].z0, before.z0 + dz), `${name} did not move by 4 ft.`);
    }
  });

  await check(`${label}: a move with no room is refused and says why`, async () => {
    const before = (await rows())[last];
    const field = page.locator(".study-move input");
    await field.fill("900");
    await field.press("Tab");
    await page.locator(".study-move button", { hasText: "Right" }).click();
    await page.getByText("Not enough room to move that far").first().waitFor();
    expect(near((await rows())[last].x, before.x), "The row moved anyway.");
    await field.fill("4");
    await field.press("Tab");
  });

  await check(`${label}: a row can be named`, async () => {
    await page.getByRole("textbox", { name: "Row name" }).fill("Aisle A");
    await until((r) => r[last].name === "Aisle A", "The name was not saved.");
    await card(page).getByText("Aisle A").first().waitFor();
  });

  await check(`${label}: undo takes back the last change`, async () => {
    const before = (await rows())[last];
    await page.locator(".study-move button", { hasText: "Right" }).click();
    await until((r) => near(r[last].x, before.x + 4), "The move did not happen.");
    await tool(page, "Undo (Ctrl+Z)");
    await until((r) => near(r[last].x, before.x), "Undo did not put the row back.");
  });

  await check(`${label}: a press that barely moves changes nothing`, async () => {
    const before = JSON.stringify(await rows());
    await drag(page, await rowPoint(page, last), 2, 1);
    await sleep(1200);
    expect(JSON.stringify(await rows()) === before, "The row moved on a click.");
  });

  await check(`${label}: a row drags directly on the 2D plan`, async () => {
    await page.keyboard.press("Escape");
    const before = (await rows())[last];
    await drag(page, await rowPoint(page, last), 70, 30);
    await until((r) => r[last].x > before.x + 5, "The row did not follow the mouse.");
  });

  await check(`${label}: two rows move together`, async () => {
    const first = await rowPoint(page, last);
    await page.mouse.click(first.x, first.y);
    const other = await rowPoint(page, last - 1);
    await page.keyboard.down("Shift");
    await page.mouse.click(other.x, other.y);
    await page.keyboard.up("Shift");
    await page.getByText("2 rows selected").first().waitFor();
    const before = await rows();
    const shift = (now, i) => [now[i].x - before[i].x, now[i].z0 - before[i].z0];
    let moved = false;
    for (const name of ["Back", "Front", "Right", "Left"]) {
      await page.locator(".study-move button", { hasText: name }).click();
      await sleep(1500);
      const now = await rows(),
        [ax, az] = shift(now, last),
        [bx, bz] = shift(now, last - 1);
      if (!near(ax, 0) || !near(az, 0)) {
        expect(near(Math.abs(ax) + Math.abs(az), 4) && near(ax, bx) && near(az, bz), "The two rows did not move by the same 4 ft.");
        moved = true;
        break;
      }
    }
    expect(moved, "Neither way had room for both rows.");
    await tool(page, "Undo (Ctrl+Z)");
    await page.keyboard.press("Escape");
  });

  await check(`${label}: one click in 3D opens the elevation; double-click then drag moves the row`, async () => {
    await page.keyboard.press("Escape");
    await page.keyboard.down("Shift");
    for (let i = 1; i < last; i++) {
      const at = await rowPoint(page, i);
      await page.mouse.click(at.x, at.y);
    }
    await page.keyboard.up("Shift");
    await page.keyboard.press("Delete");
    await until((r) => r.length === 2, "The other rows were not deleted.");
    await page.keyboard.press("Escape");
    await view(page, "3D");
    const rack = await rackIn3d(page, "Aisle A");
    await page.mouse.click(rack.x, rack.y);
    await card(page).locator(".study-elevation svg").waitFor();
    await card(page).getByRole("button", { name: "Close" }).click();
    await sleep(600);
    await page.mouse.dblclick(rack.x, rack.y);
    await card(page).getByText(/Whole row/).waitFor();
    const before = await rows();
    let moved = false;
    // The way with room depends on the camera: the first direction the floor accepts is kept.
    for (const [dx, dy] of [[-90, -45], [90, 45], [-50, -25], [50, 25], [120, 0]]) {
      await drag(page, rack, dx, dy);
      await sleep(1500);
      const now = await rows();
      if (now.some((r, i) => !near(r.x, before[i].x) || !near(r.z0, before[i].z0))) { moved = true; break; }
    }
    expect(moved, "No row moved in 3D.");
    expect((await rows()).filter((r, i) => !near(r.x, before[i].x) || !near(r.z0, before[i].z0)).length === 1, "More than the one row moved.");
    await page.screenshot({ path: join(OUT, `${label}-3d.png`) });
  });

  await check(`${label}: 3D: a row dragged against a wall or a neighbour shows a snap guide, which goes at the drop`, async () => {
    await view(page, "3D");
    await page.keyboard.press("Escape");
    const base = await guidePixels(page);
    let best = 0;
    for (const [dx, dy] of [[-160, -80], [160, 80], [-110, 0], [110, 0], [0, -80], [0, 80], [-60, -30], [60, 30], [-300, -150], [300, 150], [-240, 0], [240, 0], [0, -200], [0, 200], [-250, 120], [250, -120], [160, -80], [-160, 80]]) {
      await page.keyboard.press("Escape");
      // The side panel changes the height of the page: the rack is found again each time.
      const rack = await rackIn3d(page, "Aisle A");
      await page.mouse.dblclick(rack.x, rack.y);
      await card(page).getByText(/Whole row/).waitFor();
      await page.mouse.move(rack.x, rack.y);
      await page.mouse.down();
      for (let i = 1; i <= 16; i++) {
        await page.mouse.move(rack.x + (dx * i) / 16, rack.y + (dy * i) / 16);
        if (i % 2 === 0) { await sleep(120); const seen = (await guidePixels(page)) - base; if (seen > 20 && best <= 20) await page.screenshot({ path: join(OUT, `${label}-3d-guide.png`) });
          if (seen > best) await page.screenshot({ path: join(OUT, `${label}-3d-best.png`) }); best = Math.max(best, seen); }
      }
      await page.mouse.up();
      await sleep(900);
      const after = await guidePixels(page);
      expect(after - base < 8, "A guide stays on screen after the drop (" + (after - base) + " px).");
      await page.keyboard.press("Control+z");
      await sleep(800);
      if (best > 20) break;
    }
    expect(best > 20, "No snap guide was seen in 3D while dragging (best " + best + " px).");
    await page.keyboard.press("Escape");
  });

  await check(`${label}: 2D + 3D shows both`, async () => {
    await view(page, "2D + 3D");
    expect((await page.locator(".plan-editor").count()) === 1 && (await page.locator(".study-viewer canvas").count()) >= 1, "A view is missing.");
    await view(page, "Plan");
  });

  await check(`${label}: a tunnel is added and kept`, async () => {
    await page.keyboard.press("Escape");
    await page.locator(".study-viewer").getByRole("button", { name: "Tunnel", exact: true }).click();
    const at = await rowPoint(page, 1, 0.5);
    await page.mouse.move(at.x, at.y);
    await page.mouse.click(at.x, at.y);
    for (let i = 0; i < 40 && !(await saved()).tunnels?.length; i++) await sleep(250);
    expect((await saved()).tunnels?.length === 1, "No tunnel was saved.");
    await page.keyboard.press("Escape");
  });
}

/** The budget: lines added by the person, the price book kept in the browser, and its CSV both ways. `budgetOf` reads the budget as it was kept. */
async function budgetTools(page, label, budgetOf) {
  const t = (name, run) => check(label + ": " + name, run);
  const money = (n) => n.toLocaleString("en-CA", { style: "currency", currency: "CAD" });
  const total = async () => Number((await page.locator(".study-facts dt", { hasText: "Total CAD" }).first().locator("xpath=following-sibling::dd[1]").innerText()).replace(/[^0-9.]/g, ""));
  const group = (name) => page.getByRole("group", { name: new RegExp("^Added line " + name) });
  const until = async (test, what) => { for (let i = 0; i < 40; i++) { if (await test()) return; await sleep(250); } throw new Error(what); };
  await t("budget: a line added by hand is counted, kept, and removed", async () => {
    await step(page, "Budget");
    await page.getByRole("button", { name: "Add a line" }).waitFor();
    const before = await total();
    await page.evaluate(() => localStorage.removeItem("cpg-price-book"));
    await page.getByRole("button", { name: "Add a line" }).click();
    const line = group("New line");
    await line.getByRole("textbox").first().fill("Mezzanine");
    // The name of the group follows the name of the line: from here on it is found by the new one.
    const fields = page.getByRole("group", { name: /^Added line Mezzanine/ });
    await fields.getByRole("textbox").nth(1).fill("sqft");
    await fields.locator(".study-field", { hasText: /^Quantity/ }).locator("input").fill("1000");
    await fields.locator(".study-field", { hasText: /^Unit price/ }).locator("input").fill("20");
    await fields.locator(".study-field", { hasText: /^Unit price/ }).locator("input").press("Tab");
    await fields.getByText(money(20000)).waitFor();
    await until(async () => (await total()) > before + 20000, "The total did not take the new line (" + before + " to " + (await total()) + ").");
    await until(async () => (await budgetOf()).custom?.some((l) => l.label === "Mezzanine" && l.qty === 1000 && l.rate === 20 && l.unit === "sqft"), "The line was not kept.");
    await page.reload();
    await page.locator(".study-steps button").first().waitFor();
    await step(page, "Budget");
    await page.getByRole("group", { name: /^Added line Mezzanine/ }).waitFor();
  });

  await t("budget: the price book is saved in the browser and applied to a budget without the line", async () => {
    await page.getByRole("button", { name: "Save these prices to my price book" }).click();
    await page.getByText("Prices saved to your price book").waitFor();
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("cpg-price-book") || "null"));
    expect(kept?.custom?.some((l) => l.label === "Mezzanine" && l.rate === 20), "The price book does not hold the line.");
    await page.getByRole("button", { name: "Remove Mezzanine" }).click();
    await until(async () => !(await budgetOf()).custom?.length, "The line was not removed.");
    await page.getByRole("button", { name: "Apply my price book" }).click();
    const back = page.getByRole("group", { name: /^Added line Mezzanine/ });
    await back.waitFor();
    expect((await back.locator(".study-field", { hasText: /^Unit price/ }).locator("input").inputValue()) === "20", "The price did not come back.");
    expect((await back.locator(".study-field", { hasText: /^Quantity/ }).locator("input").inputValue()) === "1", "A line new to the study should start at one.");
  });

  await t("budget: the prices go out as a CSV and come back changed", async () => {
    const path = await download(page, () => page.getByRole("button", { name: "Export the prices (CSV)" }).click(), 100);
    const csv = readFileSync(path, "utf8");
    expect(csv.startsWith("section,key,label,unit,price") && csv.includes("custom,,Mezzanine,sqft,20"), "The CSV does not say what the book says.");
    const edited = csv.replace("custom,,Mezzanine,sqft,20", "custom,,Mezzanine,sqft,25").replace(/building,,Building per sqft,CAD,\d+(\.\d+)?/, "building,,Building per sqft,CAD,41") + "custom,,Dock levellers,doors,9500\r\nmystery,x,,,1\r\n";
    const file = join(OUT, "prices-edited.csv");
    writeFileSync(file, edited);
    await page.getByLabel("Import prices from a CSV").setInputFiles(file);
    await page.getByText(/Prices read from prices-edited.csv and applied/).waitFor();
    await page.getByText(/Not understood \(1\)/).waitFor();
    const mezzanine = page.getByRole("group", { name: /^Added line Mezzanine/ });
    expect((await mezzanine.locator(".study-field", { hasText: /^Unit price/ }).locator("input").inputValue()) === "25", "The price of the CSV was not taken.");
    await page.getByRole("group", { name: /^Added line Dock levellers/ }).waitFor();
    await until(async () => (await budgetOf()).buildingRate === 41 && (await budgetOf()).custom?.length === 2, "The rest of the CSV was not kept (" + JSON.stringify((await budgetOf()).buildingRate) + ").");
    for (const name of ["Mezzanine", "Dock levellers"]) await page.getByRole("button", { name: "Remove " + name }).click();
    await until(async () => !(await budgetOf()).custom?.length, "The added lines were not removed.");
  });
}

/** The rest of the design tools: toolbar, panel, catalogue, right-click menu, bays, tunnels, and the 3D handles. */
async function moreTools(page, label, saved) {
  const rows = async () => (await saved()).rows ?? [];
  const tunnels = async () => (await saved()).tunnels ?? [];
  const state = async () => JSON.stringify([await rows(), await tunnels()]);
  const until = async (test, what) => {
    for (let i = 0; i < 40; i++) {
      if (await test()) return;
      await sleep(250);
    }
    throw new Error(what);
  };
  const count = (n, what) => until(async () => (await rows()).length === n, what + ": expected " + n + " rows.");
  const changes = async (act, what) => {
    const before = await state();
    await act();
    await until(async () => (await state()) !== before, what + " changed nothing.");
  };
  /** A place of the floor (feet) on the screen. */
  const floor = async (x, z) => {
    const plan = page.locator(".plan-editor");
    await plan.evaluate((e) => e.closest("svg").scrollIntoView({ block: "center" }));
    return plan.evaluate((e, [fx, fz]) => { const p = new DOMPoint(fx, fz).matrixTransform(e.getScreenCTM()); return { x: p.x, y: p.y }; }, [x, z]);
  };
  const clickFloor = async (x, z, options) => { const p = await floor(x, z); await page.mouse.click(p.x, p.y, options); await sleep(250); };
  const rowMiddle = async (i = 0, along = 0.5) => { const r = (await rows())[i]; return [r.x + 1, r.z0 + (r.z1 - r.z0) * along]; };
  const reset = async () => { for (let i = 0; i < 4; i++) await page.keyboard.press("Escape"); };
  const pickRow = async (i = 0, along = 0.5) => { await reset(); await clickFloor(...(await rowMiddle(i, along))); };
  const pickBay = async (n = 1) => {
    await pickRow(0, 0.02);
    await page.locator(".plan-editor circle").nth(n).click();
    await card(page).getByText("Delete the whole bay").waitFor();
  };
  const field = (name) => page.locator(".study-field", { hasText: new RegExp("^" + name) }).locator("input").first();
  const type = async (name, value) => { await field(name).fill(String(value)); await field(name).press("Tab"); await sleep(300); };
  const length = async (i = 0) => { const r = (await rows())[i]; return r.z1 - r.z0; };
  const t = (name, run) => check(label + ": " + name, run);
  let home;

  await t("select all, delete, undo and redo", async () => {
    await view(page, "Plan");
    await reset();
    await tool(page, "Start again from demand");
    await until(async () => (await rows()).length > 3, "No rows.");
    await sleep(800);
    const n = (await rows()).length;
    await tool(page, "Select all rows");
    await page.getByText(n + " rows selected").first().waitFor();
    await page.keyboard.down("Shift");
    await clickFloor(...(await rowMiddle(0)));
    await page.keyboard.up("Shift");
    await tool(page, "Delete rows (Del)");
    await count(1, "Delete");
    await tool(page, "Undo (Ctrl+Z)");
    await count(n, "Undo");
    await tool(page, "Redo (Ctrl+Y)");
    await count(1, "Redo");
  });

  await t("length, wall distances, levels and pallets per beam of a row", async () => {
    await pickRow();
    await type("Length", 60);
    await until(async () => near(await length(), 60), "Length not applied.");
    await type("Distance from the left wall", 100);
    await until(async () => near((await rows())[0].x, 100), "Left distance not applied.");
    await type("Distance from the front wall", 60);
    await until(async () => near((await rows())[0].z0, 60), "Front distance not applied.");
    await changes(() => type("Rack levels", 2), "Rack levels");
    if (!(await saved()).products[0].rack)
      await changes(async () => {
        await page.getByRole("combobox", { name: "Pallets per beam" }).click();
        await page.getByRole("option", { name: "1 pallet" }).click();
      }, "Pallets per beam");
    home = (await rows())[0];
  });

  await t("auto span, then dragging an end handle", async () => {
    await pickRow();
    await tool(page, "Auto span");
    await until(async () => (await length()) > 100, "Auto span did not lengthen the row.");
    await type("Length", 60);
    await until(async () => near(await length(), 60), "Length not applied.");
    const r = (await rows())[0];
    const from = await floor(r.x + 2, r.z1 + 1);
    await changes(() => drag(page, from, 0, 80), "The end handle");
    expect((await length()) > 60, "The row did not get longer.");
  });

  await t("duplicate (button and Ctrl+D), Delete key, arrow keys", async () => {
    await pickRow();
    await type("Length", 60);
    await tool(page, "Duplicate (Ctrl+D)");
    await count(2, "Duplicate");
    await page.keyboard.press("Control+d");
    await count(3, "Ctrl+D");
    await page.keyboard.press("Delete");
    await count(2, "Delete key");
    await pickRow(0);
    const x = (await rows())[0].x;
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await until(async () => near((await rows())[0].x, x - 0.5), "The arrows did not nudge.");
    await pickRow(1);
    await page.keyboard.press("Delete");
    await count(1, "Delete key");
  });

  await t("measure a distance", async () => {
    await reset();
    await tool(page, "Measure a distance");
    await sleep(500);
    await clickFloor(20, 20);
    await clickFloor(70, 20);
    await page.locator(".plan-editor text", { hasText: "ft (X" }).waitFor();
    await tool(page, "Measure a distance");
  });

  await t("catalogue: place a row, a bay and a block", async () => {
    await reset();
    await page.getByTitle("Place a row over the free length").click();
    await clickFloor(40, 40);
    await count(2, "Row tile");
    await reset();
    await page.getByTitle("Place one rack bay").click();
    for (let x = 150; x < 190 && (await rows()).length < 3; x += 4) {
      await clickFloor(x, 112);
      await sleep(1500);
    }
    await count(3, "Bay tile");
    await reset();
    await page.getByTitle("Draw a zone and fill it with rows").click();
    await sleep(600);
    const a = await floor(200, 80), b = await floor(300, 200);
    await drag(page, a, b.x - a.x, b.y - a.y);
    await page.getByRole("button", { name: /^Place \d+ rows$/ }).click();
    await until(async () => (await rows()).length > 4, "The block was not placed.");
    await tool(page, "Undo (Ctrl+Z)");
    await count(3, "Undo of the block");
  });

  await t("right-click menu: protectors, duplicate, delete", async () => {
    await pickRow();
    const open = async () => {
      const p = await floor(...(await rowMiddle(0, 0.02)));
      await page.mouse.click(p.x, p.y, { button: "right" });
      await page.locator(".study-menu").waitFor();
    };
    const item = (text) => page.locator(".study-menu button", { hasText: text });
    const n = (await rows()).length;
    await open();
    await changes(() => item("Row protectors").click(), "Row protectors");
    await changes(() => item("+ 1 bay").click(), "+ 1 bay");
    await item("Duplicate").click();
    await count(n + 1, "Menu duplicate");
    await page.keyboard.press("Escape");
    await open();
    await item("Delete row").click();
    await count(n, "Menu delete");
  });

  await t("a bay: levels, width, floor pallets", async () => {
    await reset();
    await tool(page, "Start again from demand");
    await sleep(800);
    await pickBay(2);
    const panel = page.locator(".study-bay-card").first();
    await changes(() => panel.getByRole("button", { name: "One level less" }).click(), "One level less");
    await changes(() => panel.getByRole("button", { name: "One level more" }).click(), "One level more");
    if ((await saved()).products[0].rack) {
      // A configured rack bay sets the width: none is offered that could not be kept.
      expect((await panel.getByRole("button", { name: "1 plt" }).count()) === 0, "Widths are offered on a configured rack.");
      await panel.getByText("The bay width comes from the rack bay").waitFor();
    } else {
      // A bay beside a column takes no other width: the next one is tried.
      await changes(async () => {
        const before = await state();
        for (const bay of [2, 3, 4, 5]) {
          await pickBay(bay);
          await panel.getByRole("button", { name: "1 plt" }).click();
          await sleep(1500);
          if ((await state()) !== before) break;
        }
      }, "Bay width");
    }
    await changes(() => panel.getByRole("menuitemcheckbox", { name: /Pallets on the floor/ }).click(), "Floor pallets");
  });

  await t("a level and a pallet: product, beam height, deck, delete", async () => {
    await pickBay(3);
    const box = card(page);
    await box.locator(".study-shelves button", { hasText: "Level 2" }).click();
    await changes(() => box.locator(".study-shelf button", { hasText: "Product B" }).click(), "Level product");
    await changes(() => box.locator(".study-shelf button", { hasText: "Solid deck" }).click(), "Deck");
    const beam = box.locator(".study-shelf input").last();
    await changes(async () => { await beam.fill(String(Math.round(Number((await beam.inputValue()).replace(",", ".")) + 6))); await beam.press("Tab"); }, "Beam height");
    await changes(() => box.getByText("Delete this level").click(), "Delete this level");
  });

  await t("frame feet of a bay, and move a bay alone", async () => {
    await pickBay(4);
    await changes(() => card(page).getByText("Cut both feet (100 in)").click(), "Cut both feet");
    await changes(() => card(page).getByText("Put them back").click(), "Put them back");
    const n = (await rows()).length;
    await page.locator(".study-bay-card").getByRole("button", { name: "Move this bay alone" }).first().click();
    await until(async () => (await rows()).length > n, "The bay did not become a row of its own.");
    await tool(page, "Undo (Ctrl+Z)");
    await count(n, "Undo");
  });

  await t("catalogue on a bay: levels, products, decks, remove bay, row guard", async () => {
    await reset();
    await tool(page, "Start again from demand");
    await sleep(800);
    await pickRow(0, 0.02);
    const nodes = await page.locator(".plan-editor circle").all();
    const bays = [];
    for (const node of nodes) {
      const b = await node.boundingBox();
      bays.push({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
    }
    // [tile, bay]: a level is added where one was just taken off; the rest each take a bay of their own.
    for (const [title, bay] of [["Click a bay to take its top level off", 1], ["Click a bay to add a level", 1], ["Put Product B on a level", 2], ["Wire mesh deck on a level", 3], ["Solid deck on a level", 4], ["Pallet supports on a level", 4], ["Nothing between the beams", 5], ["Click a bay to take it out", 6], ["Protectors at both ends of a row", 7]]) {
      await reset();
      await page.getByTitle(title).click();
      await changes(() => page.mouse.click(bays[bay].x, bays[bay].y), title);
    }
    await reset();
  });

  await t("drag the protectors chip onto a row", async () => {
    await pickRow();
    const r = (await rows())[0];
    if (r.guards) {
      const p = await floor(...(await rowMiddle(0, 0.02)));
      await page.mouse.click(p.x, p.y, { button: "right" });
      await page.locator(".study-menu button", { hasText: "Row protectors" }).click();
      await page.keyboard.press("Escape");
      await until(async () => !(await rows())[0].guards, "Protectors not removed.");
    }
    await changes(() => page.locator(".study-chip").dragTo(page.locator(".plan-editor > g > rect:first-child").first()), "The chip");
  });

  await t("a tunnel: from a bay, moved, sized, rotated, deleted", async () => {
    await reset();
    await tool(page, "Start again from demand");
    await sleep(800);
    await pickBay(5);
    const n = (await tunnels()).length;
    await tool(page, "Tunnel in this bay");
    await until(async () => (await tunnels()).length === n + 1, "No tunnel from the bay.");
    await changes(() => type("Tunnel height", 100), "Tunnel height");
    await changes(() => type("Tunnel width", 120), "Tunnel width");
    await changes(() => type("Tunnel length", 400), "Tunnel length");
    await changes(() => page.locator(".study-tools").getByRole("button", { name: "Rotate tunnel (R)" }).click(), "Rotate");
    await changes(() => page.keyboard.press("r"), "The R key");
    const u = (await tunnels())[n];
    const from = await floor(u.x + 1, u.z + 1);
    await changes(() => drag(page, from, 60, 40), "Dragging the tunnel");
    await page.locator(".study-tools").getByRole("button", { name: "Delete tunnel" }).click();
    await until(async () => (await tunnels()).length === n, "The tunnel was not deleted.");
  });

  // 3D, on a short row in the middle of the floor, seen close.
  const canvas = page.locator(".study-viewer canvas").first();
  const zoom3d = async (steps = 7) => {
    await view(page, "3D");
    await canvas.evaluate((e) => e.scrollIntoView({ block: "center" }));
    const box = await canvas.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, -200); await sleep(150); }
    await sleep(1500);
    return canvas.boundingBox();
  };
  /** Points of the 3D view whose cursor says they can be pulled up or along. */
  const handles = async (box) => {
    const found = [];
    for (let y = box.y + box.height * 0.12; y < box.y + box.height * 0.9; y += 9)
      for (let x = box.x + box.width * 0.22; x < box.x + box.width * 0.78; x += 9) {
        await page.mouse.move(x, y);
        if ((await canvas.evaluate((e) => e.style.cursor)) === "ns-resize" && !found.some((p) => Math.hypot(p.x - x, p.y - y) < 22)) found.push({ x, y });
      }
    return found;
  };
  const oneShortRow = async () => {
    await view(page, "Plan");
    // The tunnels of earlier checks go: in 3D they answer the pointer like a handle.
    for (let i = (await tunnels()).length; i > 0; i--) {
      await reset();
      const u = (await tunnels())[0];
      await clickFloor(u.x + 1, u.z + 1);
      await page.keyboard.press("Delete");
      await until(async () => (await tunnels()).length === i - 1, "A tunnel was not deleted.");
    }
    await reset();
    await tool(page, "Select all rows");
    await page.keyboard.down("Shift");
    await clickFloor(...(await rowMiddle(0)));
    await page.keyboard.up("Shift");
    await page.keyboard.press("Delete");
    await count(1, "Delete");
    await pickRow();
    await type("Length", 48);
    const { width, length: deep } = (await saved()).building;
    const x = Math.round(width / 2) - 2, z = Math.round(deep / 2) - 24;
    await type("Distance from the left wall", x);
    await type("Distance from the front wall", z);
    await until(async () => near((await rows())[0].z0, z), "The row is not in the middle.");
  };

  await t("3D: yellow node picks a bay, and drags the row", async () => {
    await oneShortRow();
    // A large building is seen from further off: the camera goes closer, or the nodes are too small to hit.
    const box = await zoom3d((await saved()).building.width > 250 ? 11 : 7);
    // With the whole row selected its racks show the "grab" hand and the nodes above them the "pointer" one, so
    // the nodes are found by hovering, near the middle where the row stands (an earlier tunnel has the hand too).
    // A hand left over from an earlier hover would be read as a node.
    await page.mouse.move(box.x + 5, box.y + 5);
    await canvas.evaluate((e) => { e.style.cursor = ""; });
    let node;
    for (let y = box.y + box.height * 0.2; !node && y < box.y + box.height * 0.8; y += 6)
      for (let x = box.x + box.width * 0.4; !node && x < box.x + box.width * 0.6; x += 6) {
        await page.mouse.move(x, y);
        if ((await canvas.evaluate((e) => e.style.cursor)) !== "pointer") continue;
        await page.mouse.click(x, y);
        await sleep(150);
        const header = await card(page).locator("header").innerText();
        expect(/Bay \d/.test(header) && !/Level|Floor/.test(header), "The node did not pick a bay: " + header);
        node = { x, y };
        await card(page).locator("header nav button").first().click();
        await sleep(450);
      }
    expect(node, "No yellow node answered.");
    const before = (await rows())[0];
    for (const [dx, dy] of [[90, 45], [-90, -45]]) {
      await drag(page, node, dx, dy);
      await sleep(1500);
      if (!near((await rows())[0].x, before.x) || !near((await rows())[0].z0, before.z0)) return;
    }
    throw new Error("Dragging from the node did not move the row.");
  });

  await t("3D: right click opens the menu, a product tile paints a level", async () => {
    await oneShortRow();
    const box = await zoom3d();
    await reset(); // the nodes of a selected row float above it: the point must be on the rack itself
    let hit;
    for (let y = box.y + box.height * 0.95; !hit && y > box.y + box.height * 0.35; y -= 14)
      for (let x = box.x + box.width * 0.3; !hit && x < box.x + box.width * 0.72; x += 14) {
        await page.mouse.click(x, y, { button: "right" });
        await sleep(60);
        if (await page.locator(".study-menu").count()) hit = { x, y };
      }
    expect(hit, "No menu.");
    await page.keyboard.press("Escape");
    await reset();
    await page.getByTitle("Put Product B on a level").click();
    // The first point that opened the menu may be the very edge of the rack: a little further in is tried too.
    await changes(async () => {
      const before = await state();
      for (const [dx, dy] of [[0, 0], [8, 10], [14, 18], [0, 16], [24, 8]]) {
        await page.mouse.click(hit.x + dx, hit.y + dy);
        await sleep(600);
        if ((await state()) !== before) break;
      }
    }, "The product tile in 3D");
    await reset();
  });

  await t("3D: the end handles lengthen the row", async () => {
    await oneShortRow();
    const box = await zoom3d();
    const points = await handles(box);
    expect(points.length, "No handle found.");
    const before = await length();
    for (const p of points)
      for (const [dx, dy] of [[60, -30], [-60, 30]]) {
        await drag(page, p, dx, dy);
        await sleep(1200);
        if (!near(await length(), before)) return;
      }
    throw new Error("No handle changed the length (" + points.length + " tried).");
  });

  await t("3D: a beam and a frame foot drag up", async () => {
    await oneShortRow();
    await pickBay(2);
    const box = await zoom3d();
    const seen = new Set();
    let tried = 0;
    // The handles move with what they change: they are looked for again after each change.
    for (let round = 0; round < 6 && seen.size < 2; round++) {
      const points = await handles(box);
      tried = points.length;
      for (const p of points) {
        const before = (await rows())[0];
        await drag(page, p, 0, -45);
        await sleep(1200);
        const now = (await rows())[0];
        const kind = JSON.stringify(now.frames ?? []) !== JSON.stringify(before.frames ?? []) ? "foot" : JSON.stringify(now.edits ?? []) !== JSON.stringify(before.edits ?? []) ? "beam" : null;
        if (!kind) continue;
        const fresh = !seen.has(kind);
        seen.add(kind);
        if (fresh) break;
      }
    }
    expect(seen.size === 2, "Changed only: " + ([...seen].join(", ") || "nothing") + " (" + tried + " handles).");
    await view(page, "Plan");
  });

  // ---- Rectangle selection, snap and the column between two rows (2D) ----
  const threeRows = async () => {
    await oneShortRow();
    await view(page, "Plan");
    await reset();
    await pickRow();
    await field("Copies per Duplicate").fill("2");
    await field("Copies per Duplicate").press("Tab");
    await tool(page, "Duplicate (Ctrl+D)");
    await count(3, "Duplicate");
    await reset();
    await sleep(500);
  };
  /** Rows left to right, with their width in feet, as drawn on the plan. */
  const lineup = async () => {
    const list = await rows();
    const out = [];
    for (let i = 0; i < list.length; i++) out.push({ ...list[i], i, w: Number(await rowRect(page, i).getAttribute("width")) });
    return out.sort((p, q) => p.x - q.x);
  };
  const feetPerPixel = async () => { const p0 = await floor(0, 0), p1 = await floor(100, 0); return 100 / (p1.x - p0.x); };
  const marquee = async (from, to, shift = false) => {
    const a = await floor(...from), b = await floor(...to);
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 10 });
    await page.mouse.up();
    if (shift) await page.keyboard.up("Shift");
    await sleep(500);
  };
  const picked = async () => {
    const text = await page.getByText(/\d+ rows selected/).first().innerText().catch(() => "");
    if (text) return Number(text.match(/(\d+) rows selected/)[1]);
    return (await card(page).count()) ? 1 : 0;
  };

  await t("rows are drawn with an outline and a number on the plan", async () => {
    await threeRows();
    const n = (await rows()).length;
    for (let i = 0; i < n; i++) expect((await rowRect(page, i).getAttribute("stroke")) !== "none", "Row " + (i + 1) + " has no outline.");
    expect((await page.locator(".plan-editor text", { hasText: /^[1-9]$/ }).count()) >= n, "The rows are not numbered.");
  });

  await t("a rectangle from the left picks the rows inside it, from the right the rows it touches", async () => {
    const [a, c, d] = await lineup();
    const around = (r, pad = 3) => [[r.x - pad, r.z0 - pad], [r.x + r.w + pad, r.z1 + pad]];
    await reset();
    await marquee(...around(a));
    expect((await picked()) === 1, "The window around one row should pick that row (" + (await picked()) + ").");
    await reset();
    await marquee([a.x - 3, a.z0 - 3], [a.x + a.w / 2, a.z1 + 3]);
    expect((await picked()) === 0, "A window holding half a row should pick nothing.");
    await reset();
    // The rectangle starts on the empty floor beside the second row: a press on a row would drag the row.
    await marquee([c.x + c.w + 3, c.z0 + 10], [a.x + a.w / 2, c.z0 + 20]);
    expect((await picked()) === 2, "A crossing from the right should pick the two rows it touches (" + (await picked()) + ").");
    await reset();
    await marquee(around(a)[0], around(d)[1]);
    expect((await picked()) === 3, "A window over all three should pick them all.");
    await reset();
    await marquee(...around(a));
    await marquee(...around(d), true);
    expect((await picked()) === 2, "Shift adds the rows of a second rectangle to the first.");
  });

  await t("rows picked by a rectangle move together", async () => {
    const [a, c, d] = await lineup();
    await reset();
    await marquee([a.x - 3, a.z0 - 3], [c.x + c.w + 3, c.z1 + 3]);
    expect((await picked()) === 2, "Two rows should be picked.");
    const before = await rows();
    await page.locator(".study-move button", { hasText: "Front" }).click();
    await until(async () => (await rows()).filter((r, i) => !near(r.z0, before[i].z0)).length === 2, "The two rows did not move.");
    await tool(page, "Undo (Ctrl+Z)");
    await until(async () => JSON.stringify(await rows()) === JSON.stringify(before), "Undo did not bring them back.");
    expect(d, "A third row is there.");
  });

  await t("snap: a row dropped near the wall is drawn to it, with a guide, and the S key and the button turn it off", async () => {
    const wall = (await saved()).building.left;
    const [a] = await lineup();
    const k = await feetPerPixel();
    const at = await rowPoint(page, a.i);
    const target = wall + 1.2;
    await reset();
    expect(((await page.getByRole("button", { name: "Snap is on (S)" }).count()) === 1), "Snap should be on at the start.");
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + (target - a.x) / k, at.y, { steps: 14 });
    await sleep(400);
    const guides = await page.locator("[data-testid=snap-guide]").count();
    await page.mouse.up();
    await sleep(900);
    const landed = (await lineup())[0];
    expect(near(landed.x, wall), "Snap on: the row should stand at the wall (" + wall + "), it is at " + landed.x + ".");
    expect(guides > 0, "No guide was shown while the row was drawn to the wall.");
    expect((await page.locator("[data-testid=snap-guide]").count()) === 0, "The guide stays after the drop.");
    // off, by the button: the same gesture, from further away, lands where the pointer is let go.
    await page.getByRole("button", { name: "Snap is on (S)" }).click();
    await page.getByRole("button", { name: "Snap is off (S)" }).waitFor();
    const there = await rowPoint(page, landed.i);
    await drag(page, there, 40 / k, 0);
    await sleep(900);
    const away = (await lineup())[0];
    expect(away.x > wall + 30, "The row did not move right with snap off.");
    const back = await rowPoint(page, away.i);
    await drag(page, back, -(away.x - target) / k, 0);
    await sleep(900);
    const free = (await lineup())[0];
    expect(Math.abs(free.x - wall) > 0.3 && Math.abs(free.x - target) < 1.6, "Snap off: the row should stay near " + target + ", it is at " + free.x + ".");
    // on again, by the key
    await page.keyboard.press("s");
    await page.getByRole("button", { name: "Snap is on (S)" }).waitFor();
  });

  await t("zoom, then the middle button pans the plan and the left button draws a rectangle instead", async () => {
    await view(page, "Plan");
    const svg = page.locator("svg.study-plan").first();
    const frame = async () => (await svg.getAttribute("viewBox")).split(" ").map(Number);
    await reset();
    const whole = await frame();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in" }).click();
    await sleep(300);
    const zoomed = await frame();
    expect(zoomed[2] < whole[2] * 0.5, "Zooming in did not narrow the view (" + whole[2] + " to " + zoomed[2] + ").");
    const box = await svg.boundingBox(), from = { x: box.x + box.width * 0.6, y: box.y + box.height * 0.5 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down({ button: "middle" });
    await page.mouse.move(from.x - 80, from.y - 50, { steps: 8 });
    await page.mouse.up({ button: "middle" });
    await sleep(300);
    const panned = await frame();
    expect(Math.abs(panned[0] - zoomed[0]) > 1 && Math.abs(panned[1] - zoomed[1]) > 1, "The middle button did not move the plan.");
    expect(near(panned[2], zoomed[2]), "Panning changed the zoom.");
    expect(panned[0] > zoomed[0] && panned[1] > zoomed[1], "The plan went the wrong way.");
    const before = await frame();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 60, from.y + 40, { steps: 6 });
    await page.mouse.up();
    await sleep(300);
    const after = await frame();
    expect(near(after[0], before[0]) && near(after[1], before[1]), "The left button moved the plan instead of drawing a rectangle.");
    await page.getByRole("button", { name: "Show the whole plan" }).click();
    await sleep(300);
    expect(near((await frame())[2], whole[2]), "Fit did not bring the whole plan back.");
  });

  await t("ortho: F8 keeps a move to one axis; the floor has a cross cursor", async () => {
    const k = await feetPerPixel();
    expect((await page.getByTestId("plan-floor").evaluate((el) => getComputedStyle(el).cursor)) === "crosshair", "The floor should show a cross cursor.");
    await reset();
    expect((await page.getByRole("button", { name: "Ortho is off (F8)" }).count()) === 1, "Ortho should start off.");
    await page.keyboard.press("F8");
    await page.getByRole("button", { name: "Ortho is on (F8)" }).waitFor();
    const [a] = await lineup();
    const before = (await saved()).rows.find((r) => near(r.x, a.x));
    await drag(page, await rowPoint(page, a.i), 25 / k, 4 / k);
    await sleep(900);
    let now = (await saved()).rows.find((r) => r.id === before.id);
    expect(now.x - before.x > 10, "The row should have moved along x (" + before.x + " to " + now.x + ").");
    expect(near(now.z0, before.z0), "Ortho: the row left its line (" + before.z0 + " to " + now.z0 + ").");
    const mid = (await lineup()).find((r) => near(r.x, now.x));
    await drag(page, await rowPoint(page, mid.i), 3 / k, 8 / k);
    await sleep(900);
    const after = (await saved()).rows.find((r) => r.id === before.id);
    expect(near(after.x, now.x) && Math.abs(after.z0 - now.z0) > 3, "Ortho: the second move should go along z only (x " + now.x + " to " + after.x + ", z " + now.z0 + " to " + after.z0 + ").");
    await page.getByRole("button", { name: "Ortho is on (F8)" }).click();
    await page.getByRole("button", { name: "Ortho is off (F8)" }).waitFor();
  });

  await t("a column between two rows", async () => {
    const half = (await saved()).building.columnWidth / 2 + (await saved()).building.columnGap;
    const spacing = (await saved()).building.spacingY;
    const list = await lineup();
    const [, b, c] = list;
    await reset();
    await clickFloor(b.x + b.w / 2, b.z0 + 12);
    await page.keyboard.down("Shift");
    await clickFloor(c.x + c.w / 2, c.z0 + 12);
    await page.keyboard.up("Shift");
    expect((await picked()) === 2, "Two rows should be picked.");
    const before = JSON.stringify(await rows());
    await tool(page, "Column between two rows");
    await until(async () => JSON.stringify(await rows()) !== before, "The rows did not move.");
    const [nb, nc] = (await lineup()).slice(1);
    expect(near(nc.x - (nb.x + nb.w), 2 * half), "The gap should hold a column and its clearance (" + 2 * half + " ft), it is " + (nc.x - nb.x - nb.w) + ".");
    const line = nb.x + nb.w + half;
    const pitch = (await saved()).building.width / Math.floor((await saved()).building.width / spacing);
    expect(Math.abs(line / pitch - Math.round(line / pitch)) < 0.01, "The middle of the gap should be a column line (" + line + ").");
    await tool(page, "Undo (Ctrl+Z)");
    await until(async () => JSON.stringify(await rows()) === before, "Undo did not bring the rows back.");
    await reset();
    await clickFloor(b.x + b.w / 2, b.z0 + 12);
    expect(await page.getByRole("button", { name: "Column between two rows" }).isDisabled(), "The command should wait for two rows.");
  });

  await t("exact values: move by X and Z, copy by X and Z, a copy with no room is refused", async () => {
    await oneShortRow();
    await view(page, "Plan");
    await pickRow();
    const [r0] = await rows();
    await type("Across", 3);
    await type("Along", 5);
    await page.getByRole("button", { name: "Move by these values" }).click();
    await until(async () => near((await rows())[0].x, r0.x + 3) && near((await rows())[0].z0, r0.z0 + 5), "Move by (3, 5) ft did not land there.");
    expect(near((await rows())[0].z1 - (await rows())[0].z0, r0.z1 - r0.z0), "The move changed the length.");
    await type("Across", -3);
    await type("Along", -5);
    await page.getByRole("button", { name: "Move by these values" }).click();
    await until(async () => near((await rows())[0].x, r0.x) && near((await rows())[0].z0, r0.z0), "Move by (-3, -5) ft did not bring the row back.");
    await type("Across", 20);
    await type("Along", 0);
    await page.getByRole("button", { name: "Copy by these values" }).click();
    await count(2, "Copy by values");
    const made = (await rows()).find((r) => !near(r.x, r0.x));
    expect(near(made.x, r0.x + 20) && near(made.z0, r0.z0) && near(made.z1, r0.z1), "The copy is not 20 ft to the right.");
    await page.keyboard.press("Control+z");
    await count(1, "Undo of the copy");
    await pickRow();
    await type("Across", 0);
    await page.getByRole("button", { name: "Copy by these values" }).click();
    await page.getByText("No copy there").first().waitFor();
    await count(1, "A copy on the same place");
    await type("Across", 0);
    await type("Along", 0);
  });

  await t("mirror: left to right about the building and back, a copy beside the original, front to back in place", async () => {
    await oneShortRow();
    await view(page, "Plan");
    await pickRow();
    const { width } = (await saved()).building;
    const [r0] = await lineup();
    await page.getByLabel("Mirror line").selectOption("building");
    await page.getByRole("button", { name: "Mirror left ↔ right" }).click();
    await until(async () => near((await rows())[0].x, width - r0.x - r0.w), "The row is not where the mirror puts it.");
    expect(near((await rows())[0].z0, r0.z0), "Mirroring left to right moved the row along the building.");
    await page.getByRole("button", { name: "Mirror left ↔ right" }).click();
    await until(async () => near((await rows())[0].x, r0.x), "Twice did not bring the row back.");
    await page.getByLabel("Mirror line").selectOption("selection");
    await page.getByLabel("Keep the original rows").check();
    await page.getByRole("button", { name: "Mirror left ↔ right" }).click();
    await count(2, "Mirror with the original kept");
    const copy = (await rows()).find((r) => !near(r.x, r0.x));
    expect(near(copy.x, r0.x + r0.w), "The copy does not stand against the original (" + copy.x + ", the original ends at " + (r0.x + r0.w) + ").");
    await page.keyboard.press("Control+z");
    await count(1, "Undo of the mirror copy");
    await pickRow();
    await page.getByLabel("Keep the original rows").uncheck();
    const before = (await rows())[0];
    await page.getByRole("button", { name: "Mirror front ↕ back" }).click();
    await sleep(2500);
    const after = (await rows())[0];
    expect(near(after.z0, before.z0) && near(after.z1, before.z1) && near(after.x, before.x), "A row mirrored front to back in place should stay where it is.");
    expect(!(await page.getByText(/Not mirrored|cannot be flipped|do not fall/).count()), "The mirror was refused.");
  });

  await t("rotate: a row turns across the building, is dragged and lengthened there, shows in 3D, and R turns it back", async () => {
    await oneShortRow();
    await view(page, "Plan");
    await pickRow();
    const was = (await rows())[0], long = was.z1 - was.z0;
    const wide = Number(await rowRect(page, 0).getAttribute("width"));
    await tool(page, "Rotate rows 90° (R)");
    await until(async () => (await rows())[0].turned === true, "The row did not turn.");
    const turned = (await rows())[0];
    expect(near(turned.z1 - turned.z0, long), "Turning changed the length of the row.");
    const rect = rowRect(page, 0);
    expect(near(Number(await rect.getAttribute("width")), long) && near(Number(await rect.getAttribute("height")), wide), "On the plan the row is not lying across the building.");
    expect(!(await page.getByText(/Not turned/).count()), "The turn was refused.");
    // dragged along the width: it stays turned and moves
    const centre = [turned.z0 + long / 2, turned.x + wide / 2];
    const from = await floor(...centre), to = await floor(centre[0] + 12, centre[1]);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + to.x) / 2, from.y, { steps: 4 });
    await page.mouse.move(to.x, to.y, { steps: 4 });
    await page.mouse.up();
    await until(async () => { const r = (await rows())[0]; return r.turned === true && r.z0 > turned.z0 + 4; }, "The turned row did not follow the pointer along the width.");
    // its end handle lengthens it along the width
    const moved = (await rows())[0];
    const handle = page.getByTestId("end-end");
    await handle.waitFor();
    const box = await handle.boundingBox();
    expect(box.height > box.width, "The end handle of a turned row should stand across it.");
    const a = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(a.x + 30, a.y, { steps: 6 });
    await page.mouse.up();
    await until(async () => (await rows())[0].z1 > moved.z1 + 1, "The end handle did not lengthen the turned row.");
    // 3D: the racks are drawn, the page stays whole
    await view(page, "3D");
    await sleep(1500);
    const shot = await page.locator(".study-viewer canvas").first().screenshot({ path: join(OUT, "rotate-3d.png") });
    expect(shot.length > 2000, "The 3D view is empty.");
    await view(page, "Plan");
    await page.keyboard.press("r");
    await until(async () => (await rows())[0].turned !== true, "R did not turn the row back.");
    const back = (await rows())[0];
    expect(near(back.z1 - back.z0, (await length(0))), "Turning back changed the length.");
  });

  await t("polar array: three copies stand 90 degrees apart about the middle of the building", async () => {
    // Rows with gaps or bays set one by one cannot run the other way round: start from clean rows.
    await view(page, "Plan");
    await reset();
    await tool(page, "Start again from demand");
    await sleep(800);
    await oneShortRow();
    await view(page, "Plan");
    await pickRow();
    const { width, length: depth } = (await saved()).building;
    await type("Length", 40);
    await type("Distance from the left wall", Math.round(width / 2 + 10));
    await type("Distance from the front wall", Math.round(depth / 2 - 30));
    await until(async () => { const r = (await rows())[0]; return near(r.z1 - r.z0, 40) && near(r.x, Math.round(width / 2 + 10)); }, "The row was not placed for the array.");
    await pickRow();
    await page.getByLabel("Polar centre").selectOption("building");
    await page.getByLabel("Polar copies").selectOption("3");
    await page.getByRole("button", { name: "Make the polar copies" }).click();
    await count(4, "Polar array");
    const list = await rows();
    expect(list.filter((r) => r.turned).length === 2, "Two of the four rows should lie across the building.");
    expect(list.every((r) => near(r.z1 - r.z0, 40)), "A copy changed length.");
    expect(!(await page.getByText(/No copies/).count()), "The array was refused.");
    await page.keyboard.press("Control+z");
    await count(1, "Undo of the array");
  });

}

async function studio(browser) {
  const page = await openPage(browser);
  const made = [];
  if (remote) await api(page, "POST", "/api/auth/login", { email: process.env.UI_EMAIL, password: process.env.UI_PASSWORD });
  else await api(page, "POST", "/api/auth/setup", { name: "UI Test", email: "uitest@example.com", password: "Ui-Test-Password-2026" });
  const project = await api(page, "POST", "/api/projects", { name: "UI test (delete me)" });
  made.push(project.id);
  const read = async () => (await api(page, "GET", `/api/projects/${project.id}`)).tool_settings;
  const at = (tail) => page.goto(`${BASE}/workspaces/${project.id}/${tail}`);
  try {
    await check("Studio: an untouched configuration is sent to the Warehouse Wizard", async () => {
      await at("system-configurator");
      await page.getByRole("button", { name: "Use in Warehouse Wizard" }).click();
      await page.getByLabel("Product A rack bay").getByText("Configuration 1").waitFor();
      await page.getByLabel("Product B rack bay").getByText("Configuration 1").waitFor();
      expect(!page.url().includes("rack="), "The address still asks for the configuration.");
    });

    await check("Studio: the pallet type of the design view is accepted by the server", async () => {
      await page.getByRole("combobox", { name: /pallet type/i }).first().click();
      await page.getByRole("option", { name: "Chip pallet" }).click();
      for (let i = 0; i < 40 && (await read()).warehouse?.products[0].pallet !== "Chip pallet"; i++) await sleep(250);
      expect((await read()).warehouse.products[0].pallet === "Chip pallet", "Not saved.");
    });

    await designTools(page, "Studio", async () => (await read()).warehouse ?? {});
    await moreTools(page, "Studio", async () => (await read()).warehouse ?? {});
    await budgetTools(page, "Studio", async () => (await read()).warehouse_budget ?? {});

    await check("Studio: everything is still there after a reload", async () => {
      await sleep(1500);
      const before = JSON.stringify((await read()).warehouse.rows);
      await at("configurator?step=storage");
      await view(page, "Plan");
      await sleep(2000);
      expect(JSON.stringify((await read()).warehouse.rows) === before, "The rows changed on reload.");
      expect((await page.locator(".plan-editor").count()) === 1, "The plan did not open.");
    });

    await check("Studio: Start again from demand redraws the rows", async () => {
      const before = JSON.stringify((await read()).warehouse.rows);
      await tool(page, "Start again from demand");
      for (let i = 0; i < 40 && JSON.stringify((await read()).warehouse.rows) === before; i++) await sleep(250);
      expect(JSON.stringify((await read()).warehouse.rows) !== before, "Nothing changed.");
    });

    await check("Studio: every step opens", async () => {
      for (const name of ["Building", "Product", "Operation Data", "MHE", "Storage System", "Budget", "Report"]) {
        const button = page.locator(".study-steps button", { hasText: name });
        if (!(await button.count())) continue;
        await button.click();
        await page.locator(".study-workspace, aside").getByRole("heading", { name, exact: false }).first().waitFor();
      }
    });

    await check("Studio: the PDF report and the 3D model download", async () => {
      await step(page, "Report");
      const study = (await read()).warehouse, b = study.building;
      const pdf = await pdfRead(await download(page, () => page.getByRole("button", { name: "PDF report" }).click()));
      expect(pdf.pages >= 3, "The study PDF has only " + pdf.pages + " page(s).");
      expect(pdf.text.includes("UI test (delete me)"), "The PDF does not carry the project name.");
      expect(pdf.text.includes(`${study.rows.length} rows`), "The PDF does not say " + study.rows.length + " rows: " + pdf.text.match(/\d+ rows/)?.[0]);
      expect(new RegExp(`(${b.width} x ${b.length}|${b.length} x ${b.width}) ft`).test(pdf.text), "The PDF does not give the building size " + b.width + " x " + b.length + " ft.");
      expect(pdf.text.includes("Product A") && pdf.text.includes("Product B"), "The PDF does not list both products.");
      const glb = glbRead(await download(page, () => page.getByRole("button", { name: "3D model (GLB)" }).last().click()));
      expect(glb.magic === "glTF" && glb.version === 2 && glb.whole, "The GLB header is not valid.");
      expect(glb.meshes >= study.rows.length && glb.triangles > 1000, "The GLB is nearly empty (" + glb.meshes + " meshes, " + glb.triangles + " triangles).");
      const metres = [b.width, b.length].map((v) => v * 0.3048).sort((x, y) => y - x), model = [glb.size[0], glb.size[2]].sort((x, y) => y - x);
      expect(model.every((v, i) => Math.abs(v - metres[i]) < 3), "The GLB is " + model.map((v) => v.toFixed(1)) + " m wide, the building " + metres.map((v) => v.toFixed(1)) + " m.");
    });

    await check("Studio: a description drafts configurations, kept with the project, and one goes to the Warehouse Wizard", async () => {
      await at("system-configurator");
      const before = (await read()).system_configurator?.configs?.length ?? 1;
      await page.getByRole("textbox", { name: "Describe what you need" }).fill("4 levels high, 22 ft clear height, 12 ft aisle, 600 positions, with a forklift");
      await page.getByRole("button", { name: "Draft configurations from this text" }).click();
      const report = page.getByRole("status", { name: "Drafts made" });
      await report.getByText(/Draft – \d pallets? per level/).first().waitFor();
      await report.getByText("Clear height 264 in").waitFor();
      await report.getByText(/Not understood: .*forklift/).waitFor();
      let configs = [];
      for (let i = 0; i < 40; i++) {
        configs = (await read()).system_configurator?.configs ?? [];
        if (configs.length >= before + 2) break;
        await sleep(250);
      }
      expect(configs.length >= before + 2, "Fewer than two drafts were kept (" + (configs.length - before) + ").");
      expect(configs.slice(before).every((c) => /^Draft/.test(c.name) && c.config?.levels >= 1 && c.config?.pallets >= 1), "A draft is not a complete configuration.");
      expect(new Set(configs.slice(before).map((c) => c.config.pallets)).size === configs.length - before, "Two drafts have the same bay width.");
      // the first draft is the one on screen, and it goes to the Warehouse Wizard
      await page.getByRole("button", { name: "Use in Warehouse Wizard" }).click();
      await page.getByLabel("Product A rack bay").getByText(/Draft/).waitFor();
    });

    await check("Studio: a language model can read the text instead (answers faked here), and the rules take over when it fails", async () => {
      const reading = { clear_height_in: 264, aisle_in: 144, levels: 5, positions: 800, pallet_length_in: null, pallet_width_in: null, pallet_height_in: null, pallet_weight_lb: null, floor_pallets: null, understood: ["5 niveaux de stockage", "800 emplacements"], ignored: ["livraison en mars"], questions: ["Quelle est la capacité du plancher ?"] };
      let calls = 0, fail = false;
      await page.route("**/api/need-reading/models", (route) => route.fulfill({ json: { default: "test-model", models: [{ value: "test-model", label: "Test model" }] } }));
      await page.route("**/api/need-reading", (route) => {
        calls++;
        return fail ? route.fulfill({ status: 502, json: { detail: "The model could not read the text. Try again or choose another model." } }) : route.fulfill({ json: reading });
      });
      await at("system-configurator");
      const before = (await read()).system_configurator?.configs?.length ?? 1;
      await page.getByRole("textbox", { name: "Describe what you need" }).fill("Le client veut cinq niveaux, environ huit cents emplacements, allée de douze pieds, livraison en mars");
      await page.getByRole("button", { name: /Draft with AI/ }).click();
      const report = page.getByRole("status", { name: "Drafts made" });
      await report.getByText("Read by an AI model: check each figure.").waitFor();
      await report.getByText("5 niveaux de stockage").waitFor();
      await report.getByText("Quelle est la capacité du plancher ?").waitFor();
      await report.getByText(/Not understood: .*livraison en mars/).waitFor();
      expect(calls === 1, "The model was asked " + calls + " times.");
      let configs = [];
      for (let i = 0; i < 40; i++) {
        configs = (await read()).system_configurator?.configs ?? [];
        if (configs.length > before) break;
        await sleep(250);
      }
      expect(configs.length > before && configs.slice(before).every((c) => /^Draft/.test(c.name) && c.config?.levels >= 1), "No draft was kept from the model's reading (" + configs.slice(before).map((c) => c.name).join(" | ") + ").");
      // the model fails: the rules read the sentence, and it is said
      fail = true;
      await page.getByRole("textbox", { name: "Describe what you need" }).fill("3 levels, 20 ft clear height");
      await page.getByRole("button", { name: /Draft with AI/ }).click();
      await report.getByText(/The AI model could not read the text .*the rules read it instead/).waitFor();
      await report.getByText("Clear height 240 in").waitFor();
      await page.unroute("**/api/need-reading");
      await page.unroute("**/api/need-reading/models");
    });

    await check("Studio: the elevation report ticks only the configuration on screen, and All prints both", async () => {
      await at("system-configurator");
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Add", exact: true }).click();
      await sleep(2000);
      await page.getByRole("button", { name: "Elevation report" }).click();
      const boxes = page.getByRole("dialog").getByRole("checkbox");
      const total = (await read()).system_configurator.configs.length;
      expect((await boxes.count()) === total && total >= 2, "Every configuration of the project is expected in the list (" + total + ").");
      expect(!(await boxes.nth(0).isChecked()) && (await boxes.nth(total - 1).isChecked()) && (await page.getByRole("dialog").getByRole("checkbox", { checked: true }).count()) === 1, "Only the one on screen should be ticked.");
      await page.getByRole("dialog").getByRole("button", { name: "All", exact: true }).click();
      const pdf = await pdfRead(await download(page, () => page.getByRole("button", { name: "Download PDF (" + total + " configurations)" }).click()));
      const names = (await read()).system_configurator.configs.map((c) => c.name);
      expect(names.every((n) => pdf.text.includes("Elevation " + n)), "A configuration is missing from the elevation PDF: " + names.join(" | "));
    });

    await check("Studio: no page error", async () => expect(!page.errors.length, page.errors[0]));
  } finally {
    for (const id of made) await api(page, "DELETE", `/api/projects/${id}`).catch((e) => console.log("Not deleted:", e.message));
    await page.context().close();
  }
}

async function lite(browser) {
  const page = await openPage(browser);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem("warehouse-wizard-lite") || "null")?.study ?? {});
  await page.goto(`${BASE}/wizard-lite`);
  await page.locator(".study-steps button").first().waitFor();
  await designTools(page, "Lite", stored);
  await moreTools(page, "Lite", stored);
  await budgetTools(page, "Lite", async () => (await page.evaluate(() => JSON.parse(localStorage.getItem("warehouse-wizard-lite") || "null")?.budget)) ?? {});

  await check("Lite: a shared link brings the moved rows back", async () => {
    const before = await stored();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    const field = page.getByRole("dialog").locator("input[readonly]");
    await page.waitForFunction(() => document.querySelector("[role=dialog] input[readonly]")?.value);
    const link = await field.inputValue();
    expect(link.startsWith(`${BASE}/wizard-lite#v1.`), "Unexpected link: " + link.slice(0, 80));
    const other = await openPage(browser);
    await other.goto(link);
    await other.locator(".study-steps button").first().waitFor();
    await sleep(1500);
    const got = await other.evaluate(() => JSON.parse(localStorage.getItem("warehouse-wizard-lite") || "null")?.study ?? {});
    expect(JSON.stringify(got.rows) === JSON.stringify(before.rows), "The rows of the link differ.");
    expect(JSON.stringify(got.tunnels) === JSON.stringify(before.tunnels), "The tunnels of the link differ.");
    await other.context().close();
    current = page;
  });

  await check("Lite: no page error", async () => expect(!page.errors.length, page.errors[0]));
  await page.context().close();
}

let browser;
try {
  if (!remote) await startServer();
  browser = await chromium.launch({ channel: process.env.UI_BROWSER ?? "msedge", args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  if (only !== "lite" && (!remote || process.env.UI_EMAIL)) await studio(browser);
  if (only !== "studio") await lite(browser);
} finally {
  await browser?.close();
  stopServer();
}
const failed = results.filter(([ok]) => !ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed on ${BASE}. Files in ${OUT}`);
process.exit(failed.length ? 1 : 0);
