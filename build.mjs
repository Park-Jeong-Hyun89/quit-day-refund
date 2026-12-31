// 정적 페이지를 만든다. node build.mjs [--release]
// genrank.json이 있으면 실제 자료, 없으면 sample.json을 쓴다. --release는 예시 자료를 거부한다.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { KINDS, addDays, isDay } from "./src/refund.mjs";
import { chart, esc, eul, hint, lines, notice, position, questions, won, day } from "./src/view.mjs";
import { quote } from "./src/refund.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const read = (p) => readFileSync(here + p, "utf8");

export function start(kind) {
  const k = KINDS[kind], s = "2027-01-04";
  return k.unit === "session" ? { paid: k.paid, sessions: k.sessions, usedSessions: 5 } : { paid: k.paid, months: k.months, start: s, quit: addDays(s, kind === "academy" ? 37 : 89) };
}

/** 짧은 토막은 뒤로 미루고, 같은 AI의 문장이 이어지지 않게 셋을 고른다. */
function pick(examples) {
  const seen = new Set(), first = [], rest = [];
  for (const e of examples) (e.sentence.length >= 20 && !seen.has(e.model) ? (seen.add(e.model), first) : rest).push(e);
  return [...first, ...rest].slice(0, 3);
}

const tally = (c) => Array.from({ length: c.answers }, (_, i) => (i < c.hits ? '<i class="hit"></i>' : "<i></i>")).join("");
const source = (data) => `<p class="src">출처 <a href="https://www.genrank.com/ko-kr">GenRank.com</a>, ${day(data.week)} 주 측정${data.sample ? ". <b>지금 숫자와 문장은 화면 확인용 예시입니다.</b>" : ""}</p>`;

function said(kind, data, inline) {
  const c = data.kinds[kind];
  const src = source(data);
  if (!c) return `<h2>이 업종은 아직 모은 AI 답이 없습니다</h2>${src}`;
  return `<h2>${esc(eul(KINDS[kind].name))} 추천한 AI 답 ${c.answers}개 가운데 환불을 말한 답은 ${c.hits}개</h2>
<div class="tally${c.answers > 100 ? " many" : ""}" aria-hidden="true">${tally(c)}</div>
${pick(c.examples).map((e) => `<blockquote>${esc(e.sentence)}<footer>${esc(e.model)}, 질문 “${esc(e.question)}” ${e.url ? `<a href="${esc(e.url)}">원본 보기</a>` : ""}</footer></blockquote>`).join("")}${inline ? "" : `<p><a href="../ai/">어느 AI가 환불을 말했는지 비교하기</a></p>`}${src}`;
}

const nav = (now, inline) => Object.entries(KINDS).map(([id, x]) => `<a href="${inline ? `#${x.slug}` : `../${x.slug}/`}" data-kind="${id}"${id === now ? ' aria-current="page"' : ""}>${x.name}</a>`).join("")
  + (inline ? "" : `<a href="../ai/"${now === "ai" ? ' aria-current="page"' : ""}>AI 비교</a>`);

function head({ title, text, share, path, info, site, inline }) {
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>${inline ? "그만두는 날" : `${title} · 그만두는 날`}</title>
${inline ? `<meta name="claude:search" content="헬스장, 요가·필라테스, PT, 학원을 중간에 그만둘 때 돌려받을 금액을 날짜별로 계산하는 화면 초안. 그만두는 날을 끌면 금액이 바뀌고, 결제 전에 물어볼 말과 해지 문구를 복사할 수 있다. 환불 계산기, 위약금 계산기.">` : ""}
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${esc(text)}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${esc(share)}"><meta property="og:type" content="website">${site ? `<link rel="canonical" href="${esc(site)}/${path}/"><meta property="og:image" content="${esc(site)}/og.png"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...info, url: `${site}/${path}/`, inLanguage: "ko" }).replace(/</g, "\\u003c")}</script>` : ""}
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Noto+Sans+KR:wght@400;700&display=swap">
${inline ? `<style>${read("src/style.css")}</style>` : `<link rel="stylesheet" href="../src/style.css">`}</head>`;
}

/** 환불을 말한 비율이 높은 순서. 업종별 숫자를 붙인다. */
const byModel = (data) => (data.ai?.models ?? []).map((m) => ({ ...m, missed: data.ai.questions - m.answers,
  kinds: Object.entries(KINDS).flatMap(([id, k]) => (data.kinds[id]?.models ?? []).filter((x) => x.id === m.id && x.answers).map((x) => `${k.name} ${x.hits}/${x.answers}`)) }))
  .sort((a, b) => !a.answers - !b.answers || (a.answers && b.hits / b.answers - a.hits / a.answers) || a.name.localeCompare(b.name, "ko"));

export function aiPage(data, { site = "" } = {}) {
  const rows = byModel(data), sum = (key) => rows.reduce((n, r) => n + r[key], 0);
  const title = "AI는 업체를 추천할 때 환불도 말해 줄까";
  const twice = Object.keys(KINDS).reduce((n, k) => n + (data.kinds[k]?.answers ?? 0), 0) > sum("answers");
  const result = `답 ${sum("answers")}개 가운데 환불, 해지, 위약금을 말한 답은 ${sum("hits")}개`;
  return `${head({ title, path: "ai", site, share: `${result}입니다.`, text: `헬스장, 요가·필라테스, PT, 학원을 추천해 달라고 AI ${rows.length}곳에 물었습니다. ${result}입니다.`,
    info: { "@type": "WebPage", name: title, description: `${result}입니다.` } })}
<body>
<header><b>그만두는 날</b><nav>${nav("ai")}</nav></header>
<main>
<section class="track"><h1>${title}</h1>
<p class="lead">헬스장, 요가·필라테스, PT, 학원을 추천해 달라는 질문 ${data.ai?.questions ?? 0}개를 AI ${rows.length}곳에 똑같이 물었습니다. ${result}입니다.</p></section>
<section class="said ai">${rows.map((r) => `<article><h2>${esc(r.name)}</h2>
<p class="count">${r.answers ? `답 ${r.answers}개 가운데 ${r.hits}개${r.missed > 0 ? ` (답하지 않은 질문 ${r.missed}개)` : ""}` : "받은 답 없음"}</p>
<div class="tally many" aria-hidden="true">${tally(r)}</div>
<p>${esc(r.kinds.join(", "))}</p></article>`).join("\n")}
${source(data)}</section>
<section class="basis"><h2>이렇게 셌습니다</h2>
<p>답에 환불, 해지, 위약금 이야기가 한 번이라도 나오면 셉니다. "환불 규정을 확인하세요" 한 줄도 들어갑니다. 합격하면 수강료를 돌려주는 환급반과 가맹점 계약 해지 통계는 세지 않습니다.</p>
${rows.some((r) => r.missed > 0) ? "<p>답을 받지 못한 질문은 뺐습니다. AI마다 답한 질문이 조금씩 달라 숫자를 그대로 견주기 어렵습니다.</p>\n" : ""}${twice ? "<p>두 업종에 든 질문은 업종별 숫자에는 각각, 전체 숫자에는 한 번만 넣었습니다.</p>\n" : ""}<p>한 주의 답이라 다음 주에는 달라질 수 있습니다. 어느 AI가 더 좋은지를 뜻하지 않으며, 추천받은 업체가 환불을 잘해 주는지도 알 수 없습니다.</p>
<p><b>추천을 받았다면 결제하기 전에 환불부터 확인하세요.</b> ${Object.values(KINDS).map((k) => `<a href="../${k.slug}/">${k.name} 환불 계산</a>`).join(", ")}</p></section>
</main></body></html>
`;
}

export function page(kind, data, { inline = false, site = "" } = {}) {
  const k = KINDS[kind], input = start(kind), q = quote(kind, input), session = k.unit === "session";
  const title = `${k.name} 그만두면 얼마 돌려받나`;
  const field = (id, label, value, unit, attrs) => `<label for="${id}">${label}<span><input id="${id}" value="${value}" ${attrs}>${unit}</span></label>`;
  const num = 'inputmode="numeric" autocomplete="off"';
  const script = inline
    ? `<script type="module">${["refund.mjs", "view.mjs", "ui.mjs"].map((f) => read(`src/${f}`).replace(/^import .*$/gm, "").replace(/^export /gm, "")).join("\n")}</script>`
    : `<script type="module" src="../src/ui.mjs"></script>`;
  return `${head({ title, path: k.slug, site, inline, share: "그만두는 날을 끌면 돌려받을 돈이 바뀝니다.",
    text: `${k.name}에 낸 돈과 기간을 넣으면 그만두는 날마다 돌려받을 금액을 보여 줍니다. ${won(input.paid)}을 낸 예에서는 ${won(q.refund)}입니다.`,
    info: { "@type": "WebApplication", name: "그만두는 날", description: `${title}. 그만두는 날을 끌면 돌려받을 돈이 바뀝니다.`, applicationCategory: "FinanceApplication", operatingSystem: "Web", isAccessibleForFree: true } })}
<body data-kind="${kind}">
<header><b>그만두는 날</b><nav>${nav(kind, inline)}</nav></header>
<main>
<section class="track">
<h1 id="title">${title}</h1>
<form id="form">
${field("paid", "낸 돈", input.paid.toLocaleString("ko-KR"), "원", num)}
<div class="only-day">${field("months", "기간", input.months ?? 12, "개월", num)}${field("start", "시작한 날", input.start ?? "2027-01-04", "", 'type="date"')}</div>
<div class="only-session">${field("sessions", "전체 횟수", input.sessions ?? 20, "회", num)}</div>
</form>
<p id="error" role="alert"></p>
<div id="result" aria-live="polite"><p id="position">${position(kind, input)}</p><p id="refund">${won(q.refund)}</p></div>
<div class="plot"><div id="chart">${chart(kind, input)}</div>
<input id="quit" type="range" min="0" max="${q.total}" value="${q.days}" aria-label="${session ? "쓴 횟수" : "그만두는 날"}"></div>
<p class="ends"><span id="from">시작 전</span><span>좌우로 끌어 보세요</span><span id="to">${session ? "모두 씀" : "끝나는 날"}</span></p>
<p id="hint">${hint(kind, input)}</p>${inline ? "" : `
<button type="button" id="share">이 결과 보내기</button>`}
</section>
<section class="sum"><div><h2>이렇게 계산했습니다</h2><dl id="lines">${lines(kind, input).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}<div class="total"><dt>돌려받을 돈</dt><dd>${won(q.refund)}</dd></div></dl></div>
<div><h2>결제하기 전에 물어볼 말</h2><ol id="questions">${questions(kind).map((x) => `<li>${x}</li>`).join("")}</ol><button type="button" id="copy-q">질문 복사</button></div>
<div><h2>그만둘 때 보낼 문구</h2><p id="notice">${esc(notice(kind, input))}</p><button type="button" id="copy-n">문구 복사</button></div></section>
<section class="said" id="said">${said(kind, data, inline)}</section>
<section class="basis"><h2>계산 기준과 한계</h2>
<p><b>요가·필라테스 이용권</b>은 본인 사정으로 기간제 이용권을 해지할 때만 이 계산기를 쓰세요. 횟수제 수강권이나 업체 사정으로 인한 해지는 계산에 포함하지 않습니다.</p>
<p><b>헬스장, 요가, 필라테스, PT:</b> 낸 돈에서 이용한 몫과 위약금을 뺍니다. 위약금은 총계약대금의 10%가 상한이라, 계약서에 더 낮게 적혀 있으면 돌려받을 돈이 늘어납니다. 근거는 <a href="https://www.law.go.kr/LSW/admRulBylInfoPLinkR.do?bylSeq=2023537&amp;admRulSeq=2100000183832&amp;viewerPopYn=Y">계속거래 위약금 산정기준</a>(공정위 고시 제2019-9호, 2019년 11월 19일 시행)과 <a href="https://www.ftc.go.kr/www/selectBbsNttView.do?key=21&amp;bordCd=6&amp;searchCtgry=4&amp;nttSn=48406">소비자분쟁해결기준</a>(제2026-25호, 2026년 12월 31일 시행)입니다.</p>
<p><b>학원:</b> 그만둔 달은 수업이 1/3 지나기 전이면 2/3, 절반이 지나기 전이면 절반을 돌려받고, 남은 달은 전액 돌려받습니다. 교습시간 대신 날짜로 셈한 추정액이라 실제 교습시간에 따라 달라지고, 딱 1/3이나 절반인 날은 적은 쪽으로 봅니다. 근거는 <a href="https://www.law.go.kr/LSW/lsBylInfoPLinkR.do?bylSeq=18481167&amp;lsiSeq=290261&amp;viewerPopYn=Y">학원법 시행령 별표 4</a>(대통령령 제36703호, 2026년 10월 1일 시행)입니다.</p>
<p><b>그만두는 날</b>은 그만두겠다는 말이 업체에 도착한 날입니다. 그날까지는 나가지 않은 날도 이용한 것으로 셉니다.</p>
<p><b>이 계산과 다른 경우:</b> 업체 잘못이나 휴업, 다쳐서 쉰 기간, 일부만 낸 계약, 사은품이나 보증금이 있는 계약, 여러 상품을 묶은 계약, 독서실, 원격 강의, 운전학원.</p>
<p>법률 자문이 아닌 예상 금액입니다. 다툼이 있으면 1372 소비자상담센터에 문의하세요. 적은 내용은 이 기기에만 저장됩니다. "이 결과 보내기"로 만든 링크에는 낸 돈과 날짜가 들어 있습니다.</p></section>
</main>
${inline ? `<template id="all-said">${JSON.stringify(Object.fromEntries(Object.keys(KINDS).map((x) => [x, said(x, data, true)]))).replace(/&/g, "&amp;").replace(/</g, "&lt;")}</template>` : ""}
${script}</body></html>
`;
}

export function build({ out, data, release = false, site = "" }) {
  if (release && data.sample) throw new Error("예시 자료로는 공개용을 만들 수 없습니다. genrank.json이 필요합니다");
  if (release && !Object.keys(KINDS).some((k) => data.kinds[k]?.answers > 0)) throw new Error("쓸 수 있는 답이 없는 자료로는 공개용을 만들 수 없습니다");
  if (release && (!data.ai?.models?.length || Object.keys(KINDS).some((k) => data.kinds[k]?.answers > 0 && !data.kinds[k].models?.length))) throw new Error("AI별 숫자가 없는 앞 자료입니다. node fetch.mjs로 다시 받아 주세요");
  if (!isDay(data.week)) throw new Error("측정 주의 날짜가 없거나 틀린 자료입니다");
  if (release && !/^https:\/\/[^/\s]+(\/[^\s]*[^/\s])?$/.test(site)) throw new Error("SITE_URL에 공개할 주소를 적어 주세요 (끝의 / 없이)");
  mkdirSync(`${out}/src`, { recursive: true });
  cpSync(`${here}src/og.png`, `${out}/og.png`);
  for (const f of ["refund.mjs", "view.mjs", "ui.mjs", "style.css"]) cpSync(`${here}src/${f}`, `${out}/src/${f}`);
  for (const [id, k] of Object.entries(KINDS)) {
    mkdirSync(`${out}/${k.slug}`, { recursive: true });
    writeFileSync(`${out}/${k.slug}/index.html`, page(id, data, { site }));
  }
  mkdirSync(`${out}/ai`, { recursive: true });
  writeFileSync(`${out}/ai/index.html`, aiPage(data, { site }));
  writeFileSync(`${out}/index.html`, page("gym", data, { site }).replaceAll('"../', '"./'));
  if (site) writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...Object.values(KINDS).map((k) => k.slug), "ai"].map((slug) => `<url><loc>${esc(site)}/${slug}/</loc><lastmod>${esc(data.week)}</lastmod></url>`).join("\n")}
</urlset>
`);
  if (release) rmSync(`${out}/preview.html`, { force: true }); // 앞에 만든 예시가 섞여 공개되지 않게
  else writeFileSync(`${out}/preview.html`, page("gym", data, { inline: true }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = existsSync(`${here}genrank.json`) ? "genrank.json" : "sample.json";
  try {
    build({ out: `${here}dist`, data: JSON.parse(read(file)), release: process.argv.includes("--release"), site: process.env.SITE_URL ?? "" });
    console.log(`dist 생성 (${file})`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
