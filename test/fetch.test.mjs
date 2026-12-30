import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KINDS } from "../src/refund.mjs";
import { gather, findCategories } from "../src/genrank.mjs";

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
const answers = { q1: ["2026-12-20", "환불됩니다."], q2: ["2026-12-20", "좋습니다."], old: ["2026-12-13", "해지 안내"], now: ["2026-12-27", "위약금 안내"] };
const RUNS = [{ week_start: "2026-12-27", status: "running" }, { week_start: "2026-12-20", status: "completed" }, { week_start: "2026-12-13", status: "completed" }];
const list = [["q1", "헬스장은?"], ["q2", "필라테스는?"], ["old", "헬스장 옛 질문"], ["now", "헬스장 새 질문"], ["gone", "헬스장 끝난 질문", "retired"]].map(([slug, text, status = "active"]) => ({ slug, text, status }));
const fake = (calls = [], questions = list) => async (url, init) => {
  calls.push([url, init?.headers.Authorization]);
  if (url.includes("/runs?")) return reply({ runs: RUNS });
  if (url.includes("/categories/gyms/")) return reply({ questions });
  if (url.includes("/categories?")) return reply({ categories: [{ key: "gyms", name_ko: "헬스장", questions: 3 }] });
  const slugs = new URL(url).searchParams.get("slugs").split(",");
  return reply({ results: slugs.map((slug) => { const [week_start, response_text] = answers[slug] ?? answers.q1; return { question: { slug, text: slug }, week_start, responses: [{ model_id: "a", status: "ok", response_text }] }; }) });
};
const plan = { gym: [{ category: "gyms", match: "헬스장" }], yoga: [{ category: "gyms", match: "필라테스" }], pt: [], academy: [{ category: "gyms", match: "학원" }] };
test("업종에 맞는 진행 중 질문만 고르고 집계가 끝난 최근 주만 센다", async () => {
  const calls = [];
  const r = await gather({ key: "grk_test", fetchFn: fake(calls), wait: 0, plan });
  assert.equal(r.sample, false);
  assert.equal(r.week, "2026-12-20");
  assert.deepEqual([r.kinds.gym.answers, r.kinds.gym.hits], [1, 1]);
  assert.deepEqual([r.kinds.yoga.answers, r.kinds.yoga.hits], [1, 0]);
  assert.equal(r.kinds.pt, null);
  assert.equal(r.kinds.academy, null);
  assert.equal(calls.filter(([u]) => u.includes("/categories/gyms/")).length, 1, "같은 분류는 한 번만 받는다");
  assert.ok(!calls.some(([u]) => /gone/.test(u)));
  assert.ok(calls.every(([u, h]) => !u.includes("grk_test") && h === "Bearer grk_test" && u.includes("language=ko")));
});
test("질문을 50개씩 묶어 받는다", async () => {
  const calls = [], many = Array.from({ length: 120 }, (_, i) => ({ slug: `s${i}`, text: "헬스장", status: "active" }));
  const r = await gather({ key: "k", fetchFn: fake(calls, many), wait: 0, plan: { gym: plan.gym } });
  assert.equal(r.kinds.gym.answers, 120);
  assert.deepEqual(calls.filter(([u]) => u.includes("/questions/results")).map(([u]) => new URL(u).searchParams.get("slugs").split(",").length), [50, 50, 20]);
});
test("받기에 실패하면 코드와 함께 멈춘다", async () => {
  await assert.rejects(gather({ key: "k", plan, fetchFn: async () => reply({ error: "limit", code: "QUOTA_EXCEEDED" }, 429), wait: 0 }), /429 QUOTA_EXCEEDED/);
  await assert.rejects(gather({ key: "", plan, fetchFn: null }), /API 키/);
});
test("받은 자료가 하나도 없으면 파일로 만들 내용이 없다고 멈춘다", async () => {
  await assert.rejects(gather({ key: "k", fetchFn: fake(), wait: 0, plan: { gym: [] } }), /받은 답이 없습니다/);
});
test("분류를 이름으로 찾는다", async () => {
  assert.deepEqual(await findCategories({ key: "k", q: "헬스장", fetchFn: fake() }), [{ key: "gyms", name: "헬스장", questions: 3 }]);
});
test("업종마다 받을 분류가 있고, 환불 기준이 다른 운전학원과 인터넷 강의는 넣지 않는다", () => {
  const plan = JSON.parse(readFileSync(new URL("../categories.json", import.meta.url), "utf8"));
  assert.deepEqual(Object.keys(plan), Object.keys(KINDS));
  for (const [kind, rules] of Object.entries(plan)) assert.ok(rules.length, kind);
  assert.ok(!JSON.stringify(plan).match(/driving|online|study-abroad/));
  const ok = (text) => plan.academy.every((r) => new RegExp(r.match).test(text));
  assert.ok(ok("가장 좋은 영어학원은 어디인가요?"));
  for (const t of ["토익 인강 어디가 좋아?", "온라인으로 배우기 좋은 외국어 학원 추천해 줘", "자격증 공부하기 좋은 학원이나 인강 추천해 줘"]) assert.ok(!plan.academy.some((r) => new RegExp(r.match).test(t)), t);
  for (const t of ["주말에 운전해서 다닐 수 있는 영어학원 추천", "영어학원 추천\n주말반으로 부탁해"]) assert.ok(ok(t), t);
  for (const t of ["유학원 추천해 줘", "운전면허학원 추천해 줘", "자동차운전학원 어디가 좋아?", "운전 전문 학원 추천", "운전 교육 학원 추천", "운전 기능시험 학원 추천", "운전 도로주행 학원 추천", "운전을 배우기 좋은 학원", "영어학원 추천\n온라인 강의로 부탁해"]) assert.ok(!plan.academy.some((r) => new RegExp(r.match).test(t)), t);
});
const only = (byslug) => async (url) => {
  if (url.includes("/runs?")) return reply({ runs: RUNS });
  if (url.includes("/categories/")) return reply({ questions: list.slice(0, 2) });
  return reply({ results: new URL(url).searchParams.get("slugs").split(",").map((slug) => ({ question: { slug, text: slug }, week_start: "2026-12-20", responses: byslug[slug] })) });
};
const two = { gym: plan.gym, yoga: plan.yoga };
const failed = [{ model_id: "a", status: "failed", response_text: "" }], fine = [{ model_id: "a", status: "ok", response_text: "시설이 넓습니다." }];
test("질문은 왔지만 쓸 수 있는 답이 없으면 멈춘다", async () => {
  await assert.rejects(gather({ key: "k", wait: 0, plan: two, fetchFn: only({ q1: failed, q2: failed }) }), /받은 답이 없습니다/);
});
test("일부 업종만 답이 있으면 나머지는 없음으로 두고 계속한다", async () => {
  const { kinds } = await gather({ key: "k", wait: 0, plan: two, fetchFn: only({ q1: fine, q2: failed }) });
  assert.equal(kinds.gym.answers, 1);
  assert.equal(kinds.yoga, null);
});
test("답은 있고 환불 언급이 없으면 0건으로 남긴다", async () => {
  const { kinds } = await gather({ key: "k", wait: 0, plan: two, fetchFn: only({ q1: fine, q2: fine }) });
  assert.deepEqual([kinds.gym.answers, kinds.gym.hits, kinds.yoga.hits], [1, 0, 0]);
});
test("집계가 끝난 주가 없거나 날짜가 아니면 멈춘다", async () => {
  for (const runs of [[], [{ status: "completed" }], [{ week_start: "2026-12-20", status: "running" }], [{ week_start: "지난주", status: "completed" }], [{ week_start: "2026-13-45", status: "completed" }]]) {
    const fetchFn = async (url) => url.includes("/runs?") ? reply({ runs })
      : url.includes("/categories/") ? reply({ questions: list.slice(0, 1) })
      : reply({ results: [{ question: { slug: "q1", text: "q1" }, week_start: runs[0]?.week_start, responses: fine }] });
    await assert.rejects(gather({ key: "k", wait: 0, plan: { gym: plan.gym }, fetchFn }), /집계가 끝난 주/, JSON.stringify(runs));
  }
});
test("AI 비교는 두 업종에 든 질문을 한 번만 세고, AI마다 답한 질문 수를 남긴다", async () => {
  const both = { gym: plan.gym, yoga: [{ category: "gyms", match: "헬스장|필라테스" }] };
  const say = (model_id, response_text, status = "ok") => ({ model_id, status, response_text });
  const r = await gather({ key: "k", wait: 0, plan: both, fetchFn: only({ q1: [say("a", "환불됩니다."), say("b", "", "failed")], q2: [say("a", "좋습니다."), say("b", "위약금 안내")] }) });
  assert.deepEqual([r.kinds.gym.answers, r.kinds.yoga.answers], [1, 3]);
  assert.deepEqual(r.ai, { questions: 2, models: [{ id: "a", name: "a", answers: 2, hits: 1 }, { id: "b", name: "b", answers: 1, hits: 1 }] });
});
