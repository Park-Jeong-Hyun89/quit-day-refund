import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { aiPage, build, finding, page, questionPage, questionsPage } from "../build.mjs";
import { readQuestion } from "../src/genrank.mjs";

const sample = JSON.parse(readFileSync(new URL("../sample.json", import.meta.url), "utf8"));
test("업종마다 결과가 든 페이지와 출처가 나온다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`);
  build({ out, data: sample });
  for (const [slug, text] of [["gym", "392,548원"], ["yoga-pilates", "원"], ["pt", "650,000원"], ["academy", "450,000원"]]) {
    const html = readFileSync(`${out}/${slug}/index.html`, "utf8");
    assert.ok(html.includes(text), slug);
    assert.match(html, /출처 <a href="https:\/\/www\.genrank\.com\/ko-kr">GenRank\.com/);
    assert.match(html, /<meta name="description"/);
    assert.match(html, /예시입니다/);
    assert.doesNotMatch(html, /noindex|undefined|NaN/);
  }
});
test("공개용은 예시 자료를 거부하고 미리보기를 만들지 않는다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`);
  assert.throws(() => build({ out, data: sample, release: true }), /예시 자료/);
  const data = { ...sample, sample: false };
  assert.throws(() => build({ out, data, release: true }), /SITE_URL/);
  build({ out, data, release: true, site: "https://example.com/quit" });
  assert.match(readFileSync(`${out}/pt/index.html`, "utf8"), /og:image" content="https:\/\/example\.com\/quit\/og\/pt\.png"/);
  for (const f of ["og.png", "og/gym.png", "og/ai.png", "404.html"]) assert.ok(existsSync(`${out}/${f}`), f);
  assert.deepEqual(JSON.parse(readFileSync(`${out}/status.json`, "utf8")), { week: sample.week });
});
test("받은 문장은 글자로만 넣는다", () => {
  const bad = structuredClone(sample);
  bad.kinds.gym.examples[0].sentence = "<script>alert(1)</script> 환불";
  bad.questions[0].text = bad.questions[0].answers[0].refund = bad.questions[0].answers[1].passes[0].sentence = "<script>alert(1)</script>";
  for (const html of [page("gym", bad), questionPage(bad.questions[0], bad, { site: "https://x.test" }), questionsPage(bad)]) assert.ok(!html.includes("<script>alert"));
});
test("위약금은 상한으로 적고, 도착한 날과 계산에서 빠지는 계약을 알린다", () => {
  const html = page("academy", sample);
  for (const t of ["업체에 도착한 날", "사은품", "보증금", "독서실", "원격", "운전학원", "제2019-9호", "제2026-25호", "2026년 12월 31일 시행", "nttSn=48406", "제36703호", "5일 안에"]) assert.ok(html.includes(t), t);
  assert.ok(page("gym", sample).includes("위약금 최대 10%"));
  assert.ok(!page("gym", sample).includes("5일 안에 돌려"));
});
test("공개용에만 사이트맵과 검색용 정보를 넣는다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`), site = "https://example.com/quit";
  build({ out, data: { ...sample, sample: false }, release: true, site });
  const map = readFileSync(`${out}/sitemap.xml`, "utf8");
  assert.deepEqual([...map.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]), ["gym", "yoga-pilates", "pt", "academy", "ai", "questions", "q/sample-gym", "q/sample-yoga", "q/sample-academy"].map((s) => `${site}/${s}/`));
  assert.ok(map.includes(`<lastmod>${sample.week}</lastmod>`));
  const html = readFileSync(`${out}/academy/index.html`, "utf8");
  const info = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(info["@type"], "WebApplication");
  assert.equal(info.url, `${site}/academy/`);
  assert.equal(info.isAccessibleForFree, true);
  assert.ok(!page("gym", sample).includes("ld+json"));
});
test("업종 이름 뒤의 조사가 맞는다", () => {
  for (const [kind, text] of [["gym", "헬스장을 추천"], ["yoga", "요가·필라테스를 추천"], ["pt", "횟수제 PT를 추천"], ["academy", "학원을 추천"]]) assert.ok(page(kind, { ...sample, kinds: { ...sample.kinds, pt: sample.kinds.gym } }).includes(text), text);
});
test("공개용은 쓸 수 있는 답이 하나도 없는 자료를 거부하고, 일부 업종만 없으면 만든다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`), site = "https://example.com/quit", none = { gym: null, yoga: null, pt: null, academy: null };
  assert.throws(() => build({ out, data: { ...sample, sample: false, kinds: none }, release: true, site }), /쓸 수 있는 답/);
  build({ out, data: { ...sample, sample: false, kinds: { ...none, gym: { answers: 3, hits: 0, examples: [], models: [{ id: "a", name: "가 AI", answers: 3, hits: 0 }] } } }, release: true, site });
  assert.match(readFileSync(`${out}/gym/index.html`, "utf8"), /AI 답 3개 가운데 환불을 말한 답은 0개/);
  assert.match(readFileSync(`${out}/pt/index.html`, "utf8"), /아직 모은 AI 답이 없습니다/);
});
test("질문이 사라지면 앞에 만든 그 질문의 화면도 지운다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`);
  build({ out, data: sample });
  assert.ok(existsSync(`${out}/q/sample-gym/index.html`));
  build({ out, data: { ...sample, questions: sample.questions.slice(1) } });
  assert.ok(!existsSync(`${out}/q/sample-gym`));
});
test("화면에 없는 업종의 답만 있으면 공개용을 거부한다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`);
  assert.throws(() => build({ out, data: { ...sample, sample: false, kinds: { unknown: { answers: 1, hits: 0, examples: [] } } }, release: true, site: "https://example.com/quit" }), /쓸 수 있는 답/);
});
test("측정 주의 날짜가 없거나 달력에 없으면 공개용을 거부하고 앞 화면을 건드리지 않는다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`), site = "https://example.com/quit", good = { ...sample, sample: false };
  build({ out, data: good, release: true, site });
  const files = ["index.html", "gym/index.html", "sitemap.xml"], before = files.map((f) => readFileSync(`${out}/${f}`, "utf8"));
  for (const week of [undefined, "", "지난주", "2026-13-45"]) {
    assert.throws(() => build({ out, data: { ...good, week }, release: true, site }), /측정 주/, String(week));
    assert.deepEqual(files.map((f) => readFileSync(`${out}/${f}`, "utf8")), before);
  }
});
test("보여 줄 문장은 짧은 토막보다 온전한 문장을, 서로 다른 AI에서 고른다", () => {
  const e = (model, sentence) => ({ model, question: "q", sentence, url: "https://x.test/" });
  const examples = [e("가", "환불 규정"), e("가", "첫째 환불 규정을 계약 전에 꼭 확인하세요."), e("가", "둘째 환불 규정을 계약 전에 꼭 확인하세요."), e("나", "셋째 환불 규정을 계약 전에 꼭 확인하세요."), e("다", "넷째 환불 규정을 계약 전에 꼭 확인하세요.")];
  const html = page("gym", { ...sample, questions: [], kinds: { ...sample.kinds, gym: { answers: 9, hits: 5, examples } } });
  assert.deepEqual([...html.matchAll(/<blockquote>(..)/g)].map((m) => m[1]), ["첫째", "셋째", "넷째"]);
  const few = page("gym", { ...sample, questions: [], kinds: { ...sample.kinds, gym: { answers: 9, hits: 1, examples: examples.slice(0, 1) } } });
  assert.equal([...few.matchAll(/<blockquote>/g)].length, 1);
});
test("답이 100개를 넘으면 칸을 작게 그린다", () => {
  const at = (answers) => page("academy", { ...sample, kinds: { ...sample.kinds, academy: { answers, hits: 1, examples: [] } } });
  assert.match(at(306), /class="tally many"/);
  assert.match(at(48), /class="tally"/);
});
const m = (id, answers, hits) => ({ id, name: { a: "가 AI", b: "나 <b>AI" }[id], answers, hits });
const compared = { sample: false, week: "2026-12-27", ai: { questions: 4, models: [m("a", 4, 0), m("b", 4, 3)] }, kinds: {
  gym: { answers: 4, hits: 1, examples: [], models: [m("a", 2, 0), m("b", 2, 1)] },
  yoga: { answers: 6, hits: 3, examples: [], models: [m("b", 3, 3), m("a", 3, 0)] }, pt: null, academy: null } };
const counts = (html) => [...html.matchAll(/<h2>(.*?)<\/h2>\s*<p class="count">(.*?)<\/p>/g)].map((x) => [x[1], x[2]]);
test("AI 비교 페이지는 겹친 질문을 뺀 숫자를 많이 말한 순서로 보여 준다", () => {
  const html = aiPage(compared, { site: "https://example.com/quit" });
  assert.match(html, /질문 4개를 AI 2곳에 똑같이 물었습니다/);
  assert.match(html, /답 8개 가운데 환불, 해지, 위약금을 말한 답은 3개/);
  assert.deepEqual(counts(html), [["나 &lt;b&gt;AI", "답 4개 가운데 3개"], ["가 AI", "답 4개 가운데 0개"]]);
  assert.match(html, /헬스장 1\/2, 요가·필라테스 3\/3/);
  assert.match(html, /두 업종에 든 질문/);
  assert.doesNotMatch(html, /답하지 않은 질문/);
  assert.match(html, /출처 <a href="https:\/\/www\.genrank\.com\/ko-kr">GenRank\.com<\/a>, 12월 27일 주/);
  assert.equal(JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]).url, "https://example.com/quit/ai/");
  assert.match(page("gym", compared), /href="\.\.\/ai\/"/);
});
test("답하지 않은 질문이 있는 AI는 그 수를 밝힌다", () => {
  const html = aiPage({ ...compared, ai: { questions: 4, models: [m("a", 4, 1), m("b", 3, 2)] } });
  assert.deepEqual(counts(html), [["나 &lt;b&gt;AI", "답 3개 가운데 2개 (답하지 않은 질문 1개)"], ["가 AI", "답 4개 가운데 1개"]]);
  assert.match(html, /AI마다 답한 질문이 조금씩 달라/);
});
test("AI별 숫자가 없는 앞 자료로는 공개용을 만들지 않는다", () => {
  for (const drop of [(d) => delete d.kinds.gym.models, (d) => delete d.ai]) {
    const old = structuredClone(compared);
    drop(old);
    assert.throws(() => build({ out: mkdtempSync(`${tmpdir()}/quit-`), data: old, release: true, site: "https://example.com/quit" }), /AI별 숫자/);
  }
});
test("한 주 내내 답이 없는 AI는 빼지 않고 답이 없다고 적는다", () => {
  const html = aiPage({ ...compared, ai: { questions: 4, models: [m("b", 4, 0), m("a", 0, 0)] }, kinds: { gym: { answers: 4, hits: 0, models: [m("b", 4, 0), m("a", 0, 0)], examples: [] } } });
  assert.match(html, /<p class="count">받은 답 없음<\/p>/);
  assert.match(html, /답을 받지 못한 질문은 뺐습니다/);
  assert.doesNotMatch(html, /NaN|답 0개|0\/0/);
  assert.ok(html.indexOf("받은 답 없음") > html.indexOf("답 4개 가운데 0개"), "답이 없는 AI는 맨 뒤");
});
test("AI가 적은 회원권이 첫 계산의 값이 되고, 한 달권과 견준다", () => {
  const html = page("gym", sample);
  assert.match(html, /id="paid" value="480,000"/);
  assert.match(html, /id="monthly" value="90,000"/);
  assert.match(html, /data-paid="480000" data-months="12" data-monthly="90000"/);
  assert.match(html, /12개월 480,000원, 1개월 90,000원으로 안내합니다/);
  assert.match(html, /이 답은 환불을 말하지 않았습니다/);
  assert.match(html, /중간에 그만둬도 12개월권이 2,548원 쌉니다/);
  assert.match(html, /값을 적은 답 5개 가운데 3개는 환불을 말하지 않았습니다/);
  const none = page("gym", { ...sample, questions: [] });
  assert.match(none, /id="paid" value="600,000"/);
  assert.doesNotMatch(none, /class="passes"|class="quote"|undefined|NaN/);
  assert.doesNotMatch(page("pt", sample), /id="monthly"|class="passes"/);
});
test("질문마다 제목과 설명, 공유 그림이 다른 화면을 만든다", () => {
  const [gym, yoga] = sample.questions.map((q) => questionPage(q, sample, { site: "https://x.test" }));
  assert.match(gym, /<title>가성비 좋은 헬스장은 어디인가요\? · 그만두는 날<\/title>/);
  assert.match(gym, /canonical" href="https:\/\/x\.test\/q\/sample-gym\/"/);
  assert.match(gym, /AI 2곳의 답 가운데 값을 적은 답은 1개, 환불을 말한 답은 1개/);
  assert.match(gym, /절반 다니고 그만두면 <strong>192,[\d]{3}원/);
  assert.match(gym, /href="\.\.\/\.\.\/gym\/#paid=480000&amp;months=12/);
  assert.match(gym, /rel="next" href="\.\.\/sample-yoga\/"/);
  assert.match(yoga, /og\/yoga\.png/);
  assert.match(yoga, /받은 답 없음/);
  const empty = { ...sample.questions[0], answers: [{ id: "a", name: "가", ok: false }] };
  assert.match(questionPage(empty, sample), /이번 주에는 받은 답이 없습니다/);
});
test("질문별 답이 없는 앞 자료나 주소로 쓸 수 없는 질문은 거부한다", () => {
  const at = (questions) => () => build({ out: mkdtempSync(`${tmpdir()}/quit-`), data: { ...sample, sample: false, questions }, release: true, site: "https://x.test" });
  assert.throws(at(undefined), /질문별 답이 없는/);
  assert.throws(at([{ ...sample.questions[0], slug: "../x" }]), /화면 주소로 쓸 수 없는/);
});
/** AI의 답 한 줄이 화면에 나오기까지. 자료를 받아 읽는 함수와 화면을 만드는 함수를 그대로 쓴다. */
function screens(text, kind = "gym") {
  const q = readQuestion({ question: { slug: "s", text: "어디가 좋나요?" }, responses: [{ model_id: "a", model_display_name: "가 AI", status: "ok", response_text: text }] });
  const data = { ...sample, questions: [{ ...sample.questions[0], ...q, slug: "s", kinds: [kind] }] };
  return { main: page(kind, data), one: questionPage(data.questions[0], data) };
}
test("월 요금으로 적은 장기권은 기간을 곱한 총액으로 첫 화면에 나온다 (PR #6 검수)", () => {
  const { main } = screens("3개월권 월 이용료 6만원");
  assert.match(main, /id="paid" value="180,000"/);
  assert.match(main, /id="refund">102,000원/);
  assert.doesNotMatch(main, /34,000원/);
});
test("운동복 대여료를 한 달권으로 견주지 않는다 (PR #6 검수)", () => {
  const { main, one } = screens("헬스장 12개월 48만원, 운동복 1개월 1만원");
  assert.match(main, /id="paid" value="480,000"/);
  for (const html of [main, one]) assert.doesNotMatch(html, /한 달권을 이어 사는 쪽|쌉니다|&amp;monthly=/);
});
test("최저가로 적은 값은 최저가라고 알리고 견주지 않는다 (PR #6 검수)", () => {
  const { main, one } = screens("1개월 과정이 18만원부터 시작하고, 3개월권은 46만원부터입니다.", "yoga");
  assert.match(main, /<b>3개월 460,000원부터<\/b>/);
  assert.match(main, /AI가 적은 최저가/);
  assert.match(one, /3개월 460,000원부터[^]*최저가로 계산/);
  assert.doesNotMatch(main, /쌉니다/);
});
test("질문 화면의 계산 링크는 한 달권 값도 넘긴다 (PR #6 검수)", () => {
  assert.match(questionPage(sample.questions[0], sample), /#paid=480000&amp;months=12[^"]*&amp;monthly=90000"/);
});
test("월 단위나 지점 제한이 값 뒤에 붙은 답도 첫 화면과 질문 링크에 잘못 나오지 않는다 (PR #6 재검수)", () => {
  for (const text of ["3개월권 6만원(1개월당)", "3개월권 6만원(한 달 기준)", "월 납부액은 3개월권 6만원입니다."]) {
    const { main, one } = screens(text);
    assert.match(main, /id="paid" value="600,000"/, text); // 자동으로 고르지 않고 업종의 예를 쓴다
    for (const html of [main, one]) assert.doesNotMatch(html, /34,000원|paid=60000&|class="pick"/, text);
  }
  const { main, one } = screens("강남점 12개월 48만원, 1개월 9만원(홍대점 한정)");
  assert.match(main, /id="paid" value="480,000"/);
  assert.match(one, /#paid=480000&amp;months=12/);
  for (const html of [main, one]) assert.doesNotMatch(html, /쌉니다|&amp;monthly=/);
});
test("표의 월 이용료와 다른 지점에서만 되는 한 달권이 화면에 잘못 나오지 않는다 (PR #6 3차 검수)", () => {
  const table = screens("| 헬스장 | 월 이용료 |\n| --- | --- |\n| A짐 | 3개월권 6만원 |");
  assert.match(table.main, /id="paid" value="600,000"/);
  for (const html of [table.main, table.one]) assert.doesNotMatch(html, /34,000원|paid=60000&|class="pick"/);
  const other = screens("강남점 12개월 48만원, 1개월 9만원은 홍대점에서만 가능합니다.");
  assert.match(other.main, /id="paid" value="480,000"/);
  for (const html of [other.main, other.one]) assert.doesNotMatch(html, /쌉니다|&amp;monthly=/);
  const same = screens("강남점은 12개월 48만원, 1개월 9만원입니다.");
  assert.match(same.main, /12개월권이 2,548원 쌉니다/);
  assert.match(same.one, /&amp;monthly=90000/);
});
test("두 번째 표의 월 이용료도 총액으로 화면에 나오지 않는다 (PR #6 4차 검수)", () => {
  const { main, one } = screens("| 지점 | 운영시간 |\n| --- | --- |\n| A짐 | 24시간 |\n\n| 헬스장 | 월 이용료 |\n| --- | --- |\n| A짐 | 3개월권 6만원 |");
  assert.match(main, /id="paid" value="600,000"/);
  for (const html of [main, one]) assert.doesNotMatch(html, /34,000원|paid=60000&|class="pick"/);
});
test("얼마를 떼는지 숫자로 말한 답을 세어 첫 화면과 AI 비교에 알린다", () => {
  const ask = (slug, t) => ({ ...readQuestion({ question: { slug, text: `질문 ${slug}` }, models: [{ model_id: "a", name: "가 AI" }, { model_id: "b", name: "나 AI" }], responses: [{ model_id: "a", status: "ok", response_text: t }, { model_id: "b", status: "ok", response_text: "시설이 좋습니다." }] }), kinds: ["gym"] });
  const data = { ...sample, questions: [ask("x", "중도 해지하면 위약금 10%를 뗍니다."), ask("y", "환불 규정을 확인하세요.")] };
  const f = finding(data);
  assert.deepEqual([f.answers, f.hits, f.rated.length], [4, 2, 1]);
  const ai = aiPage({ ...data, ai: { questions: 2, models: [{ id: "a", name: "가 AI", answers: 2, hits: 2 }, { id: "b", name: "나 AI", answers: 20, hits: 0 }] } });
  assert.match(ai, /<h1>AI 답 4개 가운데 그만두면 얼마를 떼는지 숫자로 말한 답은 1개<\/h1>/);
  assert.match(ai, /위약금 10%를 뗍니다\.<footer>가 AI, 질문 “질문 x” <a href="https:\/\/www\.genrank\.com\/ko-kr\/q\/x">GenRank 원본/);
  assert.match(ai, /나 AI: 답 20개에서 환불을 말한 것은 0번/);
  assert.match(ai, /환불을 말한 답 2개 보기/);
  assert.match(page("gym", data), /<a href="\.\.\/ai\/">AI 답 4개 가운데[^<]*1개<\/a>/);
  const live = { ...data, sample: false };
  assert.equal(finding({ ...live, week: "2026-12-27" }).note, "");
  assert.match(aiPage({ ...live, week: "2027-01-03" }), /숫자로 말한 답은 1개 \(자동 집계\)<\/h1>[^]*data-text="[^"]*1개예요\(자동 집계\)/); // 사람이 읽어 확인하기 전
  assert.equal(finding({ ...sample, questions: [] }), null);
  assert.doesNotMatch(page("gym", { ...sample, questions: [] }), /class="fact"/);
});
test("자료가 나오는 곳마다 GenRank의 그 질문이나 분류로 잇는다", () => {
  const data = { ...sample, questions: sample.questions.map((q) => ({ ...q, url: `https://www.genrank.com/ko-kr/q/${q.slug}` })) }, at = (html, u) => html.split(`href="${u}"`).length - 1;
  for (const q of data.questions) assert.equal(at(questionsPage(data), q.url), 1, q.slug);
  const q = data.questions[0];
  assert.equal(at(questionPage(q, data), q.url), q.answers.filter((a) => a.ok).length);
  for (const [kind, c] of [["gym", "services-fitness-gyms"], ["yoga", "services-fitness-yoga"], ["academy", "services-education"]]) assert.ok(at(page(kind, sample), `https://www.genrank.com/ko-kr/c/${c}`) === 1, kind);
});
