import test from "node:test";
import assert from "node:assert/strict";
import { addMonths, daysBetween, prorated, academy, quote, series, nextDrop } from "../src/refund.mjs";

test("공정거래위원회 분쟁 사례와 같은 금액이 나온다 (27만원, 182일 중 21일)", () => {
  assert.deepEqual(prorated({ paid: 270000, total: 182, used: 21 }), { refund: 211847, used: 31153, penalty: 27000 });
});
test("시작 전에는 위약금만 빠진다 (분쟁 사례 15만원 → 135,000원)", () => {
  assert.equal(prorated({ paid: 150000, total: 90, used: 0 }).refund, 135000);
  assert.deepEqual(prorated({ paid: 600000, total: 365, used: 0 }), { refund: 540000, used: 0, penalty: 60000 });
});
test("돌려받을 돈은 0원 아래로 내려가지 않는다", () => {
  assert.equal(prorated({ paid: 600000, total: 365, used: 350 }).refund, 0);
  assert.equal(prorated({ paid: 600000, total: 365, used: 400 }).refund, 0);
});
test("월말 시작은 다음 달 마지막 날로 맞춘다", () => {
  assert.equal(addMonths("2027-01-31", 1), "2027-02-28");
  assert.equal(addMonths("2027-12-15", 2), "2028-02-15");
  assert.equal(daysBetween("2027-01-02", addMonths("2027-01-02", 12)), 365);
});
test("학원 한 달: 1/3, 1/2 경계", () => {
  const a = (elapsed) => academy({ paid: 300000, months: 1, monthIndex: 0, elapsed, length: 30 }).refund;
  assert.equal(a(0), 300000);
  assert.equal(a(9), 200000);
  assert.equal(a(10), 150000);
  assert.equal(a(14), 150000);
  assert.equal(a(15), 0);
  assert.equal(a(30), 0);
});
test("학원 세 달: 그만둔 달은 한 달 기준, 남은 달은 전액, 위약금 없음", () => {
  assert.deepEqual(academy({ paid: 900000, months: 3, monthIndex: 1, elapsed: 12, length: 30 }), { refund: 450000, used: 450000, penalty: 0 });
});
test("학원 둘째 달 첫 수업 전이면 그 달도 전액", () => {
  assert.equal(academy({ paid: 900000, months: 3, monthIndex: 1, elapsed: 0, length: 30 }).refund, 600000);
});
test("날짜로 계산: 그만두는 날까지 다닌 것으로 센다", () => {
  const q = quote("gym", { paid: 600000, months: 12, start: "2027-01-02", quit: "2027-04-01" });
  assert.equal(q.days, 90);
  assert.equal(q.refund, 392055);
  assert.equal(quote("gym", { paid: 600000, months: 12, start: "2027-01-02", quit: "2027-01-01" }).refund, 540000);
});
test("PT는 횟수로 계산한다", () => {
  assert.equal(quote("pt", { paid: 1000000, sessions: 20, usedSessions: 5 }).refund, 650000);
});
test("기간 전체의 금액은 늘어나지 않는다", () => {
  for (const [kind, input] of [["gym", { paid: 777777, months: 7, start: "2027-01-31" }], ["academy", { paid: 1000001, months: 3, start: "2027-01-31" }], ["pt", { paid: 990000, sessions: 30 }]]) {
    const s = series(kind, input);
    for (let i = 1; i < s.length; i++) assert.ok(s[i].refund <= s[i - 1].refund, `${kind} ${i}`);
    for (const p of s) assert.ok(Number.isInteger(p.refund) && p.refund >= 0 && p.refund <= input.paid);
  }
});
test("학원은 다음에 금액이 떨어지는 날을 알려 준다", () => {
  const input = { paid: 300000, months: 1, start: "2027-01-01" };
  const d = nextDrop("academy", { ...input, quit: "2027-01-05" });
  assert.equal(d.last, "2027-01-10");
  assert.equal(d.before, 200000);
  assert.equal(d.after, 150000);
  assert.equal(nextDrop("academy", { ...input, quit: "2027-01-31" }), null);
});
test("잘못된 입력은 거부한다", () => {
  assert.throws(() => quote("gym", { paid: -1, months: 12, start: "2027-01-02", quit: "2027-01-02" }), /금액/);
  assert.throws(() => quote("gym", { paid: 1, months: 0, start: "2027-01-02", quit: "2027-01-02" }), /기간/);
  assert.throws(() => quote("gym", { paid: 1, months: 1, start: "2027-02-31", quit: "2027-03-02" }), /날짜/);
  assert.throws(() => quote("pt", { paid: 1, sessions: 0, usedSessions: 0 }), /횟수/);
  assert.throws(() => quote("없음", {}), /업종/);
});
