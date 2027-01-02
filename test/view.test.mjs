import test from "node:test";
import assert from "node:assert/strict";
import { calendar, fromLink, hint, news, notice, result, ticket, toLink, todayLine, versus, visit } from "../src/view.mjs";

test("결과 링크에 담은 값이 그대로 돌아온다", () => {
  const gym = { paid: 840000, months: 6, start: "2027-02-01", quit: "2027-03-02" };
  assert.equal(toLink("gym", gym), "paid=840000&months=6&start=2027-02-01&quit=30");
  assert.deepEqual(fromLink("gym", `#${toLink("gym", gym)}`), { paid: "840,000", months: "6", start: "2027-02-01", monthly: "", quit: 30 });
  assert.equal(fromLink("gym", `#${toLink("gym", { ...gym, monthly: 150000 })}`).monthly, "150,000");
  const pt = { paid: 1000000, sessions: 20, usedSessions: 0 };
  assert.deepEqual(fromLink("pt", `#${toLink("pt", pt)}`), { paid: "1,000,000", sessions: "20", quit: 0 });
});
test("틀리거나 빠진 링크는 쓰지 않는다", () => {
  const good = "paid=840000&months=6&start=2027-02-01&quit=30";
  assert.ok(fromLink("gym", `#${good}`));
  for (const bad of ["", "gym", good.replace("840000", "-1"), good.replace("840000", "<b>"), good.replace("months=6", "months=99"), good.replace("2027-02-01", "2027-02-31"), good.replace("quit=30", "quit=9999"), good.replace("quit=30", "quit=1.5"), good.replace("&quit=30", ""), `${good}&monthly=0`, `${good}&monthly=x`]) assert.equal(fromLink("gym", `#${bad}`), null, bad);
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
const pass = { paid: 475000, months: 12, start: "2027-01-04", quit: "2027-02-02" };
test("회원권 조각의 넓이를 더하면 낸 돈이 된다", () => {
  for (const quit of ["2027-01-03", "2027-02-02", "2027-11-20", "2028-01-03"]) for (const [kind, input] of [["gym", { ...pass, quit }], ["academy", { ...pass, months: 3, quit }]]) {
    const w = [...ticket(kind, input).matchAll(/width:([\d.]+)%/g)].map((m) => Number(m[1]));
    assert.ok(w.length === 3 && Math.abs(w.reduce((a, b) => a + b) - 100) < 0.05, `${kind} ${quit} ${w}`);
  }
});
test("장기권을 그만둔 값과 한 달권을 이어 산 값을 견준다", () => {
  assert.match(versus("gym", pass, 140000), /12개월권이 53,459원 쌉니다[^]*86,541원[^]*한 달권 1번[^]*140,000원/);
  assert.match(versus("gym", { ...pass, quit: "2027-02-04" }, 140000), /한 달권 2번[^]*280,000원/); // 31일을 넘기면 두 번
  assert.match(versus("yoga", { paid: 460000, months: 3, start: "2027-01-04", quit: "2027-02-02" }, 180000), /한 달권을 이어 사는 쪽이 19,333원 쌉니다/);
  for (const [k, i, m] of [["gym", pass, null], ["gym", pass, 0], ["gym", { ...pass, quit: "2027-01-03" }, 140000], ["academy", pass, 140000]]) assert.equal(versus(k, i, m), "");
});
test("이용 중일 때만 오늘 금액과 한 주 뒤 줄어들 돈을 알린다", () => {
  assert.deepEqual(todayLine("gym", pass, "2027-02-02"), { days: 30, week: "한 주 미루면 9,109원 줄어듭니다.", text: "오늘 그만두면 388,459원을 돌려받습니다. 한 주 미루면 9,109원 줄어듭니다." });
  for (const day of ["2027-01-03", "2028-01-04"]) assert.equal(todayLine("gym", pass, day), null, day);
  assert.equal(todayLine("pt", { paid: 1, sessions: 2, usedSessions: 1 }, "2027-02-02"), null);
});
test("달력 일정은 고른 날, 학원은 금액이 줄기 전 마지막 날이다", () => {
  const gym = calendar("gym", pass, "20270102T000000Z");
  assert.match(gym, /DTSTART;VALUE=DATE:20270202\r\nDTEND;VALUE=DATE:20270203/);
  assert.match(gym, /388\\,459원/); // 달력 형식은 쉼표 앞에 \\를 붙인다
  assert.match(calendar("academy", { paid: 900000, months: 3, start: "2027-01-04", quit: "2027-02-10" }, "x"), /DATE:20270212[^]*500\\,000원/);
});
test("한 달권 값도 낸 돈과 같은 한도로 막는다 (PR #6 검수)", () => {
  const link = (monthly) => fromLink("gym", `#${toLink("gym", { paid: 480000, months: 12, start: "2027-01-04", quit: "2027-02-02", monthly })}`);
  assert.equal(link(1e9).monthly, "1,000,000,000");
  assert.equal(link(1e9 + 1), null);
  assert.equal(versus("gym", { paid: 480000, months: 12, start: "2027-01-04", quit: "2027-02-02" }, 1e9 + 1), "");
});
test("다시 열면 지난번에 본 날과 견줘 줄어든 돈을 알린다", () => {
  const mine = { paid: "475,000", months: "12", start: "2027-01-04" };
  const first = news("gym", mine, "2027-01-04");
  assert.equal(first.since, "한 주 미루면 9,109원 줄어듭니다.");
  const later = news("gym", mine, "2027-02-02", first.seen);
  assert.equal(later.refund, 388459);
  assert.equal(later.since, `1월 4일에 봤을 때보다 ${(first.refund - 388459).toLocaleString("ko-KR")}원 줄었습니다.`);
  assert.equal(news("gym", mine, "2027-02-02", later.seen).since, later.since); // 같은 날 다시 열어도 그대로
  assert.equal(news("gym", mine, "2027-02-03", later.seen).seen.prev.date, "2027-02-02");
  assert.equal(news("gym", { ...mine, paid: "500,000" }, "2027-02-03", later.seen).seen.prev, undefined); // 회원권을 고치면 새로 시작한다
  for (const [kind, m, d] of [["gym", mine, "2027-01-03"], ["gym", mine, "2028-01-04"], ["gym", { paid: "", months: "12", start: "2027-01-04" }, "2027-01-05"], ["gym", { ...mine, start: "" }, "2027-01-05"], ["pt", { paid: "1", sessions: "2" }, "2027-01-05"], ["gym", undefined, "2027-01-05"], ["none", mine, "2027-01-05"]]) assert.equal(news(kind, m, d), null);
  assert.deepEqual(visit({ sig: "a", last: { date: "2027-03-01", refund: 1 } }, "2027-02-01", 5, "a"), { sig: "a", last: { date: "2027-02-01", refund: 5 } }); // 기기 날짜가 뒤로 갔을 때
});
test("달력 일정에는 그 계산을 여는 링크가 들어가고 줄 길이를 지킨다", () => {
  const url = `https://x.test/gym/#${toLink("gym", { ...pass, monthly: 140000 })}`, text = calendar("gym", pass, "x", url);
  assert.ok(text.replaceAll("\r\n ", "").includes(`URL:${url}\r\n`));
  for (const l of text.split("\r\n").filter((x) => /^(URL| )/.test(x))) assert.ok(l.length <= 75);
});
