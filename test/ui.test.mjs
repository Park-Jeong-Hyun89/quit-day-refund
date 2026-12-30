import test from "node:test";
import assert from "node:assert/strict";

let n = 0;
/** 브라우저 대신 쓰는 최소한의 화면. 보낸 글과 저장한 값을 모은다. */
async function open({ hash = "", coarse = false, saved = null } = {}) {
  const els = new Map(), sent = [], store = [];
  const element = () => ({ value: "", textContent: "", innerHTML: "", dataset: {}, disabled: false, on: {}, addEventListener(t, f) { this.on[t] = f; }, setAttribute() {}, removeAttribute() {}, append() {}, replaceChildren() {} });
  const body = { dataset: { kind: "gym" }, classList: { add() {}, remove() {} } };
  const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  put("document", { title: "t", body, createElement: element, querySelectorAll: () => [], getElementById: (id) => (id === "all-said" ? null : els.get(id) ?? els.set(id, element()).get(id)) });
  put("localStorage", { getItem: () => saved, setItem: (k, v) => store.push(v) });
  put("location", { origin: "https://x.test", pathname: "/gym/", hash });
  put("addEventListener", () => {});
  put("matchMedia", () => ({ matches: coarse }));
  put("navigator", { clipboard: { writeText: async (t) => sent.push(t) }, ...(coarse ? { share: async (d) => sent.push(`${d.text}\n${d.url}`) } : {}) });
  await import(`../src/ui.mjs?${n++}`);
  const el = (id) => document.getElementById(id);
  return { el, sent, store, type: (id, value) => { el(id).value = value; el("form").on.input(); }, share: () => el("share").on.click({ currentTarget: el("share") }) };
}
const good = "#paid=321000&months=6&start=2026-01-01&quit=30";
for (const coarse of [false, true]) test(`입력이 틀리면 앞 결과를 보내지 않는다 (${coarse ? "공유 창" : "복사"})`, async () => {
  const ui = await open({ hash: good, coarse });
  assert.equal(ui.store.length, 0);
  assert.equal(ui.el("share").disabled, false);
  ui.type("paid", "");
  assert.match(ui.el("error").textContent, /낸 금액/);
  assert.equal(ui.el("share").disabled, true);
  await ui.share();
  assert.deepEqual(ui.sent, []);
  ui.type("paid", "500000");
  assert.equal(ui.el("share").disabled, false);
  await ui.share();
  assert.equal(ui.sent.length, 1);
  assert.match(ui.sent[0], /500,000원[^]*#paid=500000&months=6&start=2026-01-01&quit=30$/);
  assert.doesNotMatch(ui.sent[0], /321/);
});
test("처음부터 저장된 값이 틀렸으면 보내지 않는다", async () => {
  const ui = await open({ saved: JSON.stringify({ gym: { paid: "", months: "6", start: "2026-01-01", sessions: "20", quit: 30 } }) });
  assert.equal(ui.el("share").disabled, true);
  await ui.share();
  assert.deepEqual(ui.sent, []);
});
