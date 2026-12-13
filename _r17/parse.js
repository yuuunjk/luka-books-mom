/* r17 후보 구현 — 쪽수 글자 정밀 파싱 (앱에 넣기 전 단위 검증용) */
function ppSane(n) {
  const x = Math.round(Number(n));
  if (!isFinite(x) || x <= 0 || x >= 10000) return 0;
  if (x >= 1900 && x <= 2035) return 0;          /* 2002p. · 2024 같은 연도는 쪽수가 아니다 */
  return x;
}
function ppStrip(s) {
  return s
    .replace(/(\d+)\s*(?:v|vol|vols|volume|책|권|冊|册)\.?(?![a-z가-힣])/gi, ' ')
    .replace(/(?:v|vol|vols|volume)\.?\s*\d+(?![0-9])/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:cm|mm|inch|인치)\b/gi, ' ')
    .replace(/\d+\s*(?:매|개|분|초)\b/g, ' ')
    .replace(/[\[\]\(\)]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
function ppLead(s, upto) {
  /* 괄호 쪽수 앞에 적힌 본 쪽수 (`62, [1]p.` → 62 · `1 v. : [48] p.` → 0) */
  const head = ppStrip(String(s || '').slice(0, upto));
  const nums = (head.match(/\d{1,4}/g) || []).map(Number).filter(ppSane);
  return nums.length ? Math.max.apply(null, nums) : 0;
}
function parsePagesText(v) {
  let s = String(v == null ? '' : v)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u00a0\u2007\u2009\u202f]/g, ' ')
    .replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')               /* 1,234 → 1234 (쉼표 뒤 띄어 쓴 `123, 121 p.`는 그대로) */
    .replace(/\b(?:19|20)\d{2}(?:[.\-\/]\d{1,2}){1,2}(?=[\s\]\)]|$|[pP쪽면])/g, ' ')  /* 날짜 */
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return 0;
  /* ① 쪽 표시(p. · pp. · page · 쪽 · 면)가 바로 뒤에 붙은 숫자 */
  const hits = [];
  const re = /(\d{1,4})\s*(?:[\]\)]\s*)?(?:pp?\.?(?![0-9a-z가-힣])|pages?(?![a-z])|쪽|면)/gi;
  let m;
  while ((m = re.exec(s))) {
    const num = Number(m[1]);
    if (!ppSane(num)) continue;
    const at = m.index;
    const tail = s.slice(at + m[1].length);
    const head = s.slice(0, at);
    const bracketed = /^\s*[\]\)]/.test(tail) || /[\[\(]\s*$/.test(head);
    const glued = /[가-힣A-Za-z]/.test(s.slice(Math.max(0, at - 1), at));   /* `아동6p.` 같은 서가 표기 */
    hits.push({ num: num, at: at, bracketed: bracketed, glued: glued });
  }
  const ok = hits.filter(h => !h.glued);
  const plain = ok.filter(h => !h.bracketed).map(h => h.num);
  if (plain.length) return Math.max.apply(null, plain);
  if (ok.length) {
    const b = Math.max.apply(null, ok.map(h => h.num));
    if (b <= 20) {                                   /* `62, [1]p.` · `166,[10] p.` */
      const lead = ppLead(s, ok[0].at);
      if (lead > b) return lead;
    }
    return b;
  }
  /* ② `p. 152` · `p.368` 처럼 쪽 표시가 앞에 오는 꼴 */
  const b2 = s.match(/(?:^|[^0-9a-z가-힣])(?:pp?|pages?)\s*\.?\s*[\[\(]?\s*(\d{1,4})(?![0-9])/i);
  if (b2 && ppSane(b2[1])) return ppSane(b2[1]);
  /* ③ 괄호만 있는 칸: `[48]` · `1 v. [48]` */
  const brs = (s.match(/[\[\(]\s*(\d{1,4})\s*[\]\)]/g) || [])
    .map(x => Number((x.match(/\d{1,4}/) || [0])[0])).filter(ppSane);
  if (brs.length) return Math.max.apply(null, brs);
  /* ④ 권수·날짜·부속물 표기를 걷어 내고 숫자가 하나만 남는 칸: `159` · `48쪽` */
  const left = ppStrip(s);
  const lone = [];
  const re2 = /\d{1,4}/g;
  while ((m = re2.exec(left))) {
    if (/[가-힣A-Za-z]/.test(left.slice(Math.max(0, m.index - 1), m.index))) continue;
    const n = ppSane(m[0]);
    if (n) lone.push(n);
  }
  return (lone.length === 1 && lone[0] > 0) ? lone[0] : 0;
}
module.exports = { parsePagesText };
