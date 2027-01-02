// 모든 화면에서 쓰는 것: 자료가 최신인지 알리기, 질문 찾기
import { watch } from "./fresh.mjs";

export const localToday = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const box = document.getElementById("fresh");
if (box) watch({ box, week: box.dataset.week, url: box.dataset.url, today: localToday() });

const here = document.querySelector("nav a[aria-current]"), menu = here?.parentElement;
if (menu && here.offsetLeft + here.offsetWidth > menu.offsetLeft + menu.clientWidth) menu.scrollLeft = here.offsetLeft - menu.offsetLeft - 16; // 좁은 화면에서 지금 메뉴가 가려지지 않게

const tell = document.getElementById("tell");
tell?.addEventListener("click", async () => {
  const text = tell.dataset.text, url = location.href.split("#")[0], before = tell.textContent;
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { return await navigator.share({ title: document.title, text, url }); } catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); tell.textContent = "복사했습니다"; } catch { tell.textContent = "복사하지 못했습니다"; }
  setTimeout(() => (tell.textContent = before), 2000);
});

const find = document.getElementById("find");
find?.addEventListener("input", () => {
  const words = find.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  document.querySelectorAll("#all li").forEach((li) => { const hit = words.every((w) => li.textContent.toLowerCase().includes(w)); li.hidden = !hit; shown += hit; });
  document.querySelectorAll("#all div").forEach((d) => (d.hidden = !d.querySelector("li:not([hidden])")));
  document.getElementById("found").textContent = !words.length ? "" : shown ? `질문 ${shown}개를 찾았습니다.` : "맞는 질문이 없습니다. 더 짧은 말로 찾아 보세요.";
});
