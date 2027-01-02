// 정적 페이지를 만든다. node build.mjs [--release]
// genrank.json이 있으면 실제 자료, 없으면 sample.json을 쓴다. --release는 예시 자료를 거부한다.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KINDS, addDays, addMonths, daysBetween, isDay, quote } from "./src/refund.mjs";
import { day, esc, eul, hint, lines, notice, position, questions, ticket, toLink, versus, won } from "./src/view.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const read = (p) => readFileSync(here + p, "utf8");

/** 그 업종을 추천한 답에 적힌 회원권. 한 달권 값도 적힌 것, 최저가가 아닌 것, 긴 것 순서로 둔다. */
export function passesOf(kind, data) {
  const all = (data.questions ?? []).filter((q) => q.kinds.includes(kind))
    .flatMap((q) => q.answers.flatMap((a) => (a.passes ?? []).map((p) => ({ ...p, model: a.name, refund: a.refund, question: q.text, slug: q.slug, url: q.url }))));
  const seen = new Set();
  return all.sort((a, b) => !a.monthly - !b.monthly || Boolean(a.from) - Boolean(b.from) || b.months - a.months || b.paid - a.paid)
    .filter((p) => !seen.has(`${p.months}/${p.paid}`) && seen.add(`${p.months}/${p.paid}`)).slice(0, 6);
}

/** 첫 화면의 값. AI가 적은 회원권이 있으면 그것을, 없으면 업종의 예를 쓴다. 시작일은 자료가 올라온 월요일이다. */
export function start(kind, data) {
  const k = KINDS[kind], first = k.monthly ? passesOf(kind, data)[0] : null, s = addDays(data.week, 8);
  if (k.unit === "session") return { paid: k.paid, sessions: k.sessions, usedSessions: 5 };
  return { paid: first?.paid ?? k.paid, months: first?.months ?? k.months, start: s, quit: addDays(s, first ? 29 : kind === "academy" ? 37 : 89), monthly: first?.monthly ?? null };
}

/** 짧은 토막은 뒤로 미루고, 같은 AI의 문장이 이어지지 않게 셋을 고른다. */
function pick(examples) {
  const seen = new Set(), first = [], rest = [];
  for (const e of examples) (e.sentence.length >= 20 && !seen.has(e.model) ? (seen.add(e.model), first) : rest).push(e);
  return [...first, ...rest].slice(0, 3);
}

const tally = (c) => Array.from({ length: c.answers }, (_, i) => (i < c.hits ? '<i class="hit"></i>' : "<i></i>")).join("");
const site0 = "https://www.genrank.com/ko-kr";
const source = (data, kind) => `<p class="src">출처 <a href="${site0}">GenRank.com</a>${kind ? ` <a href="${site0}/c/${KINDS[kind].category}">${KINDS[kind].category === "services-education" ? "교육" : KINDS[kind].name} 분류</a>` : ""}, ${day(data.week)} 주 측정${data.sample ? ". <b>지금 숫자와 문장은 화면 확인용 예시입니다.</b>" : ""}</p>`;
const original = (url) => (url ? `<a href="${esc(url)}">GenRank 원본</a>` : "");

/** 센 문장을 사람이 모두 읽어 확인한 주. 그 밖의 주에는 "자동 집계"라고 적는다 */
const CHECKED = ["2026-12-27"];
/** 모든 질문의 답을 한 번씩만 세어, 그만두면 얼마를 떼는지 숫자로 말한 답을 찾는다. 질문별 답이 없는 자료면 null */
export function finding(data) {
  const all = (data.questions ?? []).flatMap((q) => q.answers.filter((a) => a.ok).map((a) => ({ ...a, text: q.text, slug: q.slug, url: q.url })));
  if (!all.length) return null;
  const rated = all.filter((a) => a.rate), line = `AI 답 ${all.length}개 가운데 그만두면 얼마를 떼는지 숫자로 말한 답은 ${rated.length}개`;
  return { note: data.sample || CHECKED.includes(data.week) ? "" : "자동 집계", answers: all.length, hits: all.filter((a) => a.refund).length, rated, line };
}

const noted = (f) => `${f.line}${f.note && ` (${f.note})`}`;

function said(kind, data) {
  const c = data.kinds[kind];
  const src = source(data, kind);
  if (!c) return `<h2>이 업종은 아직 모은 AI 답이 없습니다</h2><p>계산은 그대로 쓸 수 있습니다. 새 자료가 올라오면 이 자리에 보여 줍니다.</p>${src}`;
  const silent = (c.priced ?? 0) - (c.pricedHits ?? 0);
  return `<h2>${esc(eul(KINDS[kind].name))} 추천한 AI 답 ${c.answers}개 가운데 환불을 말한 답은 ${c.hits}개</h2>
<div class="tally${c.answers > 100 ? " many" : ""}" aria-hidden="true">${tally(c)}</div>${kind !== "academy" && silent > 0 ? `
<p class="silent">값을 적은 답 ${c.priced}개 가운데 ${silent}개는 환불을 말하지 않았습니다.</p>` : ""}
${pick(c.examples).map((e) => `<blockquote>${esc(e.sentence)}<footer>${esc(e.model)}, 질문 “${esc(e.question)}” ${original(e.url)}</footer></blockquote>`).join("")}<p><a href="../ai/">어느 AI가 환불을 말했는지 비교하기</a></p>${src}`;
}

/** up: 이 화면에서 맨 위 폴더까지의 길 */
const nav = (rows, now, up) => rows.map(([id, slug, name]) => `<a href="${up}${slug}/"${id === now ? ' aria-current="page"' : ""}>${name}</a>`).join("");
const CALC = Object.entries(KINDS).map(([id, x]) => [id, x.slug, x.name]), ANSWERS = [["ai", "ai", "AI 비교"], ["questions", "questions", "질문별 답"]];
const top = (now, data, up = "../") => `<header><a class="logo" href="${up}gym/">그만두는 날</a><nav class="calc" aria-label="환불 계산">${nav(CALC, now, up)}</nav><nav class="see" aria-label="AI가 한 말">${nav(ANSWERS, now, up)}</nav></header>
<p id="fresh" role="status" data-week="${esc(data.week)}" data-url="${up}status.json"></p>`;

function head({ title, text, share, path, image, info, site, up = "../" }) {
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>${esc(title)} · 그만두는 날</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${esc(text)}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(share)}"><meta property="og:type" content="website">${site ? `<link rel="canonical" href="${esc(site)}/${path}/"><meta property="og:url" content="${esc(site)}/${path}/"><meta property="og:image" content="${esc(site)}/og/${image}.png"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...info, url: `${site}/${path}/`, inLanguage: "ko" }).replace(/</g, "\\u003c")}</script>` : ""}
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Noto+Sans+KR:wght@400;700&display=swap">
<link rel="stylesheet" href="${up}src/style.css"></head>`;
}

/** 환불을 말한 비율이 높은 순서. 업종별 숫자를 붙인다. */
const byModel = (data) => (data.ai?.models ?? []).map((m) => ({ ...m, missed: data.ai.questions - m.answers,
  kinds: Object.entries(KINDS).flatMap(([id, k]) => (data.kinds[id]?.models ?? []).filter((x) => x.id === m.id && x.answers).map((x) => `${k.name} ${x.hits}/${x.answers}`)) }))
  .sort((a, b) => !a.answers - !b.answers || (a.answers && b.hits / b.answers - a.hits / a.answers) || a.name.localeCompare(b.name, "ko"));

export function aiPage(data, { site = "" } = {}) {
  const rows = byModel(data), sum = (key) => rows.reduce((n, r) => n + r[key], 0);
  const f = finding(data), title = f ? noted(f) : "AI는 업체를 추천할 때 환불도 말해 줄까";
  const never = rows.filter((r) => r.answers >= 20 && !r.hits), asks = (id) => (data.questions ?? []).flatMap((q) => q.answers.filter((a) => a.id === id && a.refund).map((a) => ({ ...a, text: q.text, url: q.url })));
  const twice = Object.keys(KINDS).reduce((n, k) => n + (data.kinds[k]?.answers ?? 0), 0) > sum("answers");
  const result = `답 ${sum("answers")}개 가운데 환불, 해지, 위약금을 말한 답은 ${sum("hits")}개`;
  return `${head({ title, path: "ai", image: "ai", site, share: `${result}입니다.`, text: `헬스장, 요가·필라테스, PT, 학원을 추천해 달라고 AI ${rows.length}곳에 물었습니다. ${result}입니다.`,
    info: { "@type": "WebPage", name: title, description: `${result}입니다.` } })}
<body>
${top("ai", data)}
<main>
<section class="track"><h1>${title}</h1>
<p class="lead">헬스장, 요가·필라테스, PT, 학원을 추천해 달라는 질문 ${data.ai?.questions ?? 0}개를 AI ${rows.length}곳에 똑같이 물었습니다. ${result}입니다.</p>
${f ? `<div class="wall" aria-hidden="true">${Array.from({ length: f.answers }, (_, i) => (i < f.rated.length ? '<i class="rate"></i>' : i < f.hits ? '<i class="hit"></i>' : "<i></i>")).join("")}</div>
<p class="key"><span><i class="rate"></i>얼마인지 숫자로 말함 ${f.rated.length}</span><span><i class="hit"></i>환불·해지를 말함 ${f.hits - f.rated.length}</span><span><i></i>말 안 함 ${f.answers - f.hits}</span></p>
${f.rated.slice(0, 3).map((a) => `<blockquote>${esc(a.rate)}<footer>${esc(a.name)}, 질문 “${esc(a.text)}” ${original(a.url)}</footer></blockquote>`).join("")}
${never.length ? `<p class="never">${esc(never.map((r) => r.name).join(", "))}: 답 ${never.reduce((n, r) => n + r.answers, 0)}개에서 환불을 말한 것은 0번</p>` : ""}
<div class="acts"><button type="button" id="tell" data-text="${esc(`${f.line}예요${f.note && `(${f.note})`}. 결제하기 전에 얼마 돌려받는지 계산해 보세요.`)}">이 사실 보내기</button><a class="go" href="../gym/">얼마인지 계산하기</a></div>` : ""}</section>
<section class="said ai">${rows.map((r) => `<article><h2>${esc(r.name)}</h2>
<p class="count">${r.answers ? `답 ${r.answers}개 가운데 ${r.hits}개${r.missed > 0 ? ` (답하지 않은 질문 ${r.missed}개)` : ""}` : "받은 답 없음"}</p>
<div class="tally many" aria-hidden="true">${tally(r)}</div>
<p>${esc(r.kinds.join(", "))}</p>${asks(r.id).length ? `<details><summary>환불을 말한 답 ${asks(r.id).length}개 보기</summary><ul>${asks(r.id).map((a) => `<li>${esc(a.refund)} <span>질문 “${esc(a.text)}” ${original(a.url)}</span></li>`).join("")}</ul></details>` : ""}</article>`).join("\n")}
${source(data)}</section>
<section class="basis"><h2>이렇게 셌습니다</h2>
<p>질문마다 AI가 쓴 문장은 <a href="../questions/">질문별 답</a>에서 볼 수 있습니다.</p>
<p>답에 환불, 해지, 위약금 이야기가 한 번이라도 나오면 셉니다. "환불 규정을 확인하세요" 한 줄도 들어갑니다. 합격하면 수강료를 돌려주는 환급반과 가맹점 계약 해지 통계는 세지 않습니다.</p>
${rows.some((r) => r.missed > 0) ? "<p>답을 받지 못한 질문은 뺐습니다. AI마다 답한 질문이 조금씩 달라 숫자를 그대로 견주기 어렵습니다.</p>\n" : ""}${twice ? "<p>두 업종에 든 질문은 업종별 숫자에는 각각, 전체 숫자에는 한 번만 넣었습니다.</p>\n" : ""}<p>한 주의 답이라 다음 주에는 달라질 수 있습니다. 어느 AI가 더 좋은지를 뜻하지 않으며, 추천받은 업체가 환불을 잘해 주는지도 알 수 없습니다.</p>
<p><b>추천을 받았다면 결제하기 전에 환불부터 확인하세요.</b> ${Object.values(KINDS).map((k) => `<a href="../${k.slug}/">${k.name} 환불 계산</a>`).join(", ")}</p></section>
</main>
<script type="module" src="../src/page.mjs"></script></body></html>
`;
}

/** "46만원부터"처럼 최저가로 적은 값은 부터를 붙인다 */
const price = (p) => `${p.months}개월 ${won(p.paid)}${p.from ? "부터" : ""}`;
/** AI가 적은 회원권 고르기. 고르면 아래 계산이 그 값으로 바뀐다. */
function chooser(passes) {
  if (!passes.length) return "";
  return `<div class="passes" role="group" aria-label="AI가 적은 회원권">${passes.map((p, i) => `<button type="button" class="pick" aria-pressed="${i === 0}" data-paid="${p.paid}" data-months="${p.months}" data-monthly="${p.monthly ?? ""}" data-quote="${i}"><b>${price(p)}</b><span>${esc(p.model)}</span></button>`).join("")}<button type="button" class="pick own" aria-pressed="false" id="own"><b>내 회원권</b><span>직접 적기</span></button></div>`;
}
/** 고른 회원권이 나온 AI의 문장과, 그 답이 환불을 말했는지 */
const quoted = (passes) => passes.map((p, i) => `<figure class="quote" data-quote="${i}"${i ? " hidden" : ""}><blockquote>${esc(p.sentence)}</blockquote><figcaption>${esc(p.model)}, 질문 <a href="../q/${esc(p.slug)}/">“${esc(p.question)}”</a> ${original(p.url)}<br><b>${p.refund ? "이 답은 환불이나 해지도 말했습니다." : "이 답은 환불을 말하지 않았습니다."}</b> ${p.from ? "AI가 적은 최저가를 낸 돈으로 놓고 계산했습니다. " : ""}값은 AI가 적은 것이라 실제와 다를 수 있습니다.</figcaption></figure>`).join("");

/** 이 화면을 여는 순간 */
const MOMENT = { gym: "1년 치를 결제하기 직전이라면,", yoga: "체험 수업 뒤에 몇 달 치를 권유받았다면,", pt: "상담받고 20회를 한꺼번에 결제하기 전이라면,", academy: "방학에 석 달 치를 등록하기 전이라면," };
export function page(kind, data, { site = "" } = {}) {
  const k = KINDS[kind], input = start(kind, data), q = quote(kind, input), session = k.unit === "session", passes = k.monthly ? passesOf(kind, data) : [];
  const title = `${k.name} 그만두면 얼마 돌려받나`, rows = (data.questions ?? []).filter((x) => x.kinds.includes(kind)), fact = finding(data);
  const field = (id, label, value, unit, attrs) => `<label for="${id}">${label}<span><input id="${id}" value="${value}" ${attrs}>${unit}</span></label>`;
  const num = 'inputmode="numeric" autocomplete="off"', comma = (n) => n.toLocaleString("ko-KR");
  return `${head({ title, path: k.slug, image: kind, site, share: "그만두는 날을 끌면 돌려받을 돈이 바뀝니다.",
    text: `${k.name}에 낸 돈과 기간을 넣으면 그만두는 날마다 돌려받을 금액을 보여 줍니다. ${won(input.paid)}을 낸 예에서는 ${won(q.refund)}입니다.`,
    info: { "@type": "WebApplication", name: "그만두는 날", description: `${title}. 그만두는 날을 끌면 돌려받을 돈이 바뀝니다.`, applicationCategory: "FinanceApplication", operatingSystem: "Web", isAccessibleForFree: true } })}
<body data-kind="${kind}" data-up="../">
${top(kind, data)}
<main>
${fact ? `<p class="fact"><a href="../ai/">${noted(fact)}</a></p>
` : ""}<section class="track">
<div id="mine" hidden></div>
<h1 id="title">${title}</h1>
<p class="lead">${MOMENT[kind]} ${passes.length ? "AI가 추천한 회원권에서 그만두는 날을" : session ? "그만둘 때까지 쓸 횟수를" : "그만두는 날을"} 끌어 보세요.</p>
${chooser(passes)}
<div class="desk">
<form id="form">
${field("paid", "낸 돈", comma(input.paid), "원", num)}
${session ? field("sessions", "전체 횟수", input.sessions, "회", num) : `${field("months", "기간", input.months, "개월", num)}${field("start", "시작한 날", input.start, "", 'type="date"')}`}
${k.monthly ? field("monthly", "한 달권 값 (선택)", input.monthly ? comma(input.monthly) : "", "원", `${num} placeholder="견줄 때만"`) : ""}
</form>
<p id="error" role="alert"></p>
<div class="answer">
<div id="result" aria-live="polite"><p id="position">${position(kind, input)}</p><p id="refund">${won(q.refund)}</p></div>
<div class="plot"><div id="chart">${ticket(kind, input)}</div>
<input id="quit" type="range" min="0" max="${q.total}" value="${q.days}" aria-label="${session ? "쓴 횟수" : "그만두는 날"}"></div>
<p class="ends"><span>시작 전</span><span>좌우로 끌어 보세요${k.rule === "academy" ? "" : ". 빗금은 위약금"}</span><span>${session ? "모두 씀" : "끝나는 날"}</span></p>
<div id="versus" aria-live="polite">${versus(kind, input, input.monthly)}</div>
<p id="hint">${hint(kind, input)}</p>
<p id="today" hidden><span></span> <button type="button">오늘로 옮기기</button></p>
<div class="acts"><button type="button" id="share">이 결과 보내기</button>${session ? "" : '<button type="button" id="calendar">정할 날 달력에 넣기</button>'}</div>
${session ? "" : '<p class="keep">내 회원권을 적어 두면 다음에 열 때 오늘 금액과 그새 줄어든 돈부터 보여 줍니다.</p>'}
</div></div>
${passes.length ? `<div id="quotes">${quoted(passes)}</div>` : ""}
</section>
<section class="sum"><div class="bill"><h2>이렇게 계산했습니다</h2><dl id="lines">${lines(kind, input).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}<div class="total"><dt>돌려받을 돈</dt><dd>${won(q.refund)}</dd></div></dl></div>
<div class="memo"><h2>결제하기 전에 물어볼 말</h2><ol id="questions">${questions(kind).map((x) => `<li>${x}</li>`).join("")}</ol><button type="button" id="copy-q">질문 복사</button></div>
<div class="sms"><h2>그만둘 때 보낼 문구</h2><p id="notice">${esc(notice(kind, input))}</p><button type="button" id="copy-n">문구 복사</button></div></section>
<section class="said" id="said">${said(kind, data)}</section>
${rows.length ? `<section class="list"><h2>${esc(k.name)} 질문별로 AI가 한 말</h2><ul>${rows.slice(0, 12).map((x) => item(x, "../")).join("")}</ul>${rows.length > 12 ? `<p><a href="../questions/">질문 ${data.questions.length}개 모두 보기</a></p>` : ""}</section>` : ""}
<section class="basis"><h2>계산 기준과 한계</h2>
<p>법률 자문이 아닌 예상 금액입니다. 다툼이 있으면 1372 소비자상담센터에 문의하세요. 적은 내용은 이 기기에만 저장됩니다.</p>
<details><summary>근거 법령과 계산이 다른 경우 보기</summary>
<p><b>요가·필라테스 이용권</b>은 본인 사정으로 기간제 이용권을 해지할 때만 이 계산기를 쓰세요. 횟수제 수강권이나 업체 사정으로 인한 해지는 계산에 포함하지 않습니다.</p>
<p><b>헬스장, 요가, 필라테스, PT:</b> 낸 돈에서 이용한 몫과 위약금을 뺍니다. 위약금은 총계약대금의 10%가 상한이라, 계약서에 더 낮게 적혀 있으면 돌려받을 돈이 늘어납니다. 근거는 <a href="https://www.law.go.kr/LSW/admRulBylInfoPLinkR.do?bylSeq=2023537&amp;admRulSeq=2100000183832&amp;viewerPopYn=Y">계속거래 위약금 산정기준</a>(공정위 고시 제2019-9호, 2019년 11월 19일 시행)과 <a href="https://www.ftc.go.kr/www/selectBbsNttView.do?key=21&amp;bordCd=6&amp;searchCtgry=4&amp;nttSn=48406">소비자분쟁해결기준</a>(제2026-25호, 2026년 12월 31일 시행)입니다.</p>
<p><b>학원:</b> 그만둔 달은 수업이 1/3 지나기 전이면 2/3, 절반이 지나기 전이면 절반을 돌려받고, 남은 달은 전액 돌려받습니다. 교습시간 대신 날짜로 셈한 추정액이라 실제 교습시간에 따라 달라지고, 딱 1/3이나 절반인 날은 적은 쪽으로 봅니다. 근거는 <a href="https://www.law.go.kr/LSW/lsBylInfoPLinkR.do?bylSeq=18481167&amp;lsiSeq=290261&amp;viewerPopYn=Y">학원법 시행령 별표 4</a>(대통령령 제36703호, 2026년 10월 1일 시행)입니다.</p>
${k.monthly ? "<p><b>한 달권과 견주기:</b> 장기권을 그만둘 때 못 돌려받는 돈과, 그날까지 한 달권을 이어 산 값을 견줍니다. 위 기준대로 실제 낸 돈을 나눠 정산할 때의 금액입니다. 업체가 할인 전 한 달 값으로 공제하겠다고 하면 달라지니 결제하기 전에 물어보세요.</p>\n" : ""}<p><b>그만두는 날</b>은 그만두겠다는 말이 업체에 도착한 날입니다. 그날까지는 나가지 않은 날도 이용한 것으로 셉니다.</p>
<p><b>이 계산과 다른 경우:</b> 업체 잘못이나 휴업, 다쳐서 쉰 기간, 일부만 낸 계약, 사은품이나 보증금이 있는 계약, 여러 상품을 묶은 계약, 독서실, 원격 강의, 운전학원.</p>
<p>"이 결과 보내기"로 만든 링크에는 낸 돈과 날짜가 들어 있습니다. 달력에 넣은 일정에도 같은 링크가 들어갑니다.</p></details></section>
</main>
<script type="module" src="../src/page.mjs"></script><script type="module" src="../src/ui.mjs"></script></body></html>
`;
}

const counts = (q) => { const ok = q.answers.filter((a) => a.ok); return { ok: ok.length, refund: ok.filter((a) => a.refund).length, price: ok.filter((a) => a.price).length }; };
const item = (q, up) => { const c = counts(q); return `<li><a href="${up}q/${esc(q.slug)}/">${esc(q.text)}</a> <span>${c.ok ? `<span class="six" aria-hidden="true">${tally({ answers: c.ok, hits: c.refund })}</span>답 ${c.ok}개 중 환불 ${c.refund}개` : "받은 답 없음"} ${original(q.url)}</span></li>`; };

/** 질문 하나의 화면. AI마다 값과 환불을 말했는지, 적은 회원권을 중간에 그만두면 얼마인지 */
export function questionPage(q, data, { site = "" } = {}) {
  const c = counts(q), kind = q.kinds[0], k = KINDS[kind], at = data.questions.indexOf(q), path = `q/${q.slug}`, s = addDays(data.week, 8);
  const sum = c.ok ? `AI ${c.ok}곳의 답 가운데 값을 적은 답은 ${c.price}개, 환불을 말한 답은 ${c.refund}개입니다.` : "이번 주에는 받은 답이 없습니다.";
  const half = (p) => {
    const input = { paid: p.paid, months: p.months, start: s, quit: addDays(s, Math.floor(daysBetween(s, addMonths(s, p.months)) / 2) - 1) };
    return `<div class="half"><p><b>${price(p)}</b>${p.from ? " (최저가로 계산)" : ""}, 절반 다니고 그만두면 <strong>${won(quote(kind, input).refund)}</strong>을 돌려받습니다.</p><div class="plot small">${ticket(kind, input)}</div><p><a href="../../${k.slug}/#${esc(toLink(kind, { ...input, monthly: p.monthly }))}">날짜를 바꿔 계산하기</a></p></div>`;
  };
  const row = (a) => `<article><h2>${esc(a.name)}</h2>${a.ok ? `<p class="from">${original(q.url)}에서 이 답 전체 보기</p>` : ""}
<p class="marks">${a.ok ? `<span class="${a.price ? "yes" : "no"}">값 ${a.price ? "적음" : "없음"}</span><span class="${a.refund ? "yes" : "no"}">환불·해지 ${a.refund ? "말함" : "말 안 함"}</span>` : '<span class="no">받은 답 없음</span>'}</p>
${a.refund ? `<blockquote>${esc(a.refund)}</blockquote>` : ""}${(a.passes ?? []).map((p) => `<blockquote>${esc(p.sentence)}</blockquote>${half(p)}`).join("")}</article>`;
  const near = [data.questions[at - 1], data.questions[at + 1]];
  return `${head({ title: q.text, path, image: kind, site, up: "../../", share: sum, text: `“${q.text}” ${sum} ${k.name}을 중간에 그만둘 때 돌려받을 돈도 계산합니다.`.replace(`${k.name}을`, eul(k.name)),
    info: { "@type": "WebPage", name: q.text, description: sum } })}
<body>
${top("questions", data, "../../")}
<main>
<section class="track"><h1>${esc(q.text)}</h1><p class="lead">${sum}</p></section>
<section class="said answers">${q.answers.map(row).join("\n")}
<p>여기에는 환불과 회원권 값을 적은 문장만 옮겼습니다.</p>${source(data)}</section>
<section class="basis"><h2>결제하기 전에</h2><p>AI가 적은 값은 실제와 다를 수 있습니다. 업체에 지금 값과 환불 조건을 물어보세요.</p>
<p>${q.kinds.map((x) => `<a href="../../${KINDS[x].slug}/">${KINDS[x].name} 환불 계산</a>`).join(", ")}</p>
<p class="near">${near[0] ? `<a rel="prev" href="../${esc(near[0].slug)}/">앞 질문: ${esc(near[0].text)}</a>` : ""}${near[1] ? `<a rel="next" href="../${esc(near[1].slug)}/">다음 질문: ${esc(near[1].text)}</a>` : ""}</p></section>
</main>
<script type="module" src="../../src/page.mjs"></script></body></html>
`;
}

export function questionsPage(data, { site = "" } = {}) {
  const all = data.questions, title = "AI에게 물은 질문과 환불을 말한 답", text = `헬스장, 요가·필라테스, PT, 학원 질문 ${all.length}개마다 AI가 값과 환불을 말했는지 보여 줍니다.`;
  return `${head({ title, path: "questions", image: "ai", site, share: text, text, info: { "@type": "CollectionPage", name: title, description: text } })}
<body>
${top("questions", data)}
<main>
<section class="track"><h1>${title}</h1><p class="lead">${text}</p>
<label class="find" for="find">질문 찾기<input id="find" type="search" autocomplete="off" placeholder="예: 24시간, 토익"></label><p id="found" role="status"></p></section>
<section class="list" id="all">${Object.entries(KINDS).map(([id, k]) => { const own = all.filter((q) => q.kinds[0] === id); return own.length ? `<div><h2>${k.name}</h2><ul>${own.map((q) => item(q, "../")).join("")}</ul></div>` : ""; }).join("")}${source(data)}</section>
</main>
<script type="module" src="../src/page.mjs"></script></body></html>
`;
}

export function build({ out, data, release = false, site = "" }) {
  if (release && data.sample) throw new Error("예시 자료로는 공개용을 만들 수 없습니다. genrank.json이 필요합니다");
  if (release && !Object.keys(KINDS).some((k) => data.kinds[k]?.answers > 0)) throw new Error("쓸 수 있는 답이 없는 자료로는 공개용을 만들 수 없습니다");
  if (release && (!data.ai?.models?.length || Object.keys(KINDS).some((k) => data.kinds[k]?.answers > 0 && !data.kinds[k].models?.length))) throw new Error("AI별 숫자가 없는 앞 자료입니다. node fetch.mjs로 다시 받아 주세요");
  if (release && !data.questions?.length) throw new Error("질문별 답이 없는 앞 자료입니다. node fetch.mjs로 다시 받아 주세요");
  for (const q of data.questions ?? []) if (!/^[a-z0-9-]+$/i.test(q.slug)) throw new Error(`화면 주소로 쓸 수 없는 질문 이름입니다: ${q.slug}`);
  if (!isDay(data.week)) throw new Error("측정 주의 날짜가 없거나 틀린 자료입니다");
  if (release && !/^https:\/\/[^/\s]+(\/[^\s]*[^/\s])?$/.test(site)) throw new Error("SITE_URL에 공개할 주소를 적어 주세요 (끝의 / 없이)");
  mkdirSync(`${out}/src`, { recursive: true });
  cpSync(`${here}src/og`, `${out}/og`, { recursive: true });
  cpSync(`${here}src/og/gym.png`, `${out}/og.png`); // 앞서 공유된 링크의 그림
  for (const f of ["refund.mjs", "view.mjs", "ui.mjs", "fresh.mjs", "page.mjs", "style.css"]) cpSync(`${here}src/${f}`, `${out}/src/${f}`);
  for (const [id, k] of Object.entries(KINDS)) {
    mkdirSync(`${out}/${k.slug}`, { recursive: true });
    writeFileSync(`${out}/${k.slug}/index.html`, page(id, data, { site }));
  }
  const write = (path, html) => { mkdirSync(`${out}/${path}`, { recursive: true }); writeFileSync(`${out}/${path}/index.html`, html); };
  write("ai", aiPage(data, { site }));
  rmSync(`${out}/q`, { recursive: true, force: true }); // 사라진 질문의 화면을 남기지 않는다
  const asked = data.questions ?? [];
  if (asked.length) write("questions", questionsPage(data, { site }));
  for (const q of asked) write(`q/${q.slug}`, questionPage(q, data, { site }));
  writeFileSync(`${out}/index.html`, page("gym", data, { site }).replaceAll('"../', '"./'));
  writeFileSync(`${out}/404.html`, missing(site));
  writeFileSync(`${out}/status.json`, JSON.stringify({ week: data.week }));
  if (site) writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...Object.values(KINDS).map((k) => k.slug), "ai", ...(asked.length ? ["questions"] : []), ...asked.map((q) => `q/${q.slug}`)].map((slug) => `<url><loc>${esc(site)}/${slug}/</loc><lastmod>${esc(data.week)}</lastmod></url>`).join("\n")}
</urlset>
`);
  rmSync(`${out}/preview.html`, { force: true }); // 앞 버전이 만들던 예시
}

/** 없어진 질문의 주소로 왔을 때 */
const missing = (site) => `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>없는 화면 · 그만두는 날</title><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><link rel="stylesheet" href="${esc(site)}/src/style.css"></head>
<body><main><section class="track"><h1>이 화면은 없습니다</h1><p class="lead">GenRank에서 더 묻지 않는 질문이거나 주소가 틀렸습니다.</p><p><a href="${esc(site)}/questions/">지금 있는 질문 보기</a> · <a href="${esc(site)}/gym/">환불 계산하기</a></p></section></main></body></html>
`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = existsSync(`${here}genrank.json`) ? "genrank.json" : "sample.json";
  try {
    build({ out: `${here}dist`, data: JSON.parse(read(file)), release: process.argv.includes("--release"), site: process.env.SITE_URL ?? "" });
    console.log(`dist 생성 (${file})`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
