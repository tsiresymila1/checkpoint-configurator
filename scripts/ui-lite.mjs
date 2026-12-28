/** Warehouse Wizard Lite in a real browser: the seven steps, from an area to a verdict. Run by ui-test.mjs. */
export async function lite(browser, { BASE, OUT, check, expect, sleep, openPage, download, pdfRead, drag, use }) {
  const page = await openPage(browser);
  const saved = (p = page) => p.evaluate(() => JSON.parse(localStorage.getItem("warehouse-wizard-lite") || "null"));
  const study = async () => (await saved()).study;
  const button = (name) => page.getByRole("button", { name, exact: true });
  const step = async (name) => { await page.locator(".study-steps button", { hasText: name }).click(); await sleep(500); };
  const fill = async (label, value) => { await page.getByLabel(label).fill(String(value)); await sleep(150); };
  const shot = (name) => page.screenshot({ path: `${OUT}/lite-${name}.png` });
  const middle = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height * 0.4 }; };
  await page.goto(`${BASE}/wizard-lite`);
  await page.locator(".study-steps button").first().waitFor();

  await check("Lite: an area gives a building with a regular grid", async () => {
    await fill("Floor area", 50000);
    const b = (await study()).building;
    expect(Math.abs(b.length * b.width - 50000) < 500, `${b.length} x ${b.width}`);
    expect(b.spacingX <= 40 && b.spacingY <= 40, "The grid is over 40 ft.");
    await shot("1-building");
  });

  await check("Lite: unknown volumes give no truck count, given volumes give one", async () => {
    await step("Operation");
    expect(!(await page.getByText("Trucks needed").count()), "Trucks counted without volumes.");
    for (const [label, value] of [["Pallet positions wanted", 3000], ["Dock doors", 8], ["Pallets in", 400], ["Pallets out", 480]]) await fill(label, value);
    expect(await page.getByText("Trucks needed").count(), "No truck count.");
    await shot("2-operation");
  });

  await check("Lite: the zoning proposed can be moved and resized", async () => {
    await step("Zoning");
    await button("Propose zoning").click();
    expect(!(await study()).zones.length, "The zones came before Use.");
    await button("Use").click();
    const office = async () => (await study()).zones.find((z) => z.kind === "office"), before = await office();
    await drag(page, await middle(page.locator("[data-zone=office]")), 20, 150);
    const moved = await office();
    expect(moved.z > before.z + 20 && moved.width === before.width, "The office did not move.");
    await drag(page, await middle(page.locator("[data-corner]")), 40, 30);
    expect((await office()).width > moved.width, "The office was not resized.");
    await shot("3-zoning");
  });

  await check("Lite: a sentence fills the pallets, with their elevation", async () => {
    await step("Pallets");
    await page.locator("textarea").fill("40 x 48 pallets, 60 in high, 2,000 lb, 3,000 positions");
    await button("Read this text").click();
    await button("Use").click();
    await sleep(300);
    const p = (await study()).products[0];
    expect(p.palletWidth === 40 && p.height === 60 && p.weight === 2000 && p.demand === 3000, JSON.stringify(p));
    expect((await page.locator(".wl-elevations > button").count()) >= 2, "No choice of elevation.");
    await shot("4-pallets");
  });

  await check("Lite: a system brings its truck, and another grid holds more", async () => {
    await step("Storage");
    const options = page.locator(".wl-options button");
    expect((await options.count()) === 4, "Four systems are expected.");
    await options.nth(1).click();
    await sleep(300);
    const most = async () => Number((await options.nth(1).innerText()).match(/up to ([\d,]+)/)[1].replace(/,/g, "")), before = await most();
    await button("Propose another column grid").click();
    await shot("5-grid");
    await button("Use").click();
    await sleep(500);
    expect((await study()).truck === "single" && (await most()) > before, `${before} then ${await most()}`);
    await shot("5-storage");
  });

  await check("Lite: a row moves, and a change that would lose it asks first", async () => {
    const before = await study(), row = page.locator(".plan-editor > g > rect:first-child").nth(2);
    await drag(page, await middle(row), -14, 0);
    await sleep(300);
    const moved = await study();
    expect(moved.rows[2].x < before.rows[2].x - 1, "The row did not move.");
    await shot("5-moved");
    await page.locator(".wl-options button").nth(3).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    expect((await study()).rows[2].x === moved.rows[2].x && (await study()).truck === "single", "Cancel changed the study.");
    await button("Tunnel").click();
    await sleep(300);
    expect((await study()).tunnels.length === 1, "No tunnel.");
  });

  await check("Lite: the full wizard's tools stay out", async () => {
    const before = JSON.stringify((await study()).rows), at = await middle(page.locator(".plan-editor > g > rect:first-child").first());
    await page.mouse.click(at.x, at.y, { button: "right" });
    for (const key of ["s", "F8"]) await page.keyboard.press(key);
    expect(!(await page.getByRole("menu").count()), "The right-click menu opened.");
    expect(JSON.stringify((await study()).rows) === before, "A key changed the rows.");
    await button("3D").click();
    await sleep(2500);
    await shot("5-3d");
    await button("Plan").click();
  });

  await check("Lite: the budget and the result", async () => {
    await step("Budget");
    await shot("6-budget");
    await step("Result");
    expect((await page.locator(".wl-verdict").getAttribute("data-kind")) === "incompatible", "The aisle made too narrow by hand is not in the result.");
    expect((await page.locator(".wl-checks li", { hasText: "Floor slab" }).getAttribute("data-state")) === "unchecked", "The slab cannot be counted as checked.");
    expect(await page.locator(".wl-next li").count(), "Nothing to do next.");
    await shot("7-result");
    const pdf = await pdfRead(await download(page, () => button("PDF report").click()));
    expect(pdf.pages >= 2, `${pdf.pages} page(s) in the PDF.`);
  });

  await check("Lite: a shared link brings the whole study back", async () => {
    const before = await saved();
    await button("Share").click();
    await page.waitForFunction(() => document.querySelector("[role=dialog] input[readonly]")?.value);
    const link = await page.getByRole("dialog").locator("input[readonly]").inputValue();
    expect(link.startsWith(`${BASE}/wizard-lite#v1.`), "Unexpected link: " + link.slice(0, 80));
    const other = await openPage(browser);
    await other.goto(link);
    await other.locator(".study-steps button").first().waitFor();
    await sleep(1500);
    const got = await saved(other);
    expect(JSON.stringify([got.study, got.lite]) === JSON.stringify([before.study, before.lite]), "The study of the link differs.");
    await other.context().close();
    use(page);
    await page.keyboard.press("Escape");
  });

  await check("Lite: a study of the version before still opens", async () => {
    const old = await browser.newContext(), tab = await old.newPage(), now = await saved();
    const { zones: _z, aisle: _a, paired: _p, rows: _r, rowsKey: _k, tunnels: _t, ...rest } = now.study;
    await tab.addInitScript((v) => { if (!localStorage.getItem("warehouse-wizard-lite")) localStorage.setItem("warehouse-wizard-lite", v); }, JSON.stringify({ v: 1, name: "Old study", study: rest, budget: now.budget }));
    await tab.goto(`${BASE}/wizard-lite`);
    await tab.locator(".study-steps button").first().waitFor();
    expect((await tab.getByLabel("Project name").inputValue()) === "Old study", "The old study was not opened.");
    await old.close();
  });

  await check("Lite: readable in dark and on a tablet", async () => {
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await shot("8-dark");
    for (const width of [1024, 820, 768]) {
      await page.setViewportSize({ width, height: 1100 });
      await sleep(400);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `The page is wider than ${width} px.`);
      expect((await page.locator(".study-canvas").boundingBox()).height > 200, `The plan is hidden at ${width} px.`);
      await shot(`8-tablet-${width}`);
    }
  });

  await check("Lite: no page error", async () => expect(!page.errors.length, page.errors[0]));
  await page.context().close();
}
