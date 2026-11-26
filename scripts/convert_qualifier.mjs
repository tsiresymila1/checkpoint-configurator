// Turns the technologies of the client's Storage Solution Qualifier (docs/qualifier/storage-solution-qualifier.html)
// into the data the Solution Browser stores: for each one, its gates and scoring rules as conditions written as
// data, not as code a manager cannot change.
//
//   node scripts/convert_qualifier.mjs
//
// It writes backend/features/catalog/fit_starter.json. The conversion is checked by tests/fit-engine.test.mjs:
// the engine of the Solution Browser, run on this data, must give the same answers as the original file.
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync(new URL("../docs/qualifier/storage-solution-qualifier.html", import.meta.url), "utf8");
const script = html.split("<script>")[1].split("</script>")[0];
const sandbox = { module: { exports: {} }, console };
vm.createContext(sandbox);
vm.runInContext(script, sandbox);
const { TECH } = sandbox.module.exports;

/** A condition as data. See backend/features/catalog/fit.py for the grammar. */
function parse(source) {
  const text = source
    .replace(/^\s*\(?\s*d\s*\)?\s*=>\s*/, "")
    .replace(/is3plShort\(d\)/g, "(d.ind==='3pl'&&d.horizon===0)");
  const tokens = [];
  const re = /\s*(d\.\w+|\d+(?:\.\d+)?|'[^']*'|===|!==|==|!=|<=|>=|<|>|&&|\|\||!|\(|\)|\*|true|false)/gy;
  let match;
  let last = 0;
  while ((match = re.exec(text))) {
    tokens.push(match[1]);
    last = re.lastIndex;
  }
  if (text.slice(last).trim()) throw new Error(`Cannot read: ${source} (stopped at "${text.slice(last)}")`);
  let at = 0;
  const peek = () => tokens[at];
  const take = () => tokens[at++];

  function operand() {
    const token = take();
    if (token.startsWith("d.")) {
      const field = token.slice(2);
      if (peek() === "*") {
        take();
        return { field, times: Number(take()) };
      }
      return { field };
    }
    if (token.startsWith("'")) return { value: token.slice(1, -1) };
    if (token === "true" || token === "false") return { value: token === "true" };
    return { value: Number(token) };
  }
  function atom() {
    if (peek() === "!") {
      take();
      return { not: atom() };
    }
    if (peek() === "(") {
      take();
      const inner = or();
      if (take() !== ")") throw new Error(`Missing ) in ${source}`);
      return inner;
    }
    const left = operand();
    const op = peek();
    if (["===", "!==", "==", "!=", "<=", ">=", "<", ">"].includes(op)) {
      take();
      const right = operand();
      const symbol = op === "===" ? "==" : op === "!==" ? "!=" : op;
      if (!left.field) throw new Error(`Left side must be a field in ${source}`);
      if (left.times) throw new Error(`Cannot multiply the left side in ${source}`);
      if ("value" in right) return { field: left.field, op: symbol, value: right.value };
      return { field: left.field, op: symbol, other: right.field, ...(right.times ? { times: right.times } : {}) };
    }
    if (!left.field) throw new Error(`Alone value in ${source}`);
    return { field: left.field }; // "d.hTote": true when the answer is yes (or not 0)
  }
  function and() {
    const parts = [atom()];
    while (peek() === "&&") {
      take();
      parts.push(atom());
    }
    return parts.length === 1 ? parts[0] : { all: parts };
  }
  function or() {
    const parts = [and()];
    while (peek() === "||") {
      take();
      parts.push(and());
    }
    return parts.length === 1 ? parts[0] : { any: parts };
  }
  const result = or();
  if (at !== tokens.length) throw new Error(`Left over in ${source}: ${tokens.slice(at).join(" ")}`);
  return result;
}

const LAYER_NAME = { pallet: "Pallet storage", case: "Case / tote picking", each: "Each picking" };
const out = TECH.map((t) => ({
  key: t.id,
  name: t.name,
  blurb: t.blurb,
  layer: t.layer,
  layer_name: LAYER_NAME[t.layer],
  level: t.lvl,
  rate: t.rate,
  resource: t.res,
  ...(t.layer === "pallet" ? { density: t.dens, max_height: t.maxH } : {}),
  gates: t.gates.map((g) => ({ when: parse(g.t.toString()), label: g.c, why: g.w })),
  rules: t.rules.map((r) => ({ when: parse(r.t.toString()), points: r.p, label: r.c, why: r.w })),
}));

const target = new URL("../backend/features/catalog/fit_starter.json", import.meta.url);
fs.writeFileSync(target, JSON.stringify(out, null, 1) + "\n");
console.log(`${out.length} technologies, ${out.reduce((n, t) => n + t.gates.length + t.rules.length, 0)} conditions -> ${target.pathname}`);
