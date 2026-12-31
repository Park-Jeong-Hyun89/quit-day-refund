import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { aiPage, build, page } from "../build.mjs";

const sample = JSON.parse(readFileSync(new URL("../sample.json", import.meta.url), "utf8"));
test("업종마다 결과가 든 페이지와 출처가 나온다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`);
  build({ out, data: sample });
  for (const [slug, text] of [["gym", "392,"], ["yoga-pilates", "원"], ["pt", "650,000원"], ["academy", "450,000원"]]) {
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
  assert.match(readFileSync(`${out}/pt/index.html`, "utf8"), /og:image" content="https:\/\/example\.com\/quit\/og\.png"/);
  assert.ok(!existsSync(`${out}/preview.html`));
});
test("받은 문장은 글자로만 넣는다", () => {
  const bad = structuredClone(sample);
  bad.kinds.gym.examples[0].sentence = "<script>alert(1)</script> 환불";
  for (const inline of [false, true]) assert.ok(!page("gym", bad, { inline }).includes("<script>alert"));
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
  assert.deepEqual([...map.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]), ["gym", "yoga-pilates", "pt", "academy", "ai"].map((s) => `${site}/${s}/`));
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
test("같은 폴더에 공개용을 만들면 앞의 예시 미리보기를 남기지 않는다", () => {
  const out = mkdtempSync(`${tmpdir()}/quit-`);
  build({ out, data: sample });
  assert.ok(existsSync(`${out}/preview.html`));
  build({ out, data: { ...sample, sample: false }, release: true, site: "https://example.com/quit" });
  assert.ok(!existsSync(`${out}/preview.html`));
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
  const html = page("gym", { ...sample, kinds: { ...sample.kinds, gym: { answers: 9, hits: 5, examples } } });
  assert.deepEqual([...html.matchAll(/<blockquote>(..)/g)].map((m) => m[1]), ["첫째", "셋째", "넷째"]);
  const few = page("gym", { ...sample, kinds: { ...sample.kinds, gym: { answers: 9, hits: 1, examples: examples.slice(0, 1) } } });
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
  assert.doesNotMatch(page("gym", compared, { inline: true }), /\.\.\/ai\//);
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
