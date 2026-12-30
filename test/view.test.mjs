import test from "node:test";
import assert from "node:assert/strict";
import { fromLink, toLink } from "../src/view.mjs";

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
