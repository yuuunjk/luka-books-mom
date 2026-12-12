/* 루카의 서재 매니저 · 오프라인 캐시 (앱 껍데기만 저장, 책·도서관 조회는 항상 네트워크)
   v1.0.0 r4 — 우드 책상 아이콘(파랑·노랑 최종본) · 기록 탭 빌린·찜 세그먼트 제거 · 빌린·찜 + 책 담기 ·
   중복 확인 · 큰 청구기호 · 다른 서초 도서관(청구기호·대출가능) · 영어서가 A~Z 눈금자 ·
   플로팅 「🔍 찾기」(바코드 찍기 + 제목·ISBN 검색 한 화면) — 손가락으로 끌어 옮기기(8px 넘으면 드래그 · 자리 기억),
   기록 탭에서는 숨김 */
const CACHE = 'books-note-v1.0.0-r4';
const ASSETS = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './manifest.json',
  './icon-180.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './assets/busanL.woff2',
  './assets/busanM.woff2',
  './assets/busanB.woff2',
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

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => Promise.all(ASSETS.map(u => c.add(new Request(u, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => /^books-note/.test(k) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== location.origin) return;   /* 시트·도서관·책 API는 브라우저가 직접 */

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put('./index.html', copy)).catch(() => {});
        return res;
      }).catch(() => caches.match('./index.html').then(r => r || caches.match('./')))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(hit => {
      const net = fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
