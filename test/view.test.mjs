import test from "node:test";
import assert from "node:assert/strict";
import { fromLink, hint, notice, result, toLink } from "../src/view.mjs";

test("결과 링크에 담은 값이 그대로 돌아온다", () => {
  const gym = { paid: 840000, months: 6, start: "2027-02-01", quit: "2027-03-02" };
  assert.equal(toLink("gym", gym), "paid=840000&months=6&start=2027-02-01&quit=30");
  assert.deepEqual(fromLink("gym", `#${toLink("gym", gym)}`), { paid: "840,000", months: "6", start: "2027-02-01", quit: 30 });
  const pt = { paid: 1000000, sessions: 20, usedSessions: 0 };
  assert.deepEqual(fromLink("pt", `#${toLink("pt", pt)}`), { paid: "1,000,000", sessions: "20", quit: 0 });
});
test("틀리거나 빠진 링크는 쓰지 않는다", () => {
  const good = "paid=840000&months=6&start=2027-02-01&quit=30";
  assert.ok(fromLink("gym", `#${good}`));
  for (const bad of ["", "gym", good.replace("840000", "-1"), good.replace("840000", "<b>"), good.replace("months=6", "months=99"), good.replace("2027-02-01", "2027-02-31"), good.replace("quit=30", "quit=9999"), good.replace("quit=30", "quit=1.5"), good.replace("&quit=30", "")]) assert.equal(fromLink("gym", `#${bad}`), null, bad);
  assert.equal(fromLink("pt", `#${good}`), null);
});
test("학원 금액은 날짜로 셈한 추정액이라고 결과와 문구에 적는다", () => {
  // 12시간 중 3시간만 지났다면 별표로는 200,000원이지만 앱은 날짜(10/30일)로 150,000원을 낸다
  const input = { paid: 300000, months: 1, start: "2027-04-01", quit: "2027-04-10" }, late = { ...input, quit: "2027-04-20" };
  assert.match(notice("academy", input), /날짜로 계산하면 환불 금액은 약 150,000원이고, 실제 교습시간에 따라 달라질 수 있습니다/);
  assert.doesNotMatch(notice("academy", input), /기준대로 계산하면/);
  for (const x of [input, late, { ...input, quit: "2027-03-31" }]) {
    const zero = x.quit < x.start;
    assert.equal(/날짜로 셈한 추정액입니다\. 실제 교습시간에 따라 달라집니다/.test(hint("academy", x)), !zero, x.quit);
    assert.equal(/날짜 기준 추정액/.test(result("academy", x)), !zero, x.quit);
  }
  assert.match(result("academy", input), /150,000원/);
  const gym = { paid: 600000, months: 12, start: "2027-01-04", quit: "2027-04-03" };
  for (const t of [notice("gym", gym), hint("gym", gym), result("gym", gym)]) assert.doesNotMatch(t, /추정액|교습시간/);
});
