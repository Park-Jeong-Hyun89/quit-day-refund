// README의 휴대폰 화면을 다시 찍는다. node build.mjs 뒤에 playwright가 있는 곳에서 돌린다.
//   node tools/shots.js
const { chromium } = require("playwright");
const { existsSync } = require("node:fs");
const { join } = require("node:path");
const dist = join(__dirname, "../dist"), docs = join(__dirname, "../docs");
(async () => {
  const browser = await chromium.launch();
  const open = async (at, width, height, scale) => {
    const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, locale: "ko-KR", colorScheme: "light" }), p = await c.newPage();
    await p.route("http://app.test/**", (r) => { let u = new URL(r.request().url()).pathname; if (u.endsWith("/")) u += "index.html"; return existsSync(dist + u) ? r.fulfill({ path: dist + u }) : r.fulfill({ status: 404, body: "" }); });
    await p.clock.install({ time: new Date(at) });
    return { p, go: async (path) => { await p.goto(`http://app.test/${path}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300); }, save: (name) => p.screenshot({ path: join(docs, `${name}.png`) }) };
  };
  const a = await open("2027-01-04T12:00:00+09:00", 390, 844, 2);
  await a.go("gym/"); await a.save("phone-gym");
  await a.p.evaluate(() => scrollTo(0, document.querySelector(".sum").offsetTop)); await a.save("phone-bill");
  await a.go("ai/"); await a.save("phone-ai");
  await a.go("gym/"); await a.p.click("#own"); await a.p.fill("#paid", "600000"); await a.go("gym/"); // 1월 4일에 적어 두고
  await a.p.clock.setFixedTime(new Date("2027-01-06T12:00:00+09:00")); await a.go("gym/"); await a.save("phone-return"); // 이틀 뒤에 다시 연다
  const d = await open("2027-01-04T12:00:00+09:00", 1280, 860, 1);
  await d.go("gym/"); await d.save("desktop");
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
