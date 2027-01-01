const ADMIN = { name: "UI Test", email: "uitest@example.com", password: "Ui-Test-Password-2026" };
const AGENT = { name: "Alex Agent", email: "agent@example.com", role: "lite_user", company: "Example Realty" }, PASSWORD = "Agent-Password-2026";

/** An administrator sets the prices and invites an agent, who chooses a password. */
async function prepare(page, api) {
  await api(page, "POST", "/api/auth/setup", ADMIN).catch(() => api(page, "POST", "/api/auth/login", { email: ADMIN.email, password: ADMIN.password }));
  await api(page, "PUT", "/api/lite/rates", { racking: { "Single Selective": 120, "Double Deep": 130 }, trucks: { counter: 48500, single: 62500, double: 72000, vna: 131500 }, installation: 12, freight: 5, contingency: 8 });
  const { token } = await api(page, "POST", "/api/accounts", AGENT);
  await api(page, "POST", "/api/invitations/password", { token, password: PASSWORD });
  await api(page, "POST", "/api/auth/logout", {});
}

/** Warehouse Wizard Lite in a real browser: the sign-in, the projects, then the seven steps from an area to a verdict.
 *  Run by ui-test.mjs. On a deployed site without an account, only the closed door is checked. */
export async function lite(browser, { BASE, OUT, check, expect, sleep, openPage, download, pdfRead, drag, use, api, remote }) {
  const page = await openPage(browser);
  let project = "";
  const settled = (p = page) => p.locator('.wl-saving[data-state="saved"]').waitFor();
  const saved = async (p = page, id = project) => { await sleep(60); await settled(p); return (await (await p.request.get(`${BASE}/api/lite/projects/${id}`)).json()).state; };
  const study = async () => (await saved()).study;
  const button = (name) => page.getByRole("button", { name, exact: true });
  const step = async (name) => { await page.locator(".study-steps button", { hasText: name }).click(); await sleep(500); };
  const fill = async (label, value) => { await page.getByLabel(label).fill(String(value)); await sleep(150); };
  /** Puts the window of the step away, to work on the plan behind it. */
  const clear = async () => { const x = page.locator('.wl-drag-header [aria-label="Close study inputs"]'); if (await x.count()) await x.click(); await sleep(250); };
  const tab = async (name) => { await page.getByRole("tab", { name }).click(); await sleep(250); };
  const shot = (name) => page.screenshot({ path: `${OUT}/lite-${name}.png` });
  const middle = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height * 0.4 }; };
  /** On a row, under the areas of the front, which would be taken instead. */
  const onRow = async (locator) => { const b = await locator.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height * 0.6 }; };
  if (!remote) await prepare(page, api);

  await check("Lite: nothing opens without an account", async () => {
    await page.goto(`${BASE}/wizard-lite`);
    await page.getByRole("heading", { name: "Sign in" }).waitFor();
    expect(!(await page.locator(".study-steps").count()), "The wizard shows without a sign-in.");
    expect((await page.request.get(`${BASE}/api/lite/projects`)).status() === 401, "The projects answer without a sign-in.");
    await shot("0-sign-in");
  });
  if (remote && !process.env.UI_LITE_EMAIL) return page.context().close();

  await check("Lite: an agent signs in, finds no project, and creates one", async () => {
    await page.goto(`${BASE}/wizard-lite`);
    await page.getByLabel("Email").fill(process.env.UI_LITE_EMAIL ?? AGENT.email);
    await page.getByLabel("Password").fill(process.env.UI_LITE_PASSWORD ?? PASSWORD);
    await button("Sign in").click();
    await page.getByRole("heading", { name: "My projects" }).waitFor();
    await shot("0-empty");
    await page.getByRole("link", { name: "Guide", exact: true }).click();
    await page.getByRole("heading", { name: "What to ask the customer" }).waitFor();
    await shot("0-guide");
    const sheet = (await page.pdf({ path: `${OUT}/lite-guide.pdf`, format: "Letter", margin: { top: "12mm", bottom: "12mm", left: "12mm", right: "12mm" } })).toString("latin1").match(/\/Type\s*\/Page\b/g);
    expect(sheet?.length === 1, `The guide prints on ${sheet?.length} pages.`);
    await page.getByRole("link", { name: "My projects", exact: true }).click();
    await button("New project").first().click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Project name").fill("North building");
    await form.getByLabel("Customer").fill("Example Foods");
    await form.getByLabel("City or address").fill("Laval");
    await form.getByLabel("What you already know").fill("9 dock doors, 32 ft clear");
    expect((await form.locator(".wl-understood li").count()) === 2, "The sentence was not understood.");
    await shot("0-new");
    await form.getByRole("button", { name: "Create project" }).click();
    await page.locator(".study-steps button").first().waitFor();
    project = page.url().split("/").at(-1);
    const s = await saved();
    expect(s.study.building.height === 32 && s.lite.operation.dockDoors === 9, "The sentence was not applied.");
    await page.locator(".wl-scene canvas").waitFor();
    await sleep(2500);
    await shot("0-inside-empty");
  });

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
    for (const [label, value] of [["Pallet positions wanted", 3000], ["Dock doors", 8]]) await fill(label, value);
    await tab("Daily flows");
    for (const [label, value] of [["Pallets in", 400], ["Pallets out", 480]]) await fill(label, value);
    expect(await page.getByText("Trucks needed").count(), "No truck count.");
    await shot("2-operation");
  });

  await check("Lite: the zoning proposed can be moved and resized", async () => {
    await step("Zoning");
    await button("Plan").click();
    await button("Propose zoning").click();
    expect(!(await study()).zones.length, "The zones came before Use.");
    await button("Use").click();
    await clear();
    const office = async () => (await study()).zones.find((z) => z.kind === "office"), before = await office();
    await drag(page, await middle(page.locator("[data-zone=office]")), 20, 150);
    const moved = await office();
    expect(moved.z > before.z + 20 && moved.width === before.width, "The office did not move.");
    await drag(page, await middle(page.locator("[data-corner]")), 40, 30);
    expect((await office()).width > moved.width, "The office was not resized.");
    await shot("3-zoning");
    await button("3D").click();
    await button("Top").click();
    await sleep(2500);
    // Seen from the top the building fills the view: the staging, by the docks, is moved away from them.
    const staging = async () => (await study()).zones.find((z) => z.kind === "staging"), was = await staging(), b = (await study()).building,
      box = await page.locator(".wl-scene canvas").boundingBox(), { x: at, y: up } = { x: was.x + was.width * 0.5, y: was.z + was.length * 0.8 };
    const scale = await page.evaluate(([w, l, height, width]) => { const pad = Math.max(5, Math.max(w, l) * 0.02), v = Math.tan((38 * Math.PI) / 360); return height / (2 * v * 1.08 * Math.max((l / 2 + pad) / v, (w / 2 + pad) / (v * (width / height)))); }, [b.width, b.length, box.height, box.width]);
    await drag(page, { x: box.x + box.width / 2 + (at - b.width / 2) * scale, y: box.y + box.height / 2 + (up - b.length / 2) * scale }, 0, 90);
    await sleep(300);
    const now = await staging();
    expect(now.z > was.z + 10 && now.width === was.width, `The staging did not move in 3D: ${was.z} then ${now.z}.`);
    await shot("3-zoning-3d-top");
    await button("Overview").click();
    await sleep(2000);
    await shot("3-zoning-3d");
    await button("Plan").click();
  });

  await check("Lite: a sentence fills the pallets, with their elevation", async () => {
    await step("Pallets");
    await page.locator("textarea").fill("40 x 48 pallets, 60 in high, 2,000 lb, 3,000 positions");
    await button("Read this text").click();
    await button("Use").click();
    await sleep(300);
    await tab("Products");
    const p = (await study()).products[0];
    expect(p.palletWidth === 40 && p.height === 60 && p.weight === 2000 && p.demand === 3000, JSON.stringify(p));
    await tab("Elevation");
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
    await tab("Columns & aisle");
    await button("Propose another column grid").click();
    await shot("5-grid");
    await button("Use").click();
    await sleep(500);
    await tab("Systems");
    expect((await study()).truck === "single" && (await most()) > before, `${before} then ${await most()}`);
    await shot("5-storage");
  });

  await check("Lite: the columns in the way of the racks are red, with what they cost", async () => {
    await clear();
    const drawn = async () => (await saved()).study.rows?.length;
    expect(await drawn(), "No rows.");
    await step("Storage");
    const marks = await page.locator(".wl-conflict-marks > g").count(), said = page.locator(".wl-clash");
    if (marks) expect((await said.innerText()).includes(`${marks} column`), `${marks} marks, but: ${await said.innerText()}`);
    else expect(!(await said.count()), "Columns are said to be in the way, and none is red.");
    await shot("5-clash");
  });

  await check("Lite: a row moves, and a change that would lose it asks first", async () => {
    await clear();
    const before = await study(), row = page.locator(".plan-editor > g > rect:first-child").nth(2);
    await drag(page, await onRow(row), -14, 0);
    await sleep(300);
    const moved = await study();
    expect(moved.rows[2].x < before.rows[2].x - 1, "The row did not move.");
    await shot("5-moved");
    await step("Storage");
    await page.locator(".wl-options button").nth(3).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    expect((await study()).rows[2].x === moved.rows[2].x && (await study()).truck === "single", "Cancel changed the study.");
    await tab("Rows & tunnels");
    await button("Tunnel").click();
    await sleep(300);
    expect((await study()).tunnels.length === 1, "No tunnel.");
    await step("Building");
    expect(await page.locator(".plan-editor > g > rect:first-child").count(), "The rows cannot be edited from another step.");
  });

  await check("Lite: the window stays where it is dropped", async () => {
    await step("Storage");
    await sleep(400);
    const box = page.locator(".wl-floating-dialog"), from = await box.boundingBox(), hand = { x: from.x + 200, y: from.y + 20 };
    await page.mouse.move(hand.x, hand.y);
    await page.mouse.down();
    await page.mouse.move(hand.x - 250, hand.y + 60, { steps: 6 });
    await sleep(60);
    // Its place at every picture just after it is dropped: it must not go back, even for an instant.
    await page.evaluate(() => { window.places = []; const look = () => { const b = document.querySelector(".wl-floating-dialog").getBoundingClientRect(); window.places.push([b.x, b.y, Number(getComputedStyle(document.querySelector(".wl-floating-dialog")).opacity)]); if (window.places.length < 40) requestAnimationFrame(look); }; look(); });
    await page.mouse.up();
    await sleep(1200);
    const places = await page.evaluate(() => window.places);
    expect(places.length > 10 && places.every(([x, y, seen]) => Math.abs(x - from.x + 250) < 3 && Math.abs(y - from.y - 60) < 3 && seen === 1), JSON.stringify([from, places.slice(0, 8)]));
    await shot("5-dropped");
    await page.getByRole("button", { name: "Put the window back on the side" }).click();
    await sleep(300);
    const side = await box.boundingBox(), drawing = await page.locator(".study-canvas").boundingBox();
    expect(Math.abs(side.x - from.x) < 3 && drawing.x + drawing.width <= side.x + 1, "On the side, the window covers the drawing.");
    await clear();
    const edge = (selector) => page.locator(selector).boundingBox(), zoom = await edge(".study-zoom"), said = await edge(".wl-live-verdict");
    expect(zoom.y + zoom.height <= said.y && said.x + said.width > 1750, "The zoom is over the verdict.");
  });

  await check("Lite: a change typed in words is shown, then applied", async () => {
    await page.getByLabel("Type a change").fill("10 dock doors and 42 ft clear");
    await page.keyboard.press("Enter");
    expect((await page.locator(".wl-ask li").count()) === 2, "The change was not understood.");
    await shot("5-ask");
    await page.locator(".wl-ask").getByRole("button", { name: "Close", exact: true }).click();
    expect((await saved()).lite.operation.dockDoors === 8, "Closing applied the change.");
  });

  await check("Lite: what the rules cannot read goes to the AI, and is shown before it is applied", async () => {
    let sent;
    await page.route("**/api/lite/ask", (route) => { sent = route.request().postDataJSON(); return route.fulfill({ json: { phrases: ["10 dock doors", "42 ft clear", "paint it blue"], not_possible: ["a lift"] } }); });
    await page.getByLabel("Type a change").fill("ajoute deux quais et monte le plafond");
    await page.keyboard.press("Enter");
    await page.getByText("Read by AI: check it before you apply it.").waitFor();
    expect((await page.locator(".wl-ask li").count()) === 2, "Two changes are expected.");
    expect(await page.getByText("Not understood, or not possible here: paint it blue; a lift.").count(), "What was not understood is not said.");
    expect(sent.now.dock_doors === 8 && !JSON.stringify(sent).includes("Example Foods"), JSON.stringify(sent));
    await shot("5-ask-ai");
    await page.locator(".wl-ask").getByRole("button", { name: "Close", exact: true }).click();
    expect((await saved()).lite.operation.dockDoors === 8, "Closing applied the change.");
    await page.unroute("**/api/lite/ask");
  });

  await check("Lite: the full wizard's tools stay out", async () => {
    const before = JSON.stringify((await study()).rows), at = await middle(page.locator(".plan-editor > g > rect:first-child").first());
    await page.mouse.click(at.x, at.y, { button: "right" });
    for (const key of ["s", "F8"]) await page.keyboard.press(key);
    expect(!(await page.getByRole("menu").count()), "The right-click menu opened.");
    expect(JSON.stringify((await study()).rows) === before, "A key changed the rows.");
    await button("3D").click();
    for (const view of ["Inside", "Aisle", "Overview", "Top"]) {
      await button(view).click();
      await sleep(2500);
      await shot(`5-3d-${view.toLowerCase()}`);
    }
    await button("Reset camera").click({ timeout: 3000 });
    // A step forward in the aisle: the picture changes.
    await button("Aisle").click();
    await sleep(1500);
    const canvas = page.locator(".wl-scene canvas"), first = await canvas.screenshot();
    await page.keyboard.down("ArrowUp");
    await sleep(900);
    await page.keyboard.up("ArrowUp");
    expect(!first.equals(await canvas.screenshot()), "The arrow keys do not walk.");
    await button("Plan").click();
  });

  await check("Lite: the budget and the result", async () => {
    await step("Budget");
    await page.locator(".wl-total strong", { hasText: "$" }).waitFor();
    expect(await page.locator(".wl-budget").getByText("Not priced").count(), "A line without a price must say so.");
    expect((await page.locator(".wl-total").innerText()).includes(`Prices of`), "The day of the prices is not said.");
    expect(!(await page.locator(".wl-panel-scroll").innerText()).includes("120"), "A unit price is on the screen.");
    await shot("6-budget");
    await step("Result");
    expect((await page.locator(".wl-verdict").getAttribute("data-kind")) === "incompatible", "The aisle made too narrow by hand is not in the result.");
    expect((await page.locator(".wl-checks li", { hasText: "Floor slab" }).getAttribute("data-state")) === "unchecked", "The slab cannot be counted as checked.");
    expect(await page.locator(".wl-next li").count(), "Nothing to do next.");
    await shot("7-result");
    await tab("Systems compared");
    await tab("Rules");
    expect((await page.locator(".wl-rules li").count()) > 15 && (await page.locator(".wl-rules li", { hasText: "Assumption" }).count()), "The rules are not shown.");
    await tab("Systems compared");
    expect((await page.locator(".wl-compare tbody tr").count()) === 4, "Four systems to compare are expected.");
    await tab("Verdict");
    const pdf = await pdfRead(await download(page, () => button("PDF report").click()));
    expect(pdf.pages >= 4, `${pdf.pages} page(s) in the PDF.`);
    for (const word of ["Changed by the author", "too narrow", "Example Foods", "Floor plan", "Staging", "Budget", "levels", "Prices of", "Rules and assumptions"]) expect(pdf.text.includes(word), `${word} is not in the PDF.`);
  });

  await check("Lite: the project is found again after a reload, and only its own window saves", async () => {
    const before = await saved();
    await page.reload();
    await page.locator(".study-steps button").first().waitFor();
    expect(JSON.stringify(await saved()) === JSON.stringify(before), "The project changed.");
    const second = await page.context().newPage();
    await second.goto(page.url());
    await second.locator(".study-steps button").first().waitFor();
    // A field that does not touch the rows: changing the building asks first when rows were moved by hand.
    await second.getByLabel("Postal code").fill("H7L 1A1");
    await sleep(200);
    await settled(second);
    await fill("Postal code", "J4B 2B2");
    await page.locator('.wl-saving[data-state="conflict"]').waitFor();
    await page.getByRole("button", { name: "Reload the project" }).click();
    await page.locator(".study-steps button").first().waitFor();
    expect((await saved()).lite.postalCode === "H7L 1A1", "The work of the other window was lost.");
    await second.close();
  });

  await check("Lite: a shared link gives a copy, after a sign-in", async () => {
    const before = await saved();
    await button("Share").click();
    const field = page.getByRole("dialog").getByLabel("Link");
    await page.waitForFunction(() => document.querySelector("[role=dialog] input[readonly]")?.value);
    const link = await field.inputValue();
    expect(link.startsWith(`${BASE}/wizard-lite#v1.`), "Unexpected link: " + link.slice(0, 80));
    await page.keyboard.press("Escape");
    const other = await openPage(browser);
    await other.goto(link);
    await other.getByLabel("Email").fill(AGENT.email);
    await other.getByLabel("Password").fill(PASSWORD);
    await other.getByRole("button", { name: "Sign in" }).click();
    await other.getByRole("button", { name: "Add to my projects" }).click();
    await other.locator(".study-steps button").first().waitFor();
    const got = await saved(other, other.url().split("/").at(-1));
    expect(JSON.stringify([got.study, got.lite]) === JSON.stringify([before.study, before.lite]), "The study of the link differs.");
    await other.context().close();
    use(page);
  });

  await check("Lite: a study kept in the browser before the accounts can join the projects", async () => {
    const now = await saved();
    await page.evaluate((v) => localStorage.setItem("warehouse-wizard-lite", v), JSON.stringify({ v: 2, name: "Old study", study: now.study, budget: { custom: [] }, lite: now.lite }));
    await page.goto(`${BASE}/wizard-lite`);
    await button("Add it to my projects").click();
    await page.locator(".study-steps button").first().waitFor();
    await page.locator(".wl-back").click();
    await page.locator(".wl-card").first().waitFor();
    expect((await page.locator(".wl-card").count()) === 3 && (await page.locator(".wl-card", { hasText: "Old study" }).count()) === 1, "Three projects are expected.");
    await shot("7-projects");
  });

  await check("Lite: the example opens filled in, and a problem is reported from it", async () => {
    await button("Open an example").click();
    await page.locator(".study-steps button").first().waitFor();
    const id = page.url().split("/").at(-1), s = await saved(page, id);
    expect(s.lite.operation.skus === 700 && s.study.zones.length >= 4 && s.study.products[0].demand === 3600, "The example is not complete.");
    await step("Storage");
    await sleep(800);
    expect(await page.locator(".wl-options .wl-caution").count(), "Many movements must be said for double deep.");
    const words = await page.locator(".wl-clash").innerText();
    expect(/\d+ columns? stands? in the rows: [\d,]+ positions lost/.test(words), words);
    await sleep(2500);
    await shot("7-example-3d");
    await button("Plan").click();
    await sleep(500);
    expect(words.startsWith(String(await page.locator(".wl-conflict-marks > g").count())), "The red columns are not those counted.");
    await shot("7-example-plan");
    await step("Result");
    await page.locator(".wl-verdict", { hasText: "Prices of" }).waitFor();
    await shot("7-example-result");
    await button("Report a problem").click();
    await page.getByLabel("What went wrong").fill("The picking area is too small.");
    await shot("7-problem");
    await button("Send the report").click();
    await page.getByRole("heading", { name: "Problem reported" }).waitFor();
    await button("Close").last().click();
  });

  await check("Lite: a project sent reaches the team, and the prices stay with them", async () => {
    await page.goto(`${BASE}/wizard-lite/p/${project}`);
    await page.getByRole("button", { name: "Send to Checkpoint" }).click();
    await shot("7-send");
    await page.getByRole("dialog").getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("heading", { name: "Study sent" }).waitFor();
    for (const closed of ["rates", "received"]) expect((await page.request.get(`${BASE}/api/lite/${closed}`)).status() === 403, `An agent reads /lite/${closed}.`);
    if (remote) return;
    const team = await openPage(browser);
    await api(team, "POST", "/api/auth/login", { email: ADMIN.email, password: ADMIN.password });
    await team.goto(`${BASE}/wizard-lite/prices`);
    await team.getByRole("button", { name: "Start with the provinces" }).click();
    const quebec = team.locator(".wl-regions fieldset").first();
    await quebec.getByLabel("Building, per sqft").fill("150");
    await quebec.getByLabel("Source").fill("Builder A");
    await team.getByRole("button", { name: "Save prices" }).click();
    await team.getByText("The next estimates use these prices").waitFor();
    await team.screenshot({ path: `${OUT}/lite-7-regions.png`, fullPage: true });
    const regions = (await (await team.request.get(`${BASE}/api/lite/rates`)).json()).regions;
    expect(regions.length === 7 && regions[0].building === 150 && regions[0].postal.join() === "G,H,J", JSON.stringify(regions[0]));
    await team.goto(`${BASE}/wizard-lite/received`);
    await team.getByRole("link", { name: "North building" }).waitFor();
    await team.getByText("The picking area is too small.").waitFor();
    await team.screenshot({ path: `${OUT}/lite-7-received.png` });
    await team.getByRole("link", { name: "North building" }).click();
    await team.getByRole("button", { name: "Copy to my projects" }).waitFor();
    // An existing building: the columns stay, the rows are laid out another way. Then the study goes on in the full wizard.
    await team.getByLabel("Type a change").fill("existing building, 20,000 positions, 40 x 48 pallets");
    await team.keyboard.press("Enter");
    await team.locator(".wl-ask").getByRole("button", { name: "Apply" }).click();
    await team.locator(".study-steps button", { hasText: "Storage" }).click();
    await team.getByRole("tab", { name: "Columns & aisle" }).click();
    const placed = async () => Number((await team.locator(".study-metrics div", { hasText: "Positions placed" }).locator("strong").innerText()).replace(/,/g, "")), was = await placed();
    await team.getByRole("button", { name: "Propose another layout" }).click();
    await team.screenshot({ path: `${OUT}/lite-7-other-rows.png` });
    await team.locator(".wl-proposal").getByRole("button", { name: "Use", exact: true }).click();
    await sleep(500);
    const most = await placed();
    expect(most > was, `${was} positions, then ${most}.`);
    await team.screenshot({ path: `${OUT}/lite-7-other-rows-used.png` });
    await team.getByRole("button", { name: "Open in WH Wizard" }).click();
    await team.waitForURL(/\/workspaces\/[^/]+\/configurator/);
    await team.locator(".study-steps button", { hasText: "Storage System" }).click();
    await sleep(2500);
    await team.screenshot({ path: `${OUT}/lite-7-wh-wizard.png` });
    const [design] = await (await team.request.get(`${BASE}/api/projects`)).json();
    expect(design.name === "North building" && design.tool_settings.warehouse.rows.length > 3 && design.tool_settings.warehouse.tunnels.length, "The study is not in WH Wizard.");
    expect((await team.locator("body").innerText()).includes(most.toLocaleString("en-CA")), `WH Wizard does not show ${most} positions.`);
    await team.goto(`${BASE}/wizard-lite/prices`);
    await team.getByLabel("Single Selective").waitFor();
    await team.screenshot({ path: `${OUT}/lite-7-prices.png` });
    await team.context().close();
    use(page);
    await page.keyboard.press("Escape");
  });

  await check("Lite: two buildings on a plan: one is chosen, the other becomes a project, both checked", async () => {
    const other = await page.context().newPage(), none = { clear_height_ft: null, column_spacing_x_ft: null, column_spacing_y_ft: null, zones: [] };
    await other.route("**/api/plan-reading/models", (route) => route.fulfill({ json: { default: "checkpoint", models: [{ value: "checkpoint", label: "Checkpoint" }] } }));
    await other.route("**/api/plan-reading/check", async (route) => { const { found } = route.request().postDataJSON(); await sleep(1500); return route.fulfill({ json: { found: { ...found, others: found.others.map((b) => ({ ...b, clear_height_ft: 34 })) }, checks: [{ what: "B: clear height", result: "corrected", detail: "34 ft" }] } }); });
    await other.route("**/api/plan-reading", (route) => route.fulfill({ json: { ...none, name: "Hall A", kind: "building", building: { x0: 100, y0: 100, x1: 400, y1: 900 }, width_ft: 200, length_ft: 300, area_sqft: 60000, dock_side: "top", dock_doors: 5, evidence: [], questions: [],
      others: [{ ...none, name: "Hall B", kind: "building", building: { x0: 500, y0: 100, x1: 900, y1: 900 }, width_ft: 250, length_ft: 320, area_sqft: 80000, dock_side: "top", dock_doors: 9 }] } }));
    await other.goto(`${BASE}/wizard-lite`);
    await other.getByRole("button", { name: "New project" }).first().click();
    const form = other.getByRole("dialog");
    await form.getByLabel("Project name").fill("Twin site");
    await form.getByRole("button", { name: "Create project" }).click();
    await other.locator(".study-steps button").first().waitFor();
    const id = other.url().split("/").at(-1);
    await other.locator(".wl-subtabs [role=tab]", { hasText: /plan/i }).click();
    await other.locator("input[type=file]").setInputFiles({ name: "plan.png", mimeType: "image/png", buffer: await other.locator(".study-steps").screenshot() });
    const popup = other.getByRole("dialog").filter({ hasText: "2 buildings on this plan" });
    await popup.waitFor();
    await popup.getByRole("radio").nth(1).check();
    await other.screenshot({ path: `${OUT}/lite-7-two-buildings.png` });
    await popup.getByRole("button", { name: "Draw it and create 1 project" }).click();
    await other.getByRole("heading", { name: "Checked against the plan" }).waitFor();
    const mine = await saved(other, id), sibling = mine.lite.siblings[0], theirs = (await (await other.request.get(`${BASE}/api/lite/projects/${sibling.id}`)).json()).state;
    expect(mine.name === "Twin site - Hall B" && mine.study.building.width === 250 && mine.study.building.height === 34 && mine.lite.operation.dockDoors === 9, JSON.stringify([mine.name, mine.study.building]));
    expect(theirs.name === "Twin site - Hall A" && theirs.study.building.width === 200 && theirs.lite.operation.dockDoors === 5 && theirs.lite.plan.checks.length > 0, JSON.stringify([theirs.name, theirs.study.building]));
    await other.screenshot({ path: `${OUT}/lite-7-two-drawn.png` });
    await other.getByRole("link", { name: "Twin site - Hall A" }).click();
    await other.locator(".wl-project strong", { hasText: "Twin site - Hall A" }).waitFor();
    await other.close();
  });

  await check("Lite: the first use is guided, once, and again when asked", async () => {
    const guest = await page.context().newPage(), bubble = guest.locator(".wl-tour-bubble"), press = (name) => bubble.getByRole("button", { name, exact: true }).click();
    await guest.goto(`${BASE}/wizard-lite`);
    await guest.evaluate(() => sessionStorage.setItem("ui-tour", "1"));
    await guest.reload();
    await bubble.getByRole("heading", { name: "Start here" }).waitFor();
    await guest.screenshot({ path: `${OUT}/lite-8-tour-home.png` });
    await press("Next");
    await press("Close the tour");
    await guest.reload();
    await guest.getByRole("heading", { name: "My projects" }).waitFor();
    await sleep(700);
    expect(!(await bubble.count()), "The bubbles of the first page come back.");
    await guest.locator(".wl-card", { hasText: "Old study" }).getByRole("link").first().click();
    const titles = [];
    for (let i = 0; i < 7; i++) {
      await bubble.waitFor();
      await sleep(350);
      titles.push(await bubble.getByRole("heading").innerText());
      const b = await bubble.boundingBox(), ring = await guest.locator(".wl-tour-ring").boundingBox();
      expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= 1800 && b.y + b.height <= 1000 && ring.width > 20, `Bubble ${i + 1} is out of the screen.`);
      await guest.screenshot({ path: `${OUT}/lite-8-tour-${i + 1}.png` });
      await bubble.locator('[data-slot="button"]').last().click();
    }
    expect(new Set(titles).size === 7, titles.join(", "));
    await sleep(400);
    expect(!(await bubble.count()), "The tour does not end.");
    // The screen is usable under a bubble, and each step has one of its own, once.
    await guest.locator(".study-steps button", { hasText: "Zoning" }).click();
    await bubble.getByRole("heading", { name: "Let it propose the areas" }).waitFor();
    await guest.locator(".study-steps button", { hasText: "Budget" }).click();
    await bubble.getByRole("heading", { name: "A first range, not a quote" }).waitFor();
    await guest.keyboard.press("Escape");
    await sleep(300);
    expect(!(await bubble.count()), "Escape does not close the bubble.");
    await guest.getByRole("button", { name: "Show me around" }).click();
    await bubble.getByRole("heading", { name: "Seven steps, in any order" }).waitFor();
    // One click puts away all of them, those of the steps not opened yet too.
    await press("Skip all");
    for (const name of ["Operation", "Zoning", "Result"]) { await guest.locator(".study-steps button", { hasText: name }).click(); await sleep(500); expect(!(await bubble.count()), `A bubble comes back at ${name}.`); }
    await guest.reload();
    await guest.locator(".study-steps button").first().waitFor();
    await sleep(700);
    expect(!(await bubble.count()), "The bubbles come back after a reload.");
    await guest.close();
  });

  await check("Lite: a plan is read by the AI and drawn at once, then a unit of it", async () => {
    const other = await page.context().newPage(), none = { clear_height_ft: null, column_spacing_x_ft: null, column_spacing_y_ft: null, zones: [] };
    let sent;
    await other.route("**/api/plan-reading/models", (route) => route.fulfill({ json: { default: "checkpoint", models: [{ value: "checkpoint", label: "Checkpoint" }] } }));
    // The second look finds a wrong height.
    await other.route("**/api/plan-reading/check", async (route) => { const asked = route.request().postDataJSON(); await sleep(2500); return route.fulfill({ json: { found: { ...asked.found, clear_height_ft: 30 }, checks: [{ what: "Hall: clear height", result: "corrected", detail: `30 ft, ${asked.parts.length} part` }] } }); });
    await other.route("**/api/plan-reading", (route) => {
      sent = route.request().postDataJSON();
      return route.fulfill({ json: {
        ...none, name: "Hall", kind: "building", building: { x0: 100, y0: 100, x1: 900, y1: 900 }, width_ft: 240, length_ft: 160, clear_height_ft: 28, bays_x_ft: [60, 60, 60, 60], bays_y_ft: [40, 40, 40, 40], dock_side: "bottom", dock_doors: 6,
        docks: [{ kind: "dock", side: "bottom", doors: 6, start: 100, end: 500 }], recesses: [], zones: [{ kind: "office", label: "Office", box: { x0: 100, y0: 700, x1: 300, y1: 900 } }],
        others: [{ ...none, name: "Hall - Unit 1", kind: "unit", building: { x0: 100, y0: 100, x1: 500, y1: 900 }, width_ft: 120, length_ft: 160 }], facts: [{ label: "Lot", value: "5 ac" }], evidence: ["240 ft"], questions: ["Floor load?"],
      } });
    });
    await other.goto(`${BASE}/wizard-lite`);
    await other.locator(".wl-card", { hasText: "Old study" }).getByRole("link").first().click();
    await other.locator(".study-steps button").first().waitFor();
    const id = other.url().split("/").at(-1);
    const again = async () => { await sleep(700); const yes = other.getByRole("alertdialog").getByRole("button", { name: "Draw them again" }); if (await yes.count()) await yes.click(); };
    await other.locator(".wl-subtabs [role=tab]", { hasText: /plan/i }).click();
    await other.locator("input[type=file]").setInputFiles({ name: "plan.png", mimeType: "image/png", buffer: await other.locator(".study-steps").screenshot() });
    await again();
    await other.getByLabel("Building or unit").waitFor();
    await other.getByRole("heading", { name: "Checked against the plan" }).waitFor();
    const s = await saved(other, id), b = s.study.building;
    expect(sent.image.startsWith("data:image/jpeg") && b.width === 240 && b.length === 160 && b.height === 30 && s.lite.plan.doors.length === 6 && s.lite.plan.doors[0] > 120 && s.study.zones.length === 1, JSON.stringify([b, s.lite.plan?.doors]));
    expect((await other.locator(".wl-plan-door").count()) === 6 && !(await other.locator(".wl-sheet").count()) && (await other.getByText("5 ac").count()) && (await other.getByText(/30 ft, \d part/).count()), "The building is not drawn from the page.");
    await other.screenshot({ path: `${OUT}/lite-7-plan-read.png` });
    await other.getByLabel("Building or unit").click();
    await other.getByRole("option", { name: /Unit 1/ }).click();
    await again();
    expect((await saved(other, id)).study.building.width === 120, "The unit is not drawn.");
    await other.close();
  });

  if (!remote) await check("Lite: an administrator opens an account with its password, from Users", async () => {
    const boss = await openPage(browser), tap = (name) => boss.getByRole("button", { name, exact: true }).click();
    await api(boss, "POST", "/api/auth/login", { email: ADMIN.email, password: ADMIN.password });
    await boss.goto(`${BASE}/users`);
    // On a low screen the last links of the sidebar are reached by scrolling it, open or folded.
    await boss.setViewportSize({ width: 1280, height: 560 });
    for (const next of ["Collapse sidebar", "Expand sidebar"]) {
      await boss.locator(".tools-sidebar-scroll").hover();
      await boss.mouse.wheel(0, 3000);
      await sleep(400);
      const help = await boss.locator('.tools-sidebar a[href="/help"]').boundingBox();
      expect(help && help.y + help.height <= 560, `Help is out of the screen: ${JSON.stringify(help)}`);
      await boss.screenshot({ path: `${OUT}/lite-9-low-${next[0]}.png` });
      await tap(next);
      await sleep(300);
    }
    await boss.setViewportSize({ width: 390, height: 560 });
    await tap("Open tools navigation");
    await boss.locator(".tools-mobile-drawer .tools-sidebar-scroll").hover();
    await boss.mouse.wheel(0, 3000);
    await sleep(400);
    expect((await boss.locator('.tools-mobile-drawer a[href="/help"]').boundingBox()).y < 540, "Help is out of the drawer.");
    await boss.screenshot({ path: `${OUT}/lite-9-low-mobile.png` });
    await tap("Close navigation");
    await boss.setViewportSize({ width: 1800, height: 1000 });
    await boss.screenshot({ path: `${OUT}/lite-9-tall.png` });
    await boss.getByRole("link", { name: "Clients, partners and Wizard Lite" }).click();
    await tap("Add a person");
    const form = boss.getByRole("dialog");
    await form.getByLabel("Role").selectOption("lite_user");
    await form.getByLabel("Full name").fill("Sam Broker");
    await form.getByLabel("Email").fill("sam@example.com");
    await form.getByLabel("Company").fill("Example Realty");
    await tap("Generate password");
    const password = await form.getByLabel("Password", { exact: true }).inputValue();
    await boss.screenshot({ path: `${OUT}/lite-9-account.png` });
    await tap("Create access");
    await boss.getByText("sam@example.com").waitFor();
    await boss.screenshot({ path: `${OUT}/lite-9-accounts.png` });
    expect(!(await boss.getByRole("dialog").count()), "A window is still open.");
    await api(boss, "POST", "/api/auth/logout", {});
    await boss.goto(`${BASE}/wizard-lite`);
    await boss.getByLabel("Email").fill("sam@example.com");
    await boss.getByLabel("Password").fill(password);
    await tap("Sign in");
    await boss.getByRole("heading", { name: "No project yet" }).waitFor();
    expect(!(await boss.getByRole("link", { name: "Prices" }).count()), "An agent sees the prices.");
    await boss.screenshot({ path: `${OUT}/lite-9-agent.png` });
    for (const width of [820, 390]) {
      await boss.setViewportSize({ width, height: 900 });
      expect(await boss.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `The page is wider than ${width} px.`);
      await boss.screenshot({ path: `${OUT}/lite-9-agent-${width}.png` });
    }
    await boss.context().close();
    use(page);
  });

  if (!remote) await check("Three platforms: each one has its sign-in, and one account can open two", async () => {
    const boss = await openPage(browser), email = "ana@example.com";
    await api(boss, "POST", "/api/auth/login", { email: ADMIN.email, password: ADMIN.password });
    const client = await api(boss, "POST", "/api/clients", { name: "Example Foods" });
    await api(boss, "POST", "/api/accounts", { name: "Ana Client", email, role: "client_admin", client_id: client.id, lite_access: true, password: PASSWORD });
    await boss.goto(`${BASE}/inbox`);
    await boss.getByRole("link", { name: "North building" }).waitFor();
    await boss.screenshot({ path: `${OUT}/lite-10-inbox.png` });
    await api(boss, "POST", "/api/auth/logout", {});
    await boss.goto(`${BASE}/studio/login`);
    await boss.getByRole("heading", { name: "Welcome back" }).waitFor();
    await boss.screenshot({ path: `${OUT}/lite-10-studio.png` });
    await boss.goto(`${BASE}/my/projects`);
    await boss.getByRole("heading", { name: "Client portal" }).waitFor();
    expect(boss.url().includes("/portal/login"), "The portal does not have its own sign-in.");
    await boss.screenshot({ path: `${OUT}/lite-10-portal.png` });
    await boss.getByLabel("Email").fill(email);
    await boss.getByLabel("Password").fill(PASSWORD);
    await boss.getByRole("button", { name: "Sign in", exact: true }).click();
    await boss.waitForURL(`${BASE}/my/projects`);
    await boss.getByRole("link", { name: "Warehouse Wizard Lite" }).first().click();
    await boss.getByRole("heading", { name: "My projects" }).waitFor();
    await boss.getByRole("link", { name: "Client portal" }).click();
    await boss.waitForURL(`${BASE}/my`);
    await sleep(800);
    await boss.screenshot({ path: `${OUT}/lite-10-client.png` });
    await boss.context().close();
    use(page);
  });

  await check("Lite: no long step has to be scrolled", async () => {
    const long = [];
    for (const name of ["Building", "Operation", "Zoning", "Pallets", "Storage", "Budget", "Result"]) {
      await step(name);
      const tabs = page.locator(".wl-subtabs [role=tab]"), n = await tabs.count();
      for (let i = 0; i < Math.max(1, n); i++) {
        if (n) { await tabs.nth(i).click(); await sleep(150); }
        const over = await page.locator(".wl-panel-scroll").evaluate((e) => e.scrollHeight - e.clientHeight);
        if (over > 4) long.push(`${name}${n ? ` / ${await tabs.nth(i).innerText()}` : ""}: ${over} px`);
      }
      await shot(`9-step-${name.toLowerCase()}`);
    }
    expect(!long.length, long.join(", "));
  });

  await check("Lite: readable in dark and on a tablet", async () => {
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await step("Storage");
    await sleep(1500);
    await shot("8-dark");
    for (const width of [1024, 820, 768]) {
      await page.setViewportSize({ width, height: 1100 });
      await sleep(400);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `The page is wider than ${width} px.`);
      const box = await page.locator(".wl-floating-dialog").boundingBox();
      expect(box.x >= 0 && box.x + box.width <= width + 1, `The window is out of the screen at ${width} px.`);
      expect((await page.locator(".study-canvas").boundingBox()).height > 200, `The plan is hidden at ${width} px.`);
      await shot(`8-tablet-${width}`);
    }
  });

  await check("Lite: no page error", async () => expect(!page.errors.length, page.errors[0]));
  await page.context().close();
}
