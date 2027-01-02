// 공유 그림을 다시 그린다. playwright가 있는 곳에서만 쓰고, 결과 PNG를 저장소에 넣는다: node tools/og.js
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const at = (p) => join(__dirname, "..", p);
(async () => {
  const { ticket } = await import("../src/view.mjs"), { addDays } = await import("../src/refund.mjs");
  const css = readFileSync(at("src/style.css"), "utf8"), s = "2027-01-04", day = (paid, months, n) => ({ paid, months, start: s, quit: addDays(s, n - 1) });
  const all = { gym: ["헬스장 그만두면<br>얼마 돌려받나", day(600000, 12, 120)], yoga: ["요가·필라테스 그만두면<br>얼마 돌려받나", day(900000, 6, 60)], pt: ["PT 그만두면<br>얼마 돌려받나", { paid: 1000000, sessions: 20, usedSessions: 7 }], academy: ["학원 그만두면<br>얼마 돌려받나", day(900000, 3, 38)], ai: ["AI는 추천할 때<br>환불도 말해 줄까", day(475000, 12, 30)] };
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  for (const [name, [title, input]] of Object.entries(all)) {
    await page.setContent(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Black+Han+Sans&family=Noto+Sans+KR:wght@400;700&display=swap"><style>${css}
      body{background:var(--track);color:#fff;width:1200px;height:630px;padding:54px 70px;overflow:hidden}h1{font-size:92px;line-height:1.1}.plot{margin-top:44px}.pass{height:210px}.pass b{font-size:28px;bottom:16px}.dot{top:210px;width:54px;height:54px;margin:-27px;border-width:7px}</style><h1>${title}</h1><div class="plot">${ticket(name === "ai" ? "gym" : name, input)}</div>`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    await page.screenshot({ path: at(`src/og/${name}.png`) });
  }
  await browser.close();
})();
