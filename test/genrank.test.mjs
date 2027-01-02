import test from "node:test";
import assert from "node:assert/strict";
import { countMentions, readQuestion } from "../src/genrank.mjs";

const answer = (model_id, response_text, status = "ok") => ({ model_id, response_text, status });
const result = (slug, responses) => ({ question: { slug, text: `${slug}?` }, week_start: "2026-12-20", models: [{ model_id: "a", name: "가 AI" }], responses });

test("환불을 말한 답만 세고 문장과 원본 주소를 남긴다", () => {
  const c = countMentions([result("q1", [answer("a", "가까운 곳이 좋습니다. 중도 해지 조건을 확인하세요."), answer("b", "시설이 넓습니다.")])]);
  assert.equal(c.answers, 2);
  assert.equal(c.hits, 1);
  assert.deepEqual(c.examples, [{ model: "가 AI", question: "q1?", sentence: "중도 해지 조건을 확인하세요.", url: "https://www.genrank.com/ko-kr/q/q1" }]);
});
test("실패하거나 빈 답은 분모에서 뺀다", () => {
  const c = countMentions([result("q1", [answer("a", "환불 규정", "failed"), answer("b", "", "empty"), answer("c", "좋습니다")])]);
  assert.deepEqual([c.answers, c.hits], [1, 0]);
});
test("받은 답이 없으면 0건이 아니라 없음으로 둔다", () => {
  assert.equal(countMentions([]), null);
  assert.equal(countMentions([result("q1", [answer("a", "", "failed")])]), null);
});
test("몸이 유연해지고, 100% 환급반 같은 말은 세지 않는다", () => {
  const says = (t) => countMentions([result("q1", [answer("a", t)])]).hits;
  assert.equal(says("몸이 유연해지고 자세가 편해지는 곳입니다."), 0);
  assert.equal(says("100% 환급반을 운영합니다."), 0);
  assert.equal(says("계약해지 조건을 보세요."), 1);
  assert.equal(says("해지하면 위약금이 있습니다."), 1);
  assert.equal(says("중도 환급 기준을 물어보세요."), 1);
  // 2026-12-27 주의 실제 답에서 잘못 세던 문장
  assert.equal(says("거리가 멀면 결국 중도 포기하게 됩니다."), 0);
  assert.equal(says("최근 몇 년간 신규·폐점·계약해지 점포 수와 가맹점주가 부담한 실제 총투자비"), 0);
  assert.equal(says("거리가 멀면 중도 포기하게 됩니다. 환불 규정도 보세요."), 1);
});
test("해가 진다는 말은 해지로 세지 않는다", () => {
  const says = (t) => countMentions([result("q1", [answer("a", t)])]).hits;
  for (const t of ["운동하고 해지기 전에 귀가하세요.", "해지고 나면 한산합니다.", "해지면 조용한 곳입니다.", "해지는 시간에 맞춰 야외 수업을 합니다.", "해지는 모습이 보입니다."]) assert.equal(says(t), 0, t);
  for (const t of ["해지 기준을 확인하세요.", "해지기준을 확인하세요.", "해지하기 전에 물어보세요.", "해지하면 손해입니다.", "해지기간을 확인하세요.", "해지기한이 지나면 어렵습니다.", "해지고지는 서면으로 합니다.", "해지는 언제든 할 수 있습니다.", "해지는 시간이 걸립니다."]) assert.equal(says(t), 1, t);
});
test("보여 줄 문장에서 꾸밈 기호를 뺀다", () => {
  const first = (t) => countMentions([result("q1", [answer("a", t)])]).examples[0].sentence;
  assert.equal(first("* **환불 규정:** 계약 전에 확인하세요.[3] [4]"), "환불 규정: 계약 전에 확인하세요.");
  assert.equal(first("- 환불·양도 조건 1:1 PT"), "환불·양도 조건 1:1 PT");
});
test("가맹점 계약 통계만 빼고, 가맹·점포가 들어간 환불 안내는 센다", () => {
  const says = (t) => countMentions([result("q1", [answer("a", t)])]).hits;
  for (const t of ["가맹점마다 회원권 환불 규정이 다릅니다.", "점포 이전 시 회원권 환불이 가능합니다.", "가맹점은 많지만 중도해지 조건이 점포마다 달라요.", "계약해지 점포 수와 별개로 수강료 환불 규정도 보세요."]) assert.equal(says(t), 1, t);
  for (const t of ["신규·폐점·계약해지 점포 수를 보세요.", "최근 **계약 해지 가맹점 수**", "가맹계약 해지 건수를 확인하세요.", "가맹점 계약해지율이 낮은 곳"]) assert.equal(says(t), 0, t);
});
test("꾸밈 기호가 말 중간에 있어도 센다", () => {
  const one = (t) => countMentions([result("q1", [answer("a", t)])]);
  for (const t of ["중도 **취소** 조건", "중도 *취소* 조건", "중도 __취소__ 조건", "중도 [취소](https://x.test/a) 조건"]) {
    assert.equal(one(t).hits, 1, t);
    assert.equal(one(t).examples[0].sentence, "중도 취소 조건", t);
  }
  assert.equal(one("PT 5*10회와 3*10회 환불 조건").examples[0].sentence, "PT 5*10회와 3*10회 환불 조건");
});
test("긴 문장은 환불을 말한 곳 둘레를 옮기고 줄인 곳을 표시한다", () => {
  const first = (t) => countMentions([result("q1", [answer("a", t)])]).examples[0].sentence;
  const pad = "시설과 위치를 살펴보고 ".repeat(20);
  const mid = first(`${pad}환불 규정을 확인하고 ${pad}결정하세요.`), end = first(`${pad}환불 규정을 확인하세요.`), start = first(`환불 규정을 확인하고 ${pad}결정하세요.`);
  for (const s of [mid, end, start]) { assert.match(s, /환불 규정/); assert.ok(s.length <= 162, s.length); }
  assert.match(mid, /^….*…$/);
  assert.match(end, /^….*환불 규정을 확인하세요\.$/);
  assert.match(start, /^환불.*…$/);
});
test("해지 통계와 회원이 해지하는 곳을 구분한다", () => {
  const says = (t) => countMentions([result("q1", [answer("a", t)])]).hits;
  for (const t of ["가맹점의 계약해지율은 3%입니다.", "계약해지한 점포 수를 확인하세요.", "계약이 해지된 가맹점이 많은지 보세요.", "본사와 가맹점의 계약 해지 건수", "가맹점 계약해지 수가 전년 대비 늘었습니다.", "계약해지 수는 적을수록 좋습니다."]) assert.equal(says(t), 0, t);
  for (const t of ["회원권 계약 해지 지점은 등록한 곳입니다.", "계약 해지 매장에 직접 방문해야 합니다.", "계약 해지 점포 수수료를 확인하세요.", "계약해지한 점포 수와 회원권 환불 규정을 보세요.", "회원권 계약을 해지한 점포에서 잔액을 돌려받으세요.", "계약해지 수수료를 물어보세요.", "계약 해지 수업료 정산"]) assert.equal(says(t), 1, t);
});
test("밑줄 하나로 꾸민 말도 세고, 주소나 이름의 밑줄은 그대로 둔다", () => {
  const first = (t) => countMentions([result("q1", [answer("a", t)])]).examples[0]?.sentence;
  assert.equal(first("중도 _취소_ 조건"), "중도 취소 조건");
  assert.equal(first("중도 _취소_를 물어보세요"), "중도 취소를 물어보세요");
  assert.equal(first("gym_a_b 환불 규정"), "gym_a_b 환불 규정");
});
test("AI마다 받은 답과 환불을 말한 답을 따로 센다", () => {
  const two = (slug, a, b) => ({ ...result(slug, [answer("a", a), answer("b", b)]), models: [{ model_id: "a", name: "가 AI" }, { model_id: "b", name: "나 AI" }] });
  const c = countMentions([two("q1", "환불 규정을 보세요.", "시설이 넓습니다."), two("q2", "위약금을 보세요.", ""), two("q3", "가깝습니다.", "해지 조건을 보세요.")]);
  assert.deepEqual(c.models, [{ id: "a", name: "가 AI", answers: 3, hits: 2 }, { id: "b", name: "나 AI", answers: 2, hits: 1 }]);
  assert.deepEqual([c.answers, c.hits], [5, 3]);
});
test("같은 질문에 같은 AI의 답이 여럿이면 하나만 센다", () => {
  const c = countMentions([result("q1", [answer("a", "환불 규정을 보세요."), answer("a", "환불 규정을 보세요.")])]);
  assert.deepEqual([c.answers, c.hits, c.examples.length], [1, 1, 1]);
  assert.deepEqual(c.models.map((m) => [m.id, m.answers, m.hits]), [["a", 1, 1]]);
  // 실패한 답 뒤에 다시 받은 답은 센다
  const again = countMentions([result("q1", [{ model_id: "a", status: "error", response_text: null }, answer("a", "환불 규정을 보세요.")])]);
  assert.deepEqual([again.answers, again.hits], [1, 1]);
});
test("답이 모두 실패한 AI도 0개로 남긴다", () => {
  const r = { ...result("q1", [answer("a", "환불 규정을 보세요."), { model_id: "b", status: "error", response_text: null }]), models: [{ model_id: "a", name: "가 AI" }, { model_id: "b", name: "나 AI" }] };
  assert.deepEqual(countMentions([r]).models, [{ id: "a", name: "가 AI", answers: 1, hits: 1 }, { id: "b", name: "나 AI", answers: 0, hits: 0 }]);
  assert.equal(countMentions([{ ...r, responses: r.responses.slice(0, 1) }]).models.length, 2, "답 목록에서 빠졌어도 명단에 있으면 남긴다");
});
test("값을 적은 답과 그중 환불도 말한 답을 센다", () => {
  const c = countMentions([result("q1", [answer("a", "월 34,900원입니다. 환불 규정도 보세요."), answer("b", "1년 36만원입니다."), answer("c", "시설이 좋습니다. 환불됩니다.")])]);
  assert.deepEqual([c.answers, c.hits, c.priced, c.pricedHits], [3, 2, 2, 1]);
});
test("질문별로 AI마다 첫 답 하나만 읽고, 답이 없는 AI도 남긴다", () => {
  const q = readQuestion(result("q1", [answer("b", "", "failed"), answer("b", "12개월 475,000원"), answer("b", "12개월 100,000원 환불")]));
  assert.deepEqual(q.answers.map((a) => [a.id, a.ok, a.refund ?? null, a.passes?.[0].paid ?? null]), [["a", false, null, null], ["b", true, null, 475000]]);
  assert.equal(q.url, "https://www.genrank.com/ko-kr/q/q1");
});
test("그만두면 얼마를 떼는지 숫자로 적은 답만 따로 찾는다", () => {
  const rate = (t) => readQuestion(result("q1", [answer("a", t)])).answers[0].rate;
  // 2026-12-27 주의 실제 답에서 숫자를 적은 것은 첫 문장 하나다
  const real = "무조건 싸다고 1년 치를 덜컥 끊었다가 개인 사정으로 못 다니게 되면 위약금이나 환불 분쟁(방문판매법에 따른 위약금 10% 및 이용대금 차감)으로 골치 아플 수 있습니다.";
  assert.equal(rate(real), real);
  for (const t of ["중도 해지하면 10%를 공제합니다.", "위약금은 50,000원입니다.", "한 달의 1/3이 지나기 전이면 2/3를 환불합니다.", "환불 시 수수료 10퍼센트가 붙습니다.", "시작 전에는 90% 환불됩니다.", "환불 금액은 5만 원입니다.", "중도 해지 시 위약금은 잔여 금액의 10%입니다.", "중도 해지 시 위약금은 잔액의 10%입니다.", "중도 해지 시 위약금은 총 이용금액의 10%입니다.", "위약금은 남은 기간 이용료의 10%입니다.", "환불은 낸 돈의 50%까지 가능합니다.", "환불은 수강료의 2/3입니다.", "총 수강료의 1/2까지 환불 가능합니다.", "환불은 수강료의 1/2까지 가능합니다.", "위약금은 계약 금액의 1/10입니다.", "위약금은 최대 10%입니다.", "10%의 위약금이 붙습니다.", "중도 해지 시 위약금(계약 금액의 10%)을 냅니다."]) assert.equal(rate(t), t, t);
  for (const t of ["환불 규정은 별도이며 신규 등록 시 20% 할인됩니다.", "환불 문의는 1/2부터 가능합니다.", "환불은 1/2까지 신청 가능합니다.", "환불은 1/2까지 가능합니다.", "환불은 1/2 이전 신청분만 됩니다.", "환불은 1/12까지 신청 가능합니다.", "환불은 1/20부터 가능합니다.", "환불은 11/2까지 가능합니다.", "환불은 2027/1/2까지 가능합니다.", "1/2까지 환불 가능합니다.", "1/2까지 환불 신청을 받습니다.", "수강료의 1/2까지 환불 신청을 받습니다.", "1/2 환불 문의를 받습니다.", "환불 보장 과정은 합격률 90%입니다.", "20% 할인 상품은 환불되지 않습니다.", "20% 할인 환불 불가", "월 3만 원 위약금 없음", "해지 후 재등록하면 10% 할인합니다.", "무약정 구독형, 짐플릭스, 월 34,900원, 가입비 없음, 1개월 단위 해지 자유로움", "가입비나 위약금 부담 없이 월 구독료(예: 3만 원대)만 내고 이용 가능", "장기 결제 부담이나 환불 위약금 없이 한 달 단위로 자동 결제되는 24시간 헬스장입니다.", "처음부터 할인을 받으려 30~50회씩 길게 결제하면 환불 및 교체가 번거롭습니다.", "환불 규정을 확인하세요. 할인율은 10%입니다.", "환불 규정은 물어보고, 첫 달은 10% 할인됩니다.", "1회 체험이나 환불 정책이 있으면 부담이 적습니다."]) assert.equal(rate(t), null, t);
});
