// 화면의 자료가 최신인지 알린다. 연결이 느리거나 끊겨도, 새 자료를 못 받았어도 숨기지 않는다.
import { daysBetween } from "./refund.mjs";
import { day } from "./view.mjs";

/** 일요일에 시작한 주의 자료가 다음 월요일에 올라온다. 화면의 자료는 길어야 8일 전 것이고, 이틀은 늦을 수 있다. */
export const LATE = 11;

/** latest: 서버에 있는 자료의 주. 확인하지 못했으면 null */
export function freshness({ week, latest, today }) {
  if (latest && latest > week) return { text: `${day(latest)} 주 자료가 새로 올라왔습니다.`, action: "새로 고침" };
  if (daysBetween(week, today) >= LATE) return { text: `GenRank 새 자료를 아직 받지 못해 ${day(week)} 주에 측정한 답을 보여 줍니다. 환불 계산은 그대로 쓸 수 있습니다.` };
  if (latest === null) return { text: `연결이 되지 않아 새 자료가 있는지 확인하지 못했습니다. ${day(week)} 주에 측정한 답을 보여 줍니다.`, action: "다시 확인" };
  return null;
}

export async function watch({ box, week, url, today, fetchFn = fetch, slow = 3000, limit = 10000, reload = () => location.reload() }) {
  const say = (state) => {
    box.textContent = state?.text ?? "";
    if (!state?.action) return;
    const b = document.createElement("button");
    b.type = "button"; b.textContent = state.action;
    b.addEventListener("click", () => (state.action === "새로 고침" ? reload() : watch({ box, week, url, today, fetchFn, slow, limit, reload })));
    box.append(" ", b);
  };
  const timer = setTimeout(() => say({ text: "새 자료가 있는지 확인하는 중입니다." }), slow);
  let latest = null;
  try {
    const res = await fetchFn(url, { cache: "no-store", signal: AbortSignal.timeout(limit) });
    if (res.ok) latest = (await res.json()).week ?? null;
  } catch { /* 아래에서 알린다 */ }
  clearTimeout(timer);
  say(freshness({ week, latest, today }));
}
