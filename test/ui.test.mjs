import test from "node:test";
import assert from "node:assert/strict";

let n = 0;
/** 브라우저 대신 쓰는 최소한의 화면. 보낸 글과 저장한 값을 모은다. */
async function open({ hash = "", coarse = false, saved = null, disk = null } = {}) {
  const els = new Map(), sent = [], store = [];
  const element = () => ({ value: "", textContent: "", innerHTML: "", dataset: {}, disabled: false, on: {}, kids: {}, attrs: {}, addEventListener(t, f) { this.on[t] = f; }, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; }, append() {}, replaceChildren() {}, querySelector(s) { return this.kids[s] ??= element(); }, focus() {}, select() {} });
  const pick = Object.assign(element(), { dataset: { paid: "475000", months: "12", monthly: "140000", quote: "0" } });
  const body = { dataset: { kind: "gym", up: "../" }, classList: { add() {}, remove() {} } };
  const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  put("document", { title: "t", body, createElement: element, querySelectorAll: (s) => (s === ".pick" ? [pick] : []), getElementById: (id) => els.get(id) ?? els.set(id, element()).get(id) });
  for (const [id, value] of Object.entries({ paid: "600,000", months: "12", start: "2026-01-05", monthly: "", quit: "30" })) document.getElementById(id).value = value;
  put("localStorage", disk ? { getItem: (k) => disk[k] ?? null, setItem: (k, v) => { disk[k] = v; } } : { getItem: (k) => (k === "quit-day-v1" ? saved : null), setItem: (k, v) => { if (k === "quit-day-v1") store.push(v); } });
  put("location", { origin: "https://x.test", pathname: "/gym/", hash });
  put("addEventListener", () => {});
  put("matchMedia", () => ({ matches: coarse }));
  put("navigator", { clipboard: { writeText: async (t) => sent.push(t) }, ...(coarse ? { share: async (d) => sent.push(`${d.text}\n${d.url}`) } : {}) });
  await import(`../src/ui.mjs?${n++}`);
  const el = (id) => document.getElementById(id);
  return { el, sent, store, pick: () => pick.on.click(), drag: (v) => { el("quit").value = String(v); el("quit").on.input(); }, type: (id, value) => { el(id).value = value; el("form").on.input(); }, share: () => el("share").on.click({ currentTarget: el("share") }) };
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
test("AI가 적은 회원권을 골라 봐도 저장한 내 값은 그대로다", async () => {
  const mine = { paid: "840,000", months: "6", start: "2026-01-01", monthly: "", quit: 30 };
  const ui = await open({ saved: JSON.stringify({ gym: mine }) });
  assert.equal(ui.el("paid").value, "840,000");
  ui.pick();
  assert.equal(ui.el("paid").value, "475,000");
  assert.equal(ui.el("monthly").value, "140,000");
  assert.match(ui.el("versus").innerHTML, /12개월권/);
  assert.deepEqual(ui.store, []);
  ui.type("paid", "500000");
  assert.equal(JSON.parse(ui.store.at(-1)).gym.paid, "500000");
});
test("한 달권 값이 틀리면 알린다", async () => {
  const ui = await open();
  ui.type("monthly", "십만");
  assert.match(ui.el("error").textContent, /한 달권 값/);
  ui.type("monthly", "");
  assert.equal(ui.el("error").textContent, "");
  ui.type("monthly", "10000000000"); // 받은 쪽에서 열리지 않을 링크는 만들지 않는다
  assert.match(ui.el("error").textContent, /한 달권 값/);
  assert.equal(ui.el("share").disabled, true);
  ui.type("monthly", "");
  assert.equal(ui.el("error").textContent, "");
});
test("처음 적은 날부터 견주고, 값을 고치면 맨 위 금액도 바뀐다 (PR #7 검수)", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2027, 0, 2, 12) });
  const disk = {};
  let ui = await open({ disk });
  ui.pick(); // 예시를 보기만 하면 남기지 않는다
  assert.deepEqual(disk, {});
  ui.type("start", "2027-01-01"); ui.type("monthly", ""); ui.type("paid", "600000");
  assert.equal(JSON.parse(disk["quit-day-seen"]).gym.last.refund, 536713);
  t.mock.timers.setTime(new Date(2027, 0, 16, 12).getTime());
  ui = await open({ disk });
  assert.equal(ui.el("mine").hidden, false);
  assert.match(ui.el("mine").innerHTML, /513,699원[^]*1월 2일에 봤을 때보다 23,014원 줄었습니다/);
  ui.type("paid", "1200000");
  assert.match(ui.el("mine").innerHTML, /1,027,398원/);
  assert.doesNotMatch(ui.el("mine").innerHTML, /513,699/);
});
test("받은 링크를 열기만 하면 본 금액을 남기지 않는다 (PR #7 검수)", async () => {
  const disk = {};
  await open({ disk, hash: good });
  assert.deepEqual(disk, {});
});
test("예시나 받은 링크에서 날짜만 끌면 내 회원권으로 저장하지 않는다", async () => {
  for (const hash of ["", good]) {
    const disk = {}, ui = await open({ disk, hash });
    ui.drag(60);
    assert.deepEqual(disk, {}, hash);
    ui.type("paid", "500000"); ui.drag(90);
    assert.equal(JSON.parse(disk["quit-day-v1"]).gym.quit, 90);
  }
  const disk = { "quit-day-v1": JSON.stringify({ gym: { paid: "840,000", months: "6", start: "2026-01-01", monthly: "", quit: 30 } }) }, ui = await open({ disk });
  ui.drag(40); // 적어 둔 내 것은 날짜만 옮겨도 남긴다
  assert.equal(JSON.parse(disk["quit-day-v1"]).gym.quit, 40);
});
