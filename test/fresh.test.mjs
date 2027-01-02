import test from "node:test";
import assert from "node:assert/strict";
import { freshness, watch } from "../src/fresh.mjs";

const week = "2026-12-27";
test("최신이면 말하지 않고, 새 자료와 늦은 자료, 끊긴 연결은 알린다", () => {
  assert.equal(freshness({ week, latest: week, today: "2027-01-06" }), null);
  assert.equal(freshness({ week, latest: "2027-01-03", today: "2027-01-04" }).action, "새로 고침");
  assert.match(freshness({ week, latest: week, today: "2027-01-07" }).text, /아직 받지 못해 12월 27일 주/);
  assert.match(freshness({ week, latest: null, today: "2027-01-02" }).text, /연결이 되지 않아/);
});
/** 화면 대신 글과 단추만 모은다 */
function screen() {
  globalThis.document = { createElement: () => ({ on: {}, addEventListener(t, f) { this.on[t] = f; } }) };
  return { textContent: "", said: [], button: null, append(_, b) { this.button = b; }, set text(t) { this.textContent = t; } };
}
test("서버 오류와 깨진 응답을 알리고, 다시 확인하면 사라진다", async () => {
  for (const bad of [async () => { throw new Error("offline"); }, async () => new Response("", { status: 500 }), async () => new Response("<html>")]) {
    const box = screen();
    let now = bad;
    await watch({ box, week, url: "x", today: "2027-01-02", fetchFn: (...a) => now(...a) });
    assert.match(box.textContent, /연결이 되지 않아/);
    now = async () => Response.json({ week });
    box.button.on.click();
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(box.textContent, "");
  }
});
test("응답이 느리면 확인하는 중이라고 알린다", async () => {
  const box = screen();
  let done;
  const run = watch({ box, week, url: "x", today: "2027-01-02", slow: 5, fetchFn: () => new Promise((r) => (done = r)) });
  await new Promise((r) => setTimeout(r, 30));
  assert.match(box.textContent, /확인하는 중/);
  done(Response.json({ week }));
  await run;
  assert.equal(box.textContent, "");
});
