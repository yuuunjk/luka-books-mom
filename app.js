'use strict';
/* =========================================================
   미니 서재 v1.0.0 — 엄마 폰용 독서 기록 수첩
   태블릿 「루카의 서재」(yuuunjk/luka-books)와 같은 구글 시트·Apps Script를
   그대로 씁니다. 기록 스키마 · 동기화 요청 형식 · 도서/도서관 API 규칙을
   태블릿 앱(v3.4.x)과 같게 맞췄어요.
   ========================================================= */

const VERSION = '1.0.0';

/* ---------- 기본 상수 ---------- */
const GENRES = [
  { k: 'story',   n: '동화/소설' },
  { k: 'picture', n: '그림책' },
  { k: 'science', n: '과학/자연' },
  { k: 'history', n: '역사/인물' },
  { k: 'social',  n: '사회', c: '#7FAED8' },
  { k: 'comic',   n: '학습만화' },
  { k: 'etc',     n: '기타' }
];
const GENRE_MAP = Object.fromEntries(GENRES.map(g => [g.k, g]));
const DAY_LONG = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'];
const WEEK_SHORT = ['일', '월', '화', '수', '목', '금', '토'];

const STORE_KEY = 'luka.mgr.store.v1';
const SET_KEY = 'luka.mgr.settings.v1';
const SYNC_URL_KEY = 'luka.mgr.syncUrl.v1';
const PASS_KEY = 'luka.mgr.pass.v1';
const LAST_SYNC_KEY = 'luka.mgr.lastSync.v1';
const GRAVE_KEY = 'luka.mgr.grave.v1';
const UI_KEY = 'luka.mgr.ui.v1';
const ISBN_KEY = 'luka.mgr.isbn.v1';
const LIB_KEY = 'luka.mgr.lib.v1';
const FAB_POS_KEY = 'luka.mgr.fabPos.v1';   /* 한 손 바코드 버튼을 끌어 옮긴 자리(비율) */
const CARD_KEY = 'luka.mgr.cards.v1';       /* 🪪 도서관 회원증 — 이 브라우저에만 */
/* 한 손 바코드 버튼 끌기 상태 — 8px 넘게 움직이면 드래그, 그보다 작으면 탭(바코드 창) */
const FAB = { pid: null, active: false, moved: false, sx: 0, sy: 0, l0: 0, t0: 0, blockClick: 0 };
const FAB_MARGIN = 12, FAB_TOP_MIN = 60, FAB_DRAG_PX = 8;

const $ = id => document.getElementById(id);
const pad2 = n => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = n => Number(n || 0).toLocaleString('ko-KR');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isKo = s => /[가-힣]/.test(String(s || ''));
const flatQ = s => String(s || '').toLowerCase().replace(/<[^>]*>/g, '').replace(/\s+/g, '');
const normIsbn = v => String(v || '').replace(/[^0-9Xx]/g, '').toUpperCase();
const httpsUrl = u => String(u || '').trim().replace(/^http:/, 'https:');

/* ---------- 날짜 ---------- */
const isoLocal = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
const parseD = s => { const p = String(s || '').split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const todayISO = () => isoLocal(new Date());
const isExactDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const isMonthDate = d => /^\d{4}-\d{2}$/.test(String(d || ''));
const dY = d => String(d || '').slice(0, 4);
const dYM = d => String(d || '').slice(0, 7);

/* 저장값을 `YYYY-MM-DD` · `YYYY-MM` · ""(언젠가 읽음) 중 하나로 — 태블릿 r15와 같은 규칙 */
function normDateKind(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : isoLocal(v);
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  const ym = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*월?\s*[.\-/]?$/) || s.match(/^(\d{4})(0[1-9]|1[0-2])$/);
  if (ym) {
    const y = Number(ym[1]), m = Number(ym[2]);
    if (y >= 1000 && y <= 9999 && m >= 1 && m <= 12) return y + '-' + pad2(m);
  }
  return parseSyncDate(s) || '';
}
function parseSyncDate(v) {
  if (v == null) return '';
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : isoLocal(v);
  const s = String(v).trim();
  if (!s) return '';
  const ymd = (y, m, d) => {
    y = Number(y); m = Number(m); d = Number(d);
    if (!(y >= 1000 && y <= 9999) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return '';
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return '';
    return isoLocal(dt);
  };
  const hit = s.match(/^(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?!\d)/);
  if (hit) {
    const tz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(s.slice(hit[0].length).trim());
    if (tz) {
      const dt = new Date(s);
      if (!isNaN(dt.getTime())) return isoLocal(dt);
    }
    const own = ymd(hit[1], hit[2], hit[3]);
    if (own) return own;
    return '';
  }
  const koHit = s.match(/^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (koHit) { const own = ymd(koHit[1], koHit[2], koHit[3]); if (own) return own; }
  const mdyHit = s.match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})(?!\d)/);
  if (mdyHit) { const own = ymd(mdyHit[3], mdyHit[1], mdyHit[2]); if (own) return own; }
  const compactHit = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compactHit) { const own = ymd(compactHit[1], compactHit[2], compactHit[3]); if (own) return own; }
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n >= 20000 && n <= 80000) {
      const dt = new Date(1899, 11, 30 + Math.floor(n));
      if (!isNaN(dt.getTime())) return isoLocal(dt);
    }
  }
  if (/^\d{4}\s*[-./년]\s*\d{1,2}\s*월?\s*[.\-/]?$/.test(s)) return '';
  const d2 = new Date(s);
  if (!isNaN(d2.getTime())) return isoLocal(d2);
  return '';
}
/* 목록에 보이는 완독일 — `12.11 완독` */
function dateRowLabel(d) {
  if (isMonthDate(d)) return dY(d) + '년 ' + Number(d.slice(5, 7)) + '월';
  if (!isExactDate(d)) return '언젠가 읽음';
  const t = parseD(d);
  return (t.getMonth() + 1) + '.' + pad2(t.getDate()) + ' 완독';
}
function dateLongLabel(d) {
  if (isMonthDate(d)) return dY(d) + '년 ' + Number(d.slice(5, 7)) + '월';
  if (!isExactDate(d)) return '언젠가 읽음';
  const t = parseD(d);
  return t.getFullYear() + '년 ' + (t.getMonth() + 1) + '월 ' + t.getDate() + '일';
}
function dueText(due) {
  const iso = parseSyncDate(due);
  if (!iso) return String(due || '').slice(0, 10);
  const d = parseD(iso);
  return (d.getMonth() + 1) + '.' + pad2(d.getDate());
}
/* r14 — 반납일이 이상한 값이어도 날짜처럼 보이는 글자를 그대로 찍지 않는다 */
function dueShortText(due) {
  if (parseSyncDate(due)) return dueText(due) + ' 반납';
  if (isMonthDate(due)) return (Number(String(due).slice(5, 7)) || '') + '월 반납';
  return '반납일 모름';
}
function dueInfo(due) {
  const iso = parseSyncDate(due);
  if (!iso) return null;
  const days = Math.round((parseD(iso) - parseD(todayISO())) / 86400000);
  if (!Number.isFinite(days)) return null;
  if (days < 0) return { cls: 'over', label: '연체 ' + Math.abs(days) + '일', days: days };
  if (days === 0) return { cls: 'today', label: '오늘 반납', days: days };
  if (days <= 3) return { cls: 'soon', label: 'D-' + days, days: days };
  return { cls: '', label: 'D-' + days, days: days };
}
function hhmm(ts) {
  const d = new Date(ts || Date.now());
  const h = d.getHours();
  const ap = h < 12 ? '오전' : '오후';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return ap + ' ' + hh + ':' + pad2(d.getMinutes());
}
function dayOfYear(d) {
  const start = new Date(d.getFullYear(), 0, 1);
  return Math.floor((d - start) / 86400000) + 1;
}

/* ---------- 장르 규칙 (태블릿 v3.2.0 r14와 같게) ---------- */
const GENRE_T = {
  comic: /(만화|학습만화|코믹|카툰|Why\?|Who\?|who\?|살아남기|보물찾기|흔한남매|쿠키런|신비아파트|마법천자문|내일은 실험왕|내일은 발명왕)/i,
  history: /(역사|한국사|세계사|인물|위인|삼국|고구려|백제|신라|가야|고려|조선|대한제국|일제|독립|임진왜란|병자호란|전쟁|왕조|대왕|장군|선비|문화유산|유물|유적|박물관|문명|신화|전통|한옥|한복|세종|이순신|정약용|김구|유관순|안중근|단군|주몽|을지문덕|강감찬|장영실|방정환|헬렌 켈러|에디슨|아인슈타인|퀴리|나이팅게일|간디|링컨|슈바이처|노벨|구달|파브르|다윈|뉴턴|갈릴레이|코페르니쿠스|파스퇴르|플레밍|허준|신사임당|율곡|퇴계|김정호|라이트 형제|미켈란젤로|레오나르도|모차르트|베토벤|선사|구석기|신석기|청동기|대통령|독도|궁궐|경복궁|창덕궁|창경궁|덕수궁|종묘|훈민정음|한글날|거북선|첨성대|석굴암|불국사|왕릉|고분)/,
  historyStrong: /(인물|위인|역사|한국사|세계사|대왕|세종|이순신|정약용|김구|유관순|안중근|단군|주몽|을지문덕|강감찬|삼국|고구려|백제|신라|가야|고려|조선|대한제국|문화유산|박물관|궁궐|경복궁|창덕궁|창경궁|덕수궁)/,
  science: /(과학|자연|동물|식물|우주|공룡|곤충|바다|지구|화산|날씨|로봇|컴퓨터|인공지능|수학|실험|발명|인체|우리 몸|몸속|몸의 비밀|심장|혈관|뼈와 근육|소화|면역|별자리|태양계|행성|생태|환경|기후|에너지|전기|자석|중력|미생물|원소|암석|광물|진화|공학)/,
  social: /(정치|경제|사회|문화|지리|지도|헌법|민주주의|화폐|돈(?!키호테)|법|국회|선거|시민|인권|세금|직업|사회주의|복지|노동)/
};
const GENRE_S = {
  comic: /comic|graphic novel|만화|학습만화|카툰/,
  history: /history|biography|역사|인물|위인|한국사|세계사/,
  science: /science|nature|natural|과학|자연|동물|식물|우주|공룡|지구|수학|곤충|바다/,
  social: /social sciences|social studies|sociology|economics|politics|geography|government|civics|society|culture/,
  picture: /picture book|그림책/,
  story: /juvenile fiction|fiction|novel|동화|소설|동시|literary collections/
};
function genreFromKdc(kdc, title, total) {
  const kk = String(kdc || '').replace(/[^0-9.]/g, '');
  const c = kk.charAt(0);
  const c2 = kk.slice(0, 2);
  const t = String(title || '');
  if (GENRE_T.comic.test(t)) return 'comic';
  if (c === '3' || c2 === '98') return 'social';   /* 300 사회과학 · 980 지리 (r6) */
  if (c === '9') return 'history';
  if (c === '4' || c === '5') return 'science';
  if (c === '6') return 'comic';
  if (c === '8') {
    if (GENRE_T.historyStrong.test(t)) return 'history';
    return (total > 0 && total <= 40) || /그림책/.test(t) ? 'picture' : 'story';
  }
  return guessGenre([], t, total);
}
function guessGenre(subjects, title, total) {
  const s = (Array.isArray(subjects) ? subjects : [subjects]).filter(Boolean).join(' ').toLowerCase();
  const t = String(title || '');
  if (GENRE_T.comic.test(t)) return 'comic';
  if (GENRE_S.comic.test(s)) return 'comic';
  if (GENRE_T.history.test(t)) return 'history';
  if (GENRE_T.science.test(t)) return 'science';
  if (GENRE_T.social.test(t)) return 'social';
  if (GENRE_S.history.test(s)) return 'history';
  if (GENRE_S.science.test(s)) return 'science';
  if (GENRE_S.social.test(s)) return 'social';
  if (GENRE_S.picture.test(s)) return 'picture';
  if (GENRE_S.story.test(s)) return 'story';
  if (/그림책/.test(t)) return 'picture';
  if (/동화/.test(t)) return 'story';
  if (isKo(title) && total > 0 && total <= 36) return 'picture';
  if (isKo(title)) return 'story';
  return 'etc';
}
function cleanTitle(raw) {
  const original = String(raw || '').replace(/\s+/g, ' ').trim();
  let text = original;
  const noise = /(양장|반양장|HardCover|hardcover|개정판|시리즈|전집|세트|합본|컬러|그림책|오디오북|전자책|e-?book|번역판|특별판|한정판|20주년)/i;
  text = text.replace(/\s*\(([^()]*)\)/g, (m, inner) => (noise.test(inner) ? '' : m)).trim();
  for (let i = 0; i < 3; i++) {
    const next = text.replace(/\s*\(([^()]*)\)\s*$/, (m, inner) => (
      /[0-9]/.test(inner) && /(문고|아동|그림책|전집|시리즈|판|book|series)/i.test(inner) ? '' : m
    )).trim();
    if (next === text) break;
    text = next;
  }
  text = text.replace(/\s{2,}/g, ' ').trim();
  return text.length >= 2 ? text : original;
}
const stripTags = s => String(s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
function cleanSeochoTitle(raw) {
  let t = stripTags(raw).replace(/\s+/g, ' ').trim();
  if (t.includes(' : ')) t = t.split(' : ')[0].trim();
  t = t.replace(/\.\s*(\d+)\s*$/, ' $1');
  t = t.replace(/\s*=\s*.*$/, '').trim();
  return cleanTitle(t);
}
function cleanSeochoAuthor(raw) {
  const parts = stripTags(raw).split(/[;；]/).map(x => x.trim()).filter(Boolean);
  const skip = /그림|옮김|옮긴|감수|엮|기획|사진|원작|해설|pictures?|illustrat|translat|edited|narrat/i;
  const strip = /\s*(글|지음|저|쓴이|엮음|글·그림|지음\.)\s*$/;
  const main = parts.filter(p => !skip.test(p)).map(p => p.replace(strip, '').trim()).filter(Boolean);
  return (main.length ? main : parts).join(', ').slice(0, 70);
}
/* r17 — 쪽수 글자를 정밀하게 읽는다.
   예전에는 첫 숫자만 집어서 `1 v.`(1권)·`1책`·`1v.`를 1쪽으로, `1 v. (unpaged)`도 1쪽으로 읽었다.
   · `48 p.` · `159p.` · `48쪽` · `[48] p.` · `p. 152` · `1 v. : 48 p.` · `1책 (48쪽)` · `xi, 734 p.` → 쪽수 그대로
   · `1 v.` · `1v.` · `1책` · `1 vol.` · `1冊` · `6 v` · `436 v`처럼 권수만 적힌 칸 → 0(모름)
   · `1 v. (unpaged)` · `1책(쪽수 없음)` · `0p.` → 0
   · 날짜(`2013.11.30p.`)·연도(`2002p.`)·부속물(`DVD 1매(189분)`)·서가 표기(`아동6p.`)는 쪽수가 아니다 */
function ppPageSane(n) {
  const x = Math.round(Number(n));
  if (!isFinite(x) || x <= 0 || x >= 10000) return 0;
  if (x >= 1900 && x <= 2035) return 0;            /* 2002p. · 2024 같은 연도는 쪽수가 아니다 */
  return x;
}
function ppStripNoise(s) {
  return s
    .replace(/(\d+)\s*(?:v|vol|vols|volume|책|권|冊|册)\.?(?![a-z가-힣])/gi, ' ')
    .replace(/(?:v|vol|vols|volume)\.?\s*\d+(?![0-9])/gi, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:cm|mm|inch|인치)\b/gi, ' ')
    .replace(/\d+\s*(?:매|개|분|초)\b/g, ' ')
    .replace(/[\[\]\(\)]/g, ' ')
    .replace(/\s+/g, ' ').trim();
}
function ppLeadPages(s, upto) {
  /* 괄호 쪽수 앞에 적힌 본 쪽수 — `62, [1]p.` → 62 · `1 v. : [48] p.` → 0 */
  const head = ppStripNoise(String(s || '').slice(0, upto));
  const nums = (head.match(/\d{1,4}/g) || []).map(Number).filter(ppPageSane);
  return nums.length ? Math.max.apply(null, nums) : 0;
}
function parsePagesText(v) {
  let s = String(v == null ? '' : v)
    .replace(/<[^>]*>/g, ' ')
    .replace(/[\u00a0\u2007\u2009\u202f]/g, ' ')
    .replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')                              /* 1,234 → 1234 (`123, 121 p.`는 그대로) */
    .replace(/\b(?:19|20)\d{2}(?:[.\-\/]\d{1,2}){1,2}(?=[\s\]\)]|$|[pP쪽면])/g, ' ')   /* 날짜 */
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return 0;
  /* ① 쪽 표시(p. · pp. · page · 쪽 · 면)가 뒤에 붙은 숫자 */
  const hits = [];
  const re = /(\d{1,4})\s*(?:[\]\)]\s*)?(?:pp?\.?(?![0-9a-z가-힣])|pages?(?![a-z])|쪽|면)/gi;
  let m;
  while ((m = re.exec(s))) {
    const num = Number(m[1]);
    if (!ppPageSane(num)) continue;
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
    if (b <= 20) {                                  /* `62, [1]p.` · `166,[10] p.` — 앞의 본 쪽수가 진짜 */
      const lead = ppLeadPages(s, ok[0].at);
      if (lead > b) return lead;
    }
    return b;
  }
  /* ② `p. 152` · `p.368` 처럼 쪽 표시가 앞에 오는 꼴 */
  const b2 = s.match(/(?:^|[^0-9a-z가-힣])(?:pp?|pages?)\s*\.?\s*[\[\(]?\s*(\d{1,4})(?![0-9])/i);
  if (b2 && ppPageSane(b2[1])) return ppPageSane(b2[1]);
  /* ③ 괄호만 있는 칸: `[48]` · `1 v. [48]` */
  const brs = (s.match(/[\[\(]\s*(\d{1,4})\s*[\]\)]/g) || [])
    .map(x => Number((x.match(/\d{1,4}/) || [0])[0])).filter(ppPageSane);
  if (brs.length) return Math.max.apply(null, brs);
  /* ④ 권수·날짜·부속물 표기를 걷어 내고 숫자가 하나만 남는 칸: `159` · `48쪽` */
  const left = ppStripNoise(s);
  const lone = [];
  const re2 = /\d{1,4}/g;
  while ((m = re2.exec(left))) {
    if (/[가-힣A-Za-z]/.test(left.slice(Math.max(0, m.index - 1), m.index))) continue;
    const n = ppPageSane(m[0]);
    if (n) lone.push(n);
  }
  return (lone.length === 1) ? lone[0] : 0;
}
/* r17 — 쪽수는 2쪽부터 믿는다. `1 v.`(권수)를 1쪽으로 읽던 예전 값은 「쪽수 없음」으로 본다. */
function realPages(v) { const n = Math.round(Number(v) || 0); return n > 1 ? n : 0; }
function itemPages(it) {
  if (!it) return 0;
  const own = realPages(it.pages) || realPages(it.total);
  if (own) return own;
  const d = libDataOf(it);
  return d ? (realPages(d.wj && d.wj.pages) || realPages(d.bp && d.bp.pages) || 0) : 0;
}
function normAr(v) {
  const n = Number(String(v == null ? '' : v).replace(/[^0-9.]/g, ''));
  if (!isFinite(n) || n <= 0) return 0;
  return Math.round(Math.min(15, n) * 10) / 10;
}

/* =========================================================
   📗 영어책 AR 내장 표 (v1.0.0 r12)
   data/ar-db.json — 어린이 영어책 7,700여 권의 제목·지은이별 AR 지수와
   주요 시리즈 48가지의 권별 AR 표. lookupAR ① ISBN ② 제목(+지은이) ③ 시리즈·권차 순.
   ========================================================= */
const ARDB_URL = 'data/ar-db.json';
const ARDB = { map: null, titleMap: null, series: null, byIsbn: null, p: null };
function arDeaccent(s) {
  const v = String(s == null ? '' : s);
  return v.normalize ? v.normalize('NFKD').replace(/[\u0300-\u036f]/g, '') : v;
}
function arNorm(s) {
  return arDeaccent(s).toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ').trim().replace(/^the /, '');
}
function arAuthorKey(s) {
  const v = String(s == null ? '' : s).trim();
  if (!v) return '';
  const head = v.indexOf(',') >= 0 ? v.split(',')[0] : v.split(/\s+/).slice(-1)[0];
  return arNorm(head);
}
function arTitleKeys(s) {
  const raw = String(s == null ? '' : s);
  const out = [];
  const push = v => { if (v && v.length >= 3 && out.indexOf(v) < 0) out.push(v); };
  push(arNorm(raw));
  push(arNorm(raw.replace(/#\s*\d+/g, ' ')));
  const mThe = raw.match(/^(.*),\s*(the|a|an)\s*$/i);
  if (mThe) push(arNorm(mThe[2] + ' ' + mThe[1]));
  const parts = raw.split(/[:：]/);
  for (let i = 1; i < parts.length; i++) {
    push(arNorm(parts[i].replace(/^\s*(?:book|vol\.?|volume)\s*\d+\s*[-–]?\s*/i, '')));
  }
  return out;
}
function arLoad() {
  if (ARDB.p) return ARDB.p;
  ARDB.p = fetch(ARDB_URL, { cache: 'force-cache' })
    .then(res => res.json())
    .then(db => {
      ARDB.map = new Map();
      ARDB.titleMap = new Map();
      ARDB.byIsbn = Object.create(null);
      (db.books || []).forEach(b => {
        const lv = Number(b[2]) || 0;
        if (!(lv > 0)) return;
        const ent = { t: String(b[0] || ''), a: arAuthorKey(b[1]), lv: normAr(lv), p: Math.max(0, Math.round(Number(b[3]) || 0)) };
        arTitleKeys(ent.t).forEach(k => {
          const key = k + '|' + ent.a;
          if (!ARDB.map.has(key)) ARDB.map.set(key, ent);
          if (!ARDB.titleMap.has(k)) ARDB.titleMap.set(k, ent);
        });
      });
      ARDB.series = (db.series || []).map(s => ({
        k: (s.k || []).map(arNorm).filter(Boolean),
        d: normAr(s.d),
        v: s.v || {}
      }));
      return ARDB;
    })
    .catch(() => { ARDB.p = null; ARDB.failed = Date.now(); return ARDB; });
  return ARDB.p;
}
function arSeriesVol(raw, kw) {
  const esc = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(esc.replace(/ /g, '\\s+') + '\\s*(?:#\\s*|book\\s*|vol\\.?\\s*|volume\\s*)?(\\d{1,2})\\b', 'i');
  let m = raw.match(re);
  if (!m) m = raw.match(/#\s*(\d{1,2})/);
  if (!m) m = raw.match(/(\d{1,2})\s*(?:권|번째)/);
  if (!m) m = raw.match(/\b(?:book|vol\.?|volume|no\.?)\s*(\d{1,2})\b/i);
  return m ? String(Number(m[1])) : '';
}
function arSeriesMatch(title) {
  if (!ARDB.series) return null;
  const raw = String(title || '');
  const k = arNorm(raw);
  if (!k) return null;
  for (const s of ARDB.series) {
    for (const kw of s.k) {
      if (k.indexOf(kw) < 0) continue;
      const vol = arSeriesVol(raw, kw);
      const lv = vol && s.v[vol] ? normAr(s.v[vol]) : s.d;
      if (lv > 0) return { ar: lv, pages: 0, how: 'series' };
    }
  }
  return null;
}
function lookupAR(o) {
  o = o || {};
  if (!ARDB.map) return null;
  const isbn = normIsbn(o.isbn || '');
  if (isbn && ARDB.byIsbn[isbn]) {
    const e = ARDB.byIsbn[isbn];
    return { ar: e.lv, pages: e.p, how: 'isbn' };
  }
  const keys = arTitleKeys(o.title || '');
  const au = arAuthorKey(o.author || '');
  if (au) {
    for (const k of keys) {
      const e = ARDB.map.get(k + '|' + au);
      if (e) return { ar: e.lv, pages: e.p, how: 'title' };
    }
  }
  for (const k of keys) {
    const e = ARDB.titleMap.get(k);
    if (e) return { ar: e.lv, pages: e.p, how: 'title' };
  }
  return arSeriesMatch(o.title);
}
/* 담기·고치기 화면의 AR 칸을 내장 표로 채우고 안내를 보여 준다 */
function arFillDraft() {
  const d = ui.draft;
  const wrap = $('fArWrap'), hint = $('fArHint');
  if (!wrap) return;
  arBookFindLink(d);   /* r16 — AR BookFind 링크에 제목·지은이를 미리 넣어 둔다 */
  wrap.hidden = !(d && d.lang === 'en');
  if (!d || d.lang !== 'en') { if (hint) hint.hidden = true; return; }
  const show = (msg, miss) => {
    if (!hint) return;
    hint.hidden = false;
    hint.style.color = miss ? 'var(--accent-deep)' : 'var(--ok)';
    hint.style.background = miss ? 'var(--accent-soft)' : 'var(--ok-bg)';
    hint.innerHTML = msg;
  };
  if (!ARDB.map) {
    /* 내장 표를 못 불러왔어도 서버가 있으면 서버에 물어본다 */
    if (ARDB.failed && Date.now() - ARDB.failed < 300000) { arFindFromServer(d, show); return; }
    show('AR 내장 표를 불러오는 중이에요…', false);
    arLoad().then(() => { if (ui.draft) arFillDraft(); });
    return;
  }
  const got = lookupAR({ isbn: d.isbn, title: d.title, author: d.author });
  if (got && got.ar > 0) {
    arfindSeq++;   /* 늦게 도착한 서버 응답이 이 값을 덮어쓰지 않게 */
    if (!(d.ar > 0) && $('fAr')) $('fAr').value = Number(got.ar).toFixed(1);
    show('📗 내장 표에서 찾았어요 · <b>AR ' + Number(got.ar).toFixed(1) + '</b>' + (got.how === 'series' ? ' (시리즈 기본값)' : '') + ' · 다르면 직접 고쳐 주세요', false);
    return;
  }
  /* 내장 표에 없다 → 서버(Apps Script)가 AR BookFind에서 찾아 본다 */
  arFindFromServer(d, show);
}
/* 내장 표에 없는 책 — 서버에 부탁하고, 못 쓰면 예전처럼 링크 안내 */
function arFindFromServer(d, show) {
  if (!d || d.lang !== 'en') return;
  const key = arfindKey({ isbn: d.isbn, title: d.title, author: d.author });
  const miss = function () { show('내장 표에 없는 책이에요 · 아래 <b>AR BookFind에서 찾기</b>로 확인해 주세요', true); };
  if (!arfindReady()) { arfindSeq++; miss(); return; }
  /* 제목을 고치다 보면 조회가 여러 번 나간다 — 마지막 한 번만 반영한다 */
  const seq = ++arfindSeq;
  const needAr = !(d.ar > 0);   /* 물어볼 때 AR이 비어 있었는지 */
  const apply = function (data) {
    if (seq !== arfindSeq || ui.draft !== d) return;
    if (!data || data.error) {
      show(data && data.error === 'ar_unreachable'
        ? 'AR BookFind에 지금 물어보지 못했어요 · 아래 링크로 확인해 주세요'
        : '내장 표에 없는 책이에요 · 아래 <b>AR BookFind에서 찾기</b>로 확인해 주세요', true);
      return;
    }
    if (!data.found || !(data.bl > 0)) {
      show('AR BookFind에도 찾지 못했어요 · 아래 링크로 직접 확인해 주세요', true);
      return;
    }
    const filled = needAr || d._arSrv === true;   /* 서버가 채운 값이면 다시 불렀을 때도 그대로 안내 */
    if (needAr) {
      d.ar = normAr(data.bl);
      d._arSrv = true;
      if ($('fAr')) $('fAr').value = Number(d.ar).toFixed(1);
    }
    /* 제목이 다르면 어느 책을 찾았는지 같이 보여 준다 — 다르면 직접 고칠 수 있게 */
    const who = (data.title && flatQ(data.title) !== flatQ(d.title))
      ? ' · 「' + esc(data.title) + '」' + (data.author ? ' (' + esc(data.author) + ')' : '')
      : '';
    show('🔍 AR BookFind에서 찾았어요 · <b>AR ' + Number(data.bl).toFixed(1) + '</b>' + who +
      (filled ? ' · 다르면 직접 고쳐 주세요' : ' · AR을 직접 적어 두어서 그대로 뒀어요'), false);
  };
  const cached = arfindCached(key);
  if (cached) { apply(cached); return; }
  show('내장 표에 없는 책이에요 · <b>AR BookFind</b>에서 찾아보는 중…', false);
  arfindAskOnce({ isbn: d.isbn, title: d.title, author: d.author }).then(data => {
    if (!data) { if (seq === arfindSeq) miss(); return; }
    if (!data.error) arfindSave(key, data);
    apply(data);
  }).catch(() => { if (seq === arfindSeq) miss(); });
}
/* =========================================================
   🔍 AR BookFind 서버 자동 조회 (r16)
   내장 표(data/ar-db.json)에 없는 영어책은 시트 Apps Script(v3.3.0 r28)의
   `action:"api", op:"arfind"` 가 arbookfind.com에서 AR 지수(ATOS BL)를 찾아 준다.
   시트를 연동하지 않았거나 옛 스크립트(unknown_action)면 예전처럼 링크 안내만 보여 준다.
   r18 — AR을 찾은 결과만 30일 동안 이 기기에 저장해 다시 묻지 않는다.
   (못 찾음·접속 실패는 캐시하지 않는다 — 스크립트를 고쳐도 30일 동안 「못 찾음」으로 끝나던 문제)
   ========================================================= */
let arfindSeq = 0;   /* 서버 조회 응답이 늦게 와도 마지막 것만 반영하게 하는 번호 */
const ARFIND_KEY = 'luka.mgr.arfind.v1';
const ARFIND_TTL = 30 * 24 * 60 * 60 * 1000;
function arfindReady() { return syncConfigured() && SERVER_KEYS.ar !== false; }
function arfindKey(o) {
  o = o || {};
  const isbn = normIsbn(o.isbn || '').slice(0, 13);
  if (isbn.length === 13 || isbn.length === 10) return 'i:' + isbn;
  return 't:' + flatQ(o.title).slice(0, 60) + '|' + flatQ(String(o.author || '').split(/[;,·/]/)[0]).slice(0, 20);
}
function arfindStore() {
  try {
    const v = JSON.parse(localStorage.getItem(ARFIND_KEY) || '{}');
    const all = v && typeof v === 'object' ? v : {};
    /* r18 — 예전에 「못 찾음」·AR 0으로 저장해 둔 실패 캐시는 읽는 자리에서 버린다.
       서버를 최신으로 올려도 실패 캐시가 30일 남아 다시 물어보지 않던 문제의 원인 */
    let dirty = false;
    Object.keys(all).forEach(k => {
      const d = all[k] && all[k].d;
      if (!d || !d.found || !(d.bl > 0)) { delete all[k]; dirty = true; }
    });
    if (dirty) { try { localStorage.setItem(ARFIND_KEY, JSON.stringify(all)); } catch (e) {} }
    return all;
  } catch (e) { return {}; }
}
function arfindCached(key) {
  const all = arfindStore(), hit = all[key];
  if (!hit || !hit.at || Date.now() - hit.at > ARFIND_TTL) return null;
  const d = hit.d;
  if (!d || !d.found || !(d.bl > 0)) return null;   /* r18 — 실패 결과는 캐시로 치지 않는다 */
  return d;
}
function arfindSave(key, data) {
  /* r18 — AR을 찾은 결과만 30일 캐시한다 (못 찾음·0은 저장하지 않아 다음에 다시 물어본다) */
  if (!data || !data.found || !(data.bl > 0)) return;
  try {
    const all = arfindStore();
    all[key] = { at: Date.now(), d: data };
    const keys = Object.keys(all);
    /* 300개가 넘으면 오래된 것부터 버린다 (localStorage를 가득 채우지 않게) */
    if (keys.length > 300) {
      keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, keys.length - 300).forEach(k => { delete all[k]; });
    }
    localStorage.setItem(ARFIND_KEY, JSON.stringify(all));
  } catch (e) {}
}
/* 서버에 부탁 — 없으면 null, 못 부르면 { error } */
async function arfindAsk(o) {
  if (!arfindReady()) return null;
  try {
    const r = await serverApi_('arfind', { isbn: normIsbn(o.isbn || '').slice(0, 13), title: o.title || '', author: o.author || '' });
    return (r && r.data) || { found: false };
  } catch (e) {
    const code = (e && e.code) || '';
    /* 옛 스크립트(arfind 없음)면 더 부르지 않고, 링크 안내로 돌아간다 */
    if (code === 'unknown_action') SERVER_KEYS.ar = false;
    return { error: code || 'network' };
  }
}
/* 같은 책을 두 번 묻지 않는다 — 화면을 다시 그리는 길이 겹쳐도 요청은 하나 */
const arfindPending = {};
function arfindAskOnce(o) {
  const key = arfindKey(o);
  if (arfindPending[key]) return arfindPending[key];
  const p = arfindAsk(o).then(d => { delete arfindPending[key]; return d; },
                                  e => { delete arfindPending[key]; throw e; });
  arfindPending[key] = p;
  return p;
}
/* AR BookFind 검색 링크 — 제목 + 지은이를 미리 넣어 준다 */
function arBookFindLink(d) {
  const link = $('btnArFind');
  if (!link) return;
  const q = [d && d.title, d && d.author].filter(Boolean).join(' ').trim();
  link.href = 'https://www.arbookfind.com/Search' + (q ? '?q=' + encodeURIComponent(q) : '');
}
/* 이미 담긴 영어책의 빈 AR(과 `1쪽`으로 잘못 들어간 쪽수)을 내장 표로 채운다 */
function arPagesBroken(r) { return !!r && (Number(r.total) || 0) <= 1 && (Number(r.pages) || 0) <= 1; }
function arFillOne(r, now, noLangOK) {
  /* 빌린 책은 언어 칸이 비어 있을 수 있다 — 한글 제목이 아닌 책만 제목으로 맞춘다 */
  if (!r || r.deleted) return false;
  if (r.lang !== 'en' && !(noLangOK && !r.lang && !isKo(r.title))) return false;
  const needAr = !(r.ar > 0), needPg = arPagesBroken(r);
  if (!needAr && !needPg) return false;
  const got = lookupAR({ isbn: r.isbn, title: r.title, author: r.author });
  if (!got) return false;
  let mine = false;
  if (needAr && got.ar > 0) { r.ar = normAr(got.ar); mine = true; }
  if (needPg && got.pages > 0) {
    r.total = got.pages;
    if (r.status !== 'reading') r.pages = got.pages;
    mine = true;
  }
  if (mine) r.updatedAt = now;
  return mine;
}
async function arBackfill(opts) {
  opts = opts || {};
  /* r18 — 앱을 열 때 예전 AR 조회 실패 캐시(「못 찾음」)를 먼저 버린다 */
  try { arfindStore(); } catch (e) {}
  await arLoad();
  if (!ARDB.map) return { filled: 0 };
  const now = Date.now();
  let filled = 0;
  store.records.forEach(r => { if (arFillOne(r, now)) filled++; });
  store.wish.forEach(w => { if (arFillOne(w, now)) filled++; });
  store.lent.forEach(b => { if (arFillOne(b, now, true)) filled++; });
  if (filled) {
    saveStore();
    try { renderAll(); } catch (e) {}
    queueSync();
    if (!opts.quiet) toast(filled + '권의 영어책 AR을 채웠어요 📗');
  }
  return { filled: filled };
}

/* r17 — 이미 담아 둔 빌린 책·찜한 책·읽은 책의 쪽수 소급 복구.
   예전 파서가 `1 v.`(1권)·`1책`을 1쪽으로 읽어 0쪽·1쪽으로 남은 책을,
   이 기기에 이미 있는 도서관 캐시(d.wj.pages·d.bp.pages) · ISBN 캐시 · 내장 AR 표에서 찾아 채운다.
   (새로 네트워크를 부르지 않고, 2쪽 이상일 때만 고친다) */
function pagesFromCaches(it) {
  const d = libDataOf(it);
  let pg = d ? (realPages(d.wj && d.wj.pages) || realPages(d.bp && d.bp.pages) || 0) : 0;
  if (!pg) {
    const c = getIsbnCached(normIsbn((it && it.isbn) || ''));
    if (c) pg = realPages(c.total);
  }
  if (!pg) {
    try { const a = lookupAR({ isbn: it.isbn, title: it.title, author: it.author }); if (a) pg = realPages(a.pages); } catch (e) {}
  }
  return pg;
}
function recoverPages(quiet) {
  let n = 0;
  const now = Date.now();
  const fix = it => {
    if (!it || it.deleted) return;
    if (realPages(it.pages) || realPages(it.total)) return;
    const pg = pagesFromCaches(it);
    if (!pg) return;
    it.total = pg;
    it.pages = pg;
    it.updatedAt = now;
    n++;
  };
  store.lent.forEach(fix);
  store.wish.forEach(fix);
  /* 읽은 책도 같은 캐시에서 전체 쪽수를 채운다 — 읽는 중인 책의 읽은 쪽수는 건드리지 않는다 */
  store.records.forEach(r => {
    if (!r || r.deleted || realPages(r.total)) return;
    const pg = pagesFromCaches(r);
    if (!pg) return;
    r.total = pg;
    if (r.status !== 'reading') r.pages = pg;
    r.updatedAt = now;
    n++;
  });
  if (n) {
    saveStore();
    try { renderAll(); } catch (e) {}
    queueSync();
    if (!quiet) toast(n + '권의 쪽수를 찾아 채웠어요 📖');
  }
  return n;
}

/* ---------- 기록 모양 (시트와 같은 칸) ---------- */
const fixCover = u => (typeof u === 'string' ? u.trim().replace(/^http:\/\//i, 'https://') : '');

/* v1.0.0 r25 — 📷 표지 사진 직접 올리기
   고른 사진(카메라·갤러리)을 240×340 안으로 비율을 지켜 줄이고 JPEG data URL 로 만든다.
   구글 시트 한 칸 한도(50,000자)를 넘지 않게 1차 품질 0.72 결과가 32,000자를 넘으면 품질·크기를 한 단계씩 낮춰
   항상 35,000자 이하(보통 12,000~25,000자)로 맞춘다. */
const COVER_W = 240, COVER_H = 340, COVER_MAX_CHARS = 35000, COVER_SOFT_CHARS = 25000;
const coverIsData = u => /^data:image\//i.test(String(u || ''));
function compressCoverFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error('no_file')); return; }
    if (file.type && !/^image\//i.test(file.type)) { reject(new Error('not_image')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try { resolve(coverCompressImage_(img)); }
      catch (e) { reject(e); }
      finally { try { URL.revokeObjectURL(url); } catch (e) {} }
    };
    img.onerror = () => { try { URL.revokeObjectURL(url); } catch (e) {} reject(new Error('decode')); };
    img.src = url;
  });
}
function coverCompressImage_(img) {
  const iw = img.naturalWidth || img.width || 0, ih = img.naturalHeight || img.height || 0;
  if (!iw || !ih) throw new Error('decode');
  let scale = Math.min(1, COVER_W / iw, COVER_H / ih);
  const make = () => {
    const w = Math.max(1, Math.round(iw * scale)), h = Math.max(1, Math.round(ih * scale));
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    return cv;
  };
  let cv = make(), out = '';
  const qualities = [0.72, 0.62, 0.54, 0.46, 0.38, 0.3];
  for (let round = 0; round < 8; round++) {
    for (const q of qualities) {
      out = cv.toDataURL('image/jpeg', q);
      if (out.length <= COVER_SOFT_CHARS) return out;
    }
    if (out.length <= COVER_MAX_CHARS) return out;
    scale *= 0.82;
    if (Math.round(iw * scale) < 48 || Math.round(ih * scale) < 48) break;
    cv = make();
  }
  for (const q of [0.5, 0.4, 0.3, 0.2, 0.1]) {
    out = cv.toDataURL('image/jpeg', q);
    if (out.length <= COVER_MAX_CHARS) return out;
  }
  throw new Error('too_big');
}
/* 서버(Apps Script) 버전 비교 — 3.3.2(r31)부터 data:image 표지·표지 지우기를 시트가 안다 */
function apiAtLeast(v, want) {
  const a = String(v || '').split('.').map(Number), b = String(want).split('.').map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] || 0, y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return true;
}
function normTagList(t) {
  const arr = Array.isArray(t) ? t : String(t || '').split(',');
  return arr.map(x => String(x || '').trim().replace(/^#/, '')).filter(Boolean).slice(0, 3);
}
const S2_INDEP_OK = { solo: 1, help: 1, together: 1 };
const S2_DIFF_OK = { veryeasy: 1, easy: 1, hard: 1, veryhard: 1 };
const s2Indep = v => (S2_INDEP_OK[v] ? v : '');
const s2Diff = v => (S2_DIFF_OK[v] ? v : '');
const s2Dens = v => { const n = Math.round(Number(v) || 0); return n >= 1 && n <= 5 ? n : 0; };

function normRecord(r) {
  if (!r || typeof r !== 'object' || typeof r.title !== 'string') return null;
  return {
    id: String(r.id || ('r' + Math.random().toString(36).slice(2, 10))),
    title: String(r.title).slice(0, 90),
    author: String(r.author || '').slice(0, 70),
    isbn: normIsbn(r.isbn || '').slice(0, 13),
    total: Math.max(0, Math.min(9999, Math.round(Number(r.total) || 0))),
    pages: Math.max(0, Math.min(9999, Math.round(Number(r.pages) || 0))),
    status: r.status === 'reading' ? 'reading' : 'done',
    lang: r.lang === 'en' ? 'en' : 'ko',
    genre: GENRE_MAP[r.genre] ? r.genre : 'etc',
    date: normDateKind(r.date),
    cover: fixCover(r.cover),
    coverClearedAt: Number(r.coverClearedAt) || 0,
    ar: normAr(r.ar),
    indep: s2Indep(r.indep),
    diff: s2Diff(r.diff),
    density: s2Dens(r.density),
    tags: normTagList(r.tags),
    createdAt: Number(r.createdAt) || Date.now(),
    updatedAt: Number(r.updatedAt) || Number(r.createdAt) || Date.now(),
    deleted: !!r.deleted
  };
}
function normWish(w) {
  if (!w || typeof w !== 'object' || typeof w.title !== 'string' || !w.title.trim()) return null;
  return {
    id: String(w.id || ('w' + Math.random().toString(36).slice(2, 10))),
    title: String(w.title).slice(0, 90),
    author: String(w.author || '').slice(0, 70),
    isbn: normIsbn(w.isbn || '').slice(0, 13),
    /* r15 — 찜한 책도 쪽수를 기억해 두면 빌린 책으로 옴길 때 그대로 쓴다 */
    total: Math.max(0, Math.min(9999, Math.round(Number(w.total) || 0))),
    pages: Math.max(0, Math.min(9999, Math.round(Number(w.pages) || Number(w.total) || 0))),
    lang: w.lang === 'en' ? 'en' : (w.lang === 'ko' ? 'ko' : ''),
    cover: fixCover(w.cover),
    coverClearedAt: Number(w.coverClearedAt) || 0,
    ar: normAr(w.ar),
    note: String(w.note || '').slice(0, 20),
    createdAt: Number(w.createdAt) || Date.now(),
    updatedAt: Number(w.updatedAt) || Number(w.createdAt) || Date.now(),
    deleted: !!w.deleted
  };
}
function normLent(b) {
  if (!b || typeof b !== 'object' || typeof b.title !== 'string' || !b.title.trim()) return null;
  return {
    id: String(b.id || ('b' + Math.random().toString(36).slice(2, 10))),
    title: String(b.title).slice(0, 90),
    author: String(b.author || '').slice(0, 70),
    isbn: normIsbn(b.isbn || '').slice(0, 13),
    cover: fixCover(b.cover),
    coverClearedAt: Number(b.coverClearedAt) || 0,
    ar: normAr(b.ar),
    /* r16 — 빌린 책도 언어·장르를 기억한다 (빈 값은 '모름'으로 남겨 두고 화면에서 채운다) */
    lang: b.lang === 'en' ? 'en' : (b.lang === 'ko' ? 'ko' : ''),
    genre: GENRE_MAP[b.genre] ? b.genre : '',
    lib: normLib(b.lib),
    due: parseSyncDate(b.due) || '',
    /* r15 — 빌린 책도 쪽수를 기억한다 (담을 때 가져온 쪽수가 여기서 살아남아야 「다 읽었어요」 기록이 맞는다) */
    total: Math.max(0, Math.min(9999, Math.round(Number(b.total) || 0))),
    pages: Math.max(0, Math.min(9999, Math.round(Number(b.pages) || Number(b.total) || 0))),
    createdAt: Number(b.createdAt) || Date.now(),
    updatedAt: Number(b.updatedAt) || Number(b.createdAt) || Date.now(),
    deleted: !!b.deleted
  };
}

/* ---------- 저장소 ---------- */
const store = { records: [], wish: [], lent: [] };
let storageOK = true;

function loadStore() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p && Array.isArray(p.records)) store.records = p.records.map(normRecord).filter(Boolean);
    if (p && Array.isArray(p.wish)) store.wish = p.wish.map(normWish).filter(x => x && !x.deleted);
    if (p && Array.isArray(p.lent)) store.lent = p.lent.map(normLent).filter(x => x && !x.deleted);
  } catch (e) {
    storageOK = false;
    console.warn('저장된 기록을 읽지 못했어요', e);
  }
}
function saveStore() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ v: 2, records: store.records, wish: store.wish, lent: store.lent }));
    return true;
  } catch (e) {
    storageOK = false;
    toast('저장 공간을 쓸 수 없어요 · 브라우저 설정을 확인해 주세요');
    return false;
  }
}
function readGraves() {
  try {
    const v = JSON.parse(localStorage.getItem(GRAVE_KEY) || '{}');
    const cut = Date.now() - 30 * 86400000;
    const pick = k => (Array.isArray(v[k]) ? v[k] : []).filter(x => x && x.id && (Number(x.updatedAt) || 0) >= cut);
    return { wish: pick('wish'), lent: pick('lent') };
  } catch (e) { return { wish: [], lent: [] }; }
}
function writeGraves(g) { try { localStorage.setItem(GRAVE_KEY, JSON.stringify(g)); } catch (e) {} }
function markGrave(kind, item) {
  if (!item || !item.id) return;
  const g = readGraves();
  g[kind] = g[kind].filter(x => x.id !== item.id);
  g[kind].push(Object.assign({}, item, { deleted: true, updatedAt: Date.now() }));
  if (g[kind].length > 300) g[kind] = g[kind].slice(-300);
  writeGraves(g);
}

/* ---------- 설정 ---------- */
const DEFAULT_SETTINGS = {
  yearGoal: 0,
  autoSync: true,
  lock: { on: false, pin: '', pattern: '', mode: 'both' }
};
let SETTINGS = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
function normYearGoal(v) { const n = Math.round(Number(v) || 0); return n > 0 ? clamp(n, 1, 3000) : 0; }
function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SET_KEY) || '{}');
    SETTINGS = Object.assign(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), raw || {});
    SETTINGS.lock = Object.assign({ on: false, pin: '', pattern: '', mode: 'both' }, (raw && raw.lock) || {});
    SETTINGS.yearGoal = normYearGoal(SETTINGS.yearGoal);
    SETTINGS.autoSync = SETTINGS.autoSync !== false;
    if (!['both', 'pin', 'pattern'].includes(SETTINGS.lock.mode)) SETTINGS.lock.mode = 'both';
    SETTINGS.lock.pin = String(SETTINGS.lock.pin || '').replace(/\D/g, '').slice(0, 8);
    SETTINGS.lock.pattern = String(SETTINGS.lock.pattern || '').replace(/\D/g, '').slice(0, 9);
  } catch (e) { SETTINGS = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)); }
}
function saveSettings() {
  try { localStorage.setItem(SET_KEY, JSON.stringify(SETTINGS)); } catch (e) {}
}

/* ---------- 화면 상태 ---------- */
const ui = {
  tab: 'rec',
  sort: 'recent',
  genre: 'all',
  query: '',
  wishSeg: 'wish',
  wishFilter: 'all',
  lentFilter: 'all',
  others: {},
  statsYear: String(new Date().getFullYear()),
  item: null,          /* 고치는 중인 책 {kind, item} */
  draft: null,
  dateMode: 'day',
  libBusy: false,
  lastLibAt: 0,
  findBusy: false
};
/* 2026-12-18 — 보던 화면(탭·정렬·장르·필터)은 sessionStorage 에 둔다(사용자: "모든 앱은 종료했다가
   새로 열면 가장 기본적인 홈화면을 열도록 해"). 같은 창에서 새로고침하면 그대로지만, 앱을 끝까지
   닫았다 새로 열면 늘 기록 탭부터. 책 기록·찜·빌린 책·설정은 그대로 localStorage 다. */
function saveUi() {
  try {
    sessionStorage.setItem(UI_KEY, JSON.stringify({
      tab: ui.tab, sort: ui.sort, genre: ui.genre,
      wishSeg: ui.wishSeg, wishFilter: ui.wishFilter, lentFilter: ui.lentFilter, statsYear: ui.statsYear
    }));
  } catch (e) {}
}
function loadUi() {
  try {
    const p = JSON.parse(sessionStorage.getItem(UI_KEY) || '{}');
    if (p && ['rec', 'wish', 'stats', 'set'].includes(p.tab)) ui.tab = p.tab;
    if (p && ['recent', 'old', 'title', 'pages'].includes(p.sort)) ui.sort = p.sort;
    if (p && typeof p.genre === 'string') ui.genre = p.genre;
    if (p && ['wish', 'lent'].includes(p.wishSeg)) ui.wishSeg = p.wishSeg;
    if (p && WISH_VIEWS.includes(p.wishFilter)) ui.wishFilter = p.wishFilter;   /* r32 — 찜한 책 칩(전체·한글·영어·잠원·반포·타도서관) */
    if (p && LENT_VIEWS.includes(p.lentFilter)) ui.lentFilter = p.lentFilter;   /* r32 — 빌린 책 칩(전체·한글·영어·읽음·반납 임박) · 예전 도서관 칩 값은 「전체」로 */
    if (p && /^\d{4}$/.test(String(p.statsYear || ''))) ui.statsYear = String(p.statsYear);
  } catch (e) {}
}

/* ---------- 토스트 ---------- */
let toastT = null;
function toast(msg) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add('on'));
  clearTimeout(toastT);
  toastT = setTimeout(() => {
    t.classList.remove('on');
    setTimeout(() => { t.hidden = true; }, 220);
  }, 2200);
}

/* =========================================================
   구글 시트 동기화 — 태블릿과 같은 Apps Script(/exec)를 씁니다
   요청: { v:2, app, passcode, action:'sync', records, wishlist, borrowed }
   응답: { ok:true, records, wishlist, borrowed, settings, warnings }
   ========================================================= */
function getSyncUrl() { try { return (localStorage.getItem(SYNC_URL_KEY) || '').trim(); } catch (e) { return ''; } }
function setSyncUrl(u) { try { if (u) localStorage.setItem(SYNC_URL_KEY, u); else localStorage.removeItem(SYNC_URL_KEY); } catch (e) {} }
function getPass() { try { return (localStorage.getItem(PASS_KEY) || '').trim(); } catch (e) { return ''; } }
function setPass(p) { try { if (p) localStorage.setItem(PASS_KEY, p); else localStorage.removeItem(PASS_KEY); } catch (e) {} }
function getLastSync() { try { return Number(localStorage.getItem(LAST_SYNC_KEY)) || 0; } catch (e) { return 0; } }
function setLastSync(t) { try { localStorage.setItem(LAST_SYNC_KEY, String(t || 0)); } catch (e) {} }
const syncConfigured = () => !!getSyncUrl() && !!getPass();

class SyncError extends Error {
  constructor(code, msg) { super(msg || code || 'sync_failed'); this.name = 'SyncError'; this.code = code || 'sync_failed'; }
}
async function syncPost_(body, ms) {
  const url = getSyncUrl();
  if (!url) throw new SyncError('no_url');
  const pass = getPass();
  if (!pass) throw new SyncError('no_passcode');
  const payload = Object.assign({ v: 2, app: VERSION, passcode: pass }, body || {});
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms || 25000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: c.signal,
      redirect: 'follow',
      cache: 'no-store'
    });
    if (!res.ok) throw new SyncError('http_' + res.status);
    let data = null;
    try { data = await res.json(); } catch (e) { throw new SyncError('bad_json'); }
    if (!data || data.ok !== true) {
      const err = new SyncError((data && data.error) || 'sync_failed');
      err.message = (data && data.message) || err.message;
      throw err;
    }
    return data;
  } catch (e) {
    if (e instanceof SyncError) throw e;
    if (e && e.name === 'AbortError') throw new SyncError('timeout');
    throw new SyncError('network');
  } finally {
    clearTimeout(t);
  }
}
function syncErrorText(code) {
  if (code === 'unauthorized') return '가족 동기화 암호가 맞지 않아요';
  if (code === 'setup_required') return 'Apps Script에 암호(setupSecurity)를 먼저 정해 주세요';
  if (code === 'too_many_attempts') return '암호를 여러 번 틀렸어요 · 잠시 뒤 다시 해 주세요';
  if (code === 'busy') return '다른 기기가 동기화 중이에요 · 잠시 뒤 다시 해 주세요';
  if (code === 'no_passcode') return '가족 동기화 암호를 넣어 주세요';
  if (code === 'sheet_unavailable') return '구글 시트를 열지 못했어요 · 잠시 뒤 다시 해 주세요';
  if (code === 'network' || code === 'timeout') return '인터넷이 잠시 끊겼어요 · 이 폰 기록은 그대로 있어요';
  return '동기화 주소를 다시 확인해 주세요';
}
function updateSyncBadge(state) {
  const pill = $('syncPill'), txt = $('syncTxt'), badge = $('syncBadge');
  const st = $('syncState'), stTxt = $('syncStateTxt');
  if (!pill) return;
  const configured = syncConfigured();
  pill.classList.remove('off', 'err', 'busy');
  let label = '시트 동기화';
  if (!configured) { pill.classList.add('off'); label = '시트 동기화'; }
  else if (state === 'syncing') { pill.classList.add('busy'); label = '동기화 중'; }
  else if (state === 'err') { pill.classList.add('err'); label = '연동 오류'; }
  else { label = '시트 동기화'; }
  txt.textContent = label;
  pill.title = configured ? label : '설정에서 구글 시트를 연동해 주세요';
  if (badge) {
    badge.textContent = !configured ? '미연동' : (state === 'err' ? '오류' : (state === 'syncing' ? '동기화 중' : '연동됨'));
  }
  if (st && stTxt) {
    st.classList.remove('ok', 'err');
    if (!configured) { stTxt.textContent = '아직 연동하지 않았어요 · 주소와 암호를 넣어 주세요'; }
    else if (state === 'syncing') { stTxt.textContent = '시트와 맞추는 중이에요…'; }
    else if (state === 'err') { st.classList.add('err'); stTxt.textContent = '마지막 동기화가 안 됐어요 · 주소·암호를 확인해 주세요'; }
    else {
      st.classList.add('ok');
      const t = getLastSync();
      stTxt.textContent = t ? '마지막 동기화 ' + hhmm(t) : '연동됨 · 아직 맞춘 적이 없어요';
    }
  }
}

let syncBusy = false, syncTimer = null, syncSeq = 0;

/* 시트에서 받은 찜·빌린 책을 이 폰에 맞춘다 (구버전 스크립트가 안 돌려주면 그대로 둠) */
function mergeShelf(kind, server, trustClear) {
  if (!Array.isArray(server)) return false;
  const g = readGraves();
  const graveIds = new Set(g[kind].map(x => x.id));
  const local = kind === 'wish' ? store.wish : store.lent;
  const localById = new Map(local.map(x => [x.id, x]));
  const out = [];
  const seen = new Set();
  server.forEach(s => {
    const n = kind === 'wish' ? normWish(s) : normLent(s);
    if (!n) return;
    seen.add(n.id);
    if ((s && s.deleted) || n.deleted || graveIds.has(n.id)) return;
    const l = localById.get(n.id);
    if (l) {
      /* r25 — 새 스크립트(3.3.2+)가 더 새 기록으로 빈 표지를 돌려주면 다른 기기에서 표지를 지운 것이다 */
      const serverCleared = !!trustClear && !n.cover && (Number(n.updatedAt) || 0) >= (Number(l.updatedAt) || 0) && (!!l.cover || !!l.coverClearedAt);
      if (!n.cover && l.cover && !serverCleared) n.cover = l.cover;
      if (serverCleared) n.coverClearedAt = l.coverClearedAt || Date.now();
      if (!n.isbn && l.isbn) n.isbn = l.isbn;
      /* r15 — 시트가 아직 쪽수를 저장하지 않아도 이 폰에 있던 쪽수는 잃지 않는다 */
      if (!(n.pages > 0) && l.pages > 0) { n.pages = l.pages; if (!(n.total > 0)) n.total = l.total || l.pages; }
      if (!(n.total > 0) && l.total > 0) n.total = l.total;
      /* r16 — 시트가 아직 언어·장르·AR을 저장하지 않아도 이 폰 값은 지우지 않는다 */
      if (kind === 'lent') {
        if (!n.lang && l.lang) n.lang = l.lang;
        if (!n.genre && l.genre) n.genre = l.genre;
      }
      if (!(n.ar > 0) && l.ar > 0) n.ar = l.ar;
      if (kind === 'lent' && !n.due && l.due) n.due = l.due;
    }
    out.push(n);
  });
  local.forEach(l => { if (!seen.has(l.id)) out.push(l); });
  const changed = out.length !== local.length ||
    out.some((x, i) => !local[i] || local[i].id !== x.id || local[i].updatedAt !== x.updatedAt);
  if (kind === 'wish') store.wish = out; else store.lent = out;
  const done = new Set(server.filter(s => s && s.deleted).map(s => String(s.id)));
  if (done.size) {
    const gg = readGraves();
    gg[kind] = gg[kind].filter(x => !done.has(x.id));
    writeGraves(gg);
  }
  return changed;
}

async function syncBooks(silent) {
  const url = getSyncUrl();
  if (!url) {
    if (!silent) { setTab('set'); setTimeout(() => { const el = $('inSyncUrl'); if (el) el.focus(); }, 120); toast('설정에서 시트 주소를 먼저 넣어 주세요'); }
    return false;
  }
  if (!getPass()) {
    if (!silent) { setTab('set'); setTimeout(() => { const el = $('inPass'); if (el) el.focus(); }, 120); toast('가족 동기화 암호를 넣어 주세요'); }
    return false;
  }
  if (syncBusy) return false;
  syncBusy = true;
  const seq = ++syncSeq;
  if (!silent) updateSyncBadge('syncing');   /* r23 — 15초 자동 동기화·복귀 동기화는 버튼 글자를 바꾸지 않는다 (깜빡임 방지) */
  let needsPush = false;
  const visibleBefore = store.records.filter(r => !r.deleted).length;
  const shelfBefore = store.wish.filter(x => !x.deleted).length + store.lent.filter(x => !x.deleted).length;
  try {
    const graves = readGraves();
    const sentIds = new Set(store.records.map(r => r.id));
    const data = await syncPost_({
      action: 'sync',
      records: store.records,
      wishlist: store.wish.concat(graves.wish),
      borrowed: store.lent.concat(graves.lent)
    });
    if (seq !== syncSeq) return false;
    if (!data || !Array.isArray(data.records)) throw new SyncError('sync_failed');
    /* r25 — 3.3.2(r31)+ 스크립트는 data:image 표지·표지 지우기(coverClearedAt)를 시트에 담는다 */
    const trustClear = apiAtLeast(data.api, '3.3.2');

    const localNow = store.records;
    const localById = new Map(localNow.map(r => [r.id, r]));
    const fromServer = data.records.map(s => {
      const n = normRecord(s);
      if (!n) return null;
      const l = localById.get(n.id);
      if (l) {
        if ((Number(l.updatedAt) || 0) > (Number(n.updatedAt) || 0)) { needsPush = true; return l; }
        const serverCleared = trustClear && !n.cover && (Number(n.updatedAt) || 0) >= (Number(l.updatedAt) || 0) && (!!l.cover || !!l.coverClearedAt);
        if (!n.cover && l.cover && !serverCleared) n.cover = l.cover;
        if (serverCleared) n.coverClearedAt = l.coverClearedAt || Date.now();
        if (!(n.total > 0) && l.total > 0) n.total = l.total;
        if (!n.isbn && l.isbn) n.isbn = l.isbn;
        ['indep', 'diff', 'density', 'tags'].forEach(f => {
          const has = s && Object.prototype.hasOwnProperty.call(s, f);
          const val = l[f];
          const filled = Array.isArray(val) ? val.length > 0 : (val !== '' && val !== 0 && val != null);
          if (!has && filled) n[f] = val;
        });
      }
      return n;
    }).filter(Boolean);
    const serverIds = new Set(fromServer.map(r => r.id));
    /* 응답을 기다리는 사이 이 폰에서 새로 담은 책은 지우지 않고 한 번 더 올린다 */
    const keepLocal = localNow.filter(l => !serverIds.has(l.id));
    if (keepLocal.length) needsPush = true;
    const beforeSig = store.records.map(r => r.id + '|' + r.updatedAt).sort().join(';');
    store.records = fromServer.concat(keepLocal);
    const afterSig = store.records.map(r => r.id + '|' + r.updatedAt).sort().join(';');
    if (data.settings && typeof data.settings === 'object') {
      if (typeof data.settings.hasNl === 'boolean') SERVER_KEYS.nl = data.settings.hasNl;
      if (typeof data.settings.hasKakao === 'boolean') SERVER_KEYS.kakao = data.settings.hasKakao;
    }
    const changedWish = mergeShelf('wish', data.wishlist, trustClear);
    const changedLent = mergeShelf('lent', data.borrowed, trustClear);
    /* r12: 동기화로 들어온 영어책의 빈 AR도 내장 표로 채운다 */
    setTimeout(() => { arBackfill({ quiet: true }).then(() => recoverPages(true), () => recoverPages(true)); }, 60);
    saveStore();
    setLastSync(Date.now());
    updateSyncBadge('ok');
    if (beforeSig !== afterSig || changedWish || changedLent || !silent) {
      renderAll();
    }
    const visibleAfter = store.records.filter(r => !r.deleted).length;
    const shelfAfter = store.wish.filter(x => !x.deleted).length + store.lent.filter(x => !x.deleted).length;
    if (!silent) toast('시트와 맞췄어요 ☁️');
    else if (visibleAfter > visibleBefore || shelfAfter > shelfBefore) toast('다른 기기에서 담은 책을 받아왔어요 ☁️');
    if (Array.isArray(data.warnings) && data.warnings.length) needsPush = true;
    return true;
  } catch (e) {
    console.warn('sync failed', (e && e.code) || e);
    updateSyncBadge('err');
    const code = (e && e.code) || 'error';
    if (!silent) toast(syncErrorText(code));
    if (code === 'unauthorized' || code === 'setup_required') { setTab('set'); }
    return false;
  } finally {
    syncBusy = false;
    if (needsPush) queueSync();
    else maybeSwReload();   /* r31 — 동기화를 끝냈으면 미뤄 둔 새 판 반영 */
  }
}
function queueSync() {
  if (!syncConfigured() || !SETTINGS.autoSync) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { syncTimer = null; syncBooks(true); }, 500);
}

/* =========================================================
   서초구립도서관 — 잠원·반포 + 나머지 8곳 청구기호·대출 여부
   ========================================================= */
const SEOCHO_API = 'https://www.seocholib.or.kr/api/search/seocho';
const SEOCHO_SEARCH = 'https://www.seocholib.or.kr/search?searchKeyword=';
const LIB_ALL = [
  { code: 'AA', name: '반포' },
  { code: 'BE', name: '잠원' },
  { code: 'AC', name: '내곡' },
  { code: 'AE', name: '양재' },
  { code: 'AF', name: '청소년' },
  { code: 'AH', name: '방배숲' },
  { code: 'AI', name: '우면' },
  { code: 'AD', name: '그림책' },
  { code: 'BB', name: '서이' },
  { code: 'BN', name: '방배' }
];
const SEOCHO_OTHER = ['AC', 'AE', 'AF', 'AH', 'AI', 'AD', 'BB', 'BN'];
const LIB_INFO = {
  wj: { code: 'BE', name: '잠원도서관', short: '잠원' },
  bp: { code: 'AA', name: '서초구립반포도서관', short: '반포' },
  il: { code: '', name: '상호대차', short: '상호대차' },
  etc: { code: '', name: '기타', short: '기타' }
};
/* r14 — 빌린 책을 어느 도서관에서 빌렸는지 (태블릿 「루카의 서재」와 같은 시트 `lib` 칸)
   저장값은 태블릿과 똑같이 wj · bp · il, 기타는 etc. 화면에는 잠원 · 반포 · 상호대차 · 기타로 보여 준다. */
/* 어떤 값이 들어와도 절대 터지지 않는 lib 정리 — 시트·다른 기기에서 온 모르는 값도 그대로 살려 둔다 */
function normLib(v) {
  const s = String(v == null ? '' : v).trim().replace(/[\u0000-\u001f]/g, '').slice(0, 12);
  if (!s) return '';
  const low = s.toLowerCase();
  if (low === 'wj' || low === 'be' || s === '잠원' || s === '잠원도서관') return 'wj';
  if (low === 'bp' || low === 'aa' || s === '반포' || s === '서초구립반포도서관') return 'bp';
  if (low === 'il' || s === '상호대차') return 'il';
  if (low === 'etc' || low === 'other' || s === '기타') return 'etc';
  return s;
}
/* 배지에 쓸 이름 — 모르는 값이면 들어온 값을 그대로(잘라서) 보여 준다.
   r19 — 도서관을 고르지 않은 빈 값은 「전체」 칸이 아니라 「기타」 칸의 책이므로 기타로 보여 준다. */
function libLabel(v) {
  const k = normLib(v);
  if (!k) return '기타';
  return (LIB_INFO[k] && LIB_INFO[k].short) || String(k).slice(0, 10);
}
/* v1.0.0 r32 — 📖 찜한 책 칩 한 줄 그룹: 전체 · 한글 · 영어 · 잠원 · 반포 · 타도서관 (+권수 · 하나만 고른다)
   · 한글/영어 — 제목과 저장된 lang으로 가른 언어(bookLangGuess · 태블릿 r43과 같은 규칙)
   · 잠원/반포 — 지금 그 도서관에서 대출가능(d.wj·d.bp의 loan에 「대출가능」)인 찜한 책만 (카드에 청구기호 표시)
   · 타도서관 — 잠원·반포 밖 다른 서초 도서관(d.others)에서 대출가능인 찜한 책만
   권수는 언제나 찜한 책 전체에서 센다 — 칩을 골라도 다른 칩의 숫자는 그대로 보인다. */
const WISH_VIEWS = ['all', 'ko', 'en', 'wj', 'bp', 'others'];
const WISH_LIB_VIEWS = ['wj', 'bp', 'others'];
const WISH_VIEW_LABEL = { ko: '한글', en: '영어', wj: '잠원', bp: '반포', others: '타도서관' };
/* v1.0.0 r32 — 📚 빌린 책 칩 한 줄 그룹: 전체 · 한글 · 영어 · 읽음 · 반납 임박 (+권수 · 하나만 고른다)
   · 읽음 — 다 읽은 빌린 책(lentIsRead · 카드의 「✓ 반납 예정 (다 읽음)」과 같은 판정)
   · 반납 임박 — 상단 「반납 임박 N권」 배지(dueSoonList)와 같은 기준: 반납일이 D-3 이내(오늘·연체 포함 · D-4 제외)
   권수는 언제나 빌린 책 전체에서 센다. */
const LENT_VIEWS = ['all', 'ko', 'en', 'read', 'due'];
const LIB_TTL = 24 * 60 * 60 * 1000;
const libCodeName = code => (LIB_ALL.find(L => L.code === code) || { name: code }).name;
const COVER_PLACEHOLDER = /no-image|no_image|noimg|no_img|blank\.gif|spacer|default_cover/i;

function libKey(it) {
  const isbn = normIsbn((it && it.isbn) || '');
  return isbn ? 'i:' + isbn : 't:' + flatQ((it && it.title) || '');
}
function readLibCacheAll() {
  try { const v = JSON.parse(localStorage.getItem(LIB_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; }
  catch (e) { return {}; }
}
function getLibCached(key) {
  const e = readLibCacheAll()[key];
  if (!e || !e.d) return null;
  const old = !Array.isArray(e.d.others);
  return { data: e.d, at: e.t, stale: old || (Date.now() - (e.t || 0)) > LIB_TTL };
}
function putLibCache(key, data) {
  try {
    const all = readLibCacheAll();
    all[key] = { t: Date.now(), d: data };
    const keys = Object.keys(all);
    if (keys.length > 150) {
      keys.sort((a, b) => (all[a].t || 0) - (all[b].t || 0)).slice(0, keys.length - 150).forEach(k => delete all[k]);
    }
    localStorage.setItem(LIB_KEY, JSON.stringify(all));
  } catch (e) {}
}
async function fetchJSON(url, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms || 9000);
  try {
    const res = await fetch(url, { signal: c.signal, cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}
async function fetchPOSTJSON(url, body, ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms || 9000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: c.signal,
      cache: 'no-store'
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally { clearTimeout(t); }
}

async function seochoSearch(keyword) {
  const codes = LIB_ALL.map(L => L.code);
  const all = [];
  const hasLib = code => all.some(b => b.manageCode === code && String(b.callNo || '').trim());
  for (let page = 1; page <= 2; page++) {
    const res = await fetch(SEOCHO_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ searchKeyword: keyword, pubFormCode: 'ALL', page: page, display: 100, manageCode: codes })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    const list = (j && j.contents && Array.isArray(j.contents.bookList)) ? j.contents.bookList : [];
    all.push.apply(all, list);
    const total = Number(j && j.contents && j.contents.totalCount) || 0;
    if (!list.length || all.length >= total) break;
    if (hasLib('AA') && hasLib('BE')) break;
  }
  return all;
}
function libScore(c, item) {
  let s = 0;
  if (c.callNo) s += 4;
  if (/대출가능/.test(c.loan)) s += 2;
  const ft = flatQ(item.title), ct = flatQ(c.title);
  if (ft && ct && (ct.indexOf(ft) >= 0 || ft.indexOf(ct) >= 0)) s += 3;
  if (normIsbn(item.isbn) && normIsbn(item.isbn) === normIsbn(c.isbn)) s += 3;
  if (c.shelf) s += 1;
  return s;
}
async function lookupLibrary(item, force) {
  const key = libKey(item);
  if (!force) {
    const hit = getLibCached(key);
    if (hit && !hit.stale) return hit.data;
  }
  let list = [];
  const isbn = normIsbn(item.isbn || '');
  if (isbn) {
    try { list = await seochoSearch(isbn); } catch (e) { list = []; }
  }
  const hasLib = code => list.some(b => b.manageCode === code && String(b.callNo || '').trim());
  if (!list.length || !hasLib('BE') || !hasLib('AA')) {
    const titleQ = String(item.title || '').replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
    if (titleQ) {
      try { list = list.concat(await seochoSearch(titleQ)); } catch (e) {}
    }
  }
  const out = { at: Date.now(), wj: null, bp: null, count: list.length, others: [] };
  const others = {};
  list.forEach(b => {
    const code = String(b.manageCode || '');
    const k = code === 'AA' ? 'bp' : (code === 'BE' ? 'wj' : null);
    const cand = {
      callNo: String(b.callNo || '').trim(),
      shelf: String(b.shelfLocName || '').trim(),
      loan: String(b.loanStatus || '').trim(),
      work: String(b.workingStatus || '').trim(),
      due: String(b.returnPlanDate || '').trim(),
      key: String(b.bookKey || '').trim(),
      pages: parsePagesText(b.page),   /* r17 — `1 v.`(권수)를 1쪽으로 읽지 않는다 */
      title: stripTags(b.title),
      isbn: String(b.isbn || '').trim()
    };
    if (!cand.callNo) return;
    if (k) {
      if (!out[k] || libScore(cand, item) > libScore(out[k], item)) out[k] = cand;
      return;
    }
    if (SEOCHO_OTHER.indexOf(code) < 0) return;
    if (!others[code] || libScore(cand, item) > libScore(others[code], item)) others[code] = cand;
  });
  out.others = Object.keys(others).map(code => ({
    code: code,
    name: libCodeName(code),
    callNo: others[code].callNo,
    shelf: others[code].shelf,
    loan: others[code].loan,
    due: others[code].due,
    key: others[code].key
  })).sort((a, b) => {
    const ao = /대출가능/.test(a.loan) ? 0 : 1;
    const bo = /대출가능/.test(b.loan) ? 0 : 1;
    if (ao !== bo) return ao - bo;
    return SEOCHO_OTHER.indexOf(a.code) - SEOCHO_OTHER.indexOf(b.code);
  });
  putLibCache(key, out);
  return out;
}

/* =========================================================
   도서 정보 — 서초구립 · 국립중앙도서관(서버) · Google Books · Open Library · 카카오(서버)
   ========================================================= */
let SERVER_KEYS = { nl: null, kakao: null, ar: null };   /* ar: AR BookFind 조회(op arfind) 지원 여부 — 모르면 null */
const nlReady = () => SERVER_KEYS.nl !== false;
const kakaoReady = () => SERVER_KEYS.kakao !== false;
async function serverApi_(op, params) {
  return await syncPost_(Object.assign({ action: 'api', op: op }, params || {}), 25000);
}
async function safe(p) { try { return await p; } catch (e) { console.warn('조회 실패', (e && e.code) || e); return null; } }

function parseSeocho(b, isbn) {
  const title = cleanSeochoTitle(b.title);
  if (!title) return null;
  const total = /^\s*\d+\s*책/.test(String(b.page || '')) ? 0 : parsePagesText(b.page);
  const cover = httpsUrl(b.coverUrl);
  const langText = String(b.textLang || '');
  return {
    title: title,
    author: cleanSeochoAuthor(b.author),
    isbn: normIsbn(b.isbn || isbn).slice(0, 13) || isbn,
    total: total,
    cover: COVER_PLACEHOLDER.test(cover) ? '' : cover,
    publisher: String(b.publisher || '').trim(),
    classNo: String(b.classNo || '').trim(),
    lang: /영어/.test(langText) ? 'en' : (/한국어/.test(langText) ? 'ko' : (isKo(title) ? 'ko' : 'en')),
    subjects: [String(b.classNoLdesc || ''), String(b.classNoMdesc || ''), String(b.classNoSdesc || '')].filter(Boolean),
    genre: genreFromKdc(b.classNo, title, total)
  };
}
async function seochoByIsbn(isbn) {
  const j = await fetchPOSTJSON(SEOCHO_API, { searchKeyword: isbn }, 9000);
  const list = (j && j.contents && Array.isArray(j.contents.bookList)) ? j.contents.bookList : [];
  const exact = list.filter(b => normIsbn(b.isbn || '') === isbn);
  if (!exact.length) return null;
  const near = b => (b && (b.manageCode === 'AA' || b.manageCode === 'BE')) ? 1 : 0;
  const hasCover = b => !!String(b.coverUrl || '') && !COVER_PLACEHOLDER.test(String(b.coverUrl));
  const pages = b => /^\s*\d+\s*책/.test(String(b.page || '')) ? 0 : parsePagesText(b.page);
  /* r17 — 쪽수가 진짜로 있는 소장본을 가장 먼저 고른다.
     예전에는 표지 → `>0` 순서라 `1 v.`(1쪽)를 쪽수 있는 책으로 착각해 1쪽을 골랐다
     (예: Harvey Slumfenburger's Christmas Present — 반포 `1v.` · 양재 `[48] p.`). */
  exact.sort((a, b) =>
    (pages(b) > 0 ? 1 : 0) - (pages(a) > 0 ? 1 : 0) ||
    (hasCover(b) ? 1 : 0) - (hasCover(a) ? 1 : 0) ||
    near(b) - near(a) ||
    pages(b) - pages(a));
  const best = exact[0];
  const out = parseSeocho(best, isbn);
  /* 고른 소장본에 표지가 없으면 같은 책 다른 소장본의 표지를 빌려 온다 */
  if (out && !out.cover) {
    const withCover = exact.find(hasCover);
    if (withCover) { const c = httpsUrl(withCover.coverUrl); if (!COVER_PLACEHOLDER.test(c)) out.cover = c; }
  }
  return out;
}
async function seochoListByTitle(q) {
  const j = await fetchPOSTJSON(SEOCHO_API, { searchKeyword: String(q).slice(0, 80) }, 9000);
  const list = (j && j.contents && Array.isArray(j.contents.bookList)) ? j.contents.bookList : [];
  const seen = new Map();
  const order = [];
  list.forEach(b => {
    const id = String(b.isbn || b.bookKey || b.title);
    if (!id) return;
    const p = parseSeocho(b, '');
    if (!p) return;
    /* r17 — 같은 책이 여러 판·권으로 오면 쪽수·표지가 있는 쪽을 남긴다 (`1 v.` 소장본이 먼저 와도 48쪽을 잃지 않게) */
    const prev = seen.get(id);
    if (!prev) { seen.set(id, p); order.push(id); return; }
    if (!(prev.total > 0) && p.total > 0) { prev.total = p.total; if (p.genre) prev.genre = p.genre; }
    if (!prev.cover && p.cover) prev.cover = p.cover;
    if (!prev.author && p.author) prev.author = p.author;
    if (!prev.publisher && p.publisher) prev.publisher = p.publisher;
    if (!prev.classNo && p.classNo) prev.classNo = p.classNo;
  });
  return order.map(id => seen.get(id));
}

const GOOGLE_BOOKS = 'https://www.googleapis.com/books/v1/volumes';
function googleCover(u) {
  let s = httpsUrl(u || '');
  s = s.replace(/[&?]edge=curl\b/g, '').replace(/\?&/, '?').replace(/\?$/, '').replace(/&$/, '');
  return COVER_PLACEHOLDER.test(s) ? '' : s;
}
function parseGoogleBooks(item) {
  const v = item && item.volumeInfo;
  if (!v || !v.title) return null;
  const title = cleanTitle(v.title);
  if (!title) return null;
  const ids = Array.isArray(v.industryIdentifiers) ? v.industryIdentifiers : [];
  const idOf = type => {
    const x = ids.find(i => i && String(i.type || '').toUpperCase() === type);
    return x && x.identifier ? String(x.identifier) : '';
  };
  const total = Number(v.pageCount) || 0;
  const cover = googleCover((v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)) || '');
  const subjects = (Array.isArray(v.categories) ? v.categories : []).map(s => String(s || '').trim()).filter(Boolean);
  const langRaw = String(v.language || '').toLowerCase();
  const author = (Array.isArray(v.authors) ? v.authors : []).map(s => String(s || '').trim()).filter(Boolean).join(', ').slice(0, 70);
  return {
    title: title,
    author: author,
    isbn: normIsbn(idOf('ISBN_13') || idOf('ISBN_10')).slice(0, 13),
    total: total,
    cover: cover,
    publisher: String(v.publisher || '').trim().slice(0, 40),
    lang: langRaw.startsWith('ko') ? 'ko' : (langRaw ? 'en' : (isKo(title) ? 'ko' : 'en')),
    subjects: subjects,
    genre: guessGenre(subjects, title, total)
  };
}
async function googleBooksSearch(query, max) {
  const q = String(query || '').trim();
  if (!q) return [];
  try {
    const j = await fetchJSON(GOOGLE_BOOKS + '?q=' + encodeURIComponent(q) + '&maxResults=' + (max || 10), 9000);
    const items = Array.isArray(j && j.items) ? j.items : [];
    return items.map(parseGoogleBooks).filter(Boolean);
  } catch (e) { console.warn('Google Books 조회 실패', e); return []; }
}
async function googleBooksByIsbn(isbn) {
  const code = normIsbn(isbn).slice(0, 13);
  if (code.length !== 13 && code.length !== 10) return null;
  const list = await googleBooksSearch('isbn:' + code, 5);
  if (!list.length) return null;
  return list.find(b => normIsbn(b.isbn).slice(0, 13) === code) || list.find(b => b.cover) || list[0];
}

function parseOL(isbn, v) {
  const subjects = (Array.isArray(v.subjects) ? v.subjects : []).map(s => (s && s.name) ? s.name : s).filter(Boolean);
  const total = Number(v.number_of_pages) || 0;
  const title = cleanTitle(v.title);
  if (!title) return null;
  const cov = v.cover && (v.cover.large || v.cover.medium || v.cover.small);
  return {
    title: title,
    author: (Array.isArray(v.authors) ? v.authors : []).map(a => a && a.name).filter(Boolean).join(', ').slice(0, 70),
    isbn: isbn,
    total: total,
    cover: httpsUrl(cov),
    publisher: (Array.isArray(v.publishers) ? v.publishers : []).map(p => p && p.name).filter(Boolean).join(', ').slice(0, 40),
    lang: (Array.isArray(v.languages) ? v.languages : []).some(l => /kor/i.test((l && l.key) || '')) ? 'ko' : (isKo(title) ? 'ko' : 'en'),
    subjects: subjects,
    genre: guessGenre(subjects, title, total)
  };
}
async function openLibByIsbn(isbn) {
  const j = await fetchJSON('https://openlibrary.org/api/books?bibkeys=ISBN:' + encodeURIComponent(isbn) + '&format=json&jscmd=data', 9000);
  const v = j['ISBN:' + isbn];
  return v ? parseOL(isbn, v) : null;
}

/* 국립중앙도서관 — 키는 서버(Apps Script)에만 있고 op:'nl' 로 부탁한다 */
function nlPages(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s || /^\s*\d+\s*(책|권|vol\.?)/i.test(s)) return 0;
  return parsePagesText(s);
}
function parseNl(d, isbn) {
  if (!d) return null;
  const title = cleanTitle(cleanSeochoTitle(String(d.TITLE || '')));
  if (!title) return null;
  const total = nlPages(d.PAGE);
  const cover = httpsUrl(d.TITLE_URL || '');
  const kdc = String(d.KDC || '').trim();
  return {
    title: title,
    author: cleanSeochoAuthor(String(d.AUTHOR || '')),
    isbn: normIsbn(d.EA_ISBN || isbn).slice(0, 13) || normIsbn(isbn),
    total: total,
    cover: COVER_PLACEHOLDER.test(cover) ? '' : cover,
    publisher: stripTags(String(d.PUBLISHER || '')).slice(0, 40),
    classNo: kdc,
    lang: isKo(title) ? 'ko' : 'en',
    subjects: [String(d.SUBJECT || '')].filter(Boolean),
    genre: genreFromKdc(kdc, title, total)
  };
}
async function nlSearch(params) {
  if (!nlReady() || !syncConfigured()) return [];
  try {
    const r = await serverApi_('nl', params || {});
    return Array.isArray(r && r.data && r.data.docs) ? r.data.docs : [];
  } catch (e) {
    const code = (e && e.code) || '';
    if (code === 'no_key' || code === 'unknown_action') SERVER_KEYS.nl = false;
    return [];
  }
}
async function nlByIsbn(isbn) {
  const code = normIsbn(isbn).slice(0, 13);
  if (!(code.length === 13 || code.length === 10)) return null;
  const docs = await nlSearch({ isbn: code, size: 10 });
  const list = docs.map(d => parseNl(d, code)).filter(Boolean);
  if (!list.length) return null;
  const exact = list.filter(b => normIsbn(b.isbn).slice(0, 13) === code);
  const pool = exact.length ? exact : list;
  pool.sort((a, b) => (b.cover ? 2 : 0) + (b.total > 0 ? 1 : 0) - ((a.cover ? 2 : 0) + (a.total > 0 ? 1 : 0)));
  return pool[0];
}
async function nlByTitle(title) {
  const t = String(title || '').trim();
  if (t.length < 2) return null;
  const docs = await nlSearch({ title: t.slice(0, 100), size: 10 });
  return docs.map(d => parseNl(d, '')).filter(Boolean);
}

/* 카카오 — 서버에 키가 있으면 표지·제목 보충 */
async function kakaoByIsbn(isbn) {
  if (!kakaoReady() || !syncConfigured()) return null;
  try {
    const r = await serverApi_('kakao', { query: isbn, target: 'isbn' });
    const docs = (r && r.data && r.data.documents) || [];
    for (const d of docs) {
      const title = stripTags(d.title);
      if (!title) continue;
      const ids = String(d.isbn || '').split(/\s+/).map(normIsbn).filter(x => x.length === 13);
      if (ids.length && ids.indexOf(normIsbn(isbn)) < 0) continue;
      return {
        title: cleanTitle(title),
        author: (d.authors || []).join(', ').slice(0, 70),
        isbn: ids[0] || normIsbn(isbn),
        cover: httpsUrl(d.thumbnail || ''),
        publisher: stripTags(d.publisher || ''),
        total: 0,
        lang: isKo(title) ? 'ko' : 'en',
        genre: guessGenre(null, title, 0)
      };
    }
    return null;
  } catch (e) {
    if ((e && e.code) === 'no_key') SERVER_KEYS.kakao = false;
    return null;
  }
}

/* ISBN 조회 캐시 (30일) */
function readIsbnCache() {
  try { const v = JSON.parse(localStorage.getItem(ISBN_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; }
  catch (e) { return {}; }
}
function getIsbnCached(isbn) {
  const e = readIsbnCache()[isbn];
  if (!e || !e.d || !e.t) return null;
  if (!e.d.title || (!e.d.cover && !(e.d.total > 0))) return null;
  if (Date.now() - e.t > 30 * 86400000) return null;
  /* r17 — 예전 파서가 `1 v.`를 1쪽으로 저장해 둔 캐시는 쪽수 없음(0)으로 돌려준다 */
  const d = Object.assign({}, e.d);
  if (!(d.total > 1)) d.total = 0;
  return d;
}
function putIsbnCache(isbn, data) {
  if (!data || !data.title) return;
  if (!data.cover && !(data.total > 0)) return;
  try {
    const all = readIsbnCache();
    all[isbn] = { t: Date.now(), d: data };
    const keys = Object.keys(all);
    if (keys.length > 300) {
      keys.sort((a, b) => (all[a].t || 0) - (all[b].t || 0)).slice(0, keys.length - 300).forEach(k => delete all[k]);
    }
    localStorage.setItem(ISBN_KEY, JSON.stringify(all));
  } catch (e) {}
}
function fillMissing(a, b) {
  if (!b) return a || null;
  if (!a) return b;
  ['author', 'isbn', 'cover', 'publisher'].forEach(f => { if (!a[f] && b[f]) a[f] = b[f]; });
  if (!(a.total > 0) && b.total > 0) a.total = b.total;
  if (!a.classNo && b.classNo) a.classNo = b.classNo;
  if (!a.lang && b.lang) a.lang = b.lang;
  if (b.genre && (!a.genre || a.genre === 'etc')) a.genre = b.genre;
  return a;
}
async function lookupByIsbn(raw, force) {
  const isbn = normIsbn(raw).slice(0, 13);
  if (isbn.length !== 13 && isbn.length !== 10) return null;
  if (!force) {
    const cached = getIsbnCached(isbn);
    if (cached) return cached;
  }
  let book = null;
  book = fillMissing(book, await safe(seochoByIsbn(isbn)));
  if (!book || !book.cover || !(book.total > 0) || !book.author) book = fillMissing(book, await safe(nlByIsbn(isbn)));
  if (!book || !book.cover || !(book.total > 0) || !book.author) book = fillMissing(book, await safe(googleBooksByIsbn(isbn)));
  if (!book || !book.cover || !(book.total > 0)) book = fillMissing(book, await safe(openLibByIsbn(isbn)));
  if (book && !book.cover) book = fillMissing(book, await safe(kakaoByIsbn(isbn)));
  if (book && !book.title) book = null;
  if (book) {
    if (book.classNo) book.genre = genreFromKdc(book.classNo, book.title, book.total);
    else if (!book.genre) book.genre = guessGenre(book.subjects, book.title, book.total);
    if (book.cover || book.total > 0) putIsbnCache(isbn, book);
  }
  return book;
}
async function searchBooks(q) {
  const out = [];
  const seen = new Set();
  const add = arr => (arr || []).forEach(b => {
    if (!b || !b.title) return;
    const k = normIsbn(b.isbn) || (flatQ(b.title) + '|' + flatQ(b.author || ''));
    if (seen.has(k)) return;
    seen.add(k);
    out.push(b);
  });
  add(await safe(seochoListByTitle(q)));
  add(await safe(nlByTitle(q)));
  add(await safe(googleBooksSearch(q, 10)));
  return out.slice(0, 18);
}

/* =========================================================
   예시 기록 — 기록이 하나도 없을 때만 보여 주고, 첫 기록을 담으면 사라져요
   ========================================================= */
function buildDemo() {
  const now = new Date();
  const t = n => isoLocal(addDays(now, -n));
  const y = now.getFullYear();
  const mk = (i, title, author, total, day, genre, lang, cover) => ({
    id: 'demo-r' + i, title: title, author: author, isbn: '', total: total, pages: total,
    status: 'done', lang: lang, genre: genre, date: day, cover: cover || '', ar: 0,
    indep: '', diff: '', density: 0, tags: [], createdAt: 0, updatedAt: 0, deleted: false
  });
  const records = [
    mk(1, '이상한 과자 가게 전천당 5', '히로시마 레이코', 120, t(1), 'story', 'ko', 'covers/top0.jpg'),
    mk(2, '고양이 해결사 깜냥', '홍민정', 92, t(3), 'story', 'ko', 'covers/top1.jpg'),
    mk(3, '비밀의 보석 가게 마석관 1', '히로시마 레이코', 116, t(4), 'story', 'ko', 'covers/top2.jpg'),
    mk(4, '푸른 사자 와니니', '이현', 200, t(5), 'story', 'ko', 'covers/top3.jpg'),
    mk(5, '정재승의 인간 탐구 보고서 2', '정재은', 132, t(6), 'science', 'ko', 'covers/top4.jpg'),
    mk(6, 'Magic Tree House #1', 'Mary Pope Osborne', 68, t(7), 'story', 'en', 'covers/mth1.jpg'),
    mk(7, '세종 대왕과 훈민정음', '김기정', 140, t(34), 'history', 'ko', ''),
    mk(8, "Charlotte's Web", 'E. B. White', 184, y + '-10', 'story', 'en', ''),
    mk(9, '만화 한국사 3', '박시백', 180, (y - 1) + '-11', 'comic', 'ko', '')
  ];
  const wish = [
    { id: 'demo-w1', title: '내 멋대로 친구 뽑기', author: '최은옥', isbn: '', lang: 'ko', cover: 'covers/wish0.jpg', ar: 0, note: '', createdAt: 0, updatedAt: 0, deleted: false },
    { id: 'demo-w2', title: '아홉 살 마음 사전', author: '박성우', isbn: '', lang: 'ko', cover: 'covers/wish1.jpg', ar: 0, note: '', createdAt: 0, updatedAt: 0, deleted: false },
    { id: 'demo-w3', title: '이상한 무인 아이스크림 가게', author: '서지원', isbn: '', lang: 'ko', cover: 'covers/wish2.jpg', ar: 0, note: '', createdAt: 0, updatedAt: 0, deleted: false }
  ];
  const lent = [
    { id: 'demo-b1', title: '마당을 나온 암탉', author: '황선미', isbn: '', cover: '', ar: 0, lib: 'wj', total: 160, pages: 160, due: isoLocal(addDays(now, 5)), createdAt: 0, updatedAt: 0, deleted: false }
  ];
  return { records: records, wish: wish, lent: lent };
}
const DEMO = buildDemo();
const isDemo = () => !store.records.length && !store.wish.length && !store.lent.length && !syncConfigured();
const viewRecords = () => isDemo() ? DEMO.records : store.records.filter(r => !r.deleted);
const viewWish = () => isDemo() ? DEMO.wish : store.wish.filter(x => !x.deleted);
const viewLent = () => isDemo() ? DEMO.lent : store.lent.filter(x => !x.deleted);

/* v1.0.0 r11 — 빌린 책이 이미 읽은 책인지
   읽은 책(records)과 같은 책이면 다 읽은 것 — ① ISBN 일치 ② ISBN이 없거나 달라도
   공백·괄호·구두점을 뺀 제목+지은이 일치 (읽는 중인 기록은 다 읽음으로 보지 않는다) */
function flatKey(s) {
  return String(s == null ? '' : s).toLowerCase()
    .replace(/\([^()]*\)|（[^（）]*）|\[[^\[\]]*\]|【[^【】]*】/g, '')
    .replace(/[\s\u00a0]/g, '')
    .replace(/[<>《》〈〉「」『』·・,，.．:：;；'"`´“”‘’~!?！？\/\\|_\-–—+=*&^%$#@]/g, '');
}
function readBookSet() {
  const set = new Set(), isbns = new Set();
  viewRecords().forEach(r => {
    if (!r || r.deleted || r.status === 'reading') return;
    set.add(flatKey(r.title) + '\u0001' + flatKey(r.author));
    const isbn = normIsbn(r.isbn);
    if (isbn) isbns.add(isbn);
  });
  return { keys: set, isbns: isbns };
}
function lentIsRead(b, readSet) {
  if (!b) return false;
  const isbn = normIsbn(b.isbn);
  if (isbn && readSet.isbns.has(isbn)) return true;
  return readSet.keys.has(flatKey(b.title) + '\u0001' + flatKey(b.author));
}
/* 🗓️ 반납 임박순 — 연체·D-day·D-1 … → 기한 없음 맨 뒤 (다 읽은 책도 뒤로 밀지 않는다) */
function dueRank(it) {
  return parseSyncDate(it && it.due) || '9999-99-99';
}
function byDue(a, b) {
  const da = dueRank(a), db = dueRank(b);
  if (da !== db) return da < db ? -1 : 1;
  return (b.createdAt || 0) - (a.createdAt || 0);
}
const viewLentSorted = () => viewLent().slice().sort(byDue);

/* v1.0.0 r32 — 제목을 보고 한글책·영어책을 가른다 (태블릿 「루카의 서재」 r43의 bookLangGuess와 같은 규칙)
   국내 ISBN이 붙은 영어 원서·리더스북을 한글책으로 잘못 세지 않게 제목을 먼저 본다.
   괄호 안 부제·설명은 빼고 핵심 제목으로 판단. */
const LANG_UNIT_WORDS = /(?:단계|레벨|권|판|호|편|장|시리즈|세트|전집|개정판|양장|보드북|합본|낱권|낱개|페이퍼백|하드커버|팝업북|사운드북|스티커북|리더스|리더스북|스토리북|워크북|액티비티북|오디오북|영어원서|영어판|한글판|영어|원서|초등|유아|저학년|고학년|챕터북|픽처북|그림책|학습만화|만화|코믹|동화|명작|클래식|컬렉션|박스|부록)/g;
function bookLangGuess(title, isbn, savedLang) {
  const raw = String(title || '');
  const base = raw.replace(/[\(\[\{][^\)\]\}]*[\)\]\}]/g, ' ').replace(/\s+/g, ' ').trim();
  const core = base || raw;
  const hasKo = /[가-힣]/.test(core);
  const hasEn = /[A-Za-z]/.test(core);
  /* 1) 핵심 제목이 순수 영어 — 국내 ISBN이나 잘못 저장된 lang에 끌리지 않는다 */
  if (hasEn && !hasKo) return 'en';
  if (hasEn && hasKo) {
    /* 2) 한글이 「단계·권·영어원서」 같은 단위·수식어 몇 글자뿐이고 영문이 주를 이루면 영어책 */
    const koRest = core.replace(LANG_UNIT_WORDS, ' ').replace(/[0-9\s\-–~·:,.()\[\]\/\'"’!?]/g, '');
    const koLen = (koRest.match(/[가-힣]/g) || []).length;
    const enWords = (core.match(/[A-Za-z][A-Za-z'’\-]*/g) || []).length;
    if (koLen <= 1 && enWords >= 1) return 'en';
  }
  if (savedLang === 'en' || savedLang === 'ko') return savedLang;
  return hasKo ? 'ko' : 'en';
}
function bookLangOf(it) {
  if (!it) return 'en';
  return bookLangGuess(it.title, it.isbn, it.lang);
}
/* 찜한 책 — 그 도서관에서 지금 대출가능인가 (잠원·반포는 d.wj·d.bp, 타도서관은 d.others) */
function wishLibAvail(it, f) {
  if (f === 'all') return true;
  const d = libDataOf(it);
  if (!d) return false;
  if (f === 'wj' || f === 'bp') return !!(d[f] && /대출가능/.test(String(d[f].loan || '')));
  return Array.isArray(d.others) && d.others.some(o => /대출가능/.test(String(o.loan || '')));
}
function wishViewHit(it, f) {
  if (f === 'all') return true;
  if (f === 'ko' || f === 'en') return bookLangOf(it) === f;
  return wishLibAvail(it, f);
}
/* 빌린 책 — 반납 임박: 상단 배지(dueSoonList)와 같은 기준, D-3 이내(오늘·연체 포함) */
function lentDueSoon(b) {
  const d = dueInfo(b && b.due);
  return !!(d && d.days <= DUE_CHIP_DAYS);
}
function lentViewHit(b, f, readSet) {
  if (f === 'all') return true;
  if (f === 'ko' || f === 'en') return bookLangOf(b) === f;
  if (f === 'read') return lentIsRead(b, readSet);
  if (f === 'due') return lentDueSoon(b);
  return true;
}

/* =========================================================
   화면 그리기
   ========================================================= */
const TAB_TITLE = { rec: '미니 서재', wish: '빌린·찜', stats: '통계', set: '설정' };
const TAB_ORDER = ['rec', 'wish', 'stats', 'set'];

function setTab(t) {
  if (!TAB_ORDER.includes(t)) t = 'rec';
  /* 설정만 잠근다 — 잠금이 켜져 있으면 설정 탭에 들어갈 때 한 번 물어본다 */
  if (t === 'set' && settingsLockOn() && !settingsUnlocked) {
    showLock('unlock', { then: 'set' });
    return;
  }
  ui.tab = t;
  saveUi();
  document.querySelectorAll('.tab').forEach(b => {
    const on = b.dataset.tab === t;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.querySelectorAll('.pane').forEach(p => { p.hidden = p.id !== 'pane' + t.charAt(0).toUpperCase() + t.slice(1); });
  document.querySelectorAll('.pane').forEach(p => { p.scrollTop = 0; });
  const rl = $('recList'); if (rl) rl.scrollTop = 0;
  renderHeader();
  renderAll();
  syncFabVisibility();
  if (t === 'wish') refreshLibInfo(false);
}
/* 플로팅 버튼 — 모든 탭에서 같은 버튼, 기록 탭에서는 ✏️ 등록 / 나머지는 🔍 찾기 */
function syncFabVisibility() {
  const fab = $('fabScan');
  if (!fab) return;
  const rec = ui.tab === 'rec';
  fab.hidden = false;
  fab.classList.toggle('is-reg', rec);
  const lbl = $('fabLbl');
  if (lbl) lbl.textContent = rec ? '등록' : '찾기';
  const aria = (rec ? '책 등록' : '책 찾기') + ' · 끌어서 옮길 수 있어요';
  if (fab.getAttribute('aria-label') !== aria) fab.setAttribute('aria-label', aria);
  fabRestorePos();
}
function renderHeader() {
  const now = new Date();
  $('hdDate').textContent = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + DAY_LONG[now.getDay()];
  $('hdTitle').textContent = TAB_TITLE[ui.tab] || '미니 서재';
  const sub = $('hdSub');
  if (ui.tab === 'wish') {
    sub.hidden = false;
    if (ui.wishSeg === 'lent') sub.textContent = '빌린 책과 반납일을 살펴보세요';
    else {
      const t = ui.lastLibAt || 0;
      sub.textContent = t ? '잠원·반포 대출 여부 · ' + hhmm(t) + ' 확인' : '잠원·반포 대출 여부 확인 중…';
    }
  } else sub.hidden = true;
  $('yrSel').hidden = ui.tab !== 'stats';
  $('wishRefresh').hidden = ui.tab !== 'wish';
  $('syncPill').hidden = !(ui.tab === 'rec' || ui.tab === 'wish');
  updateSyncBadge();
}
function renderAll() {
  /* r20 — 한 화면이 실패해도 나머지 화면은 그린다 (통계 계산 하나 때문에 상단 날짜·탭까지 멈추지 않게) */
  safeStep('기록 그리기', renderRec);
  safeStep('찜·빌린 그리기', renderWish);
  safeStep('통계 그리기', renderStats);
  safeStep('설정 그리기', renderSettings);
  safeStep('반납 임박 배지 그리기', renderDueChip);
  safeStep('상단 그리기', renderHeader);
}

/* =========================================================
   v1.0.0 r26 — 상단 「📚 반납 임박 N권」 배지
   빌린 책 중 반납일이 오늘 기준 D-3 이내(오늘·연체 포함)인 책이 1권 이상일 때만
   헤더 아래에 조용한 칩으로 띄운다 · 0권이면 숨김 · 누르면 빌린 책 탭 첫 장으로
   ========================================================= */
const DUE_CHIP_DAYS = 3;
function dueSoonList() {
  return viewLent().map(it => ({ it: it, d: dueInfo(it.due) }))
    .filter(x => x.d && x.d.days <= DUE_CHIP_DAYS)
    .sort((a, b) => a.d.days - b.d.days);
}
function renderDueChip() {
  const el = $('dueChip'), n = $('dueChipN'), over = $('dueChipOver');
  if (!el || !n) return;
  const dues = dueSoonList();
  if (!dues.length) { el.hidden = true; return; }
  const overN = dues.filter(x => x.d.days < 0).length;
  const todN = dues.filter(x => x.d.days === 0).length;
  const soonN = dues.length - overN - todN;
  n.textContent = String(dues.length);
  if (over) { over.hidden = !overN; over.textContent = overN ? '연체 ' + overN + '권' : ''; }
  el.classList.toggle('over', overN > 0);
  const parts = [];
  if (overN) parts.push('연체 ' + overN + '권');
  if (todN) parts.push('오늘 ' + todN + '권');
  if (soonN) parts.push('3일 안 ' + soonN + '권');
  const tip = '반납 임박 ' + dues.length + '권' + (parts.length ? ' (' + parts.join(' · ') + ')' : '');
  el.title = tip;
  el.setAttribute('aria-label', tip + ' · 눌러서 모아 보기');
  el.hidden = false;
  if ($('sheetDue') && !$('sheetDue').hidden) renderDueList();
}
/* v1.0.0 r31 — 「반납 임박 N권」 배지를 누르면 급한 책만 모아 보여 주는 팝업
   (연체 → D-day → D-1 → D-2 → D-3 순서 · 각 줄: 표지·제목·도서관·반납일·배지·다 읽음 여부 · 줄을 누르면 책 자세히 · 바로 읽음/반납) */
function dueBadgeLabel(d) {
  if (d.days < 0) return '연체 ' + Math.abs(d.days) + '일';
  if (d.days === 0) return 'D-day';
  return 'D-' + d.days;
}
function dueRowHtml(it, d, readSet) {
  it = it || {};
  const done = lentIsRead(it, readSet);
  const lib = libLabel(it.lib);
  const when = parseSyncDate(it.due) ? dueText(it.due) + ' 반납' : dueShortText(it.due);
  const overCls = d.days < 0 ? 'over' : 'soon';
  const ico = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>';
  return '<div class="due-row' + (done ? ' done' : '') + '" data-kind="lent" data-id="' + esc(it.id) + '">' +
    coverHtml(it, 'wcov') +
    '<div class="dr-t"><h4>' + esc(it.title) + '</h4>' +
      '<p>' + (lib ? '<span class="libtag">🏛️ ' + esc(lib) + '</span>' : '') + '<span>' + esc(when) + '</span>' +
        (done ? '<span class="dr-read">✓ 다 읽음</span>' : '') + '</p></div>' +
    '<div class="dr-r"><span class="wcount ' + overCls + '">' + esc(dueBadgeLabel(d)) + '</span>' +
      (done
        ? '<button type="button" class="mini solid ret" data-act="ret" data-id="' + esc(it.id) + '">' + ico + '반납</button>'
        : '<button type="button" class="mini solid" data-act="done" data-id="' + esc(it.id) + '">📖 읽음</button>') +
    '</div></div>';
}
function renderDueList() {
  const box = $('dueList'); if (!box) return 0;
  const dues = dueSoonList();
  const h = $('dueH'); if (h) h.textContent = '반납 임박 ' + dues.length + '권';
  if (!dues.length) {
    box.innerHTML = '<div class="empty"><b>반납 임박한 책이 없어요</b>3일 안에 반납할 책이 생기면 여기 모아 보여 줄게요</div>';
    return 0;
  }
  const readSet = readBookSet();
  box.innerHTML = dues.map(x => {
    try { return dueRowHtml(x.it, x.d, readSet); }
    catch (e) { console.warn('반납 임박 줄을 그리지 못했어요', x.it, e); return ''; }
  }).join('');
  return dues.length;
}
function openDuePopup() {
  if (!renderDueList()) { toast('반납 임박한 책이 없어요'); return; }
  openSheet('sheetDue');
}
function openDueLentList() {
  ui.wishSeg = 'lent';
  ui.lentFilter = 'all';
  saveUi();
  setTab('wish');
  const pane = $('paneWish'); if (pane) pane.scrollTop = 0;
}

/* ---------- 기록 탭 ---------- */
function booksPages(r) { return Number(r.pages) || Number(r.total) || 0; }
/* v1.0.0 r27 — 읽는 중 책의 현재 쪽수
   시트 `pages` 칸을 태블릿 「루카의 서재」와 같은 뜻(읽는 중 = 현재 쪽수 · 다 읽음 = 전체 쪽수)으로 쓴다.
   빈칸은 0, 음수는 0, 전체 쪽수를 넘으면 전체 쪽수로 맞춘다 */
function pageClamp(v, total) {
  const cap = Math.max(0, Math.round(Number(total) || 0));
  let n = Math.round(Number(v) || 0);
  if (!Number.isFinite(n) || n < 0) n = 0;
  const top = cap > 0 ? Math.min(9999, cap) : 9999;
  return Math.min(n, top);
}
function readingMeta(r) {
  const total = Math.max(0, Math.round(Number(r && r.total) || 0));
  const raw = Math.max(0, Math.round(Number(r && r.pages) || 0));
  const read = total > 0 ? Math.min(raw, total) : raw;
  const pct = total > 0 ? Math.max(0, Math.min(100, Math.round(read / total * 100))) : null;
  return { total: total, read: read, pct: pct };
}
function readingLabel(m) {
  if (m.total > 0) return '📖 ' + fmt(m.read) + ' / ' + fmt(m.total) + '쪽 (' + m.pct + '%)';
  return '📖 ' + (m.read > 0 ? fmt(m.read) + '쪽 읽음' : '쪽수 미입력');
}
function readingProgHtml(r) {
  const m = readingMeta(r);
  return '<div class="rpg">' +
    '<span class="rpg-lbl">' + readingLabel(m) + '</span>' +
    (m.total > 0 ? '<span class="rpg-bar" aria-hidden="true"><i style="width:' + m.pct + '%"></i></span>' : '') +
  '</div>';
}
function pageLabel(r) {
  if (r.status === 'reading') return readingLabel(readingMeta(r));
  const total = Number(r.total) || 0, read = Number(r.pages) || 0;
  return fmt(total || read) + '쪽';
}
/* r7 · 읽은 책 검색 — 제목·지은이, 대소문자·앞뒤 공백 무시 */
function recQuery() {
  return String(ui.query || '').replace(/^\s+|\s+$/g, '').toLowerCase();
}
function recMatch(r, q) {
  if (!q) return true;
  const t = String(r.title || '').toLowerCase();
  const a = String(r.author || '').toLowerCase();
  return t.indexOf(q) >= 0 || a.indexOf(q) >= 0;
}
function sortedRecords(list) {
  const arr = list.slice();
  const dateVal = r => isExactDate(r.date) ? r.date : (isMonthDate(r.date) ? r.date + '-00' : '');
  if (ui.sort === 'title') arr.sort((a, b) => String(a.title).localeCompare(String(b.title), 'ko'));
  else if (ui.sort === 'pages') arr.sort((a, b) => booksPages(b) - booksPages(a));
  else if (ui.sort === 'old') {
    arr.sort((a, b) => {
      const av = dateVal(a) || '9999', bv = dateVal(b) || '9999';
      return av < bv ? -1 : av > bv ? 1 : 0;
    });
  } else {
    arr.sort((a, b) => {
      const av = dateVal(a) || '0000', bv = dateVal(b) || '0000';
      if (av !== bv) return av < bv ? 1 : -1;
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    });
  }
  /* r28 — 읽는 중인 책은 날짜·정렬 기준과 상관없이 늘 맨 위로 (읽는 중끼리는 고른 정렬 그대로, 그 아래 다 읽은 책) */
  const isReading = r => !!r && r.status === 'reading';
  return arr.filter(isReading).concat(arr.filter(r => !isReading(r)));
}
function renderRec() {
  const all = viewRecords();
  const now = new Date();
  const y = String(now.getFullYear()), ym = isoLocal(now).slice(0, 7);
  const yRecs = all.filter(r => dY(r.date) === y);
  const mRecs = all.filter(r => dYM(r.date) === ym);
  const yPages = yRecs.reduce((s, r) => s + booksPages(r), 0);
  const mPages = mRecs.reduce((s, r) => s + booksPages(r), 0);
  const elapsed = dayOfYear(now);
  const perDayNum = yRecs.length / elapsed;
  const perDay = perDayNum > 0 && perDayNum < 0.1 ? perDayNum.toFixed(2) : perDayNum.toFixed(1);
  const prevYm = isoLocal(new Date(now.getFullYear(), now.getMonth() - 1, 1)).slice(0, 7);
  const prevMonth = all.filter(r => dYM(r.date) === prevYm).length;
  const diff = mRecs.length - prevMonth;

  $('sumYear').textContent = y;
  $('sumYearN').textContent = fmt(yRecs.length);
  $('sumYearSub').textContent = fmt(yPages) + '쪽 · 하루 ' + perDay + '권';
  $('sumMon').textContent = (now.getMonth() + 1) + '월';
  $('sumMonN').textContent = fmt(mRecs.length);
  $('sumMonSub').textContent = fmt(mPages) + '쪽 · 지난달 ' + (diff >= 0 ? '+' : '−') + fmt(Math.abs(diff));
  const goal = normYearGoal(SETTINGS.yearGoal);
  $('goalLbl').textContent = goal ? '올해 목표 ' + fmt(goal) + '권' : '올해 목표를 정해 보세요';
  const pct = goal ? Math.round(yRecs.length / goal * 100) : 0;
  $('goalPct').textContent = goal ? pct + '%' : '—';
  $('goalBar').style.width = (goal ? Math.min(100, pct) : 0) + '%';

  const sortName = { recent: '최근 읽은 순', old: '오래된 순', title: '제목 가나다', pages: '쪽수 많은 순' };
  $('sortLbl').textContent = sortName[ui.sort] || sortName.recent;
  $('genreLbl').textContent = ui.genre === 'all' ? '전체 장르' : ((GENRE_MAP[ui.genre] || {}).n || '전체 장르');

  let list = all;
  if (ui.genre !== 'all') list = list.filter(r => r.genre === ui.genre);
  const q = recQuery();
  if (q) list = list.filter(r => recMatch(r, q));
  list = sortedRecords(list);

  /* 검색 중에는 목록 머리도 「검색 결과 N권」 */
  $('recLab').innerHTML = q
    ? '검색 결과 <b>' + fmt(list.length) + '</b>권'
    : '읽은 책 <b id="segReadN">' + fmt(all.length) + '</b>권';

  const box = $('recList');
  if (!list.length) {
    if (q) box.innerHTML = '<div class="empty"><b>검색 결과가 없어요</b>「' + esc(String(ui.query).replace(/^\s+|\s+$/g, '')) + '」에 맞는 책을 찾지 못했어요 · 다른 낱말로 찾아보세요</div>';
    else if (ui.genre !== 'all') box.innerHTML = '<div class="empty"><b>이 장르에 담은 책이 없어요</b>위 「' + esc((GENRE_MAP[ui.genre] || {}).n || '') + '」 대신 다른 장르를 골라 보세요</div>';
    else box.innerHTML = '<div class="empty"><b>아직 담은 책이 없어요</b>오른쪽 아래 「등록」을 눌러 바코드로 찍거나 검색해서 첫 책을 담아 보세요</div>';
  } else {
    const LIMIT = 24;
    const shown = q ? list : list.slice(0, LIMIT);   /* 검색 중에는 일치하는 책을 접지 않고 모두 */
    box.innerHTML = shown.map(rowHtml).join('');
  }
  $('btnAll').innerHTML = '전체 ' + fmt(list.length) + '권 보기 <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
  $('btnAll').hidden = !!q;
  const foot = $('recFoot');
  foot.querySelectorAll('.demo-note').forEach(el => el.remove());
  if (isDemo()) {
    const n = document.createElement('div');
    n.className = 'demo-note';
    n.textContent = '예시 기록이에요 · 첫 책을 담으면 사라져요';
    foot.appendChild(n);
  }
}
function coverHtml(it, cls) {
  const c = cls || 'cov';
  if (it && it.cover) {
    return '<div class="' + c + '"><img src="' + esc(it.cover) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()"><span class="ph" hidden>📖</span></div>';
  }
  return '<div class="' + c + '"><span class="ph">📖</span></div>';
}
function rowHtml(r) {
  const tags = [
    '<span class="date">' + esc(r.status === 'reading' ? '읽는 중' : dateRowLabel(r.date)) + '</span>',
    '<span class="tag' + (r.lang === 'en' ? ' en' : '') + '">' + (r.lang === 'en' ? '영어' : '한글') + '</span>',
    '<span class="tag genre">' + esc((GENRE_MAP[r.genre] || GENRE_MAP.etc).n) + '</span>'
  ].join('');
  const reading = r.status === 'reading';
  return '<button type="button" class="row" data-kind="rec" data-id="' + esc(r.id) + '">' +
    coverHtml(r) +
    '<div class="rt">' +
      '<div class="rt-top"><h3>' + esc(r.title) + '</h3>' + (reading ? '' : '<span class="pages">' + pageLabel(r) + '</span>') + '</div>' +
      '<div class="author">' + esc(r.author || '지은이 모름') + '</div>' +
      (reading ? readingProgHtml(r) : '') +
      '<div class="tags">' + tags + '</div>' +
    '</div></button>';
}

/* ---------- 빌린·찜 탭 ---------- */
function libDataOf(it) {
  const hit = getLibCached(libKey(it));
  return hit ? hit.data : null;
}
function loanStateOf(it) {
  const d = libDataOf(it);
  if (!d) return { state: 'wait', d: null };
  const wj = d.wj && /대출가능/.test(d.wj.loan || '');
  const bp = d.bp && /대출가능/.test(d.bp.loan || '');
  const others = (d.others || []).filter(o => /대출가능/.test(o.loan || ''));
  return { state: (wj || bp) ? 'ok' : (others.length ? 'other' : (d.wj || d.bp ? 'no' : 'none')), wj: !!wj, bp: !!bp, others: others, d: d };
}
function badgeHtml(it) {
  const s = loanStateOf(it);
  if (s.state === 'wait') return '<span class="wcount mute">확인 중</span>';
  if (s.wj && s.bp) return '<span class="wcount">2곳 가능</span>';
  if (s.wj) return '<span class="wcount">잠원 가능</span>';
  if (s.bp) return '<span class="wcount">반포 가능</span>';
  if (s.state === 'other') return '<span class="wcount soon">타관 ' + s.others.length + '곳</span>';
  if (s.state === 'no') return '<span class="wcount mute">대출중</span>';
  return '<span class="wcount mute">소장 없음</span>';
}
/* 🅰️ 영어책 청구기호 — 서가 A~Z 위치 눈금자
   저자기호의 첫 영문자: 분류번호(843, 843.8) 뒤 `-` 다음 글자.
   `843-P538l` → P, `F 843-B…` → B. 한글 저자기호(813.8-김64ㄴ)는 null → 눈금자 없음 */
const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function callNoAlpha(callNo) {
  const s = String(callNo || '').trim();
  if (!s) return null;
  let m = s.match(/\d{3}(?:\.\d+)?\s*[-–~]\s*([A-Za-z])/);
  if (!m) m = s.match(/\d{3}(?:\.\d+)?\s+([A-Za-z])/);
  if (!m) return null;
  const ch = m[1].toUpperCase();
  return ALPHA.indexOf(ch) >= 0 ? ch : null;
}
function alphaSpot(i) {
  if (i === 0) return 'A(맨 앞) 자리';
  if (i <= 3) return 'A(맨 앞) 근처';
  if (i <= 8) return 'M(절반) 앞';
  if (i <= 11) return 'M(절반) 바로 앞';
  if (i === 12) return 'M(절반) 자리';
  if (i <= 16) return 'M(절반) 바로 뒤';
  if (i <= 20) return 'M(절반) 뒤';
  if (i <= 24) return 'Z(끝) 앞';
  return 'Z(끝) 자리';
}
function alphaBand(p) {
  if (p <= 8) return '서가 맨 앞';
  if (p < 35) return '서가 앞쪽';
  if (p < 60) return '서가 중간';
  if (p < 85) return '서가 뒤쪽';
  return '서가 맨 끝';
}
function alphaRulerHtml(callNo, libName) {
  const ch = callNoAlpha(callNo);
  if (!ch) return '';
  const idx = ALPHA.indexOf(ch);
  const pct = Math.round(idx / 25 * 100);
  const spot = alphaSpot(idx), band = alphaBand(pct);
  const pinBelow = idx % 2 === 0;
  let cells = '';
  for (let i = 0; i < 26; i++) {
    const top = i % 2 === 0;
    cells += '<span class="ca-c' + (i === idx ? ' on' : '') + '">' +
      (top ? '<span class="ca-l">' + ALPHA[i] + '</span>' : '<span class="ca-l"></span>') +
      '<i class="ca-t"></i>' +
      (top ? '<span class="ca-l"></span>' : '<span class="ca-l">' + ALPHA[i] + '</span>') +
      '</span>';
  }
  const left = ((idx + 0.5) / 26 * 100).toFixed(3);
  return (libName ? '<div class="ca-lib">' + esc(libName) + ' · 영어서가 위치</div>' : '') +
    '<div class="ca" role="img" aria-label="영어책 서가 위치 · ' + esc(spot + ', ' + band + ' ' + pct + '퍼센트') + '">' +
    '<span class="ca-pin' + (pinBelow ? ' dn' : '') + '" style="--x:' + left + '%"><b>' + ch + '</b></span>' +
    '<div class="ca-cells">' + cells + '</div>' +
    '</div>' +
    '<p class="ca-note">' + esc(spot) + ' · 찾는 책 <b>' + ch + '</b>는 ' + esc(band) + ' <b>' + pct + '%</b></p>';
}
function loanStatusHtml(lib) {
  if (!lib) return '<span class="st wait"><i></i>확인 전</span>';
  const loan = String(lib.loan || '');
  if (/대출가능/.test(loan)) return '<span class="st ok"><i></i>대출가능</span>';
  if (/대출중|대출불가/.test(loan)) return '<span class="st no"><i></i>대출중' + (lib.due ? ' · ' + esc(dueText(lib.due)) : '') + '</span>';
  return '<span class="st wait"><i></i>' + (loan ? esc(loan.slice(0, 8)) : '확인 전') + '</span>';
}
function libRowHtml(name, lib) {
  if (!lib) return '<div class="srow2"><span class="sname">' + name + '</span><span class="scall none">청구기호 확인</span>' + loanStatusHtml(null) + '</div>';
  const st = loanStatusHtml(lib);
  const alpha = callNoAlpha(lib.callNo);
  return '<div class="srow2"><span class="sname">' + name + '</span>' +
    (lib.callNo ? '<span class="scall">' + esc(lib.callNo) + '</span>' : '<span class="scall none">청구기호 없음</span>') +
    st + (alpha ? '<span class="ab">영어서가 <b>' + alpha + '</b></span>' : '') + '</div>';
}
/* 🏛️ 다른 서초구립도서관 — 작은도서관은 빼고(LIB_ALL 화이트리스트) 대출가능·청구기호를 함께 */
function othersBlockHtml(d, compact, id) {
  const list = (d && Array.isArray(d.others)) ? d.others : [];
  const noneHere = !(d && (d.wj || d.bp));
  if (!list.length) return noneHere ? '<div class="lo-none">잠원·반포에는 없어요</div>' : '';
  const key = String(id || '');
  /* r32 — 「타도서관」 칩을 고르면 다른 서초 도서관의 청구기호가 바로 보이게 펼친다 */
  const open = (key && ui.others && (key in ui.others)) ? !!ui.others[key] : (noneHere || (ui.wishSeg === 'wish' && ui.wishFilter === 'others'));
  const okN = list.filter(o => /대출가능/.test(o.loan || '')).length;
  const rows = list.map(o => {
    const alpha = callNoAlpha(o.callNo);
    return '<div class="lo-row">' +
      '<div class="lo-head"><b>' + esc(o.name) + '도서관</b>' + loanStatusHtml(o) + '</div>' +
      '<div class="lo-call"><span class="cn">' + esc(o.callNo || '청구기호 없음') + '</span>' +
        (alpha ? '<i class="lo-ab">영어서가 <b>' + alpha + '</b></i>' : '') +
        (o.shelf ? '<i class="lo-sh">📍 ' + esc(o.shelf) + '</i>' : '') +
      '</div></div>';
  }).join('');
  return '<div class="lo' + (open ? ' open' : '') + (compact ? ' compact' : '') + '">' +
    '<button type="button" class="lo-toggle" data-act="others" data-id="' + esc(String(id || '')) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
      '<span class="lo-t">🏛️ 다른 서초 도서관 ' + list.length + '곳 ' + (open ? '접기' : '보기') +
        ' <em' + (okN ? '' : ' class="no"') + '>' + (okN ? '(대출가능 ' + okN + '곳)' : '(대출가능 없음)') + '</em></span>' +
      '<i class="lo-ar">▾</i></button>' +
    (open ? '<div class="lo-list">' + rows + '</div>' : '') +
    '</div>';
}
function wishCardHtml(it) {
  it = it || {};
  const d = libDataOf(it);
  const s = loanStateOf(it);
  const othersHtml = othersBlockHtml(d, true, it.id);
  return '<div class="wish" data-kind="wish" data-id="' + esc(it.id) + '">' +
    '<div class="wtop">' + coverHtml(it, 'wcov') +
      '<div class="wtxt"><div class="wtitle">' + esc(it.title) + '</div>' +
        '<div class="wsub">' + esc(it.author || '지은이 모름') + '<span class="gsep"></span>' + esc((GENRE_MAP[it.genre || guessGenre(null, it.title, 0)] || GENRE_MAP.etc).n) + '</div>' +
      '</div>' + badgeHtml(it) + '</div>' +
    '<div class="libs">' + libRowHtml('잠원', d && d.wj) + libRowHtml('반포', d && d.bp) + '</div>' + othersHtml +
    '<div class="wfoot">' +
      '<button type="button" class="mini solid" data-act="lend" data-id="' + esc(it.id) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>빌린 책 담기</button>' +
      '<button type="button" class="mini line" data-act="lib" data-id="' + esc(it.id) + '">서초라이브러리 앱</button>' +
    '</div></div>';
}
function lentCardHtml(it, readSet) {
  it = it || {};
  const due = dueInfo(it.due);
  const lib = libLabel(it.lib);
  const pg = itemPages(it);   /* r17 — 저장한 쪽수 → 도서관 소장본 쪽수 순서, 1쪽은 쪽수 없음 */
  const done = lentIsRead(it, readSet || readBookSet());
  const badge = due
    ? '<span class="wcount ' + (due.cls === 'over' ? 'mute' : (due.cls === 'soon' || due.cls === 'today' ? 'soon' : '')) + '">' + esc(due.label) + '</span>'
    : '<span class="wcount mute">반납일 모름</span>';
  return '<div class="wish' + (done ? ' done' : '') + '" data-kind="lent" data-id="' + esc(it.id) + '">' +
    '<div class="wtop">' + coverHtml(it, 'wcov') +
      '<div class="wtxt"><div class="wtitle">' + esc(it.title) + '</div>' +
        '<div class="wsub"><span class="wa">' + esc(it.author || '지은이 모름') + '</span>' +
          (lib ? '<span class="gsep"></span><span class="libtag">🏛️ ' + esc(lib) + '</span>' : '') +
          (pg > 0 ? '<span class="gsep"></span><span>' + fmt(pg) + '쪽</span>' : '') +
          (Number(it.ar) > 0 ? '<span class="gsep"></span><i class="artag">AR ' + Number(it.ar).toFixed(1) + '</i>' : '') +
          '<span class="gsep"></span><span>' + esc(dueShortText(it.due)) + '</span></div>' +
      '</div>' + badge + '</div>' +
    (done ? '<div class="rline"><span class="rdlbl">✓ 반납 예정 (다 읽음)</span></div>' : '') +
    '<div class="wfoot">' +
      (done
        ? '<button type="button" class="mini solid ret" data-act="ret" data-id="' + esc(it.id) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12.5 4.5 4.5L19 7"/></svg>반납</button>'
        : '<button type="button" class="mini solid" data-act="done" data-id="' + esc(it.id) + '">📖 읽음</button>') +
      '<button type="button" class="mini line" data-act="lib" data-id="' + esc(it.id) + '">서초라이브러리 앱</button>' +
    '</div></div>';
}
function renderWish() {
  const wishAll = viewWish(), lentAll = viewLentSorted();
  const seg = ui.wishSeg;
  const readSet = readBookSet();   /* 한 번만 계산해 칩 권수·카드마다 넘긴다 */

  $('wishSeg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === seg));
  $('wishSegN').textContent = fmt(wishAll.length);
  $('lentSegN').textContent = fmt(lentAll.length);

  /* v1.0.0 r32 — 찜한 책 칩: 전체 · 한글 · 영어 · 잠원 · 반포 · 타도서관 (각 권수 · 하나만 고른다) */
  const wf = WISH_VIEWS.includes(ui.wishFilter) ? ui.wishFilter : 'all';
  if (wf !== ui.wishFilter) ui.wishFilter = wf;
  const wIsLib = WISH_LIB_VIEWS.includes(wf);
  const unknownWish = wishAll.filter(it => !getLibCached(libKey(it))).length;
  const wKo = wishAll.filter(it => bookLangOf(it) === 'ko').length;
  const wCounts = { all: wishAll.length, ko: wKo, en: wishAll.length - wKo, wj: 0, bp: 0, others: 0 };
  wishAll.forEach(it => WISH_LIB_VIEWS.forEach(k => { if (wishLibAvail(it, k)) wCounts[k]++; }));
  $('wishChips').hidden = seg !== 'wish';
  $('wishChips').querySelectorAll('.wchip').forEach(b => {
    const k = b.dataset.f;
    const on = k === wf;
    b.classList.toggle('on', on);
    b.classList.toggle('zero', !on && !wCounts[k]);   /* 권수 0인 칸은 흐리게 (고른 칸은 늘 또렷하게) */
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    const n = b.querySelector('.n');
    if (n) n.textContent = fmt(wCounts[k] || 0);
  });
  const wNote = $('wishLibNote');
  if (wNote) {
    wNote.hidden = !(seg === 'wish' && wIsLib);
    if (!wNote.hidden) {
      const wHit = wishAll.filter(it => wishLibAvail(it, wf)).length;
      const head = '🟢 ' + WISH_VIEW_LABEL[wf] + ' 대출가능 <b>' + fmt(wHit) + '권</b>';
      wNote.innerHTML = unknownWish
        ? head + ' · 도서관에 확인 중 <b>' + fmt(unknownWish) + '권</b>'
        : head + ' / 찜한 책 ' + fmt(wishAll.length) + '권';
    }
  }

  /* v1.0.0 r32 — 빌린 책 칩: 전체 · 한글 · 영어 · 읽음 · 반납 임박 (각 권수 · 하나만 고른다) */
  const lf = LENT_VIEWS.includes(ui.lentFilter) ? ui.lentFilter : 'all';
  if (lf !== ui.lentFilter) ui.lentFilter = lf;
  const lCounts = { all: lentAll.length, ko: 0, en: 0, read: 0, due: 0 };
  lentAll.forEach(b => {
    if (bookLangOf(b) === 'ko') lCounts.ko++; else lCounts.en++;
    if (lentIsRead(b, readSet)) lCounts.read++;
    if (lentDueSoon(b)) lCounts.due++;
  });
  $('lentChips').hidden = seg !== 'lent';
  $('lentChips').querySelectorAll('.wchip').forEach(b => {
    const k = b.dataset.f;
    const on = k === lf;
    b.classList.toggle('on', on);
    b.classList.toggle('zero', !on && !lCounts[k]);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    const n = b.querySelector('.n');
    if (n) n.textContent = fmt(lCounts[k] || 0);
  });

  /* r15 — 칩 필터는 각자의 탭에서만 적용한다 (찜한 책 칩과 빌린 책 칩은 따로 기억) */
  const list = seg === 'wish'
    ? wishAll.filter(it => wishViewHit(it, wf))
    : lentAll.filter(b => lentViewHit(b, lf, readSet));

  const box = $('wishList');
  const demoNote = isDemo() ? '<div class="hint" style="margin:9px 0 0">예시 기록이에요 · 첫 책을 담으면 사라져요</div>' : '';
  if (!list.length) {
    let empty;
    if (seg === 'lent') {
      if (!lentAll.length) empty = '<b>빌린 책이 없어요</b>찜한 책에서 「빌린 책 담기」를 눌러 보세요';
      else if (lf === 'ko' || lf === 'en') empty = '<b>빌린 ' + (lf === 'ko' ? '한글책' : '영어책') + '이 없어요</b>다른 칩을 눌러 보세요';
      else if (lf === 'read') empty = '<b>아직 다 읽은 빌린 책이 없어요</b>빌린 책의 「📖 읽음」을 누르면 여기에서 볼 수 있어요';
      else if (lf === 'due') empty = '<b>반납 임박(D-3 이내)인 빌린 책이 없어요</b>「전체」를 누르면 빌린 책을 다 보여 드려요';
      else empty = '<b>빌린 책이 없어요</b>찜한 책에서 「빌린 책 담기」를 눌러 보세요';
    } else if (!wishAll.length) {
      empty = '<b>찜한 책이 없어요</b>오른쪽 아래 「찾기」로 찜한 책을 담거나, 빌린 책은 「+ 빌린 책 담기」로 담아 보세요';
    } else if (wIsLib) {
      const who = WISH_VIEW_LABEL[wf];
      const wHit = wishAll.filter(it => wishLibAvail(it, wf)).length;
      empty = (unknownWish && !wHit)
        ? '<b>' + esc(who) + ' 대출가능을 확인 중이에요…</b>잠시 뒤 결과가 나와요'
        : '<b>' + esc(who) + '에서 지금 빌릴 수 있는 찜한 책이 없어요</b>「전체」를 누르면 찜한 책이 그대로 있어요';
    } else {
      empty = '<b>찜한 ' + (wf === 'ko' ? '한글책' : '영어책') + '이 없어요</b>다른 칩을 눌러 보세요';
    }
    box.innerHTML = demoNote + '<div class="empty">' + empty + '</div>';
    return;
  }
  /* r14 — 카드 하나가 이상한 데이터로 터져도 빌린 책 목록 전체가 비지 않게 카드별로 막는다 */
  box.innerHTML = demoNote + list.map(it => {
    try {
      return seg === 'wish' ? wishCardHtml(it) : lentCardHtml(it, readSet);
    } catch (e) {
      console.warn('카드를 그리지 못했어요', it, e);
      return safeCardHtml(it, seg);
    }
  }).join('');
}
/* 데이터가 예상 밖이어도 제목·지은이만은 보여 주는 카드 (앱이 멈추지 않게) */
function safeCardHtml(it, seg) {
  const b = it && typeof it === 'object' ? it : {};
  const kind = seg === 'wish' ? 'wish' : 'lent';
  return '<div class="wish" data-kind="' + kind + '" data-id="' + esc(b.id) + '">' +
    '<div class="wtop">' + coverHtml(b, 'wcov') +
      '<div class="wtxt"><div class="wtitle">' + esc(b.title || '제목을 알 수 없는 책') + '</div>' +
        '<div class="wsub"><span class="wa">' + esc(b.author || '지은이 모름') + '</span></div></div>' +
      '<span class="wcount mute">확인 필요</span></div></div>';
}

/* ---------- 통계 탭 ---------- */
function statRecords() { return viewRecords(); }
function renderStats() {
  const all = statRecords();
  const now = new Date();
  const curY = String(now.getFullYear());
  const years = new Set([curY, String(now.getFullYear() - 1)]);
  all.forEach(r => { if (isExactDate(r.date) || isMonthDate(r.date)) years.add(dY(r.date)); });
  const yearList = [...years].filter(y => /^\d{4}$/.test(y)).sort((a, b) => b - a);
  if (!yearList.includes(ui.statsYear)) ui.statsYear = curY;
  const sel = $('yrSel');
  sel.innerHTML = yearList.slice(0, 8).map(y => '<option value="' + y + '"' + (y === ui.statsYear ? ' selected' : '') + '>' + y + '년</option>').join('');

  const y = ui.statsYear;
  const rows = all.filter(r => dY(r.date) === y);
  const pages = rows.reduce((s, r) => s + booksPages(r), 0);
  const prevRows = all.filter(r => dY(r.date) === String(Number(y) - 1));
  $('stYearTitle').textContent = (y === curY ? '올해 읽은 책' : y + '년 읽은 책');
  $('stPrev').textContent = (Number(y) - 1) + '년 ' + fmt(prevRows.length) + '권';
  $('stYearN').textContent = fmt(rows.length);
  $('stYearMeta').textContent = '권 · ' + fmt(pages) + '쪽';
  const delta = $('stDelta');
  delta.classList.remove('down', 'same');
  if (!prevRows.length) { delta.classList.add('same'); delta.textContent = rows.length ? '새 기록' : '—'; }
  else if (prevRows.length < 5) {
    const d = rows.length - prevRows.length;
    delta.textContent = (d > 0 ? '+' : (d < 0 ? '−' : '')) + Math.abs(d) + '권';
    if (d < 0) delta.classList.add('down');
    if (d === 0) delta.classList.add('same');
  }
  else {
    const p = Math.round((rows.length - prevRows.length) / prevRows.length * 100);
    delta.textContent = (p >= 0 ? '+' : '−') + Math.abs(p) + '%';
    if (p < 0) delta.classList.add('down');
    if (p === 0) delta.classList.add('same');
  }

  const months = Array.from({ length: 12 }, (_, i) => rows.filter(r => dYM(r.date) === y + '-' + pad2(i + 1)).length);
  const maxM = Math.max(1, ...months);
  const curM = (y === curY) ? now.getMonth() : 11;
  $('stPlot').innerHTML = months.map((n, i) => {
    const h = n ? Math.max(4, Math.round(n / maxM * 62)) : 0;
    return '<div class="bcol' + (i === curM ? ' on' : '') + '"><div class="bar" style="height:' + h + 'px"></div></div>';
  }).join('');
  $('stXrow').innerHTML = months.map((_, i) => '<span' + (i === curM ? ' class="on"' : '') + '>' + (i + 1) + '</span>').join('');
  const bestM = months.indexOf(Math.max(...months));
  const daysInYear = (y === curY) ? dayOfYear(now) : 365;
  const avg = rows.length / daysInYear;
  const avgTxt = avg > 0 && avg < 0.1 ? avg.toFixed(2) : avg.toFixed(1);
  const cap = rows.length
    ? '가장 많이 읽은 달은 <b>' + (bestM + 1) + '월, ' + months[bestM] + '권</b>이에요 · 하루 평균 <b>' + avgTxt + '권</b>'
    : '이 해에 담은 책이 아직 없어요';
  $('stCap').innerHTML = cap;

  /* 이번 달 · 이번 주 */
  const monthIdx = (y === curY) ? now.getMonth() : 11;
  const ym = y + '-' + pad2(monthIdx + 1);
  const mRows = rows.filter(r => dYM(r.date) === ym);
  const mPages = mRows.reduce((s, r) => s + booksPages(r), 0);
  const prevM = new Date(Number(y), monthIdx - 1, 1);
  const prevMRows = all.filter(r => dYM(r.date) === isoLocal(prevM).slice(0, 7));
  const byDay = {};
  mRows.forEach(r => { if (isExactDate(r.date)) byDay[r.date] = (byDay[r.date] || 0) + 1; });
  const bestDay = Object.keys(byDay).sort((a, b) => byDay[b] - byDay[a] || (a < b ? 1 : -1))[0];
  $('mcLab').textContent = (y === curY) ? '이번 달' : (monthIdx + 1) + '월';
  $('mcN').textContent = fmt(mRows.length);
  $('mcMeta').innerHTML = '<b>' + fmt(mPages) + '쪽</b> · 지난달 ' + fmt(prevMRows.length) + '권<br>가장 많이 읽은 날 ' +
    (bestDay ? '<b>' + (Number(bestDay.slice(5, 7))) + '.' + bestDay.slice(8, 10) + ' (' + byDay[bestDay] + '권)</b>' : '<b>-</b>');
  const weekStart = isoLocal(addDays(now, -6)), today = todayISO();
  const weekRows = rows.filter(r => isExactDate(r.date) && r.date >= weekStart && r.date <= today);
  if (y === curY) {
    $('mcRightLab').textContent = '이번 주';
    $('mcRight').innerHTML = fmt(weekRows.length) + '<small>권</small>';
  } else {
    $('mcRightLab').textContent = '하루 평균';
    const av = rows.length / 365;
    $('mcRight').innerHTML = (av > 0 && av < 0.1 ? av.toFixed(2) : av.toFixed(1)) + '<small>권</small>';
  }

  /* 한글 · 영어 */
  const ko = rows.filter(r => r.lang !== 'en').length;
  const en = rows.length - ko;
  const koPct = rows.length ? Math.round(ko / rows.length * 100) : 0;
  $('langNote').textContent = fmt(rows.length) + '권';
  $('langSplit').innerHTML = '<i style="width:' + koPct + '%;background:var(--accent)"></i><i style="width:' + (rows.length ? 100 - koPct : 0) + '%;background:#C4AF8B"></i>';
  $('langKo').textContent = '한글 ' + fmt(ko) + '권';
  $('langEn').textContent = '영어 ' + fmt(en) + '권';
  $('langKoPct').textContent = koPct + '%';
  $('langEnPct').textContent = (rows.length ? 100 - koPct : 0) + '%';

  /* 장르 */
  const gCount = {};
  rows.forEach(r => { gCount[r.genre] = (gCount[r.genre] || 0) + 1; });
  const gList = GENRES.map(g => ({ k: g.k, n: g.n, c: gCount[g.k] || 0 })).filter(g => g.c > 0).sort((a, b) => b.c - a.c);
  const gMax = Math.max(1, ...gList.map(g => g.c));
  $('genreNote').textContent = gList.length + '개 분야';
  $('genreBars').innerHTML = gList.length
    ? gList.map(g => '<div class="grow"><span class="gname">' + esc(g.n) + '</span><span class="gtrack"><i style="width:' + Math.round(g.c / gMax * 100) + '%"></i></span><span class="gval">' + fmt(g.c) + '</span></div>').join('')
    : '<div class="empty" style="padding:14px 0">담긴 책이 있으면 장르가 나뉘어 보여요</div>';

  /* 연도별 누적 */
  const byYear = {};
  all.forEach(r => { const yy = dY(r.date); if (/^\d{4}$/.test(yy)) byYear[yy] = (byYear[yy] || 0) + 1; });
  const maxYear = Math.max(Number(curY), ...Object.keys(byYear).map(Number));
  const yStart = Math.max(Number(Object.keys(byYear)[0] || maxYear), maxYear - 5);
  const yl = [];
  for (let yy = yStart; yy <= maxYear; yy++) yl.push(String(yy));
  const yMax = Math.max(1, ...yl.map(yy => byYear[yy] || 0));
  const totalYears = yl.reduce((s, yy) => s + (byYear[yy] || 0), 0);
  $('yearNote').textContent = yl.length + '년 ' + fmt(totalYears) + '권';
  $('yPlot').innerHTML = yl.map(yy => {
    const n = byYear[yy] || 0;
    const h = n ? Math.max(4, Math.round(n / yMax * 48)) : 0;
    return '<div class="ycolb' + (yy === y ? ' on' : '') + '"><span class="yval">' + (n || '·') + '</span><div class="ybar" style="height:' + h + 'px"></div></div>';
  }).join('');
  $('yRow').innerHTML = yl.map(yy => '<span' + (yy === y ? ' class="on"' : '') + '>' + yy + '</span>').join('');
}

/* ---------- 설정 탭 ---------- */
function renderSettings() {
  const urlIn = $('inSyncUrl'), passIn = $('inPass'), goalIn = $('inGoal');
  if (urlIn && document.activeElement !== urlIn) urlIn.value = getSyncUrl();
  if (passIn && document.activeElement !== passIn) passIn.value = getPass();
  if (goalIn && document.activeElement !== goalIn) goalIn.value = SETTINGS.yearGoal || '';
  $('autoSync').checked = !!SETTINGS.autoSync;
  $('lockOn').checked = !!(SETTINGS.lock && SETTINGS.lock.on);
  const hasPin = !!(SETTINGS.lock && SETTINGS.lock.pin);
  const hasPat = !!(SETTINGS.lock && SETTINGS.lock.pattern && SETTINGS.lock.pattern.length >= 4);
  $('lockPinState').textContent = hasPin ? '정해짐 (4자리)' : '아직 없음';
  $('lockPatState').textContent = hasPat ? '등록됨 (' + SETTINGS.lock.pattern.length + '점)' : '아직 없음';
  $('lockMode').value = (SETTINGS.lock && SETTINGS.lock.mode) || 'both';
  $('lockBadge').textContent = SETTINGS.lock.on ? '켜짐' : '꺼짐';
  $('verTxt').textContent = 'v' + VERSION;
  $('storeTxt').textContent = fmt(store.records.filter(r => !r.deleted).length) + '권 · 찜 ' +
    fmt(store.wish.filter(x => !x.deleted).length) + ' · 빌린 ' + fmt(store.lent.filter(x => !x.deleted).length);
  renderCardSettings();
  updateSyncBadge();
}

/* ---------- 🪪 도서관 회원증 (r6) ----------
   번호는 오직 이 브라우저 localStorage(luka.mgr.cards.v1)에만 둔다.
   시트·서버로는 보내지 않는다. */
let CARDS = [];
let cardActive = '';
let cardFormOpen = false;

function normCard(c) {
  if (!c || typeof c !== 'object') return null;
  if (typeof Code128 === 'undefined' || !Code128) return null;   /* r20 — 바코드 모듈이 없어도 시작이 멈추지 않게 */
  const number = Code128.cleanNumber(c.number || '');
  if (!number || !Code128.pickMode(number)) return null;
  return {
    id: String(c.id || ''),
    name: String(c.name || '').trim().slice(0, 10) || '회원증',
    number: number,
    at: Number(c.at) || 0
  };
}
function loadCards() {
  let arr = [];
  try {
    const raw = JSON.parse(localStorage.getItem(CARD_KEY) || '[]');
    if (Array.isArray(raw)) arr = raw;
  } catch (e) {}
  CARDS = safeStep('회원증 모양', () => arr.map(normCard).filter(Boolean)) || [];
  CARDS.forEach((c, i) => { if (!c.id) c.id = 'c' + (Date.now() + i).toString(36) + Math.random().toString(36).slice(2, 5); });
  if (!cardActive || !CARDS.some(c => c.id === cardActive)) cardActive = CARDS.length ? CARDS[0].id : '';
}
function saveCards() {
  try {
    localStorage.setItem(CARD_KEY, JSON.stringify(CARDS.map(c => ({ id: c.id, name: c.name, number: c.number, at: c.at }))));
  } catch (e) {}
}
function addCard(name, number) {
  const no = Code128.cleanNumber(number);
  if (!no) { toast('회원번호를 넣어 주세요'); return false; }
  if (!Code128.pickMode(no)) { toast('회원번호는 숫자와 영문으로만 넣어 주세요'); return false; }
  const nm = String(name || '').trim().slice(0, 10) || (CARDS.length === 0 ? '엄마' : '회원증' + (CARDS.length + 1));
  const id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  CARDS.push({ id: id, name: nm, number: no, at: Date.now() });
  cardActive = id;
  saveCards();
  renderCardSettings();
  renderCardModal();
  return true;
}
function removeCard(id) {
  const it = CARDS.find(c => c.id === id);
  if (!it) return;
  CARDS = CARDS.filter(c => c.id !== id);
  if (cardActive === id) cardActive = CARDS.length ? CARDS[0].id : '';
  saveCards();
  renderCardSettings();
  renderCardModal();
}

const CARD_ICON = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="3.2" y="4.6" width="2.2" height="14.8" rx="0.45"/><rect x="6.7" y="4.6" width="1.1" height="14.8" rx="0.4"/><rect x="9.1" y="4.6" width="2.2" height="14.8" rx="0.45"/><rect x="12.6" y="4.6" width="1.1" height="14.8" rx="0.4"/><rect x="15.0" y="4.6" width="2.2" height="14.8" rx="0.45"/><rect x="18.6" y="4.6" width="2.2" height="14.8" rx="0.45"/></svg>';

function openCards(id) {
  if (typeof Code128 === 'undefined' || !Code128) {
    toast('회원증 모듈을 불러오지 못했어요 · 앱을 다시 열어 주세요');
    return;
  }
  if (id) cardActive = id;
  if (!CARDS.some(c => c.id === cardActive)) cardActive = CARDS.length ? CARDS[0].id : '';
  cardFormOpen = false;
  renderCardModal();
  openSheet('sheetCards');
}

function renderCardModal() {
  const names = $('cardsNames'), body = $('cardsBody'), hint = $('cardsHint');
  if (!names || !body) return;

  if (cardFormOpen) {
    names.innerHTML = '<span class="cn on single">회원증 등록</span>';
    body.innerHTML =
      '<div class="cards-form">' +
        '<label class="fld"><span>별명</span><input class="in" id="mcName" type="text" maxlength="10" autocomplete="off" placeholder="예: 엄마"></label>' +
        '<label class="fld"><span>회원번호 (바코드 숫자)</span><input class="in" id="mcNo" type="text" inputmode="numeric" maxlength="24" autocomplete="off" spellcheck="false" placeholder="예: 99990000111122"></label>' +
        '<div class="btnrow"><button type="button" class="btn sec" data-act="cancel">취소</button>' +
        '<button type="button" class="btn pri" data-act="save">저장</button></div>' +
      '</div>';
    if (hint) hint.textContent = '번호는 이 폰에만 저장돼요';
    return;
  }

  if (!CARDS.length) {
    names.innerHTML = '<span class="cn on single">도서관 회원증</span>';
    body.innerHTML =
      '<div class="cards-empty">' +
        '<div class="ce-ico">' + CARD_ICON + '</div>' +
        '<b>아직 등록한 회원증이 없어요</b>' +
        '<p>별명과 회원번호를 넣으면 여기서 바로 바코드를 띄워 대출기에 댈 수 있어요.</p>' +
        '<div class="btnrow"><button type="button" class="btn pri wide" data-act="new">회원증 등록</button></div>' +
      '</div>';
    if (hint) hint.textContent = '번호는 이 폰에만 저장돼요';
    return;
  }

  const cur = CARDS.find(c => c.id === cardActive) || CARDS[0];
  names.innerHTML = CARDS.length > 1
    ? CARDS.map(c => '<button type="button" class="cn' + (c.id === cur.id ? ' on' : '') + '" data-card="' + esc(c.id) + '">' + esc(c.name) + '</button>').join('')
    : '<span class="cn on single">' + esc(cur.name) + '</span>';

  let bar = '';
  try { bar = Code128.svg(cur.number); } catch (e) { bar = ''; }
  body.innerHTML = '<div class="bc-wrap">' + bar + '</div>' +
    '<div class="bc-num" id="cardNum">' + esc(Code128.digitsLabel(cur.number)) + '</div>';
  if (hint) hint.textContent = '무인 대출기 스캐너에 대고 찍어 주세요 · 필요 시 화면 밝기를 높여 주세요';
}

function renderCardSettings() {
  const list = $('cardList'), badge = $('cardBadge');
  if (!list) return;
  if (badge) badge.textContent = CARDS.length ? CARDS.length + '장' : '없음';
  list.innerHTML = CARDS.length
    ? CARDS.map(c =>
        '<div class="crow">' +
          '<button type="button" class="crow-main" data-open="' + esc(c.id) + '">' +
            '<b>' + esc(c.name) + '</b><span>' + esc(Code128.digitsLabel(c.number)) + '</span>' +
          '</button>' +
          '<button type="button" class="tiny-btn" data-del="' + esc(c.id) + '">삭제</button>' +
        '</div>').join('')
    : '<div class="cards-none">아직 등록한 회원증이 없어요</div>';
}

function wireCards() {
  $('cardBtn').addEventListener('click', () => openCards());

  $('cardsNames').addEventListener('click', e => {
    const b = e.target.closest('button[data-card]');
    if (!b) return;
    cardActive = b.dataset.card;
    renderCardModal();
  });

  $('cardsBody').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'new') {
      cardFormOpen = true;
      renderCardModal();
      setTimeout(() => { const el = $('mcName'); if (el) el.focus(); }, 80);
    } else if (act === 'cancel') {
      cardFormOpen = false;
      renderCardModal();
    } else if (act === 'save') {
      const nEl = $('mcName'), noEl = $('mcNo');
      if (addCard(nEl ? nEl.value : '', noEl ? noEl.value : '')) {
        cardFormOpen = false;
        renderCardModal();
        toast('회원증을 등록했어요');
      }
    }
  });

  $('cardsBody').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (!e.target || e.target.id !== 'mcNo') return;
    e.preventDefault();
    const b = document.querySelector('#cardsBody [data-act="save"]');
    if (b) b.click();
  });

  $('cardList').addEventListener('click', async e => {
    const del = e.target.closest('[data-del]');
    if (del) {
      const it = CARDS.find(c => c.id === del.dataset.del);
      if (!it) return;
      const ok = await ask('회원증을 지울까요?', '「' + esc(it.name) + '」 회원증과 이 폰에 저장된 번호를 함께 지워요.', '지우기', true);
      if (ok) { removeCard(it.id); toast('회원증을 지웠어요'); }
      return;
    }
    const open = e.target.closest('[data-open]');
    if (open) openCards(open.dataset.open);
  });

  const addFromSet = () => {
    if (addCard($('inCardName').value, $('inCardNo').value)) {
      $('inCardName').value = '';
      $('inCardNo').value = '';
      toast('회원증을 등록했어요 · 위쪽 회원증 버튼에서 열 수 있어요');
    }
  };
  $('btnCardAdd').addEventListener('click', addFromSet);
  $('inCardNo').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addFromSet(); } });
}

/* =========================================================
   시트 · 메뉴 같은 작은 창
   ========================================================= */
/* v1.0.0 r31 — 시트는 늘 맨 위부터: 책 찾기(등록) 화면은 맨 위 「바코드로 찍기」 버튼부터 보이게.
   안드로이드 Chrome 은 display:none 으로 숨겼던 스크롤 상자를 다시 열 때 옛 스크롤 위치를 되살리고,
   포커스·키보드·스크롤 복원으로 열린 직후에 스스로 스크롤을 내리기도 한다.
   그래서 열자마자 · 다음 프레임(2번) · 애니메이션/전환 끝 · 60/100/250/450/700ms 뒤에 다시 0으로 잡고,
   사용자가 손대기 전(최대 1.2초)에는 스크롤이 생기면 그때마다 맨 위로 되돌린다. */
function resetSheetScroll(el) {
  if (!el) return;
  try { el.scrollTop = 0; el.scrollLeft = 0; } catch (e) {}
  el.querySelectorAll('.sheet-b, .sheet-p, .cards-p').forEach(s => {
    try { s.scrollTop = 0; s.scrollLeft = 0; } catch (e) {}
  });
}
const sheetTopHolds = new WeakMap();
function holdSheetTop(el) {
  if (!el) return;
  const prev = sheetTopHolds.get(el);
  if (prev) prev.stop();
  const panel = el.querySelector('.sheet-p');
  const body = el.querySelector('.sheet-b');
  let stopped = false;
  let guard = null;
  const reset = () => { if (!stopped && !el.hidden) resetSheetScroll(el); };
  reset();
  requestAnimationFrame(() => { reset(); requestAnimationFrame(reset); });
  const timers = [60, 100, 250, 450, 700].map(ms => setTimeout(reset, ms));
  if (panel) {
    panel.addEventListener('animationend', reset);
    panel.addEventListener('transitionend', reset);
  }
  el.addEventListener('animationend', reset);
  el.addEventListener('transitionend', reset);
  const onScroll = () => { if (body && body.scrollTop !== 0) body.scrollTop = 0; };
  if (body) body.addEventListener('scroll', onScroll, { passive: true });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    timers.forEach(clearTimeout);
    clearTimeout(guard);
    if (panel) {
      panel.removeEventListener('animationend', reset);
      panel.removeEventListener('transitionend', reset);
    }
    el.removeEventListener('animationend', reset);
    el.removeEventListener('transitionend', reset);
    if (body) body.removeEventListener('scroll', onScroll);
    ['touchstart', 'pointerdown', 'wheel', 'keydown', 'mousedown'].forEach(ev => el.removeEventListener(ev, stop));
  };
  /* 사용자가 직접 만지기 시작하면(또는 1.2초가 지나면) 스크롤 고정을 풀어 자유롭게 내려 볼 수 있게 */
  ['touchstart', 'pointerdown', 'wheel', 'keydown', 'mousedown'].forEach(ev => el.addEventListener(ev, stop, { passive: true }));
  guard = setTimeout(stop, 1200);
  sheetTopHolds.set(el, { stop });
}
function openSheet(id) {
  const el = $(id);
  if (!el) return;
  el.hidden = false;
  holdSheetTop(el);
}
function closeSheet(id) {
  const el = $(id);
  if (!el) return;
  el.hidden = true;
  if (id === 'sheetItem') stopCam();
  maybeSwReload();   /* r31 — 새 판이 준비돼 있었고 시트를 닫았으면 지금 새 판으로 */
}
const openSheets = () => [...document.querySelectorAll('.sheet')].filter(s => !s.hidden);
/* v1.0.0 r31 — 새 판(서비스 워커)이 준비됐을 때 지금 하던 일이 없으면 바로 새 판으로 연다 */
let swPendingReload = false;
let swReloading = false;
function maybeSwReload() {
  if (!swPendingReload || swReloading) return;
  if (document.visibilityState !== 'visible') return;
  if (openSheets().length > 0) return;
  if (cam.active || cam.loading) return;
  if (syncBusy || syncTimer) return;   /* 방금 담은 책이 시트로 올라가는 중이면 그걸 끝내고 */
  if (document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  swReloading = true;
  swPendingReload = false;
  location.reload();
}

/* 확인 창 (Promise) */
let askResolve = null;
let askIsInput = false;
function ask(title, body, okLabel, danger) {
  askIsInput = false;
  return new Promise(resolve => {
    $('askH').textContent = title;
    $('askBody').innerHTML = body;
    const yes = $('askYes');
    yes.textContent = okLabel || '확인';
    yes.className = 'btn ' + (danger ? 'danger' : 'pri');
    askResolve = resolve;
    openSheet('sheetAsk');
  });
}
function askInput(title, body, opts) {
  opts = opts || {};
  askIsInput = true;
  return new Promise(resolve => {
    $('askH').textContent = title;
    $('askBody').innerHTML = body + '<input class="in" id="askIn" style="margin-top:10px" type="' + (opts.type || 'text') +
      '" inputmode="' + (opts.inputmode || 'text') + '" maxlength="' + (opts.maxlength || 40) + '" value="' + esc(opts.value || '') +
      '" placeholder="' + esc(opts.placeholder || '') + '" autocomplete="off">';
    const yes = $('askYes');
    yes.textContent = opts.ok || '저장';
    yes.className = 'btn pri';
    askResolve = v => resolve(v);
    openSheet('sheetAsk');
    setTimeout(() => { const el = $('askIn'); if (el) el.focus(); }, 120);
    $('askIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('askYes').click(); } });
  });
}
function closeAsk(value) {
  const fn = askResolve;
  askResolve = null;
  askIsInput = false;
  closeSheet('sheetAsk');
  if (fn) fn(value);
}

/* 선택 메뉴 */
let pickCb = null;
function openPick(title, options, current, cb) {
  $('pickH').textContent = title;
  pickCb = cb;
  $('pickBody').innerHTML = options.map(o =>
    '<button type="button" data-v="' + esc(o.v) + '" class="' + (o.v === current ? 'on' : '') + '"><i></i><span>' + esc(o.n) + '</span>' +
    (o.badge ? '<span class="n">' + esc(o.badge) + '</span>' : '') + '</button>').join('');
  openSheet('sheetPick');
}

/* =========================================================
   이미 담긴 책인지 — ISBN 또는 제목(+지은이)으로
   ========================================================= */
function titleKey(t) {
  return String(t || '').toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]|〈[^〉]*〉/g, ' ')
    .replace(/[^0-9a-z가-힣]/g, '');
}
function isbnCore(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 13) return d.slice(3, 12);
  if (d.length === 10) return d.slice(0, 9);
  return '';
}
function recDupLabel(it) {
  if (it.status === 'reading') return { mark: '📖', short: '읽는 중', label: '지금 읽는 책' };
  if (isMonthDate(it.date)) return { mark: '✓', short: '읽은 책', label: '이미 읽은 책 · ' + dY(it.date) + '년 ' + Number(it.date.slice(5, 7)) + '월' };
  if (!isExactDate(it.date)) return { mark: '✓', short: '읽은 책', label: '언젠가 읽은 책' };
  const t = parseD(it.date);
  return { mark: '✓', short: '읽은 책', label: '이미 읽은 책 · ' + t.getFullYear() + '.' + pad2(t.getMonth() + 1) + '.' + pad2(t.getDate()) };
}
function dupOf(book) {
  if (!book) return null;
  const t = titleKey(book.title), core = isbnCore(book.isbn);
  if (!t && !core) return null;
  const a = titleKey(book.author);
  const self = ui.item || null;
  const same = (kind, it) => {
    if (self && self.id && self.kind === kind && it.id === self.id) return false;
    const icore = isbnCore(it.isbn);
    if (core && icore && icore === core) return true;
    const it2 = titleKey(it.title);
    if (!t || !it2) return false;
    if (it2 === t) return true;
    /* 앞부분만 같을 때는 지은이까지 비슷해야 하고, 뒤에 권수가 남아 있으면 다른 책으로 본다
       (「푸른 사자 와니니」를 읽었는데 「푸른 사자 와니니 3」을 이미 읽은 책으로 잡지 않게) */
    const [longer, shorter] = t.length > it2.length ? [t, it2] : [it2, t];
    if (shorter.length >= 4 && longer.indexOf(shorter) === 0 && !/\d/.test(longer.slice(shorter.length))) {
      const b = titleKey(it.author);
      if (a && b && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return true;
    }
    return false;
  };
  const rec = viewRecords().find(it => same('rec', it));
  if (rec) { const L = recDupLabel(rec); return { kind: 'rec', item: rec, tone: 'read', mark: L.mark, short: L.short, label: L.label }; }
  const lent = viewLent().find(it => same('lent', it));
  if (lent) return { kind: 'lent', item: lent, tone: 'lent', mark: '📖', short: '빌린 책', label: '지금 빌린 책' + (isExactDate(lent.due) ? ' · 반납 ' + dueText(lent.due) : '') };
  const wish = viewWish().find(it => same('wish', it));
  if (wish) return { kind: 'wish', item: wish, tone: 'wish', mark: '🔖', short: '찜한 책', label: '이미 찜한 책' };
  return null;
}
function dupChipHtml(book) {
  const dp = dupOf(book);
  return dp ? ' <span class="dupchip ' + dp.tone + '">' + dp.mark + ' ' + esc(dp.short) + '</span>' : '';
}
function renderDupNote() {
  const box = $('dupNote');
  if (!box) return;
  const title = ($('fTitle').value || '').trim();
  const isbn = normIsbn($('fIsbn').value || '');
  const dp = (title || isbn) ? dupOf({ title: title, author: $('fAuthor').value, isbn: isbn }) : null;
  if (!dp) { box.hidden = true; box.innerHTML = ''; return; }
  box.className = 'dupnote ' + dp.tone;
  box.hidden = false;
  box.innerHTML = '<b>' + dp.mark + ' ' + esc(dp.label) + '</b><span>같은 책이 기록에 있어요</span>';
}

/* =========================================================
   책 담기 / 고치기
   ========================================================= */
function blankDraft(status) {
  return {
    kind: 'rec', id: null, title: '', author: '', isbn: '', total: 0, pages: 0, cover: '', coverClearedAt: 0,
    lang: 'ko', genre: 'etc', status: status || 'done', date: todayISO(), due: '',
    lib: '', ar: 0, createdAt: 0, updatedAt: 0
  };
}
function openItem(opts) {
  opts = opts || {};
  ui.item = opts.item || null;
  const d = blankDraft(opts.status || 'done');
  if (ui.item) {
    Object.assign(d, ui.item.item);
    d.kind = ui.item.kind;
    if (!(d.total > 0) && Number(d.pages) > 0) d.total = Number(d.pages);   /* r15 — 쪽수는 total 칸으로 보여 준다 */
    if (ui.item.kind === 'wish') d.status = 'wish';
    if (ui.item.kind === 'lent') {
      d.status = 'lent';
      /* r16 — 예전에 담아 언어·장르가 비어 있는 빌린 책은 제목으로 채워 폼을 연다 */
      if (!d.lang) d.lang = isKo(d.title) ? 'ko' : 'en';
      if (!d.genre) d.genre = 'etc';
    }
  }
  ui.draft = d;
  ui.dateMode = isMonthDate(d.date) ? 'month' : (isExactDate(d.date) ? 'day' : 'none');

  $('itemH').textContent = ui.item ? '책 고치기' : '책 찾기';
  const searching = !ui.item;
  document.querySelectorAll('.find-only').forEach(el => { el.hidden = !searching; });
  $('findState').hidden = !searching;
  $('findList').hidden = !searching;
  $('findList').innerHTML = '';
  $('findState').textContent = '';
  $('qTitle').value = '';
  $('qIsbn').value = '';
  $('itemForm').hidden = false;

  fillForm(d);
  if (!searching) stopCam();
  openSheet('sheetItem');   /* r31 — 책 찾기·고치기 모두 맨 위(「바코드로 찍기」 버튼)부터 — holdSheetTop 이 열린 뒤 여러 번 잡는다 */
  if (opts.scan && !ui.item) setTimeout(startCam, 220);
}
function fillForm(d) {
  ui.draft = d;
  $('fHeadT').textContent = d.title || '새 책';
  $('fHeadS').textContent = [d.author, d.total ? d.total + '쪽' : '', d.isbn].filter(Boolean).join(' · ') || '표지·쪽수는 찾은 대로 채워요';
  const img = $('fCov'), ph = $('fCovPh');
  if (d.cover) { img.src = d.cover; img.hidden = false; ph.hidden = true; }
  else { img.hidden = true; img.removeAttribute('src'); ph.hidden = false; }
  if ($('btnCoverClear')) $('btnCoverClear').hidden = !d.cover;
  $('fTitle').value = d.title || '';
  $('fAuthor').value = d.author || '';
  $('fPages').value = d.total || '';
  $('fIsbn').value = d.isbn || '';
  $('fLang').value = d.lang === 'en' ? 'en' : 'ko';
  if ($('fAr')) $('fAr').value = d.ar > 0 ? Number(d.ar).toFixed(1) : '';
  arFillDraft();   /* r12: 영어책이면 내장 표에서 AR을 찾아 넣는다 */
  $('fGenre').innerHTML = GENRES.map(g => '<option value="' + g.k + '"' + (g.k === (d.genre || 'etc') ? ' selected' : '') + '>' + g.n + '</option>').join('');
  $('fStatus').querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b.dataset.v === d.status));
  /* r27 — 읽는 중일 때만 «현재 읽은 쪽수» 칸과 전체 쪽수 이름을 바꾼다 */
  const reading = d.status === 'reading';
  if ($('fPagesLbl')) $('fPagesLbl').textContent = reading ? '전체 쪽수' : '쪽수';
  if ($('fReadPageWrap')) {
    $('fReadPageWrap').hidden = !reading;
    const rv = reading ? pageClamp(d.pages, d.total) : 0;
    if ($('fReadPage')) $('fReadPage').value = rv > 0 ? rv : '';
  }
  syncReadPreview();
  const dateWrap = $('fDateWrap'), dueWrap = $('fDueWrap'), libWrap = $('fLibWrap');
  dateWrap.hidden = d.status === 'wish' || d.status === 'lent';
  dueWrap.hidden = d.status !== 'lent';
  if (libWrap) libWrap.hidden = d.status !== 'lent';   /* r14 — 빌린 책일 때만 「어느 도서관인가요?」 */
  syncLibChips();
  const inp = $('fDate');
  if (ui.dateMode === 'month') { inp.type = 'month'; inp.value = isMonthDate(d.date) ? d.date : ''; }
  else if (ui.dateMode === 'day') { inp.type = 'date'; inp.value = isExactDate(d.date) ? d.date : ''; }
  else { inp.type = 'date'; inp.value = ''; }
  document.querySelectorAll('[data-date]').forEach(b => b.classList.toggle('on', b.dataset.date === ui.dateMode));
  $('fDue').value = isExactDate(d.due) ? d.due : '';
  renderDupNote();
  renderDraftLib();
}
/* r14 — 도서관 칩: 하나 고르고, 고른 것을 다시 누르면 해제 */
function syncLibChips() {
  const box = $('fLib');
  if (!box) return;
  const cur = normLib(ui.draft && ui.draft.lib);
  box.querySelectorAll('.chip[data-lib]').forEach(b => b.classList.toggle('on', b.dataset.lib === cur));
}
/* 🏛️ 책 담기 화면 — 이 책이 잠원·반포에 있나, 청구기호는? (결과에서 바로 확인) */
function draftLibHtml(d) {
  if (!d) return '';
  const others = Array.isArray(d.others) ? d.others : [];
  const okN = others.filter(o => /대출가능/.test(o.loan || '')).length;
  const noneHere = !(d.wj || d.bp);
  const tail = others.length
    ? '<div class="lo-none">🏛️ 다른 서초 도서관 ' + others.length + '곳 · ' + (okN ? '대출가능 ' + okN + '곳' : '대출가능 없음') + '</div>'
    : (noneHere ? '<div class="lo-none">잠원·반포에는 없어요</div>' : '');
  return '<div class="libs">' + libRowHtml('잠원', d.wj) + libRowHtml('반포', d.bp) + '</div>' + tail;
}
async function renderDraftLib() {
  const wrap = $('draftLibWrap'), box = $('draftLib');
  if (!wrap || !box) return;
  const d = ui.draft || {};
  const isbn = normIsbn(d.isbn || '').slice(0, 13);
  if (isbn.length !== 13 && isbn.length !== 10) { wrap.hidden = true; box.innerHTML = ''; return; }
  const item = { isbn: isbn, title: d.title || '' };
  wrap.hidden = false;
  const hit = libDataOf(item);
  if (hit) { box.innerHTML = draftLibHtml(hit); return; }
  box.innerHTML = '<div class="lo-none">잠원·반포에 있는지 확인하는 중이에요…</div>';
  const token = (ui.draftLibToken = (ui.draftLibToken || 0) + 1);
  try {
    const data = await lookupLibrary(item, false);
    if (token !== ui.draftLibToken) return;
    box.innerHTML = draftLibHtml(data);
  } catch (e) {
    if (token === ui.draftLibToken) box.innerHTML = '<div class="lo-none">도서관 정보를 확인하지 못했어요</div>';
  }
}
function readForm() {
  const d = ui.draft;
  if (!d) return;
  d.title = ($('fTitle').value || '').trim();
  d.author = ($('fAuthor').value || '').trim();
  d.total = Math.round(Number($('fPages').value) || 0);
  d.isbn = normIsbn($('fIsbn').value || '');
  d.lang = $('fLang').value === 'en' ? 'en' : 'ko';
  d.ar = d.lang === 'en' ? normAr($('fAr') ? $('fAr').value : d.ar) : 0;
  d.genre = GENRE_MAP[$('fGenre').value] ? $('fGenre').value : d.genre;
  d.due = isExactDate($('fDue').value) ? $('fDue').value : d.due;
  /* r27 — 읽는 중이면 현재 쪽수를 폼에서 읽어 둔다 */
  if (d.status === 'reading' && $('fReadPage')) d.pages = pageClamp($('fReadPage').value, d.total);
}
/* r27 — 담기·고치기 폼의 «현재 읽은 쪽수 / 전체 쪽수 · %» 미리보기 */
function syncReadPreview() {
  const t = Math.max(0, Math.round(Number(($('fPages') || {}).value) || 0));
  const inp = $('fReadPage');
  if (inp) inp.max = t > 0 ? String(t) : '9999';
  const n = pageClamp(inp ? inp.value : '', t);
  if ($('fReadTotal')) $('fReadTotal').textContent = t > 0 ? fmt(t) : '?';
  if ($('fReadPct')) $('fReadPct').textContent = t > 0 ? Math.max(0, Math.min(100, Math.round(n / t * 100))) + '%' : '—';
}
function applyBook(b) {
  const d = ui.draft;
  if (!b) return;
  if (b.title && b.title !== d.title) d.ar = normAr(b.ar);   /* 다른 책으로 바뀌면 이전 책의 AR은 버린다 */
  d.title = b.title || d.title;
  d.author = b.author || d.author;
  d.isbn = b.isbn || d.isbn;
  /* r17 — 가져온 책의 쪽수를 폼에 넣는다. 다만 1쪽(`1 v.` 권수 오파싱)은 믿지 않는다 */
  const gotPg = Math.round(Number(b.total) || 0);
  const curPg = Math.round(Number(d.total) || 0);
  d.total = (gotPg > 1) ? gotPg : (curPg > 0 ? curPg : gotPg);
  /* r25 — 내가 찍어 올린 표지(사진)는 책 정보를 가져와도 그대로 둔다 */
  d.cover = coverIsData(d.cover) ? d.cover : (b.cover || d.cover);
  d.lang = b.lang === 'en' ? 'en' : 'ko';
  d.genre = b.genre || d.genre || guessGenre(b.subjects, b.title, b.total);
  fillForm(d);
}
/* v1.0.0 r25 — 📷 고른 사진을 줄여 표지로 넣거나 지운다 */
async function onCoverFile(e) {
  const inp = e.target;
  const f = inp.files && inp.files[0];
  inp.value = '';
  if (!f || !ui.draft) return;
  readForm();
  try {
    const url = await compressCoverFile(f);
    if (!ui.draft) return;
    ui.draft.cover = url;
    ui.draft.coverClearedAt = 0;
    fillForm(ui.draft);
    toast('표지를 올렸어요 📷');
  } catch (err) {
    toast(err && err.message === 'too_big' ? '사진이 너무 커요 · 더 작은 사진으로 올려 주세요' : '사진을 읽지 못했어요');
  }
}
function clearItemCover() {
  if (!ui.draft || !ui.draft.cover) return;
  readForm();
  ui.draft.cover = '';
  ui.draft.coverClearedAt = Date.now();
  fillForm(ui.draft);
  toast('표지를 지웠어요');
}
async function findTitle() {
  const q = ($('qTitle').value || '').trim();
  if (q.length < 2) { toast('제목을 두 글자 이상 넣어 주세요'); return; }
  if (ui.findBusy) return;
  ui.findBusy = true;
  $('findState').textContent = '책을 찾는 중이에요…';
  $('findList').innerHTML = '';
  try {
    const list = await searchBooks(q);
    if (!list.length) {
      $('findState').textContent = '찾지 못했어요 · 아래에 직접 적어 담을 수 있어요';
      const d = ui.draft;
      if (!d.title) { d.title = q; fillForm(d); }
      return;
    }
    $('findState').textContent = list.length + '권을 찾았어요 · 담을 책을 눌러 주세요';
    $('findList').innerHTML = list.map((b, i) =>
      '<button type="button" class="srow" data-find="' + i + '">' + coverHtml(b, 'wcov') +
      '<div class="srow-t"><h4>' + esc(b.title) + '</h4><p>' + esc(b.author || '지은이 모름') + '</p>' +
      '<div class="m">' + [b.publisher, b.total ? fmt(b.total) + '쪽' : '', b.isbn].filter(Boolean).join(' · ') + dupChipHtml(b) + '</div></div>' +
      '<span class="go">담기 ›</span></button>').join('');
    $('findList').dataset.cache = JSON.stringify(list.map(b => ({
      title: b.title, author: b.author, isbn: b.isbn, total: b.total, cover: b.cover,
      lang: b.lang, genre: b.genre, subjects: b.subjects || []
    })));
  } catch (e) {
    $('findState').textContent = '인터넷으로 책 정보를 못 가져왔어요 · 직접 적어 담을 수 있어요';
  } finally { ui.findBusy = false; }
}
async function findIsbn() {
  const raw = ($('qIsbn').value || '').trim();
  const isbn = normIsbn(raw);
  if (isbn.length !== 13 && isbn.length !== 10) { toast('ISBN은 10자리나 13자리 숫자예요'); return; }
  if (ui.findBusy) return;
  ui.findBusy = true;
  $('findState').textContent = 'ISBN으로 찾는 중이에요…';
  $('findList').innerHTML = '';
  try {
    const b = await lookupByIsbn(isbn);
    if (b && b.title) { applyBook(b); $('findState').textContent = '찾았어요 · 아래에서 확인하고 저장해 주세요'; }
    else { $('findState').textContent = 'ISBN으로 찾지 못했어요 · 제목을 직접 적어 주세요'; ui.draft.isbn = isbn; fillForm(ui.draft); }
  } finally { ui.findBusy = false; }
}
/* ISBN 바코드 → 조회 → 담기 */
async function isbnFound(code) {
  const isbn = normIsbn(code);
  stopCam();
  $('scanBox').hidden = true;
  $('qIsbn').value = isbn;
  $('findState').textContent = 'ISBN ' + isbn + ' · 책을 찾는 중이에요…';
  try {
    const b = await lookupByIsbn(isbn);
    if (b && b.title) { applyBook(b); $('findState').textContent = '찾았어요 · 아래에서 확인하고 저장해 주세요'; }
    else { ui.draft.isbn = isbn; fillForm(ui.draft); $('findState').textContent = 'ISBN으로 찾지 못했어요 · 제목을 직접 적어 주세요'; }
  } catch (e) {
    $('findState').textContent = '책 정보를 못 가져왔어요 · 제목을 직접 적어 주세요';
  }
}
function saveItem() {
  const d = ui.draft;
  const title = ($('fTitle').value || '').trim();
  if (!title) { toast('제목을 적어 주세요'); $('fTitle').focus(); return; }
  const author = ($('fAuthor').value || '').trim();
  const total = Math.max(0, Math.min(9999, Math.round(Number($('fPages').value) || 0)));
  const isbn = normIsbn($('fIsbn').value || '').slice(0, 13);
  const lang = $('fLang').value === 'en' ? 'en' : 'ko';
  const genre = GENRE_MAP[$('fGenre').value] ? $('fGenre').value : 'etc';
  const status = d.status;
  const now = Date.now();
  const base = {
    title: title.slice(0, 90), author: author.slice(0, 70), isbn: isbn,
    cover: d.cover || '', coverClearedAt: (!d.cover && d.coverClearedAt) ? d.coverClearedAt : 0,
    ar: lang === 'en' ? normAr($('fAr') ? $('fAr').value : d.ar) : 0
  };

  if (status === 'wish') {
    const item = normWish(Object.assign({}, base, {
      id: d.id || undefined, lang: lang,
      total: total, pages: total,
      createdAt: d.createdAt || now, updatedAt: now
    }));
    if (ui.item && ui.item.kind === 'wish') {
      const i = store.wish.findIndex(x => x.id === d.id);
      if (i >= 0) store.wish[i] = item; else store.wish.push(item);
    } else {
      if (ui.item && ui.item.kind === 'rec') removeRecord(d.id);
      if (ui.item && ui.item.kind === 'lent') removeLent(d.id);
      store.wish.push(item);
    }
    afterSave('찜한 책에 담았어요', 'wish');
    return;
  }
  if (status === 'lent') {
    const due = isExactDate($('fDue').value) ? $('fDue').value : '';
    const item = normLent(Object.assign({}, base, {
      id: d.id || undefined, due: due, lib: normLib(d.lib),
      total: total, pages: total,   /* r15 — 빌린 책도 쪽수를 기억한다 */
      lang: lang, genre: genre,     /* r16 — 저장할 때 언어·장르를 빠뜨리지 않는다 */
      createdAt: d.createdAt || now, updatedAt: now
    }));
    if (ui.item && ui.item.kind === 'lent') {
      const i = store.lent.findIndex(x => x.id === d.id);
      if (i >= 0) store.lent[i] = item; else store.lent.push(item);
    } else {
      if (ui.item && ui.item.kind === 'rec') removeRecord(d.id);
      if (ui.item && ui.item.kind === 'wish') removeWish(d.id);
      store.lent.push(item);
    }
    clearWishForLent(item); /* r13 — 같은 책이 찜한 책에 남아 있으면 함께 뺀다 */
    afterSave('빌린 책에 담았어요', 'lent');
    return;
  }
  /* 읽은 책 · 읽는 중 */
  let date = '';
  const inp = $('fDate');
  if (ui.dateMode === 'day') date = isExactDate(inp.value) ? inp.value : '';
  else if (ui.dateMode === 'month') date = /^\d{4}-\d{2}$/.test(inp.value) ? inp.value : '';
  else date = '';
  /* r27 — 읽는 중이면 «현재 읽은 쪽수»를 pages 칸에 저장 (빈칸 0 · 전체 쪽수 넘으면 전체 쪽수로) */
  let pages = total, clampMsg = '';
  if (status === 'reading') {
    const raw = $('fReadPage') ? $('fReadPage').value : '';
    const nRaw = Math.round(Number(raw) || 0);
    pages = pageClamp(raw, total);
    if (raw !== '' && (nRaw < 0 || (total > 0 && nRaw > total))) {
      clampMsg = nRaw < 0 ? '0쪽보다 작을 수 없어 0쪽으로 맞췄어요' : '전체 쪽수(' + fmt(total) + '쪽)보다 클 수 없어 ' + fmt(pages) + '쪽으로 맞췄어요';
    }
  }
  const item = normRecord(Object.assign({}, base, {
    id: d.id || undefined,
    total: total, pages: pages,
    status: status === 'reading' ? 'reading' : 'done',
    lang: lang, genre: genre, date: date,
    indep: d.indep || '', diff: d.diff || '', density: d.density || 0, tags: d.tags || [],
    createdAt: d.createdAt || now, updatedAt: now
  }));
  if (ui.item && ui.item.kind === 'rec') {
    const i = store.records.findIndex(x => x.id === d.id);
    if (i >= 0) store.records[i] = item; else store.records.push(item);
  } else {
    if (ui.item && ui.item.kind === 'wish') removeWish(d.id);
    /* r24 — 빌린 책을 읽은 책으로 바꿔 저장해도 빌린 책 목록에는 그대로 둔다. 빠지는 건 「✓ 반납」을 눌렀을 때만 */
    store.records.push(item);
  }
  afterSave(clampMsg || '기록에 담았어요', 'rec');
}
function afterSave(msg, where) {
  saveStore();
  closeSheet('sheetItem');
  if (where === 'wish' || where === 'lent') { ui.wishSeg = where; saveUi(); setTab('wish'); }
  else setTab('rec');
  renderAll();
  queueSync();
  toast(msg);
}
function removeRecord(id, silent) {
  const i = store.records.findIndex(x => x.id === id);
  if (i < 0) return;
  if (silent) { store.records.splice(i, 1); return; }
  store.records[i] = Object.assign({}, store.records[i], { deleted: true, updatedAt: Date.now() });
}
function removeWish(id, silent) {
  const i = store.wish.findIndex(x => x.id === id);
  if (i < 0) return;
  const item = store.wish[i];
  if (silent) { store.wish.splice(i, 1); return; }
  markGrave('wish', item);
  store.wish.splice(i, 1);
}
function removeLent(id, silent) {
  const i = store.lent.findIndex(x => x.id === id);
  if (i < 0) return;
  const item = store.lent[i];
  if (silent) { store.lent.splice(i, 1); return; }
  markGrave('lent', item);
  store.lent.splice(i, 1);
}
/* v1.0.0 r13 — 빌린 책으로 담을 때, 찜한 책에 같은 책이 남아 있으면 함께 정리한다.
   찜에서 넘어온 길뿐 아니라 바코드·ISBN·검색·직접 입력 어느 길로 담아도
   ISBN13이 같거나, 공백·괄호·구두점을 뺀 제목이 같으면 같은 책으로 본다.
   이미 지운 표식이 있는 항목은 건너뛰고, 지운 표식(deleted)은 시트로도 올라간다. */
function clearWishForLent(src) {
  if (!src) return 0;
  const isbn = normIsbn(src.isbn || '').slice(0, 13);
  const title = flatQ(src.title);
  if (!isbn && !title) return 0;
  const hit = store.wish.filter(w => w && !w.deleted && (
    (isbn && normIsbn(w.isbn || '').slice(0, 13) === isbn) ||
    (!!title && flatQ(w.title) === title)
  ));
  hit.forEach(w => removeWish(w.id, false));
  return hit.length;
}

/* =========================================================
   상세 보기
   ========================================================= */
let detailRef = null;
function findAny(kind, id) {
  if (kind === 'rec') return viewRecords().find(r => r.id === id) || null;
  if (kind === 'wish') return viewWish().find(r => r.id === id) || null;
  if (kind === 'lent') return viewLent().find(r => r.id === id) || null;
  return null;
}
function openDetail(kind, id) {
  const it = findAny(kind, id);
  if (!it) return;
  detailRef = { kind: kind, id: id, item: it };
  const demo = isDemo();
  let head = '', meta = '', extra = '';
  if (kind === 'rec') {
    head = '<div class="detail-big">' + coverHtml(it, 'wcov') + '<div class="dt"><h3>' + esc(it.title) + '</h3><p>' + esc(it.author || '지은이 모름') + '</p>' +
      '<div class="detail-meta"><span class="tag">' + (it.lang === 'en' ? '영어' : '한글') + '</span><span class="tag genre">' + esc((GENRE_MAP[it.genre] || GENRE_MAP.etc).n) + '</span>' +
      (it.lang === 'en' && it.ar > 0 ? '<span class="tag">AR ' + Number(it.ar).toFixed(1) + '</span>' : '') +
      (it.status === 'reading' ? '<span class="tag">읽는 중</span>' : '') + '</div></div></div>';
    if (it.status === 'reading') {
      meta = quickPageHtml(it) + '<div class="quote">' + esc(dateLongLabel(it.date)) + (it.isbn ? ' · ISBN ' + esc(it.isbn) : '') + '</div>';
    } else {
      meta = '<div class="quote">' + esc(dateLongLabel(it.date)) + ' · ' + pageLabel(it) + (it.isbn ? ' · ISBN ' + esc(it.isbn) : '') + '</div>';
    }
  } else if (kind === 'wish') {
    const d = libDataOf(it);
    head = '<div class="detail-big">' + coverHtml(it, 'wcov') + '<div class="dt"><h3>' + esc(it.title) + '</h3><p>' + esc(it.author || '지은이 모름') + '</p>' +
      '<div class="detail-meta">' + badgeHtml(it) + '</div></div></div>';
    extra = '<div class="libs" style="margin-top:12px;border-top:1px solid var(--line-soft)">' + libRowHtml('잠원', d && d.wj) + libRowHtml('반포', d && d.bp) + '</div>';
    const wjCall = (d && d.wj && d.wj.callNo) || '', bpCall = (d && d.bp && d.bp.callNo) || '';
    extra += alphaRulerHtml(wjCall || bpCall, wjCall ? '잠원' : '반포');
    extra += othersBlockHtml(d, false, it.id);
  } else {
    const due = dueInfo(it.due);
    const pg = itemPages(it);
    head = '<div class="detail-big">' + coverHtml(it, 'wcov') + '<div class="dt"><h3>' + esc(it.title) + '</h3><p>' + esc(it.author || '지은이 모름') + '</p>' +
      '<div class="detail-meta">' + (libLabel(it.lib) ? '<span class="tag lib">🏛️ ' + esc(libLabel(it.lib)) + '</span>' : '') +
      (pg > 0 ? '<span class="tag">' + fmt(pg) + '쪽</span>' : '') +
      (Number(it.ar) > 0 ? '<span class="tag">AR ' + Number(it.ar).toFixed(1) + '</span>' : '') +
      (due ? '<span class="tag">' + esc(due.label) + '</span>' : '') + '</div></div></div>';
    extra = '<div class="quote">' + (parseSyncDate(it.due) ? esc(dateLongLabel(parseSyncDate(it.due))) + ' 반납' : '반납일을 모르겠어요') + '</div>';
  }
  $('sheetDetail').querySelector('h2').textContent = demo ? '예시 기록' : '책 자세히';
  $('detailBody').innerHTML = head + meta + extra;
  $('btnEdit').hidden = demo;
  $('btnDelete').hidden = demo;
  openSheet('sheetDetail');
}

/* v1.0.0 r27 — 책 자세히: 읽는 중 책의 현재 쪽수 빠른 입력 카드 */
function quickPageHtml(it) {
  const m = readingMeta(it);
  return '<div class="pg-card" id="pgQuick">' +
    '<div class="pg-lbl"><span id="pgLabel">' + readingLabel(m) + '</span></div>' +
    '<div class="pg-bar" id="pgBarWrap"' + (m.total > 0 ? '' : ' hidden') + '><i id="pgBar" style="width:' + (m.pct || 0) + '%"></i></div>' +
    '<div class="pg-edit">' +
      '<input class="in pg-in" id="pgIn" type="number" inputmode="numeric" min="0" step="1"' + (m.total > 0 ? ' max="' + m.total + '"' : '') +
        ' value="' + (m.read > 0 ? m.read : '') + '" placeholder="0" aria-label="현재 읽은 쪽수">' +
      '<span class="pg-of">/ <b id="pgTotal">' + (m.total > 0 ? fmt(m.total) : '?') + '</b>쪽</span>' +
      '<button type="button" class="pg-save" id="pgSave">저장</button>' +
    '</div>' +
  '</div>';
}
function pgPreview() {
  const it = detailRef && detailRef.kind === 'rec' ? findAny('rec', detailRef.id) : null;
  if (!it) return;
  const total = Math.max(0, Math.round(Number(it.total) || 0));
  const inp = $('pgIn');
  const n = pageClamp(inp ? inp.value : '', total);
  const m = { total: total, read: n, pct: total > 0 ? Math.max(0, Math.min(100, Math.round(n / total * 100))) : null };
  const lbl = $('pgLabel'); if (lbl) lbl.textContent = readingLabel(m);
  const bar = $('pgBar'); if (bar) bar.style.width = (m.pct || 0) + '%';
}
function saveQuickPage() {
  if (!detailRef || detailRef.kind !== 'rec') return;
  const it = findAny('rec', detailRef.id) || detailRef.item;
  if (!it || it.status !== 'reading') return;
  const total = Math.max(0, Math.round(Number(it.total) || 0));
  const prev = Math.round(Number(it.pages) || 0);
  const inp = $('pgIn');
  const raw = inp ? inp.value : '';
  const nRaw = Math.round(Number(raw) || 0);
  const next = pageClamp(raw, total);
  const clamped = raw !== '' && (nRaw < 0 || (total > 0 && nRaw > total));
  if (next === prev && !clamped) {
    toast('이미 ' + fmt(next) + '쪽이에요');
    return;
  }
  it.pages = next;
  it.updatedAt = Date.now();
  saveStore();
  renderAll();
  queueSync();
  openDetail('rec', it.id);
  if (clamped) toast(nRaw < 0 ? '0쪽보다 작을 수 없어 0쪽으로 맞췄어요' : '전체 쪽수(' + fmt(total) + '쪽)보다 클 수 없어 ' + fmt(next) + '쪽으로 맞췄어요');
  else toast('현재 쪽수를 저장했어요 📖');
}

/* =========================================================
   전체 목록
   ========================================================= */
function openAll() {
  let list = viewRecords();
  if (ui.genre !== 'all') list = list.filter(r => r.genre === ui.genre);
  const q = recQuery();
  if (q) list = list.filter(r => recMatch(r, q));
  list = sortedRecords(list);
  $('allH').textContent = (q ? '검색 결과 ' : '전체 ') + fmt(list.length) + '권';
  $('allBody').innerHTML = list.length
    ? list.map(r => '<button type="button" class="srow" data-kind="rec" data-id="' + esc(r.id) + '">' + coverHtml(r, 'wcov') +
        '<div class="srow-t"><h4>' + esc(r.title) + '</h4><p>' + esc(r.author || '지은이 모름') + ' · ' + pageLabel(r) + '</p>' +
        '<div class="m">' + esc(r.status === 'reading' ? '읽는 중' : dateRowLabel(r.date)) + ' · ' + (r.lang === 'en' ? '영어' : '한글') + ' · ' + esc((GENRE_MAP[r.genre] || GENRE_MAP.etc).n) + '</div></div></button>').join('')
    : '<div class="empty">아직 담은 책이 없어요</div>';
  openSheet('sheetAll');
}

/* =========================================================
   바코드 카메라
   ========================================================= */
const cam = { stream: null, detector: null, timer: null, zxing: null, active: false, loading: false };
async function startCam() {
  if (cam.active || cam.loading) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    $('findState').textContent = '이 브라우저에서는 카메라를 쓸 수 없어요 · ISBN을 직접 넣어 주세요';
    return;
  }
  cam.loading = true;
  syncCamBtn();
  $('scanBox').hidden = false;
  $('scanFrame').hidden = true;
  $('scanPh').hidden = false;
  $('scanPh').textContent = '카메라를 켜는 중이에요…';
  $('scanNote').hidden = false;
  $('scanNote').textContent = '카메라가 안 열리면 ISBN이나 제목을 넣어도 돼요';
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
      audio: false
    });
    cam.stream = stream;
    const v = $('camVideo');
    v.srcObject = stream;
    try { await v.play(); } catch (e) {}
    cam.active = true;
    cam.loading = false;
    syncCamBtn();
    v.classList.add('on');
    $('scanPh').hidden = true;
    $('scanFrame').hidden = false;
    await startDetect(v);
  } catch (err) {
    cam.loading = false;
    syncCamBtn();
    const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
    $('scanBox').hidden = true;
    $('scanNote').hidden = false;
    $('scanNote').textContent = denied
      ? '카메라 권한이 꺼져 있어요 · 브라우저 주소창의 카메라 허용을 켠 뒤 다시 눌러 주세요'
      : '카메라를 열 수 없어요 · ISBN이나 제목을 직접 넣어 주세요';
  }
}
function loadZXing() {
  if (window.ZXing && window.ZXing.BrowserMultiFormatReader) return Promise.resolve(window.ZXing);
  if (loadZXing._p) return loadZXing._p;
  loadZXing._p = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
    s.async = true;
    s.onload = () => (window.ZXing && window.ZXing.BrowserMultiFormatReader) ? resolve(window.ZXing) : reject(new Error('ZXing 없음'));
    s.onerror = () => reject(new Error('ZXing 로드 실패'));
    document.head.appendChild(s);
    setTimeout(() => reject(new Error('ZXing 시간 초과')), 9000);
  }).catch(e => { loadZXing._p = null; throw e; });
  return loadZXing._p;
}
async function startDetect(video) {
  $('scanNote').textContent = '바코드를 네모 안에 맞춰 주세요';
  if (typeof window.BarcodeDetector !== 'undefined') {
    try {
      const fmts = typeof window.BarcodeDetector.getSupportedFormats === 'function'
        ? await window.BarcodeDetector.getSupportedFormats() : null;
      const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e'].filter(f => !fmts || fmts.indexOf(f) >= 0);
      if (want.length) {
        const det = new window.BarcodeDetector({ formats: want });
        cam.detector = det;
        cam.timer = setInterval(async () => {
          if (!cam.active || !cam.detector) return;
          try {
            const codes = await det.detect(video);
            if (codes && codes.length) {
              const raw = String(codes[0].rawValue || '').trim();
              if (raw) isbnFound(raw);
            }
          } catch (e) {}
        }, 320);
        return;
      }
    } catch (e) { console.warn('BarcodeDetector 사용 불가', e); }
  }
  try {
    const Z = await loadZXing();
    if (!cam.active) return;
    const reader = new Z.BrowserMultiFormatReader();
    try {
      const hints = new Map();
      if (Z.DecodeHintType && Z.BarcodeFormat) {
        hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
        hints.set(Z.DecodeHintType.TRY_HARDER, true);
      }
      reader.hints = hints;
    } catch (e) {}
    cam.zxing = reader;
    reader.decodeFromVideoElement(video, result => {
      if (result && cam.active) {
        const t = String(result.getText() || '').trim();
        if (t) isbnFound(t);
      }
    });
  } catch (e) {
    console.warn('ZXing 사용 불가', e);
    $('scanNote').textContent = '카메라 스캔을 준비하지 못했어요 · ISBN을 직접 넣어 주세요';
  }
}
function stopCam() {
  if (cam.timer) { clearInterval(cam.timer); cam.timer = null; }
  cam.detector = null;
  if (cam.zxing) { try { cam.zxing.reset(); } catch (e) {} cam.zxing = null; }
  if (cam.stream) { try { cam.stream.getTracks().forEach(t => t.stop()); } catch (e) {} cam.stream = null; }
  const v = $('camVideo');
  if (v) { try { v.pause(); } catch (e) {} v.srcObject = null; v.classList.remove('on'); }
  cam.active = false;
  cam.loading = false;
  const box = $('scanBox');
  if (box) box.hidden = true;
  syncCamBtn();
}
/* 🔍 찾기 화면의 널은 단추 — 카메라가 켜지면 「카메라 끄기」로 */
function syncCamBtn() {
  const b = $('btnCam'), t = $('btnCamTxt');
  if (!b || !t) return;
  const on = !!(cam.active || cam.loading);
  b.classList.toggle('on', on);
  t.textContent = on ? '카메라 끄기' : '바코드로 찍기';
}

/* =========================================================
   도서관 대출 여부 확인 — 보고 있는 카드부터 차례로
   ========================================================= */
async function refreshLibInfo(force) {
  if (ui.libBusy) return;
  if (ui.tab !== 'wish') return;
  if (ui.wishSeg !== 'wish') {
    if (!ui.lastLibAt) { ui.lastLibAt = Date.now(); renderHeader(); }
    return;
  }
  const items = viewWish();
  const need = items.filter(it => {
    const hit = getLibCached(libKey(it));
    return force || !hit || hit.stale;
  }).slice(0, 8);
  if (!need.length) {
    if (!ui.lastLibAt) {
      const hits = items.map(it => getLibCached(libKey(it))).filter(Boolean);
      ui.lastLibAt = hits.length ? Math.max.apply(null, hits.map(h => h.at || 0)) : Date.now();
      renderHeader();
    }
    return;
  }
  ui.libBusy = true;
  renderHeader();
  for (const it of need) {
    try { await lookupLibrary(it, force); } catch (e) { console.warn('도서관 조회 실패', e); }
    ui.lastLibAt = Date.now();
    if (ui.tab !== 'wish') break;
    renderWish();
    renderHeader();
  }
  ui.libBusy = false;
  if (force) toast('잠원·반포 대출 여부를 다시 확인했어요');
}
/* =========================================================
   엑셀 일괄 등록
   ========================================================= */
const XL_SHEETJS = [
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
];
let xlPromise = null;
function loadSheetJS() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (xlPromise) return xlPromise;
  xlPromise = new Promise((resolve, reject) => {
    let i = 0;
    const next = () => {
      if (i >= XL_SHEETJS.length) { xlPromise = null; reject(new Error('no_xlsx')); return; }
      const s = document.createElement('script');
      s.src = XL_SHEETJS[i++];
      s.async = true;
      s.onload = () => window.XLSX ? resolve(window.XLSX) : next();
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
  });
  return xlPromise;
}
const XL_COLS = {
  title: ['제목', '도서명', '책제목', '책이름', '서명', '도서', 'title', 'booktitle', 'book', 'name'],
  author: ['지은이', '저자', '지음', '글쓴이', '작가', 'author', 'writer'],
  date: ['읽은날짜', '읽은날', '독서일', '완독일', '완료일', '완독', '날짜', 'date', 'readdate', 'finished'],
  pages: ['쪽수', '페이지수', '총페이지', '페이지', '분량', 'page', 'pages'],
  publisher: ['출판사', '출판', 'publisher']
};
const xlKey = v => String(v == null ? '' : v).toLowerCase().replace(/[\s()\[\]{}<>:·.,\-_/*'"~!?]/g, '');
function xlMatchCol(header, kind) {
  const k = xlKey(header);
  if (!k) return false;
  const words = XL_COLS[kind].map(xlKey).filter(Boolean);
  if (words.indexOf(k) >= 0) return true;
  return words.some(w => w.length >= 2 && k.indexOf(w) >= 0);
}
function xlFindHeader(aoa) {
  const limit = Math.min(aoa.length, 6);
  for (let i = 0; i < limit; i++) {
    const row = aoa[i] || [];
    const map = { title: -1, author: -1, date: -1, pages: -1, publisher: -1 };
    let hits = 0;
    row.forEach((c, j) => {
      Object.keys(map).forEach(k => { if (map[k] < 0 && xlMatchCol(c, k)) { map[k] = j; hits++; } });
    });
    if (map.title >= 0 && hits >= 2) return { row: i, map: map };
  }
  const firstFull = aoa.findIndex(r => (r || []).filter(c => String(c == null ? '' : c).trim() !== '').length >= 1);
  if (firstFull >= 0) return { row: firstFull - 1, map: { title: 0, author: 1, date: 2, pages: 3, publisher: 4 } };
  return null;
}
function xlPickDelimiter(s) {
  const head = String(s || '').split(/\r?\n/).slice(0, 5).join('\n');
  const counts = { ',': 0, ';': 0, '\t': 0 };
  let q = false;
  for (const c of head) {
    if (c === '"') q = !q;
    else if (!q && c in counts) counts[c]++;
  }
  return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || ',';
}
function xlDecode(buf) {
  const bytes = new Uint8Array(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (e) {
    try { return new TextDecoder('euc-kr').decode(bytes); }
    catch (e2) { return new TextDecoder('utf-8').decode(bytes); }
  }
}
function xlParseCsv(src) {
  const s = String(src || '').replace(/^\uFEFF/, '');
  const delim = xlPickDelimiter(s);
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); cell = ''; rows.push(row); row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function xlFileRows(file) {
  const name = String(file.name || '').toLowerCase();
  const isCsv = /\.csv$/.test(name) || /csv/.test(String(file.type || ''));
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    if (isCsv) {
      fr.onload = () => { try { resolve(xlParseCsv(xlDecode(fr.result))); } catch (e) { reject(e); } };
      fr.onerror = () => reject(new Error('read_failed'));
      fr.readAsArrayBuffer(file);
      return;
    }
    fr.onload = () => {
      loadSheetJS().then(X => {
        try {
          const wb = X.read(new Uint8Array(fr.result), { type: 'array', cellDates: true });
          const nm = (wb.SheetNames || [])[0];
          const ws = wb.Sheets[nm];
          const aoa = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false });
          resolve(aoa || []);
        } catch (e) { reject(e); }
      }).catch(reject);
    };
    fr.onerror = () => reject(new Error('read_failed'));
    fr.readAsArrayBuffer(file);
  });
}
async function importExcel(file) {
  if (!file) return;
  toast('표를 읽는 중이에요…');
  let aoa;
  try {
    aoa = await xlFileRows(file);
  } catch (e) {
    toast(/no_xlsx/.test(String(e && e.message)) ? '엑셀을 읽는 도구를 못 받았어요 · CSV로 저장해 올려 주세요' : '파일을 읽지 못했어요');
    return;
  }
  if (!aoa || !aoa.length) { toast('표에 담긴 줄이 없어요'); return; }
  const head = xlFindHeader(aoa);
  if (!head) { toast('제목 칸을 찾지 못했어요'); return; }
  const { row: hRow, map } = head;
  const rows = [];
  for (let i = hRow + 1; i < aoa.length; i++) {
    const r = aoa[i] || [];
    const title = String(r[map.title] == null ? '' : r[map.title]).trim();
    if (!title) continue;
    const author = map.author >= 0 ? String(r[map.author] == null ? '' : r[map.author]).trim() : '';
    const pages = map.pages >= 0 ? parsePagesText(r[map.pages]) : 0;
    let date = '';
    if (map.date >= 0) {
      const raw = r[map.date];
      date = normDateKind(raw);
    }
    rows.push({ title: title, author: author, pages: pages, date: date });
  }
  if (!rows.length) { toast('담을 책을 찾지 못했어요'); return; }
  const withDate = rows.filter(x => x.date).length;
  const ok = await ask('엑셀에서 ' + fmt(rows.length) + '권을 담을까요?',
    '· 읽은 날짜가 있는 책 <b>' + fmt(withDate) + '권</b><br>' +
    '· 날짜가 없거나 못 읽은 책 <b>' + fmt(rows.length - withDate) + '권</b>은 「언젠가 읽음」으로 담겨요<br>' +
    '· 표지·쪽수는 비어 있으면 나중에 「고치기」로 채울 수 있어요', '담기', false);
  if (!ok) return;
  const now = Date.now();
  let n = 0;
  rows.forEach((x, i) => {
    store.records.push(normRecord({
      id: 'x' + now.toString(36) + i.toString(36) + Math.random().toString(36).slice(2, 5),
      title: x.title, author: x.author, total: x.pages, pages: x.pages,
      status: 'done', lang: isKo(x.title) ? 'ko' : 'en',
      genre: guessGenre(null, x.title, x.pages), date: x.date, cover: '',
      createdAt: now + i, updatedAt: now + i
    }));
    n++;
  });
  saveStore();
  renderAll();
  queueSync();
  toast(fmt(n) + '권을 담았어요 📚');
}

/* ---------- 내보내기 ---------- */
function downloadBlob(name, text, type) {
  const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function exportJson() {
  const now = new Date();
  const payload = {
    app: 'ruka-books-manager', version: VERSION, exportedAt: isoLocal(now) + ' ' + hhmm(now),
    records: store.records, wish: store.wish, lent: store.lent
  };
  downloadBlob('미니 서재 백업 ' + isoLocal(now) + '.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  toast('백업 파일을 내려받았어요');
}
function exportCsv() {
  const rows = [['제목', '지은이', '읽은 날짜', '쪽수', '언어', '장르', 'ISBN']];
  sortedRecords(store.records.filter(r => !r.deleted)).forEach(r => {
    rows.push([r.title, r.author, isMonthDate(r.date) ? r.date : (isExactDate(r.date) ? r.date : ''), String(r.total || r.pages || ''),
      r.lang === 'en' ? '영어' : '한글', (GENRE_MAP[r.genre] || GENRE_MAP.etc).n, r.isbn || '']);
  });
  const csv = '\uFEFF' + rows.map(r => r.map(c => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  downloadBlob('미니 서재 읽은 책 ' + isoLocal(new Date()) + '.csv', csv, 'text/csv;charset=utf-8');
  toast('읽은 책 목록을 내려받았어요');
}

/* =========================================================
   잠금 — 패턴 · 비밀번호 (비상 비번 1004)
   ========================================================= */
const EMERGENCY_PW = '1004';
/* 이번에 앱을 연 뒤 설정 잠금을 푼 적이 있는지 — 앱을 닫았다 다시 열면 다시 잠긴다 */
let settingsUnlocked = false;
function settingsLockOn() {
  const l = SETTINGS.lock || {};
  return !!(l.on && (l.pin || (l.pattern && l.pattern.length >= 4)));
}
let lockCtx = { mode: 'unlock', step: 0, tmp: '', pin: '', then: null };

function showLock(purpose, opts) {
  const l = SETTINGS.lock;
  lockCtx = { mode: purpose || 'unlock', step: 0, tmp: '', pin: '', then: (opts && opts.then) || null };
  $('lockErr').textContent = '';
  $('lockPinIn').value = '';
  updateLockDots(0);
  $('lockScreen').hidden = false;
  const canPat = !!(l.pattern && l.pattern.length >= 4);
  const canPin = !!l.pin;
  const mode = purpose === 'setup' ? 'pattern' : (l.mode === 'pin' ? 'pin' : l.mode === 'pattern' ? 'pattern' : (canPat ? 'pattern' : 'pin'));
  setLockMode(mode);
  $('lockSub').textContent = purpose === 'setup' ? '새 패턴을 그려 주세요 (4개 이상 점)' : '설정 화면을 열려면 잠금을 풀어 주세요';
  $('lockModes').hidden = purpose === 'setup' || !canPat;
  $('lockCancel').hidden = false;
  $('lockCancel').textContent = purpose === 'setup' ? '그만두기' : '닫기';
  document.querySelector('.lock-foot').textContent = purpose === 'setup'
    ? '그만두기를 누르면 잠금을 바꾸지 않아요'
    : '잠금을 잊었을 때를 위해 비상 비번이 따로 있어요';
}
function hideLock() {
  $('lockScreen').hidden = true;
  lockCtx = { mode: 'unlock', step: 0, tmp: '', pin: '', then: null };
  $('lockErr').textContent = '';
  $('lockPinIn').value = '';
  updateLockDots(0);
}
function setLockMode(m) {
  const canPat = !!(SETTINGS.lock.pattern && SETTINGS.lock.pattern.length >= 4);
  const want = m === 'pin' ? 'pin' : 'pattern';
  document.querySelectorAll('#lockModes button').forEach(b => b.classList.toggle('on', b.dataset.m === want));
  $('lockPatWrap').hidden = want !== 'pattern';
  $('lockPinWrap').hidden = want !== 'pin';
  $('lockErr').textContent = '';
  lockCtx.pin = '';
  lockCtx.step = 0;
  $('lockPinIn').value = '';
  updateLockDots(0);
  if (want === 'pattern' && !canPat && lockCtx.mode === 'unlock') {
    /* 패턴이 없으면 비번으로 */
    setLockMode('pin');
  }
}
function updateLockDots(n) {
  document.querySelectorAll('#lockDots i').forEach((d, i) => d.classList.toggle('on', i < n));
}
function tryUnlock(pinOrPat, isPattern) {
  const l = SETTINGS.lock;
  const v = String(pinOrPat || '');
  let ok = false;
  if (isPattern) ok = !!(l.pattern && v === String(l.pattern));
  else ok = v === String(l.pin) || v === EMERGENCY_PW;
  if (!ok) {
    $('lockErr').textContent = isPattern ? '패턴이 맞지 않아요' : '비밀번호가 맞지 않아요';
    lockCtx.pin = '';
    $('lockPinIn').value = '';
    updateLockDots(0);
    return;
  }
  const goSet = lockCtx.then === 'set';
  settingsUnlocked = true;
  hideLock();
  toast('설정 잠금을 풀었어요');
  if (goSet) setTab('set');
  renderAll();
}
function onPin(d) {
  if ($('lockPinWrap').hidden) return;
  if (d === 'clear') { lockCtx.pin = ''; $('lockPinIn').value = ''; updateLockDots(0); return; }
  if (d === 'del') { lockCtx.pin = lockCtx.pin.slice(0, -1); $('lockPinIn').value = lockCtx.pin; updateLockDots(lockCtx.pin.length); return; }
  if (lockCtx.pin.length >= 8) return;
  lockCtx.pin += d;
  $('lockPinIn').value = lockCtx.pin;
  updateLockDots(lockCtx.pin.length);
  if (lockCtx.pin.length === 4) {
    const v = lockCtx.pin;
    if (lockCtx.mode === 'setupPin') { setupPinStep(v); return; }
    setTimeout(() => tryUnlock(v, false), 120);
  }
}
function setupPinStep(v) {
  if (lockCtx.step === 0) {
    lockCtx.tmp = v;
    lockCtx.step = 1;
    lockCtx.pin = '';
    $('lockPinIn').value = '';
    updateLockDots(0);
    $('lockSub').textContent = '한 번 더 같은 번호를 넣어 주세요';
    return;
  }
  if (v !== lockCtx.tmp) {
    lockCtx.step = 0;
    lockCtx.tmp = '';
    lockCtx.pin = '';
    $('lockPinIn').value = '';
    updateLockDots(0);
    $('lockErr').textContent = '두 번이 달라요 · 처음부터 다시 넣어 주세요';
    return;
  }
  SETTINGS.lock.pin = v;
  SETTINGS.lock.on = true;
  settingsUnlocked = true;
  saveSettings();
  hideLock();
  renderSettings();
  toast('비밀번호를 정했어요 🔒');
}
function patternFromBox() {
  /* 잠금 화면의 3×3 점을 이어 그리는 동작 */
  const box = $('lockPatBox'), line = $('lockPatLine');
  if (!box || !line || box.dataset.bound) return;
  box.dataset.bound = '1';
  const dots = [...box.querySelectorAll('.pat-dot')];
  let seq = [], drawing = false;
  const centerOf = idx => {
    const br = box.getBoundingClientRect(), dr = dots[idx].getBoundingClientRect();
    if (!br.width || !br.height) return [0, 0];
    return [((dr.left + dr.width / 2 - br.left) / br.width) * 236, ((dr.top + dr.height / 2 - br.top) / br.height) * 236];
  };
  const redraw = (px, py) => {
    dots.forEach((d, i) => d.classList.toggle('on', seq.indexOf(i) !== -1));
    const pts = seq.map(i => centerOf(i).map(v => v.toFixed(1)).join(','));
    if (drawing && px != null && seq.length) {
      const br = box.getBoundingClientRect();
      if (br.width && br.height) pts.push((((px - br.left) / br.width) * 236).toFixed(1) + ',' + (((py - br.top) / br.height) * 236).toFixed(1));
    }
    line.setAttribute('points', pts.join(' '));
  };
  const hitDot = (x, y) => {
    for (let i = 0; i < dots.length; i++) {
      const r = dots[i].getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const rad = Math.max(24, r.width * 0.56);
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= rad * rad) return i;
    }
    return -1;
  };
  const reset = () => {
    seq = []; drawing = false;
    dots.forEach(d => d.classList.remove('on'));
    line.setAttribute('points', '');
  };
  box.addEventListener('pointerdown', e => {
    e.preventDefault();
    try { box.setPointerCapture(e.pointerId); } catch (_) {}
    drawing = true; seq = [];
    const h = hitDot(e.clientX, e.clientY);
    if (h !== -1) seq.push(h);
    redraw(e.clientX, e.clientY);
  });
  box.addEventListener('pointermove', e => {
    if (!drawing) return;
    const h = hitDot(e.clientX, e.clientY);
    if (h !== -1 && seq.indexOf(h) === -1) seq.push(h);
    redraw(e.clientX, e.clientY);
  });
  const finish = () => {
    if (!drawing) return;
    drawing = false;
    const code = seq.join('');
    redraw();
    setTimeout(reset, 200);
    if (code.length >= 4) onPattern(code);
  };
  box.addEventListener('pointerup', finish);
  box.addEventListener('pointercancel', finish);
}
function onPattern(code) {
  if (lockCtx.mode === 'setup') {
    if (lockCtx.step === 0) {
      lockCtx.tmp = code;
      lockCtx.step = 1;
      $('lockSub').textContent = '한 번 더 같은 패턴을 그려 주세요';
      $('lockErr').textContent = '';
      return;
    }
    if (code !== lockCtx.tmp) {
      lockCtx.step = 0;
      lockCtx.tmp = '';
      $('lockErr').textContent = '두 번이 달라요 · 처음부터 다시 그려 주세요';
      $('lockSub').textContent = '새 패턴을 그려 주세요 (4개 이상 점)';
      return;
    }
    SETTINGS.lock.pattern = code;
    SETTINGS.lock.on = true;
    settingsUnlocked = true;
    saveSettings();
    hideLock();
    renderSettings();
    toast('패턴을 등록했어요 🔒');
    return;
  }
  tryUnlock(code, true);
}

/* =========================================================
   새로고침 (캐시 비우고 최신 판)
   ========================================================= */
let reloading = false;
function reloadApp() {
  if (reloading) return;
  reloading = true;
  toast('캐시를 지우고 최신 판을 불러오는 중이에요…');
  const go = () => {
    try {
      if (/^https?:$/.test(location.protocol)) { location.replace(location.pathname + '?v=' + Date.now()); return; }
    } catch (e) {}
    location.reload();
  };
  const jobs = [];
  try {
    if (window.caches && caches.keys) {
      jobs.push(caches.keys().then(keys => Promise.all(keys.filter(k => /^books-note/.test(k)).map(k => caches.delete(k)))).catch(() => {}));
    }
  } catch (e) {}
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      jobs.push(navigator.serviceWorker.getRegistration().then(r => r ? r.update().catch(() => {}) : null).catch(() => {}));
    }
  } catch (e) {}
  const safety = setTimeout(go, 2500);
  if (jobs.length) Promise.all(jobs).then(() => { clearTimeout(safety); setTimeout(go, 180); });
  else { clearTimeout(safety); setTimeout(go, 180); }
}

/* =========================================================
   이벤트 연결
   ========================================================= */
function wire() {
  /* 탭 */
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

  /* 기록 탭 */
  $('sortBtn').addEventListener('click', () => {
    openPick('정렬', [
      { v: 'recent', n: '최근 읽은 순' }, { v: 'old', n: '오래된 순' },
      { v: 'title', n: '제목 가나다' }, { v: 'pages', n: '쪽수 많은 순' }
    ], ui.sort, v => { ui.sort = v; saveUi(); renderRec(); closeSheet('sheetPick'); });
  });
  $('genreBtn').addEventListener('click', () => {
    const counts = {};
    viewRecords().forEach(r => { counts[r.genre] = (counts[r.genre] || 0) + 1; });
    openPick('장르', [{ v: 'all', n: '전체 장르', badge: String(viewRecords().length) }]
      .concat(GENRES.map(g => ({ v: g.k, n: g.n, badge: counts[g.k] ? String(counts[g.k]) : '0' }))),
      ui.genre, v => { ui.genre = v; saveUi(); renderRec(); closeSheet('sheetPick'); });
  });
  $('recList').addEventListener('click', e => {
    const row = e.target.closest('[data-kind]');
    if (row) openDetail(row.dataset.kind, row.dataset.id);
  });
  document.querySelector('.sum .goal').addEventListener('click', () => {
    setTab('set');
    setTimeout(() => { const el = $('inGoal'); if (el) { el.focus(); el.select && el.select(); } }, 140);
  });
  $('btnAll').addEventListener('click', openAll);

  /* r7 · 읽은 책 검색창 — 입력하는 대로 거르고, × 로 지우기 */
  const rsIn = $('recQuery'), rsX = $('recQueryClear');
  const rsSync = () => {
    ui.query = rsIn.value;
    rsX.hidden = !rsIn.value;
    renderRec();
  };
  if (rsIn) {
    rsIn.addEventListener('input', rsSync);
    rsIn.addEventListener('search', rsSync);
    rsIn.addEventListener('keydown', e => { if (e.key === 'Escape') { rsIn.value = ''; rsSync(); } });
    rsX.addEventListener('click', () => { rsIn.value = ''; rsSync(); rsIn.focus(); });
  }
  $('detailBody').addEventListener('click', e => {
    /* r27 — 책 자세히의 「현재 읽은 쪽수」 저장 */
    if (e.target.closest('#pgSave')) { saveQuickPage(); return; }
    const b = e.target.closest('[data-act="others"]');
    if (!b || !detailRef) return;
    const key = detailRef.id;
    const d = libDataOf(detailRef.item || {});
    const noneHere = !(d && (d.wj || d.bp));
    const open = (key in ui.others) ? !!ui.others[key] : noneHere;
    ui.others[key] = !open;
    openDetail(detailRef.kind, detailRef.id);
  });
  /* r27 — 현재 쪽수 칸에 치는 대로 진행률 미리보기 · Enter 로 저장 */
  $('detailBody').addEventListener('input', e => { if (e.target && e.target.id === 'pgIn') pgPreview(); });
  $('detailBody').addEventListener('keydown', e => {
    if (e.target && e.target.id === 'pgIn' && e.key === 'Enter') { e.preventDefault(); saveQuickPage(); }
  });
  $('allBody').addEventListener('click', e => {
    const row = e.target.closest('[data-kind]');
    if (row) { closeSheet('sheetAll'); openDetail(row.dataset.kind, row.dataset.id); }
  });
  $('syncPill').addEventListener('click', () => {
    if (!syncConfigured()) { setTab('set'); setTimeout(() => $('inSyncUrl').focus(), 120); toast('설정에서 시트 주소와 암호를 넣어 주세요'); }
    else syncBooks(false);
  });

  /* r26 — 상단 반납 임박 N권 배지 → r31: 급한 책만 모아 보여 주는 팝업 */
  if ($('dueChip')) $('dueChip').addEventListener('click', openDuePopup);
  if ($('dueList')) $('dueList').addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const id = act.dataset.id;
      if (act.dataset.act === 'done') lentToDone(id);
      else if (act.dataset.act === 'ret') lentReturn(id);
      if (!renderDueList()) closeSheet('sheetDue');
      return;
    }
    const row = e.target.closest('[data-kind]');
    if (row) { closeSheet('sheetDue'); openDetail(row.dataset.kind, row.dataset.id); }
  });
  if ($('btnDueAll')) $('btnDueAll').addEventListener('click', () => { closeSheet('sheetDue'); openDueLentList(); });

  /* 빌린·찜 */
  $('wishSeg').addEventListener('click', e => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    ui.wishSeg = b.dataset.k;
    saveUi();
    renderWish();
    renderHeader();
    refreshLibInfo(false);
  });
  /* r32 — 찜한 책 칩 (전체 · 한글 · 영어 · 잠원 · 반포 · 타도서관) — 하나만 고른다 */
  $('wishChips').addEventListener('click', e => {
    const b = e.target.closest('.wchip');
    if (!b) return;
    const f = b.dataset.f;
    if (!WISH_VIEWS.includes(f) || f === ui.wishFilter) return;
    ui.wishFilter = f;
    saveUi();
    renderWish();
    if (WISH_LIB_VIEWS.includes(f)) refreshLibInfo(false);   /* 아직 도서관에 안 물어본 책이 있으면 지금 확인 */
  });
  /* r32 — 빌린 책 칩 (전체 · 한글 · 영어 · 읽음 · 반납 임박) — 하나만 고른다 */
  $('lentChips').addEventListener('click', e => {
    const b = e.target.closest('.wchip');
    if (!b) return;
    const f = b.dataset.f;
    if (!LENT_VIEWS.includes(f) || f === ui.lentFilter) return;
    ui.lentFilter = f;
    saveUi();
    renderWish();
  });
  $('wishRefresh').addEventListener('click', () => {
    if (ui.libBusy) { toast('지금 확인하고 있어요'); return; }
    ui.lastLibAt = 0;
    refreshLibInfo(true);
  });
  $('wishList').addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act) {
      const id = act.dataset.id;
      if (act.dataset.act === 'others') {
        const card = e.target.closest('.wish[data-id]');
        const key = act.dataset.id || (card && card.dataset.id) || '';
        const it = findAny('wish', key);
        const d = libDataOf(it || {});
        const noneHere = !(d && (d.wj || d.bp));
        const open = (key in ui.others) ? !!ui.others[key] : noneHere;
        ui.others[key] = !open;
        renderWish();
        return;
      }
      if (act.dataset.act === 'lend') lendFromWish(id);
      else if (act.dataset.act === 'done') lentToDone(id);
      else if (act.dataset.act === 'ret') lentReturn(id);
      else if (act.dataset.act === 'lib') openLibraryApp(id);
      return;
    }
    const card = e.target.closest('[data-kind]');
    if (card) openDetail(card.dataset.kind, card.dataset.id);
  });

  /* ✏️ 등록 / 🔍 찾기 — 어느 탭에서든 (바코드 찍기 + 제목·ISBN 검색을 한 화면에서 / 끌어서 옮긴 직후에는 열지 않음)
     · 기록 탭: 「등록」 → 읽은 책으로 담기 / 빌린·찜: 찜한 책·빌린 책 / 통계·설정: 읽은 책 */
  $('fabScan').addEventListener('click', () => {
    if (Date.now() < FAB.blockClick) return;
    openItem({ status: ui.tab === 'wish' ? (ui.wishSeg === 'lent' ? 'lent' : 'wish') : 'done' });
  });
  ['fTitle', 'fAuthor', 'fIsbn'].forEach(id => $(id).addEventListener('input', renderDupNote));
  /* r27 — 담기·고치기 폼의 「현재 읽은 쪽수 / 전체 쪽수 · %」 미리보기 */
  if ($('fPages')) $('fPages').addEventListener('input', syncReadPreview);
  if ($('fReadPage')) $('fReadPage').addEventListener('input', syncReadPreview);
  /* r12: 제목·지은이를 고치거나 영어책으로 바꾸면 AR을 다시 찾아 본다 (직접 넣은 값은 그대로) */
  ['fTitle', 'fAuthor'].forEach(id => $(id).addEventListener('change', () => {
    const d = ui.draft;
    if (!d) return;
    d.title = ($('fTitle').value || '').trim();
    d.author = ($('fAuthor').value || '').trim();
    if (d.lang === 'en' && !(d.ar > 0)) arFillDraft();
  }));
  if ($('fLang')) $('fLang').addEventListener('change', () => {
    if (ui.draft) { ui.draft.lang = $('fLang').value === 'en' ? 'en' : 'ko'; arFillDraft(); }
  });
  if ($('fAr')) $('fAr').addEventListener('input', () => { if (ui.draft) ui.draft.ar = normAr($('fAr').value); });
  /* ISBN을 직접 적으면 이 책의 잠원·반포 소장 정보도 따라 붙음 */
  let isbnLibT = 0;
  $('fIsbn').addEventListener('input', () => { clearTimeout(isbnLibT); isbnLibT = setTimeout(renderDraftLib, 700); });

  /* 통계 */
  $('yrSel').addEventListener('change', e => {
    ui.statsYear = e.target.value;
    saveUi();
    renderStats();
  });

  /* 설정 */
  $('btnSyncSave').addEventListener('click', async () => {
    let url = ($('inSyncUrl').value || '').trim();
    const pass = ($('inPass').value || '').trim();
    if (!url) { toast('Apps Script 주소를 넣어 주세요'); $('inSyncUrl').focus(); return; }
    if (!/^https?:\/\//i.test(url) && /^script\.google\.com/i.test(url)) url = 'https://' + url;
    if (!/^https:\/\//i.test(url)) { toast('https://로 시작하는 앱 주소(/exec)를 넣어 주세요'); return; }
    setSyncUrl(url);
    setPass(pass);
    updateSyncBadge();
    renderSettings();
    const ok = await syncBooks(false);
    if (ok) toast('시트와 이어졌어요 ☁️');
  });
  $('btnSyncNow').addEventListener('click', () => syncBooks(false));
  $('autoSync').addEventListener('change', e => {
    SETTINGS.autoSync = !!e.target.checked;
    saveSettings();
    toast(SETTINGS.autoSync ? '자동 동기화를 켰어요' : '자동 동기화를 껐어요');
  });
  $('btnGoalSave').addEventListener('click', () => {
    SETTINGS.yearGoal = normYearGoal($('inGoal').value);
    saveSettings();
    renderRec();
    renderSettings();
    toast(SETTINGS.yearGoal ? '올해 목표를 ' + fmt(SETTINGS.yearGoal) + '권으로 정했어요' : '목표를 비웠어요');
  });
  $('lockOn').addEventListener('change', async e => {
    const want = !!e.target.checked;
    if (want && !SETTINGS.lock.pin && !SETTINGS.lock.pattern) {
      e.target.checked = false;
      toast('먼저 비밀번호나 패턴을 정해 주세요');
      return;
    }
    if (want) { SETTINGS.lock.on = true; settingsUnlocked = true; saveSettings(); renderSettings(); toast('설정 잠금을 켰어요 · 다음에 설정을 열 때 물어봐요'); return; }
    /* 끄기는 한 번 확인 */
    e.target.checked = true;
    const v = await askInput('잠금을 끌까요?', '지금 쓰는 ' + (SETTINGS.lock.pin ? '비밀번호' : '패턴') + ' 또는 비상 비번 1004를 넣어 주세요.', { type: 'password', inputmode: 'numeric', maxlength: 8, ok: '잠금 끄기' });
    if (v == null) { renderSettings(); return; }
    const ok = SETTINGS.lock.pin ? (v === SETTINGS.lock.pin || v === EMERGENCY_PW) : (v === EMERGENCY_PW);
    if (!ok) { toast('맞지 않아요'); renderSettings(); return; }
    SETTINGS.lock.on = false;
    saveSettings();
    renderSettings();
    toast('설정 잠금을 껐어요');
  });
  $('btnSetPin').addEventListener('click', async () => {
    const v = await askInput('비밀번호 정하기', '숫자 4자리를 넣어 주세요. 잠금을 잊어도 비상 비번 1004로 열 수 있어요.', { type: 'password', inputmode: 'numeric', maxlength: 4, placeholder: '0000', ok: '다음' });
    if (v == null) return;
    if (!/^\d{4}$/.test(v)) { toast('숫자 4자리를 넣어 주세요'); return; }
    const v2 = await askInput('한 번 더', '같은 번호를 한 번 더 넣어 주세요.', { type: 'password', inputmode: 'numeric', maxlength: 4, ok: '저장' });
    if (v2 == null) return;
    if (v2 !== v) { toast('두 번이 달라요 · 다시 해 주세요'); return; }
    SETTINGS.lock.pin = v;
    if (SETTINGS.lock.on) SETTINGS.lock.on = true;
    saveSettings();
    renderSettings();
    toast('비밀번호를 정했어요 🔒');
  });
  $('btnSetPat').addEventListener('click', () => {
    showLock('setup');
  });
  $('lockMode').addEventListener('change', e => {
    SETTINGS.lock.mode = e.target.value;
    saveSettings();
    toast('잠금 푸는 방식을 바꿨어요');
  });
  $('btnExcel').addEventListener('click', () => $('excelInput').click());
  $('excelInput').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (f) importExcel(f);
  });
  $('btnBackupJson').addEventListener('click', exportJson);
  $('btnBackupCsv').addEventListener('click', exportCsv);
  $('btnWebReload').addEventListener('click', reloadApp);

  /* 담기 창 */
  $('btnFindTitle').addEventListener('click', findTitle);
  $('qTitle').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findTitle(); } });
  $('btnFindIsbn').addEventListener('click', findIsbn);
  $('qIsbn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); findIsbn(); } });
  $('btnCam').addEventListener('click', () => {
    if (cam.active || cam.loading) stopCam();
    else startCam();
    syncCamBtn();
  });
  $('findList').addEventListener('click', e => {
    const b = e.target.closest('[data-find]');
    if (!b) return;
    try {
      const list = JSON.parse($('findList').dataset.cache || '[]');
      const book = list[Number(b.dataset.find)];
      if (book) {
        applyBook(book);
        $('findState').textContent = '아래에서 확인하고 저장해 주세요';
        $('findList').innerHTML = '';
        const fc = document.querySelector('#itemForm .form-cover');
        if (fc && fc.scrollIntoView) fc.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    } catch (err) {}
  });
  $('fStatus').addEventListener('click', e => {
    const b = e.target.closest('.chip[data-v]');
    if (!b) return;
    readForm();
    const prev = ui.draft.status;
    const next = b.dataset.v;
    ui.draft.status = next;
    /* r27 — 다 읽은 책(100%로 적힌 쪽수)을 「읽는 중」으로 바꾸면 현재 쪽수는 빈칸(0)부터 */
    if (next === 'reading' && prev !== 'reading') {
      const t = Math.max(0, Math.round(Number(ui.draft.total) || 0));
      if (t <= 0 || Math.round(Number(ui.draft.pages) || 0) >= t) ui.draft.pages = 0;
    }
    fillForm(ui.draft);
  });
  /* r14 — 어느 도서관인가요? (빌린 책일 때만) */
  if ($('fLib')) $('fLib').addEventListener('click', e => {
    const b = e.target.closest('.chip[data-lib]');
    if (!b) return;
    readForm();
    const v = normLib(b.dataset.lib);
    ui.draft.lib = (normLib(ui.draft.lib) === v) ? '' : v;   /* 다시 누르면 해제 */
    syncLibChips();
  });
  document.querySelectorAll('[data-date]').forEach(b => b.addEventListener('click', () => {
    const inp = $('fDate');
    const cur = inp.type === 'month' ? (inp.value || '') : (isExactDate(inp.value) ? inp.value : '');
    ui.dateMode = b.dataset.date;
    if (ui.dateMode === 'month') {
      inp.type = 'month';
      inp.value = /^\d{4}-\d{2}/.test(cur) ? cur.slice(0, 7) : '';
    } else if (ui.dateMode === 'day') {
      inp.type = 'date';
      inp.value = isExactDate(cur) ? cur : (cur ? cur + '-01' : '');
    } else { inp.type = 'date'; inp.value = ''; }
    document.querySelectorAll('[data-date]').forEach(x => x.classList.toggle('on', x === b));
  }));
  $('btnToday').addEventListener('click', () => { $('fDate').value = todayISO(); });
  $('btnDue2w').addEventListener('click', () => { $('fDue').value = isoLocal(addDays(new Date(), 14)); });
  $('btnCoverFind').addEventListener('click', async () => {
    readForm();
    const d = ui.draft;
    if (!d.title && !d.isbn) { toast('제목이나 ISBN을 먼저 적어 주세요'); return; }
    toast('책 정보를 가져오는 중이에요…');
    const book = d.isbn ? await lookupByIsbn(d.isbn, true) : (await searchBooks(d.title))[0];
    if (book && book.title) { applyBook(book); toast(book.cover ? '책 정보와 표지를 가져왔어요' : '책 정보를 가져왔어요'); }
    else toast('책 정보를 찾지 못했어요');
  });
  $('btnSave').addEventListener('click', saveItem);
  /* v1.0.0 r25 — 📷 표지 사진 직접 올리기 · 표지 지우기 */
  if ($('btnCoverUp')) $('btnCoverUp').addEventListener('click', () => $('coverFile').click());
  if ($('coverFile')) $('coverFile').addEventListener('change', onCoverFile);
  if ($('btnCoverClear')) $('btnCoverClear').addEventListener('click', clearItemCover);

  /* 상세 */
  $('btnEdit').addEventListener('click', () => {
    if (!detailRef) return;
    const it = detailRef.item;
    const kind = detailRef.kind;
    closeSheet('sheetDetail');
    setTimeout(() => openItem({ item: { kind: kind, item: it }, status: kind === 'wish' ? 'wish' : (kind === 'lent' ? 'lent' : it.status) }), 60);
  });
  $('btnDelete').addEventListener('click', async () => {
    if (!detailRef) return;
    const { kind, id, item } = detailRef;
    const demo = isDemo();
    if (demo) { toast('예시 기록은 지울 수 없어요'); return; }
    const ok = await ask('지울까요?', '「' + esc(item.title) + '」을(를) 지워요. 구글 시트에서도 함께 지워져요.', '지우기', true);
    if (!ok) return;
    if (kind === 'rec') removeRecord(id);
    else if (kind === 'wish') removeWish(id);
    else removeLent(id);
    saveStore();
    closeSheet('sheetDetail');
    renderAll();
    queueSync();
    toast('지웠어요');
  });

  /* 확인 창 */
  $('askYes').addEventListener('click', () => {
    const inp = $('askIn');
    closeAsk(askIsInput ? (inp ? inp.value.trim() : '') : true);
  });
  $('askNo').addEventListener('click', () => closeAsk(null));

  /* 시트 닫기 */
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeSheet(b.dataset.close)));
  document.querySelectorAll('.sheet').forEach(sh => {
    sh.addEventListener('click', e => { if (e.target === sh) { if (sh.id === 'sheetAsk') closeAsk(null); else sh.hidden = true; } });
  });

  /* 선택 메뉴 */
  $('pickBody').addEventListener('click', e => {
    const b = e.target.closest('button[data-v]');
    if (b && pickCb) pickCb(b.dataset.v);
  });

  /* 잠금 */
  $('lockCancel').addEventListener('click', () => {
    hideLock();
    if (ui.tab === 'set') renderSettings();
  });
  $('lockModes').addEventListener('click', e => {
    const b = e.target.closest('button[data-m]');
    if (b) setLockMode(b.dataset.m);
  });
  $('lockPad').addEventListener('click', e => {
    const b = e.target.closest('button[data-k]');
    if (!b) return;
    onPin(b.dataset.k);
  });
  document.addEventListener('keydown', e => {
    if ($('lockScreen').hidden || !$('lockPatWrap').hidden) return;
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); onPin(e.key); }
    else if (e.key === 'Backspace') { e.preventDefault(); onPin('del'); }
    else if (e.key === 'Escape') onPin('clear');
  });
  patternFromBox();

  /* r23 — 앱으로 돌아오면 바로 맞춰 본다 (60초 제한을 없애고, 잠깐 들락날락할 때만 300ms 디바운스 · syncBusy 가드가 겹침을 막는다) */
  let visSyncTimer = null;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopCam(); return; }
    if (syncConfigured() && SETTINGS.autoSync) {
      clearTimeout(visSyncTimer);
      visSyncTimer = setTimeout(() => { visSyncTimer = null; syncBooks(true); }, 300);
    }
    if (ui.tab === 'wish') refreshLibInfo(false);
  });
}

/* =========================================================
   빌린 책 담기 · 다 읽었어요 · 서초라이브러리 앱
   ========================================================= */
function lendFromWish(id) {
  const it = viewWish().find(x => x.id === id);
  if (!it) return;
  if (isDemo()) { toast('예시 기록에서는 담을 수 없어요 · 실제 찜한 책에서 해 보세요'); return; }
  const s = loanStateOf(it);
  const lib = s.wj ? 'wj' : (s.bp ? 'bp' : '');
  if (!s.d && !s.wj && !s.bp) { toast('대출 정보를 아직 확인하지 못했어요 · 잠시 뒤 다시 눌러 주세요'); }
  const now = Date.now();
  clearWishForLent(it); /* r13 — 이 책과 같은 책이 찜한 책에 더 있으면 함께 뺀다 */
  /* r15 — 찜한 책이나 도서관 정보에 있던 쪽수를 빌린 책으로 그대로 가져간다 (r17: 1쪽은 믿지 않는다) */
  const pg = itemPages(it);
  store.lent.push(normLent({
    id: 'b' + now.toString(36) + Math.random().toString(36).slice(2, 6),
    title: it.title, author: it.author, isbn: it.isbn, cover: it.cover, ar: it.ar,
    lang: it.lang, genre: it.genre || guessGenre(null, it.title, pg),   /* r16 — 찜에서 넘길 때도 언어·장르를 이어받는다 */
    lib: lib, due: isoLocal(addDays(new Date(), 14)), total: pg, pages: pg,
    createdAt: now, updatedAt: now
  }));
  saveStore();
  renderAll();
  queueSync();
  toast('빌린 책에 담았어요 · 반납일은 2주 뒤로 두었어요');
  openItem({ item: { kind: 'lent', item: store.lent[store.lent.length - 1] }, status: 'lent' });
}
/* ✓ 반납 — 이미 읽은 책이라 읽은 기록은 건드리지 않고 빌린 목록에서만 뺀다 */
function lentReturn(id) {
  const it = viewLent().find(x => x.id === id);
  if (!it) return;
  if (isDemo()) { toast('예시 기록에서는 바꿀 수 없어요'); return; }
  markGrave('lent', it);
  store.lent = store.lent.filter(x => x.id !== id);
  saveStore();
  renderAll();
  queueSync();
  toast("'" + it.title + "' 반납했어요");
}
/* r24 — 「📖 읽음」 한 번으로 오늘 날짜의 완독 기록을 읽은 책에 담는다.
   v1.0.0 r11의 「다 읽었어요」와 달리 빌린 책 목록에서 지우지 않는다 —
   빌린 책 카드는 「✓ 반납 예정 (다 읽음)」 + 「반납」으로 바뀌고, 「반납」(lentReturn)을 눌러야만 빠진다. */
function lentToDone(id) {
  const it = viewLent().find(x => x.id === id);
  if (!it) return;
  if (isDemo()) { toast('예시 기록에서는 바꿀 수 없어요'); return; }
  if (lentIsRead(it, readBookSet())) return;   /* 이미 읽은 책은 두 번 담지 않는다 */
  const now = Date.now();
  /* r15 — 빌린 책에 저장해 둔 쪽수를 먼저 쓰고, 없으면 도서관 정보의 쪽수 (r17: 1쪽은 믿지 않는다) */
  const pg = itemPages(it);
  const rec = normRecord({
    id: 'r' + now.toString(36) + Math.random().toString(36).slice(2, 6),
    title: it.title, author: it.author, isbn: it.isbn, cover: it.cover,
    total: pg, pages: pg, status: 'done',
    /* r16 — 빌린 책에 적어 둔 언어·장르·AR을 기록으로 그대로 이어받는다 */
    lang: it.lang || (isKo(it.title) ? 'ko' : 'en'),
    genre: it.genre || guessGenre(null, it.title, pg),
    ar: normAr(it.ar),
    date: todayISO(), createdAt: now, updatedAt: now
  });
  store.records.push(rec);
  saveStore();
  renderAll();
  queueSync();
  toast("'" + rec.title + "'을(를) 읽은 기록에 담았어요 · 다 읽으면 반납해 주세요");
  enrichLentRead(rec);
}

/* r24 — 읽음으로 담은 기록의 빈 쪽수·표지·AR을 뒤에서 한 번 더 찾아 채운다 (ISBN 조회 → 내장 AR 표) */
async function enrichLentRead(rec) {
  if (!rec || rec.deleted) return;
  let changed = false;
  const isbn = normIsbn(rec.isbn || '');
  if (isbn.length === 13 || isbn.length === 10) {
    try {
      const got = await lookupByIsbn(isbn);
      if (got) {
        if (got.total > 0 && !(rec.total > 0)) { rec.total = got.total; rec.pages = got.total; changed = true; }
        if (got.cover && !rec.cover) { rec.cover = fixCover(got.cover); changed = true; }
        if (got.author && !rec.author) { rec.author = String(got.author).slice(0, 70); changed = true; }
        if (got.genre && got.genre !== 'etc' && GENRE_MAP[got.genre] && rec.genre !== got.genre) { rec.genre = got.genre; changed = true; }
      }
    } catch (e) {}
  }
  try {
    await arLoad();
    if (arFillOne(rec, Date.now())) changed = true;
  } catch (e) {}
  if (!changed) return;
  rec.updatedAt = Date.now();
  saveStore();
  renderAll();
  queueSync();
}
function openLibraryApp(id) {
  const kind = ui.wishSeg === 'wish' ? viewWish() : viewLent();
  const it = kind.find(x => x.id === id) || viewWish().find(x => x.id === id) || viewLent().find(x => x.id === id);
  const q = it ? (it.isbn || it.title) : '';
  const url = SEOCHO_SEARCH + encodeURIComponent(q || '');
  window.open(url, '_blank', 'noopener');
}

/* =========================================================
   한 손 바코드 버튼 — 손가락으로 끌어 자리 옮기기 (r4)
   · 8px 미만이면 탭(바코드 찍기), 8px 이상이면 드래그
   · 화면 안전 여백(좌우 12px · 상단 60px · 탭바 위) 안으로만
   · 옮긴 자리는 비율로 기기에 저장 → 새로고침·창 크기 변경에도 제자리
   ========================================================= */
function fabBounds() {
  const appEl = document.querySelector('.app');
  const fab = $('fabScan');
  const ar = appEl.getBoundingClientRect();
  const w = fab.offsetWidth || 96;
  const h = fab.offsetHeight || 44;
  const tb = $('tabbar');
  const tbTop = tb ? tb.getBoundingClientRect().top - ar.top : ar.height - 72;
  const hdr = document.querySelector('.hdr');
  const hdrBottom = hdr ? Math.round(hdr.getBoundingClientRect().bottom - ar.top) + 4 : 0;
  const minX = FAB_MARGIN, minY = Math.max(FAB_TOP_MIN, hdrBottom);
  const maxX = Math.max(minX, ar.width - w - FAB_MARGIN);
  const maxY = Math.max(minY, Math.min(tbTop, ar.height) - 10 - h);
  return { w, h, W: ar.width, H: ar.height, minX, minY, maxX, maxY };
}
function fabPlace(left, top, round) {
  const b = fabBounds();
  const fab = $('fabScan');
  const x = clamp(left, b.minX, b.maxX);
  const y = clamp(top, b.minY, b.maxY);
  fab.style.right = 'auto';
  fab.style.bottom = 'auto';
  fab.style.left = (round ? Math.round(x) : x) + 'px';
  fab.style.top = (round ? Math.round(y) : y) + 'px';
}
function fabSavePos() {
  const b = fabBounds();
  const fab = $('fabScan');
  const l = parseFloat(fab.style.left), t = parseFloat(fab.style.top);
  if (!isFinite(l) || !isFinite(t)) return;
  /* 화면 전체 기준 비율로 저장 — 탭마다 헤더 높이가 달라도 같은 자리에 서고,
     창이 커지거나 작아져도 같은 비율 자리로 따라온다 */
  try {
    localStorage.setItem(FAB_POS_KEY, JSON.stringify({
      v: 2,
      x: +clamp(l / Math.max(1, b.W), 0, 1).toFixed(4),
      y: +clamp(t / Math.max(1, b.H), 0, 1).toFixed(4)
    }));
  } catch (e) {}
}
function fabRestorePos() {
  const fab = $('fabScan');
  let p = null;
  try { p = JSON.parse(localStorage.getItem(FAB_POS_KEY) || 'null'); } catch (e) {}
  if (!p || typeof p.x !== 'number' || typeof p.y !== 'number' || !isFinite(p.x) || !isFinite(p.y)) {
    /* 옮긴 적이 없으면 오른쪽 아래 기본 자리(CSS) 그대로 */
    if (fab.style.left || fab.style.top) { fab.style.left = ''; fab.style.top = ''; fab.style.right = ''; fab.style.bottom = ''; }
    return false;
  }
  const b = fabBounds();
  fabPlace(clamp(p.x, 0, 1) * b.W, clamp(p.y, 0, 1) * b.H, true);
  return true;
}
function wireFabDrag() {
  const fab = $('fabScan');
  const appEl = document.querySelector('.app');
  if (!fab || !appEl) return;

  const stop = e => {
    if (!FAB.active || (e && e.pointerId !== FAB.pid)) return;
    const moved = FAB.moved;
    FAB.active = false; FAB.moved = false;
    fab.classList.remove('dragging');
    fab.removeAttribute('aria-grabbed');
    try { if (e) fab.releasePointerCapture(e.pointerId); } catch (err) {}
    FAB.pid = null;
    if (moved) {
      fabPlace(parseFloat(fab.style.left), parseFloat(fab.style.top), true);
      fabSavePos();
      FAB.blockClick = Date.now() + 450;   /* 드래그 직후 click 으로 바코드 창이 열리지 않게 */
    }
  };

  fab.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const ar = appEl.getBoundingClientRect();
    const fr = fab.getBoundingClientRect();
    FAB.active = true; FAB.moved = false; FAB.pid = e.pointerId;
    FAB.sx = e.clientX; FAB.sy = e.clientY;
    FAB.l0 = fr.left - ar.left; FAB.t0 = fr.top - ar.top;
    try { fab.setPointerCapture(e.pointerId); } catch (err) {}
  });

  fab.addEventListener('pointermove', e => {
    if (!FAB.active || e.pointerId !== FAB.pid) return;
    const dx = e.clientX - FAB.sx, dy = e.clientY - FAB.sy;
    if (!FAB.moved) {
      if (Math.hypot(dx, dy) < FAB_DRAG_PX) return;
      FAB.moved = true;
      fab.classList.add('dragging');
      fab.setAttribute('aria-grabbed', 'true');
    }
    if (e.cancelable) e.preventDefault();
    fabPlace(FAB.l0 + dx, FAB.t0 + dy, false);
  });

  fab.addEventListener('pointerup', stop);
  fab.addEventListener('pointercancel', stop);

  let rz = 0;
  const reflow = () => { if (rz) return; rz = requestAnimationFrame(() => { rz = 0; if (!FAB.active) fabRestorePos(); }); };
  window.addEventListener('resize', reflow);
  window.addEventListener('orientationchange', () => setTimeout(fabRestorePos, 220));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', reflow);

  fabRestorePos();
}

/* =========================================================
   시작
   ========================================================= */
/* r20 — 시작 단계 하나가 예기치 않은 기기 데이터·옛 스크립트 때문에 실패해도,
   나머지 단계(특히 버튼 배선 wire·wireCards)는 반드시 실행되게 한다.
   (예전에는 한 단계가 던지면 화면이 `• 오늘`·`0권` 뼈대에서 멈추고 모든 버튼이 먹통이 됐다) */
function safeStep(name, fn) {
  try {
    return fn();
  } catch (e) {
    try { console.warn('[시작] ' + name + ' 실패 — 나머지는 그대로 진행해요', e); } catch (e2) {}
    return undefined;
  }
}

function init() {
  safeStep('설정 읽기', loadSettings);
  safeStep('기록 읽기', loadStore);
  safeStep('화면 상태 읽기', loadUi);

  /* 버튼 배선을 가장 먼저 — 이 기기에 무엇이 저장돼 있든 탭·등록·동기화가 먹통이 되지 않게 */
  safeStep('버튼 배선', wire);
  safeStep('회원증 배선', wireCards);

  /* 비밀번호 설정용 잠금 화면(PIN) 처리 */
  safeStep('잠금 모드', () => { const lm = $('lockModes'); if (lm) lm.hidden = true; setLockMode('pin'); });

  safeStep('회원증 읽기', loadCards);
  safeStep('쪽수 채우기', () => recoverPages(true));   /* r17 — 예전에 1쪽·0쪽으로 남은 빌린 책·찜한 책의 쪽수를 이 기기 캐시에서 복구 */

  safeStep('화면 그리기', renderAll);
  /* 앱은 잠그지 않는다 — 지난번에 설정 탭에 있었어도 잠금이 켜져 있으면 기록부터 연다 */
  if (ui.tab === 'set' && settingsLockOn()) ui.tab = 'rec';
  safeStep('탭 열기', () => setTab(ui.tab));
  safeStep('플로팅 버튼', wireFabDrag);
  if (syncConfigured() && SETTINGS.autoSync) setTimeout(() => safeStep('시트 동기화', () => syncBooks(true)), 700);
  /* r23 — 화면을 보고 있는 동안 15초마다 조용히 시트와 맞춘다 (태블릿·폰에서 바꾼 책을 바로 받아오게 · syncBusy 가드로 겹치지 않음) */
  setInterval(() => {
    if (document.hidden || !syncConfigured() || !SETTINGS.autoSync) return;
    safeStep('자동 동기화', () => syncBooks(true));
  }, 15 * 1000);
  /* 영어책의 빈 AR·잘못 들어간 `1쪽`은 앱을 열 때 내장 표로 채운다 (r12) */
  setTimeout(() => {
    safeStep('AR 채우기', () => arBackfill({ quiet: true }).then(() => recoverPages(true), () => recoverPages(true)));
  }, 1300);
  /* v1.0.0 r31 — 새 판 자동 반영: 앱을 다시 열 때마다(보이게 될 때) sw.js 를 확인하고,
     새 서비스 워커가 자리를 잡으면(controllerchange) 화면도 새 판으로 다시 연다.
     시트를 열었거나 입력 중이면 지금 하던 일을 지키고, 시트를 닫았을 때 새 판으로 바꾼다. */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => {
      const hadCtrl = !!navigator.serviceWorker.controller;   /* 첫 설치 때는 새로고침하지 않는다 */
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadCtrl) return;
        swPendingReload = true;
        maybeSwReload();
      });
      let lastSwCheck = 0;
      const checkSwUpdate = force => {
        const now = Date.now();
        if (!force && now - lastSwCheck < 30000) return;
        lastSwCheck = now;
        try {
          navigator.serviceWorker.getRegistration().then(r => { if (r) r.update().catch(() => {}); }).catch(() => {});
        } catch (e) {}
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') { maybeSwReload(); checkSwUpdate(false); }
      });
      window.addEventListener('online', () => checkSwUpdate(false));
      window.addEventListener('pageshow', e => { if (e.persisted) checkSwUpdate(true); });
      setInterval(() => { if (document.visibilityState === 'visible') checkSwUpdate(false); }, 5 * 60 * 1000);
    });
  }
  setTimeout(() => { if (ui.tab === 'wish') safeStep('도서관 조회', () => refreshLibInfo(false)); }, 400);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
