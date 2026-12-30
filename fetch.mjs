// GenRank 자료를 받아 genrank.json을 만든다. 실패하면 앞 파일을 그대로 둔다.
//   node fetch.mjs --find 헬스장     분류 이름 찾기
//   node fetch.mjs                  categories.json에 적은 분류 받기
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { findCategories, gather } from "./src/genrank.mjs";
import { isDay } from "./src/refund.mjs";

const at = (f) => fileURLToPath(new URL(f, import.meta.url));
/** 공개된 화면이 보여 주는 주. 404는 FIRST_DEPLOY가 true일 때만 아직 공개 전으로 본다 */
async function published(site) {
  if (!site) return "";
  const res = await fetch(`${site}/sitemap.xml`);
  if (res.status === 404 && process.env.FIRST_DEPLOY === "true") return "";
  const week = res.ok ? [...(await res.text()).matchAll(/<lastmod>([^<]+)</g)].map((m) => m[1]).sort().at(-1) : "";
  if (!isDay(week)) throw new Error(`공개된 화면의 주를 확인하지 못했습니다 (${res.status})`);
  return week;
}
/** 받아 둔 자료의 주. 파일이 없으면 빈 글자, 주를 알 수 없으면 사람이 확인하도록 멈춘다 */
function savedWeek() {
  if (!existsSync(at("genrank.json"))) return "";
  let week;
  try { week = JSON.parse(readFileSync(at("genrank.json"), "utf8"))?.week; } catch { /* 아래에서 멈춘다 */ }
  if (typeof week !== "string" || !isDay(week)) throw new Error("앞에 받아 둔 genrank.json의 주를 읽을 수 없어 바꾸지 않았습니다");
  return week;
}
const key = process.env.GENRANK_API_KEY;
try {
  const i = process.argv.indexOf("--find");
  if (i > 0) console.table(await findCategories({ key, q: process.argv[i + 1] ?? "" }));
  else {
    const data = await gather({ key, plan: JSON.parse(readFileSync(at("categories.json"), "utf8")) });
    // 서버가 지난 주를 돌려줘도 새 자료를 옛 자료로 바꾸지 않는다.
    const before = [savedWeek(), await published(process.env.SITE_URL)].sort().at(-1);
    if (data.week < before) throw new Error(`받은 주(${data.week})가 앞 자료(${before})보다 일러 바꾸지 않았습니다`);
    writeFileSync(at("genrank.json.tmp"), JSON.stringify(data, null, 1));
    renameSync(at("genrank.json.tmp"), at("genrank.json"));
    console.log(data.week, Object.entries(data.kinds).map(([k, c]) => `${k} ${c ? `${c.hits}/${c.answers}` : "없음"}`).join(", "));
  }
} catch (e) { console.error(e.message); process.exit(1); }
