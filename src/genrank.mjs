// GenRank.com API v2에서 질문과 답을 받아 환불 관련 언급을 센다. 키는 서버나 빌드 환경에서만 쓴다.
import { passesIn, saysPrice, sentences, trim } from "./passes.mjs";
import { isDay } from "./refund.mjs";

const BASE = "https://www.genrank.com/api/v2";
// "유연해지고"의 해지, "환급반"의 환급, 해가 진다는 "해지기 전"처럼 뜻이 다른 말은 세지 않는다.
const WORDS = /환불|위약금|(?<![가-힣])해지(?!기(?!준|간|한)|고(?!지|객)|면|는\s*(시간(?!이\s*걸)|시각|모습|풍경|저녁|노을))|(계약|중도|회원권|즉시)해지|중도\s*(해약|취소|환급)/;
// 가맹점이 계약을 끊은 통계는 수강생 환불 이야기가 아니다. 그 말만 지우고 나머지로 판정한다.
const STAT = "(건수|개수|숫자|비율|현황|통계|수(?=[가는를와도의]?(\\s|[.,·]|$)))";
const FRANCHISE = new RegExp([
  `가맹\\s*계약(의|을|이)?\\s*(중도\\s*)?해지(율|\\s*${STAT})?`,
  `계약(의|을|이)?\\s*(중도\\s*)?해지(율|\\s*${STAT})`,
  `계약(을|이)?\\s*(중도\\s*)?해지(한|된|당한)?\\s*(가맹점|점포|매장|지점)(의)?\\s*${STAT}`,
  "(?<!(회원권|이용권|수강)\\s*)계약(을|이)?\\s*(중도\\s*)?해지(한|된|당한)\\s*(가맹점|점포)(이|가)(?=\\s)", // "해지한 점포에서"는 장소다
].join("|"), "g");
/** 환불을 말한 자리. 없으면 -1 */
const spot = (s) => s.replace(FRANCHISE, (m) => " ".repeat(m.length)).search(WORDS);
/** 긴 문장은 환불을 말한 자리 둘레 160자만 옮긴다. */
function excerpt(s, max = 160) {
  if (s.length <= max) return s;
  const from = Math.max(0, Math.min(spot(s) - 60, s.length - max));
  return `${from ? "…" : ""}${s.slice(from, from + max).trim()}${from + max < s.length ? "…" : ""}`;
}

/** 질문 하나에 AI마다 답 하나. 답이 없거나 실패한 AI는 ok가 false다. */
export function readQuestion(r) {
  const answers = new Map((r.models ?? []).map((m) => [m.model_id, { id: m.model_id, name: m.name, ok: false }]));
  for (const a of r.responses ?? []) {
    const now = answers.get(a.model_id) ?? { id: a.model_id, name: a.model_id, ok: false };
    answers.set(a.model_id, now);
    if (now.ok || a.status !== "ok" || !a.response_text?.trim()) continue; // 한 질문에 AI마다 답 하나만 센다
    const found = sentences(a.response_text).map(trim).find((s) => spot(s) >= 0);
    Object.assign(now, { ok: true, refund: found ? excerpt(found) : null, price: saysPrice(a.response_text), passes: passesIn(a.response_text).map((p) => ({ ...p, sentence: p.sentence.slice(0, 160) })) });
  }
  return { slug: r.question.slug, text: r.question.text, url: `https://www.genrank.com/ko-kr/q/${encodeURIComponent(r.question.slug)}`, answers: [...answers.values()] };
}

/** 받은 답이 하나도 없으면 null. 0건과 자료 없음을 구분한다. */
export function countMentions(results) {
  let answers = 0, hits = 0, priced = 0, pricedHits = 0;
  const examples = [], models = new Map();
  for (const q of results.map(readQuestion)) for (const a of q.answers) {
    if (!models.has(a.id)) models.set(a.id, { id: a.id, name: a.name, answers: 0, hits: 0 }); // 답이 없는 AI도 남긴다
    if (!a.ok) continue;
    const m = models.get(a.id);
    answers++; m.answers++;
    if (a.price) { priced++; if (a.refund) pricedHits++; }
    if (!a.refund) continue;
    hits++; m.hits++;
    examples.push({ model: a.name, question: q.text, sentence: a.refund, url: q.url });
  }
  return answers ? { answers, hits, priced, pricedHits, models: [...models.values()], examples } : null;
}

function client({ key, fetchFn = fetch, wait = 6100 }) {
  if (!key) throw new Error("GENRANK_API_KEY 환경 변수에 API 키가 없습니다");
  let first = true;
  return async (path) => {
    if (!first && wait) await new Promise((r) => setTimeout(r, wait)); // 기본 키의 분당 10건 한도
    first = false;
    const res = await fetchFn(`${BASE}${path}`, { headers: { Authorization: `Bearer ${key}` } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`GenRank 응답 오류: ${res.status} ${body.code ?? ""}`.trim());
    return body;
  };
}
const questionsOf = async (get, category) =>
  (await get(`/categories/${encodeURIComponent(category)}/questions?language=ko&limit=200`)).questions.filter((q) => q.status === "active");
export async function findCategories({ q, ...options }) {
  const { categories } = await client(options)(`/categories?language=ko&limit=50&q=${encodeURIComponent(q)}`);
  return categories.map((c) => ({ key: c.key, name: c.name_ko, questions: c.questions }));
}

/** plan: { 업종: [{ category, match }] }. match는 질문 글에 있어야 할 말이다. */
export async function gather({ plan, ...options }) {
  const get = client(options), lists = new Map(), byKind = {};
  // 집계 중인 주는 숫자가 바뀌므로 끝난 주만 쓴다
  const week = (await get("/runs?language=ko")).runs.filter((r) => r.status === "completed").map((r) => r.week_start).sort().at(-1);
  if (!isDay(week)) throw new Error("집계가 끝난 주를 찾지 못했습니다");
  for (const [kind, rules] of Object.entries(plan)) {
    byKind[kind] = new Set();
    for (const { category, match = "" } of rules) {
      if (!lists.has(category)) lists.set(category, await questionsOf(get, category));
      for (const q of lists.get(category)) if (new RegExp(match).test(q.text)) byKind[kind].add(q.slug);
    }
  }
  const slugs = [...new Set(Object.values(byKind).flatMap((s) => [...s]))], results = new Map();
  for (let i = 0; i < slugs.length; i += 50) {
    const { results: part } = await get(`/questions/results?language=ko&slugs=${slugs.slice(i, i + 50).map(encodeURIComponent).join(",")}`);
    for (const r of part) if (r.week_start === week) results.set(r.question.slug, r);
  }
  const kinds = Object.fromEntries(Object.entries(byKind).map(([k, own]) => [k, countMentions([...own].map((s) => results.get(s)).filter(Boolean))]));
  // 질문만 오고 답이 모두 실패한 때도 앞 파일을 지우지 않게 여기서 멈춘다
  if (!Object.values(kinds).some(Boolean)) throw new Error("받은 답이 없습니다");
  // 두 업종에 든 질문도 AI끼리 비교할 때는 한 번만 센다
  const ai = { questions: results.size, models: countMentions([...results.values()]).models };
  // 질문별 화면에 쓸 자료. 회원권 값은 계산식이 같은 헬스장과 요가·필라테스에서만 쓴다
  const questions = [...results.values()].map((r) => {
    const q = readQuestion(r), own = Object.keys(byKind).filter((k) => byKind[k].has(q.slug));
    return { ...q, kinds: own, answers: q.answers.map((a) => (own.some((k) => k === "gym" || k === "yoga") ? a : { ...a, passes: [] })) };
  });
  return { sample: false, week, ai, kinds, questions };
}
