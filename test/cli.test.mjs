import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = fileURLToPath(new URL("..", import.meta.url));
test("한글과 공백이 든 폴더에서도 명령이 페이지를 만들고, 공개용은 예시 자료를 거부한다", () => {
  const dir = join(mkdtempSync(join(tmpdir(), "quit-")), "새 폴더");
  for (const f of ["src", "build.mjs", "sample.json"]) cpSync(join(app, f), join(dir, f), { recursive: true });
  const run = (...args) => spawnSync(process.execPath, [join(dir, "build.mjs"), ...args], { encoding: "utf8" });
  const refused = run("--release");
  assert.equal(refused.status, 1, refused.stderr);
  assert.match(refused.stderr, /예시 자료/);
  assert.ok(!existsSync(join(dir, "dist")));
  assert.equal(run().status, 0);
  assert.ok(existsSync(join(dir, "dist", "gym", "index.html")));
});
function mocked() {
  const dir = join(mkdtempSync(join(tmpdir(), "quit-")), "새 폴더");
  for (const f of ["src", "fetch.mjs", "categories.json"]) cpSync(join(app, f), join(dir, f), { recursive: true });
  // 네트워크 대신 정한 답을 돌려주고 기다리는 시간을 없앤다
  writeFileSync(join(dir, "mock.mjs"), `globalThis.setTimeout = (f) => setImmediate(f);
globalThis.fetch = async (u) => { const live = process.env.LIVE;
  if (u === "https://x.test/quit/sitemap.xml") return { ok: live !== "404" && live !== "500", status: Number(live) || 200, text: async () => live };
  const b = u.includes("/runs?") ? { runs: process.env.WEEK ? [{ week_start: process.env.WEEK, status: "completed" }] : [] }
  : u.includes("/categories/") ? { questions: [{ slug: "q", text: "학원", status: "active" }] }
  : { results: [{ question: { slug: "q", text: "q" }, week_start: process.env.WEEK, responses: [{ model_id: "a", status: process.env.ANSWER, response_text: "환불됩니다." }] }] };
  return { ok: true, status: 200, json: async () => b }; };`);
  const run = (ANSWER, WEEK = "2026-12-20", more = {}) => spawnSync(process.execPath, ["--import", pathToFileURL(join(dir, "mock.mjs")).href, join(dir, "fetch.mjs")], { encoding: "utf8", env: { ...process.env, GENRANK_API_KEY: "grk_test", ANSWER, WEEK, SITE_URL: "", FIRST_DEPLOY: "", ...more } });
  const saved = join(dir, "genrank.json");
  return { run, saved };
}
test("받은 답이 모두 실패거나 끝난 주가 없으면 앞에 받아 둔 파일을 그대로 둔다", () => {
  const { run, saved } = mocked();
  assert.equal(run("ok").status, 0);
  const before = readFileSync(saved, "utf8");
  assert.equal(JSON.parse(before).kinds.gym.hits, 1);
  const bad = run("failed");
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /받은 답이 없습니다/);
  assert.equal(readFileSync(saved, "utf8"), before);
  const noWeek = run("ok", "");
  assert.equal(noWeek.status, 1);
  assert.match(noWeek.stderr, /집계가 끝난 주/);
  assert.equal(readFileSync(saved, "utf8"), before);
});
test("앞 자료보다 이른 주를 받으면 바꾸지 않고, 같은 주와 다음 주는 바꾼다", () => {
  const { run, saved } = mocked();
  assert.equal(run("ok", "2026-12-20").status, 0);
  const before = readFileSync(saved, "utf8");
  const old = run("ok", "2026-12-13");
  assert.equal(old.status, 1);
  assert.match(old.stderr, /2026-12-13.*2026-12-20/);
  assert.equal(readFileSync(saved, "utf8"), before);
  for (const week of ["2026-12-20", "2026-12-27"]) {
    assert.equal(run("ok", week).status, 0, week);
    assert.equal(JSON.parse(readFileSync(saved, "utf8")).week, week);
  }
  writeFileSync(saved, "깨진 파일");
  const broken = run("ok", "2026-12-27");
  assert.equal(broken.status, 1);
  assert.equal(readFileSync(saved, "utf8"), "깨진 파일");
});
test("새 환경에서는 공개된 화면의 주와 비교해 이른 주로 되돌리지 않는다", () => {
  const { run, saved } = mocked();
  const at = (WEEK, LIVE) => run("ok", WEEK, { SITE_URL: "https://x.test/quit", LIVE });
  const map = "<url><loc>a</loc><lastmod>2026-12-20</lastmod></url><url><loc>b</loc><lastmod>2026-12-20</lastmod></url>";
  const old = at("2026-12-13", map);
  assert.equal(old.status, 1);
  assert.match(old.stderr, /2026-12-13.*2026-12-20/);
  // 공개된 화면을 확인하지 못하면 멈춘다. 404는 첫 배포라고 알려 줄 때만 받는다
  for (const live of ["404", "500", "<html>다른 화면</html>"]) assert.equal(at("2026-12-27", live).status, 1, live);
  assert.ok(!existsSync(saved));
  assert.equal(at("2026-12-20", map).status, 0);
  assert.equal(run("ok", "2026-12-20", { SITE_URL: "https://x.test/quit", LIVE: "404", FIRST_DEPLOY: "true" }).status, 0);
  assert.equal(run("ok", "2026-12-13", { SITE_URL: "https://x.test/quit", LIVE: map, FIRST_DEPLOY: "true" }).status, 1);
});
test("앞 파일의 주가 없거나 틀리면 덮어쓰지 않고 멈춘다", () => {
  const { run, saved } = mocked();
  for (const text of ["{}", "null", '{"week":null}', '{"week":"지난주"}', '{"week":"2026-13-45"}', '{"week":20261220}']) {
    writeFileSync(saved, text);
    for (const more of [{}, { SITE_URL: "https://x.test/quit", LIVE: "<lastmod>2026-12-27</lastmod>" }]) {
      const r = run("ok", "2026-12-20", more);
      assert.equal(r.status, 1, text);
      assert.match(r.stderr, /genrank\.json/, text);
      assert.equal(readFileSync(saved, "utf8"), text);
    }
  }
});
test("주간 설정은 DEPLOY가 on일 때만 배포하고, 배포 권한은 배포 작업에만 준다", () => {
  const yml = readFileSync(join(app, ".github/workflows/weekly.yml"), "utf8");
  const [head, deploy] = yml.split(/^  deploy:$/m);
  assert.match(deploy, /^    needs: build$/m);
  assert.match(deploy, /^    if: vars\.DEPLOY == 'on'$/m);
  assert.match(head, /FIRST_DEPLOY: \$\{\{ vars\.DEPLOY != 'on' \|\| inputs\.first == true \}\}/);
  assert.doesNotMatch(head, /deploy-pages|pages: write|id-token/);
});
