/* 미니 서재 · 오프라인 캐시 (앱 껍데기만 저장, 책·도서관 조회는 항상 네트워크)
   v1.0.0 r21 — 🎨 앱 아이콘 새로 — 「독서 기록」 두 줄(테라코타 배경·금색 책갈피)로 바꿈 ·
   maskable은 내용을 80%로 줄여 따로 그림(안드로이드가 모서리를 잘라도 글자가 안 잘리게) ·
   manifest.json·index.html 아이콘 주소에 `?v=r21` (화면 판은 v1.0.0 그대로)
   v1.0.0 r20 — 🐞 화면이 `• 오늘`·`0권` 뼈대만 뜨고 버튼이 먹통이 되던 문제 수정(캐시 불일치) ·
   앱 껍데기(index.html · app.css · app.js · barcode.js · manifest.json)는 이제 **네트워크 우선** —
   새 판이 올라오면 HTML·CSS·JS가 늘 같은 판으로 함께 갱신되고, 인터넷이 없을 때만 캐시로 연다 ·
   캐시 찾기는 주소의 `?v=r20` 같은 물음표 뒤를 무시하고 경로로 맞춰(ignoreSearch),
   옛 index.html이 새 app.js를 부르거나 그 반대여도 서로 다른 판이 섞이지 않게 함 ·
   성공한 응답(200)만 캐시에 넣어 빈 응답·오류 페이지가 저장되지 않게 함
   (화면 판은 v1.0.0 그대로)
   v1.0.0 r19 — 🏛️ 빌린 책 도서관 칩 순서를 「전체 · 잠원 · 반포 · 상호대차 · 기타」로 맞춤(잠원이 반포보다 앞) ·
   도서관을 고르지 않은 빈 값도 「기타」 칸에 넣어 칩 숫자를 다 더하면 전체와 같게 — 빈 값 책도 카드·자세히에 「기타」 배지
   (화면 판은 v1.0.0 그대로)
   v1.0.0 r18 — 🐞 AR 조회 실패 캐시 수정 — 서버가 찾지 못한 결과(found:false·BL 0)까지 30일 동안 기기에 저장해,
   Apps Script를 최신으로 올려도 다시 묻지 않고 「AR BookFind에도 찾지 못했어요」로 끝나던 문제.
   이제 AR을 찾은 결과만 캐시하고, 예전에 쌓인 실패 캐시는 읽는 자리에서 버린다 ·
   📗 내장 AR 표에 `Harvey Slumfenburger's Christmas Present`(Burningham · AR 3.9 · 48쪽) 추가 —
   이미 담아 둔 빌린 책·찜한 책·읽은 책도 앱을 열면 소급으로 AR 3.9 채움 (화면 판은 v1.0.0 그대로) ·
   v1.0.0 r17 — 📖 쪽수 파싱 정밀화 — `1 v.`·`1v.`·`1책`·`1 vol.`·`6 v` 같은 권수 표기를 쪽수로 읽지 않고(0=모름),
   `[48] p.`·`1 v. : 48 p.`(48) · `1책 (48쪽)`(48) · `p. 152` · `48쪽` · `xi, 734 p.`(734)는 제 쪽수로 읽는다 ·
   `1 v. (unpaged)`·`0p.`·`1책(쪽수 없음)`·날짜(`2013.11.30p.`)·연도(`2002p.`)·`DVD 1매(189분)`는 0 ·
   🏛️ 서초 소장본 고르기: 쪽수가 진짜 있는 소장본을 먼저(반포 `1v.` 대신 양재 `[48] p.` = 48쪽), 표지는 다른 소장본에서 빌려 옴 ·
   같은 책이 여러 건이면 쪽수·표지가 있는 쪽으로 합침 · 도서관 캐시 쪽수도 같은 파서로 저장 ·
   📥 「정보 가져오기」·「고치기」에서 가져온 쪽수를 폼에 채우고(1쪽은 믿지 않음), 빌린 책·찜한 책 카드·상세의 쪽수도
   저장값 → 도서관 소장본 순서로 표시 · 🛠️ 예전에 `1쪽`·`0쪽`으로 남은 빌린 책·찜한 책은 앱을 열 때·동기화 뒤
   이 기기의 도서관 캐시·ISBN 캐시·내장 AR 표에서 조용히 찾아 채움 (화면 판은 v1.0.0 그대로) ·
   v1.0.0 r16 — 🐞 빌린 책 언어·장르가 저장 순간 날아가던 문제 수정(normLent·saveItem에 lang·genre; 예전 책은 열 때 제목으로 채움) ·
   🛟 시트 동기화가 lang·genre·ar·pages·total을 비워 보내도 이 폰 값을 잃지 않음 ·
   「다 읽었어요」로 옮길 때 언어·장르·AR을 그대로 이어받음 ·
   🔍 내장 표에 없는 영어책은 시트 Apps Script(v3.3.0 r28) `op:"arfind"`로 AR BookFind 자동 조회
   (30일 기기 캐시 · 같은 책 동시 요청 1회 합침 · 늦은 응답 무시 · 옛 스크립트 unknown_action 대응) ·
   🔍 AR BookFind 링크에 제목·지은이를 미리 넣어 열기 · 빌린 책 카드·상세에 「AR 3.8」 배지 (시작 시 소급 채움 유지) ·
   v1.0.0 r15 — 🐞 긴급: 찜한 책 탭에서 고른 칩(대출 가능·잠원·반포)이 빌린 책 탭까지 걸려
   빌린 책이 전부 사라지던 문제 수정 — 칩 필터를 각자의 탭에서만 적용(찜 `wishFilter` · 빌린 `lentFilter` 분리)
   (화면 판은 v1.0.0 그대로) ·
   🏛️ 빌린 책 탭에도 도서관 칩 — 전체 · 반포 · 잠원 · 상호대차 · 기타(권수 표시, 어디서 빌렸는지 lib 기준) ·
   📄 빌린 책도 쪽수를 기억 — 담기·고치기·찜에서 넘기기에서 쪽수를 함께 저장하고, 카드·상세에 「32쪽」·
   「다 읽었어요」로 기록에 옮길 때도 실제 쪽수로 남김(시트에 쪽수 칸이 없어도 이 폰 값은 잃지 않음) ·
   📗 영어책 판별 수정 — 국립중앙도서관 자료에 KDC가 붙어 있어도 제목이 한글이 아니면 영어책(en)으로 ·
   🔁 「표지 다시 찾기」→「정보 가져오기」 (표지가 없어도 제목·지은이·쪽수·AR을 채움) ·
   v1.0.0 r14 — 🏛️ 빌린 책 도서관 선택 — 책 담기·고치기 화면에서 「담을 곳」이 빌린 책일 때만
   「어느 도서관인가요?」 칩 4개(잠원 · 반포 · 상호대차 · 기타)가 반납일 아래에 뜨고, 하나를 고르고 다시 누르면 해제 ·
   고른 값은 시트 `lib` 칸에 태블릿 「루카의 서재」와 같은 wj · bp · il · etc로 저장하고 queueSync로 올림 ·
   고치기로 열면 저장된 도서관이 선택된 채로 열리고, 빌린 책 카드·상세에 「🏛️ 잠원」 배지 ·
   🛡️ 안전: libLabel/normLib 헬퍼로 모르는 lib 값·빈 값·이상한 시트 데이터에도 목록이 멈추지 않게 함
   (LIB_INFO에 없는 값에서 나던 TypeError 수정) — 카드 하나가 실패해도 나머지는 그대로 보이게 카드별 방어 ·
   v1.0.0 r13 — 📚 빌린 책으로 담으면 찜한 책에서 같은 책을 자동으로 뺀다 — 찜에서 넘어온 길뿐 아니라
   바코드·ISBN·제목 검색·직접 입력(담기·고치기) 어느 길로 담아도 ISBN13이 같거나
   공백·괄호·구두점을 뺀 제목이 같은 찜을 찾아 삭제 표식으로 바꾸고 목록에서 뺐다(시트에도 함께 올림) ·
   v1.0.0 r12 — 📗 영어책 AR 자동 채움 — data/ar-db.json(영어책 7,700여 권 + 시리즈 48가지)으로 담기·고치기 화면의
   AR 칸을 자동으로 채우고(ISBN → 제목·지은이 → 시리즈·권차), `🔍 AR BookFind` 버튼으로 직접 확인 ·
   이미 담긴 영어책의 빈 AR과 `1쪽`으로 잘못 들어간 쪽수(The Paper Bag Princess = AR 3.1 · 32쪽)도 앱을 열 때·동기화 뒤에 채움 ·
   📗 빌린 책 카드의 초록 띠 유무와 상관없이 책표지 왼쪽 x를 같게(16px) 맞춤 ·
   v1.0.0 r11 — 📗 빌린 책 중 이미 읽은 책을 2안 그린 카드형으로 구분 — 연한 세이지 카드 + 왼쪽 포인트 바 +
   외곽선 라벨 `✓ 반납 예정 (다 읽음)` + 채운 세이지 `반납`(다 읽은 책은 「다 읽었어요」 대신) —
   같은 책 판별은 ① ISBN ② 공백·괄호·구두점을 뺀 제목+지은이 · 반납은 읽은 기록을 건드리지 않고 빌린 목록에서만 뺀다 ·
   빌린 책 순서는 반납 임박순(D-day 오름차순, 기한 없음 맨 뒤) ·
   v1.0.0 r10 — 설정 잠금 키패드 아랫줄 라벨: 0 왼쪽 「지움」→「전체삭제」(전체 입력 초기화),
   0 오른쪽 「←」→「⌫」(마지막 1자리 삭제) — 세 칸 폭·높이 그대로, 글자만 칸에 맞춤 ·
   v1.0.0 r9 — 잠금을 「설정 화면만 잠금」으로 변경 — 앱을 열면 기록·빌린·찜·통계·회원증이 잠금 없이 바로 열리고,
   잠금이 켜져 있을 때 설정 탭을 누르면 스텔스 잠금 창(패턴·비번, 비상 비번)이 뜨고 풀면 설정 진입(한 세션 유지, 다시 열면 재잠금) ·
   설정의 잠금 설명을 「설정 잠금」으로 ·
   v1.0.0 r7 — 기록 탭 읽은 책 검색창(제목·지은이, 실시간 · 지우기 ×, 검색 중에는 전체 보기 없이 모두 · 빈 상태 「검색 결과가 없어요」) ·
   v1.0.0 r6 — 상단 헤더 🪪 회원증 버튼 · 화면 위쪽 흰 카드로 뜨는 Code 128 바코드(순수 JS, barcode.js) · 설정에 회원증 등록/삭제 ·
   v1.0.0 r5 — 빌린·찜 + 책 담기 버튼 제거(찜한 책 | 빌린 책 세그먼트가 한 줄 전체) · 기록 탭 위 큰 버튼 2개(바코드 찍기 / 검색·직접 입력) 제거 ·
   플로팅 버튼을 네 탭 모두에 (기록=✏️ 등록, 나머지=🔍 찾기, 조금 크게) ·
   우드 책상 아이콘(파랑·노랑 최종본) ·
   중복 확인 · 큰 청구기호 · 다른 서초 도서관(청구기호·대출가능) · 영어서가 A~Z 눈금자 ·
   플로팅 버튼은 네 탭 모두에 (기록=✏️ 등록, 나머지=🔍 찾기, 따뜻한 테라코타 오렌지 #D46B48) — 손가락으로 끌어 옮기기(8px 넘으면 드래그 · 자리 기억) */
/* v1.0.0 r22 — 🏠 2026-12-18 — 보던 탭·화면 기억(localStorage)을 sessionStorage 로 옮겨, 앱을 끝까지 닫았다 새로 열면 기본 홈 화면부터 연다 (같은 창 새로고침은 그대로). 화면 버전 그대로, 캐시만 올림 */
/* v1.0.0 r23 — 🔄 2026-12-22 — 15초 자동 동기화 + 화면 복귀 즉시 동기화: 화면을 보고 있는 동안 15초마다, 앱으로 돌아올 때마다(60초 제한 제거 · 300ms 디바운스) 시트와 조용히 맞춘다 (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r24 — 📖 2026-12-26 — 빌린 책 「📖 읽음」 원클릭: 누르면 오늘 날짜 완독 기록에 바로 담고, 빌린 책 목록에 그대로 남아 「✓ 반납 예정 (다 읽음)」 + 「반납」 버튼이 된다(읽음 체크만으로는 빠지지 않고 반납을 눌러야 빠짐 · 쪽수·표지·AR은 뒤에서 보강) (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r25 — 📷 2026-12-27 — 표지 사진 직접 올리기: 책 담기·고치기 시트(읽은 책·찜·빌린 책 공통)에 「📷 표지 올리기」·「표지 지우기」 — 고른 사진을 240×340 안으로 줄여 JPEG data URL(항상 35,000자 이하)로 압축해 표지로 저장 · 표지 지우기(coverClearedAt)도 시트와 맞춤 (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r26 — 📚 2026-12-29 — 상단 「📚 반납 임박 N권」 배지: 빌린 책 중 반납일이 D-3 이내(오늘·연체 포함)인 책이 1권 이상일 때만 헤더 아래 조용한 칩으로 표시(연체가 있으면 「연체 N권」 함께) · 0권이면 숨김 · 누르면 빌린 책 탭 첫 장으로 (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r27 — 📖 2026-12-29 — 읽는 중 책의 «현재 읽은 쪽수» 입력: 기록 카드에 「📖 45 / 120쪽 (38%)」 + 진행바 · 카드를 눌러 책 자세히에서 현재 쪽수만 빠르게 고쳐 저장 · 책 담기·고치기의 「읽는 중」에서도 현재 쪽수 → 진행률 자동 (빈칸 0 · 음수/전체 쪽수 초과 방지) · 시트 `pages` 칸(태블릿 「루카의 서재」와 같은 칸)으로 저장하고 queueSync (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r28 — 🏷️ 2026-12-29 — 앱 이름 「루카의 서재 매니저」 → 「미니 서재」로 통일(index.html 제목·헤더·잠금·설정 하단, manifest name/short_name, app.js 탭 제목·백업 파일 이름) · 📖 기록 목록에서 «읽는 중»인 책을 날짜·정렬 기준과 상관없이 늘 맨 위로(읽는 중끼리는 고른 정렬 유지, 그 아래 다 읽은 책) (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r29 — 🔤 2026-12-31 — 글꼴을 「마포한아름체」(MapoHanareum)로 통일: 앱 전체 글씨를 마포한아름체로 바꾸고(한 벌 Regular · 굵기는 합성 굵기), 공식 배포 파일을 woff2로 묶어 assets/MapoHanareum.woff2 로 저장소에 함께 둠 · 예전 부산단디고딕 3벌은 걷어냄 (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r30 — 📷 2027-01-01 — 책 찾기(등록) 시트를 열 때 늘 맨 위부터: 지난번 스크롤 위치가 남아 「바코드로 찍기」 버튼이 위로 밀려 숨던 문제 수정
   (openSheet·openItem 에서 시트 스크롤을 맨 위로 되돌림 — 내용이 자리 잡은 뒤에도 한 번 더) (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r31 — 📷 2027-01-01 — 「바코드로 찍기」 자리 완전히 고정: 스티키 상자(.scan-hold)로 스크롤해도 맨 위에 붙어 있게 · 시트를 열 때마다 scrollTop 0 을 여러 번(열자마자·rAF·animationend/transitionend·100/250/450ms) + 사용자가 만지기 전까지 스크롤 되돌림 · 앱을 다시 열 때 sw.js 를 확인하고 새 서비스 워커로 바뀌면 화면도 새 판으로 자동 갱신(controllerchange) (화면 버전 v1.0.0 그대로, 캐시만 올림) */
/* v1.0.0 r32 — 📖📚 2027-01-01 — 「빌린·찜」 탭 칩 필터를 태블릿 r43/r44와 같은 결로 정리
   ① 찜한 책: 전체 · 한글 · 영어 · 잠원 · 반포 · 타도서관 (+권수 · 0권은 흐리게 · 하나만 고른다)
      잠원/반포=그 도서관에서 지금 대출가능인 찜한 책(+청구기호) · 타도서관=다른 서초 도서관에서 대출가능인 찜한 책
   ② 빌린 책: 전체 · 한글 · 영어 · 읽음 · 반납 임박 (+권수) · 읽음=「✓ 반납 예정 (다 읽음)」과 같은 판정 ·
      반납 임박=상단 「반납 임박 N권」 배지와 같은 기준(D-3 이내 · 오늘 · 연체 포함, D-4 제외)
   ③ 칩 줄은 412에서 한 줄, 좁으면 자연스럽게 다음 줄 · 가로 넘침 0 · 고른 칩은 새로고침해도 유지 · 빈 결과 안내도 칩에 맞게
   (화면 버전 v1.0.0 그대로, 캐시만 올림) */
const CACHE = 'books-note-v1.0.0-r32';

/* 앱 껍데기 — 이 파일들은 새 판이 올라오면 늘 네트워크에서 먼저 받는다(판이 어긋나면 화면이 먹통이 되므로) */
const SHELL = ['./index.html', './app.css', './barcode.js', './app.js', './manifest.json'];

/* 그 밖의 정적 파일 — 한 번 받으면 캐시에서 바로 열고, 뒤에서 조용히 새 것으로 바꾼다 */
const ASSETS = [
  './',
  './index.html',
  './app.css',
  './barcode.js',
  './app.js',
  './manifest.json',
  './data/ar-db.json',
  './icon-180.png?v=r21',
  './icon-192.png?v=r21',
  './icon-512.png?v=r21',
  './icon-maskable-192.png?v=r21',
  './icon-maskable-512.png?v=r21',
  './assets/MapoHanareum.woff2',
  './covers/top0.jpg',
  './covers/top1.jpg',
  './covers/top2.jpg',
  './covers/top3.jpg',
  './covers/top4.jpg',
  './covers/mth1.jpg',
  './covers/wish0.jpg',
  './covers/wish1.jpg',
  './covers/wish2.jpg'
];

/* 주소의 물음표 뒤(?v=r20)를 뺀 경로 — 캐시는 늘 이 키로 저장하고 이 키로 찾는다 */
function keyOf(u) {
  try {
    const url = new URL(u, self.location.href);
    return url.origin + url.pathname;
  } catch (e) { return u; }
}
function isShell(url) {
  const p = url.pathname.replace(/\/+$/, '');
  if (p === '' || /\/index\.html$/.test(p)) return true;
  return SHELL.some(s => p.endsWith(s.slice(1)));
}
function isNew(res) {
  /* 200으로 온 진짜 파일만 캐시에 넣는다 — 오류 페이지·빈 응답·리다이렉트는 넣지 않는다 */
  return !!res && res.status === 200 && (res.type === 'basic' || res.type === 'default') && res.ok;
}
async function putInCache(req, res) {
  try {
    if (!isNew(res)) return;
    const c = await caches.open(CACHE);
    await c.put(keyOf(req.url), res.clone());
  } catch (e) {}
}
async function findInCache(req) {
  try {
    const c = await caches.open(CACHE);
    return (await c.match(keyOf(req.url))) || (await c.match(req, { ignoreSearch: true })) || null;
  } catch (e) { return null; }
}

self.addEventListener('install', e => {
  /* 앱 껍데기만 먼저 저장하고 바로 켠다 — 어느 파일 하나가 느리다고 설치가 영영 끝나지 않아
     옛 서비스 워커가 계속 옛 app.js를 내려 주는 상태(화면 먹통)에 다시 빠지지 않게 · 파일마다 8초 제한 */
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.concat('./').map(u => precache(c, u))))
      .then(() => self.skipWaiting())
  );
});

async function precache(c, u) {
  let timer = null;
  try {
    const ctl = new AbortController();
    timer = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(new Request(u, { cache: 'reload', signal: ctl.signal }));
    if (isNew(res)) await c.put(keyOf(new URL(u, self.location.href).href), res);
  } catch (err) {
  } finally {
    if (timer) clearTimeout(timer);
  }
}

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => /^books-note/.test(k) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
  /* 폰트·표지·아이콘·AR 표는 뒤에서 조용히 받아 둔다(인터넷이 없어도 다음에 바로 열리게) */
  caches.open(CACHE).then(c => Promise.all(ASSETS.map(u => precache(c, u)))).catch(() => {});
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;   /* 시트·도서관·책 API는 브라우저가 직접 */

  /* 앱 껍데기는 브라우저 HTTP 캐시에 10분짜리 옛 사본이 남아 있어도 서버에 한 번 물어보고 받는다
     (no-cache = 304면 그대로, 바뀌었으면 새 파일 · 인터넷이 없으면 아래 캐시로) */
  const fresh = () => {
    let r = req;
    try { r = new Request(req, { cache: 'no-cache' }); } catch (err) { r = req; }
    return fetch(r);
  };

  /* 화면 열기 — 네트워크 우선, 인터넷이 없을 때만 저장해 둔 화면 */
  if (req.mode === 'navigate') {
    e.respondWith(
      fresh().then(res => {
        if (isNew(res)) { putInCache(req, res); return res; }
        return findInCache(req).then(hit => hit || res);
      }).catch(() => findInCache(req)
        .then(hit => hit || caches.match('./index.html', { ignoreSearch: true }))
        .then(hit => hit || caches.match('./'))
        .then(hit => hit || Response.error()))
    );
    return;
  }

  /* 앱 껍데기 — 네트워크 우선(성공하면 캐시도 갱신), 실패하면 캐시 */
  if (isShell(url)) {
    e.respondWith(
      fresh().then(res => {
        if (isNew(res)) { putInCache(req, res); return res; }
        return findInCache(req).then(hit => hit || res);
      }).catch(() => findInCache(req).then(hit => hit || Response.error()))
    );
    return;
  }

  /* 그 밖의 정적 파일 — 캐시 우선 + 뒤에서 갱신 */
  e.respondWith(
    findInCache(req).then(hit => {
      const net = fetch(req).then(res => {
        if (isNew(res)) putInCache(req, res);
        return res;
      }).catch(() => hit || Response.error());
      return hit || net;
    })
  );
});
