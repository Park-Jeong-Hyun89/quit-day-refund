// AI 답에서 "12개월 475,000원"처럼 기간과 값을 함께 적은 회원권을 찾는다.
// 틀린 값을 보여 주느니 놓치는 쪽을 고른다: 어림값(3만 원대), 범위(60만~120만 원), 회당·하루 금액은 버린다.
export const plain = (s) => s
  .replace(/\[\d+\](\([^)\s]*\))?/g, "")
  .replace(/\[([^\]]*)\]\([^)\s]*\)/g, "$1")
  .replace(/\*\*|__/g, "")
  .replace(/(?<![A-Za-z0-9_])_(?=[^\s_])([^_\n]+?)(?<!\s)_(?![A-Za-z0-9_])/g, "$1")
  .replace(/(?<![\d*])\*(?=[^\s*])([^*\n]+?)(?<!\s)\*/g, "$1");
export const trim = (s) => s.replace(/^[\s*#•\-|]+|[\s|]+$/g, "").replace(/\s*\|\s*/g, ", ").trim();
export const sentences = (text) => plain(text).split(/(?<=[.!?。])\s+|\n+/);

const WON = "(?:(\\d+(?:\\.\\d+)?)\\s*만(?:\\s*(\\d)\\s*천)?\\s*원|(\\d{1,3}(?:,\\d{3})+)\\s*원)";
const SPAN = "(?<!\\d)(?<!\\d\\s*(?:개월|년)?\\s*[~～\\-–—]\\s*)(?:(\\d{1,2})\\s*개월|(\\d)\\s*년)";
// 기간과 값 사이에는 아래 말만 올 수 있다. 모르는 말(락커, 대여, 할인)이 있으면 회원권 값이 아닐 수 있어 버린다
const GAP = "((?:권|회원권|이용권|멤버십|수강권|과정|코스|등록|결제|약정|선납|시|기준|행사|이벤트|정상|특가|가격|금액|비용|이용료|요금|회비|월|매월|매달|총|에|은|는|이|가|의|[\\s:=(,])*)";
const AFTER = "(?!\\s*(?:대|[~～]|\\/(?!\\s*\\d{1,2}\\s*개월)|할인|짜리|환급|환불|지원|꼴|이상|이하|선|씩|정도|가량|내외|안팎|전후|\\(?\\s*(?:월|매월|매달)|(?:[-–—]|에서|또는|혹은|이나|부터)\\s*\\d))";
const PASS = new RegExp(`${SPAN}${GAP}${WON}${AFTER}(\\s*부터)?`, "g");
const PRODUCT = /락커|라커|사물함|운동복|수건|타월|주차|대여|보관|사우나|PT|피티|퍼스널|GX|골프|식단|앱|보증금|가입비|환불|위약금/i;
// 한 달치나 나눠 낸 값일 수 있는 말. 문장 어디에 있든 총액인지 알 수 없어 버린다. "3개월", "3월", "월요일", "월계동"은 아니다
const MONTHLY = /(?<![가-힣\d])월(?:\s|$|[,():|/]|납|별|액|정액|단위|회비|이용|요금|비용|구독|기준|당)|매월|매달|달마다|다달이|한\s*달|개월\s*(?:당|마다|씩|치|분(?!할))|(?<!\d)1\s*개월\s*(?:기준|단위|요금)|할부|분납|분할|회\s*[당분]|[×✕]/;
const CHEAPER = /월\s*환산\s*(?:가격|금액|비용)이\s*(?:낮|싸|저렴)[가-힣]*/g; // 총액을 나눠 보면 싸다는 설명
const BRANCH = /(?<![장시관단요중거평초쟁차정])점/g; // 강남점, 홍대점에서만. 장점, 시점은 아니다
// 두 값을 적고 난 뒤에 와도 되는 말. 그 밖의 말은 뒤의 값에만 붙은 조건일 수 있어 견주지 않는다
const DONE = /^(?:입니다|이에요|예요|이고|이며|으로|로|을|를|해야|하면|수준|정상가|안내합니다|안내한다|안내|운영합니다|[\s,.!)*|])*$/;
const LIMITED = /각각|한정|전용|신규|기존|재등록|학생|청소년|평일|주말|오전|오후|심야|첫\s|체험|별도|다른|(?:^|\s)단[\s,]/;
// 두 값이 같은 상품인지: 사이에 이 말들만 있어야 한다. 지점이나 다른 상품 이름이 끼면 견주지 않는다
const SAME = /^(?:처럼|이고|이며|인데|부터|시작하고|단기|장기|가격|회원권|이용권|높고|비싸고|약정|등록|권|은|는|이|가|[\s,(:/·]|입니다|이지만)*$/;
const amount = (man, chun, won) => (won ? Number(won.replace(/,/g, "")) : Math.round(Number(man) * 10000 + Number(chun ?? 0) * 1000));
const CUT = /[,|]\s|\s[|\/]\s|(?:이고|이며|이지만|인데)\s/;
/** 앞뒤 쉼표나 이음말까지의 토막. 값이 어떤 상품의 것인지 본다 */
const around = (line, from, to) => `${line.slice(0, from).split(CUT).at(-1)}#${line.slice(to).split(CUT)[0]}`;

/** 같은 지점, 같은 조건의 값인지. 지점은 앞에 한 번만 나올 수 있고, 사이와 뒤에는 아는 말만 올 수 있다 */
const alike = (line, a, b) => SAME.test(line.slice(a.end, b.at)) && DONE.test(line.slice(b.end).replace(CHEAPER, "")) && !LIMITED.test(line) && (line.match(BRANCH) ?? []).length < 2;

/** 문장마다 그 위의 제목을 붙인다. "월 이용료"라는 제목이나 표의 제목 줄이 있으면 아래 값의 뜻이 바뀐다. */
function withTitles(text) {
  const out = [];
  let lead = "", head = "", last = null; // 표 밖의 짧은 제목, 지금 표의 제목 줄, 표의 바로 앞 줄(표가 아니면 null)
  for (const line of plain(text).split("\n")) {
    if (!line.trim()) { last = null; continue; }
    if (line.includes("|")) {
      if (!/[^\s|:\-]/.test(line)) { head = last ?? head; continue; } // 구분선 바로 앞 줄이 제목 줄이다
      if (last === null) head = saysPrice(line) ? "" : line;
      last = line;
      for (const s of sentences(line)) out.push([s, `${lead}\n${head}`]);
      continue;
    }
    last = null;
    for (const s of sentences(line)) {
      out.push([s, lead]);
      // 월 단위가 없는 목록 줄은 제목을 바꾸지 않는다
      if (!saysPrice(s) && /[가-힣A-Za-z]/.test(s) && (MONTHLY.test(s) || !/^\s*[-*•·]\s/.test(s))) lead = s.length <= 30 ? s : "";
    }
  }
  return out;
}

/** [{ months, paid, from, monthly, sentence }]. from은 "부터"로 적은 최저가. monthly는 같은 상품의 한 달권 값이고 확실하지 않으면 null */
export function passesIn(text) {
  const found = new Map();
  for (const [line, title] of withTitles(text)) {
    if (!saysPrice(line)) continue;
    const unclear = MONTHLY.test(`${title}\n${line.replace(CHEAPER, "")}`);
    const all = [...line.matchAll(PASS)].map((m) => {
      const [whole, n, y, gap, man, chun, won, from] = m, end = m.index + whole.length, months = y ? y * 12 : Number(n);
      const perMonth = /월|매달/.test(gap), value = amount(man, chun, won), paid = perMonth ? value * months : value;
      // 한 달에 1만 원이 안 되면 월 금액을 잘못 읽은 것이다
      const ok = !(perMonth ? /총/.test(line) : unclear) && months >= 1 && months <= 24 && paid / months >= 10000 && paid / months <= 1000000 && !PRODUCT.test(`${title}#${around(line, m.index, end)}`);
      return { months, paid, from: Boolean(from), at: m.index, end, ok };
    });
    for (const p of all.filter((x) => x.ok && x.months > 1)) {
      // 사이에 다른 말이 없는 한 달권만 본다. 한 달권이 장기권의 월평균보다 싸면 같은 상품이 아니다
      const same = (m) => m?.ok && m.months === 1 && !m.from && !p.from && m.paid >= p.paid / p.months && (m.at < p.at ? alike(line, m, p) : alike(line, p, m));
      const near = all.filter((x) => x.months === 1 && same(x));
      const key = `${p.months}/${p.paid}`, had = found.get(key), next = { months: p.months, paid: p.paid, from: p.from, monthly: near[0]?.paid ?? null, sentence: trim(line) };
      if (!had || (!had.monthly && next.monthly)) found.set(key, next);
    }
  }
  return [...found.values()];
}

/** 금액을 하나라도 적었는지. 예산을 물어보라는 예시는 뺀다. */
export const saysPrice = (text) => sentences(text).some((s) => /\d\s*(?:만\s*(?:\d\s*천\s*)?|천\s*)?원/.test(s) && !/예산/.test(s));
