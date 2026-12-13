import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
MOM = 'https://yuuunjk.github.io/luka-books-mom/'
BOOKS = 'https://yuuunjk.github.io/luka-books/'
OUT = '/workspace/work/luka-books-note/_r18'
DL = '/workspace/downloads'
os.makedirs(OUT, exist_ok=True)
os.makedirs(DL, exist_ok=True)

ok_all = True
def chk(name, cond, extra=''):
    global ok_all
    print(('PASS ' if cond else 'FAIL ') + name + ((' ' + json.dumps(extra, ensure_ascii=False)) if extra != '' else ''))
    if not cond:
        ok_all = False


SEED_MOM = """() => {
  const now = Date.now();
  localStorage.setItem('luka.mgr.store.v1', JSON.stringify({ v: 2, records: [], wish: [], lent: [
    {id:'h1', title:"Harvey Slumfenburger's Christmas present", author:'John Burningham', isbn:'9781844288335',
     lib:'bp', due:'2026-12-27', total:48, pages:48, lang:'en', genre:'picture', ar:0, createdAt:now-9, updatedAt:now-9},
    {id:'k1', title:'마당을 나온 암탉', author:'황선미', isbn:'', lib:'wj', due:'2026-12-20', createdAt:now-8, updatedAt:now-8}
  ]}));
  const bad = { at: now - 86400000, d: { found: false, query: "Harvey Slumfenburger's Christmas present" } };
  localStorage.setItem('luka.mgr.arfind.v1', JSON.stringify({
    'i:9781844288335': bad,
    't:harvey slumfenburger s christmas present|burningham': bad
  }));
  localStorage.removeItem('luka.mgr.ui.v1');
  localStorage.removeItem('luka.mgr.syncUrl.v1');
  localStorage.removeItem('luka.mgr.pass.v1');
}"""

SEED_BOOKS = """() => {
  const now = Date.now();
  localStorage.setItem('luka_bookshelf_v1', JSON.stringify({ v: 2,
    records: [{id:'r1', title:"Harvey Slumfenburger's Christmas present", author:'John Burningham', isbn:'9781844288335',
      pages:48, total:48, status:'done', lang:'en', genre:'picture', date:'2026-12-13', ar:0,
      createdAt:now-9, updatedAt:now-9}],
    wish: [],
    lent: [{id:'h1', title:"Harvey Slumfenburger's Christmas present", author:'John Burningham', isbn:'9781844288335',
      lib:'bp', due:'2026-12-27', total:48, pages:48, lang:'en', ar:0, createdAt:now-9, updatedAt:now-9}]
  }));
  const bad = { at: now - 86400000, d: { found: false } };
  localStorage.setItem('luka.bookshelf.arfind.v1', JSON.stringify({ 'i:9781844288335': bad }));
}"""


async def main():
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])

        # ================= 루카의 서재 매니저 (412×915) =================
        errs = []
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await pg.goto(MOM + '?r18live=1', wait_until='load')
        await pg.wait_for_timeout(1200)
        await pg.evaluate(SEED_MOM)
        await pg.goto(MOM + '?r18live=2', wait_until='load')
        await pg.wait_for_timeout(2500)
        await pg.goto(MOM + '?r18live=3', wait_until='load')   # SW r18이 잡힌 뒤 한 번 더
        await pg.wait_for_timeout(4200)                        # 시작 arBackfill(1300ms)

        res['sw'] = await pg.evaluate("""async () => {
          const t = await (await fetch('sw.js', {cache:'no-store'})).text();
          const m = t.match(/const CACHE = '([^']+)'/); return m ? m[1] : '';
        }""")
        chk('매니저 라이브 SW r18', res['sw'] == 'books-note-v1.0.0-r18', res['sw'])

        res['db'] = await pg.evaluate("""async () => {
          const d = await (await fetch('data/ar-db.json', {cache:'no-store'})).json();
          const hit = (d.books || []).filter(x => /Slumfenburger/i.test(x[0]));
          return { n: (d.books || []).length, hit: hit };
        }""")
        chk('라이브 ar-db.json에 Harvey 3.9 · 48쪽',
            res['db']['hit'] == [["Harvey Slumfenburger's Christmas Present", 'Burningham', 3.9, 48]], res['db'])

        res['lookup'] = await pg.evaluate("""() => lookupAR({ title: "Harvey Slumfenburger's Christmas present", author: 'John Burningham' })""")
        chk('라이브 lookupAR 3.9 · 48쪽', res['lookup'] and res['lookup']['ar'] == 3.9 and res['lookup']['pages'] == 48, res['lookup'])

        res['lent'] = await pg.evaluate("() => store.lent.map(b => ({id:b.id, ar:b.ar, total:b.total}))")
        h = [x for x in res['lent'] if x['id'] == 'h1']
        chk('라이브 빌린 책 Harvey AR 3.9 소급', bool(h) and h[0]['ar'] == 3.9, res['lent'])

        res['cache'] = await pg.evaluate("() => JSON.parse(localStorage.getItem('luka.mgr.arfind.v1') || 'null')")
        chk('라이브 옛 실패 캐시 청소', res['cache'] in ({}, None), res['cache'])

        await pg.evaluate("() => { setTab('wish'); ui.wishSeg = 'lent'; saveUi(); renderAll(); }")
        await pg.wait_for_timeout(800)
        res['card'] = await pg.evaluate("""() => {
          const c = [...document.querySelectorAll('#wishList .wish')].find(x => /Harvey/.test(x.textContent));
          if (!c) return null;
          return { text: c.textContent.replace(/\\s+/g,' ').trim(),
                   lib: (c.querySelector('.libtag') || {}).textContent || '',
                   ar: (c.querySelector('.artag') || {}).textContent || '' };
        }""")
        chk('라이브 카드 🏛️ 반포 · 48쪽 · AR 3.9',
            bool(res['card']) and '반포' in res['card']['lib'] and '48쪽' in res['card']['text'] and res['card']['ar'].strip() == 'AR 3.9', res['card'])
        await pg.screenshot(path=os.path.join(DL, 'books_note_r18_harvey_ar_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r18_live_lent_harvey_412.png'))

        await pg.evaluate("() => openDetail('lent', 'h1')")
        await pg.wait_for_timeout(700)
        res['detail'] = await pg.evaluate("""() => {
          const s = document.getElementById('sheetDetail');
          return [...s.querySelectorAll('.detail-meta .tag')].map(t => t.textContent.trim());
        }""")
        chk('라이브 자세히 🏛️ 반포 · 48쪽 · AR 3.9', res['detail'][:3] == ['🏛️ 반포', '48쪽', 'AR 3.9'], res['detail'])
        await pg.screenshot(path=os.path.join(OUT, 'r18_live_lent_detail_412.png'))
        await pg.click('#sheetDetail .sheet-x')
        await pg.wait_for_timeout(300)

        res['ovf'] = await pg.evaluate("""() => {
          const w = document.documentElement.clientWidth;
          const bad = [...document.querySelectorAll('body *')].filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && (r.right > w + 1.5 || r.left < -1.5);
          });
          return { w: w, n: bad.length };
        }""")
        chk('라이브 412 가로 넘침 0', res['ovf']['n'] == 0, res['ovf'])
        res['errs_mom'] = [e for e in errs if 'favicon' not in e]
        chk('라이브 매니저 콘솔·페이지 에러 0', len(res['errs_mom']) == 0, res['errs_mom'])
        await ctx.close()

        # ================= 루카의 서재 (1368×855) =================
        errs2 = []
        ctx2 = await b.new_context(viewport={'width': 1368, 'height': 855}, device_scale_factor=1)
        pg2 = await ctx2.new_page()
        pg2.on('pageerror', lambda e: errs2.append('pageerror: ' + str(e)))
        pg2.on('console', lambda m: errs2.append('console: ' + m.text) if m.type == 'error' else None)
        await pg2.goto(BOOKS + '?r30live=1', wait_until='load')
        await pg2.wait_for_timeout(1200)
        await pg2.evaluate(SEED_BOOKS)
        await pg2.goto(BOOKS + '?r30live=2', wait_until='load')
        await pg2.wait_for_timeout(2500)
        await pg2.goto(BOOKS + '?r30live=3', wait_until='load')
        await pg2.wait_for_timeout(4600)

        res['books_sw'] = await pg2.evaluate("""async () => {
          const t = await (await fetch('sw.js', {cache:'no-store'})).text();
          const m = t.match(/const VERSION = "([^"]+)"/); return m ? m[1] : '';
        }""")
        chk('서재 라이브 SW r30', res['books_sw'] == 'books-v3.3.0-r30', res['books_sw'])

        res['books_db'] = await pg2.evaluate("""async () => {
          const d = await (await fetch('data/ar-db.json', {cache:'no-store'})).json();
          return (d.books || []).filter(x => /Slumfenburger/i.test(x[0]));
        }""")
        chk('서재 라이브 ar-db.json Harvey', res['books_db'] == [["Harvey Slumfenburger's Christmas Present", 'Burningham', 3.9, 48]], res['books_db'])

        res['books_lookup'] = await pg2.evaluate("""() => lookupAR({ title: "Harvey Slumfenburger's Christmas present", author: 'John Burningham' })""")
        chk('서재 라이브 lookupAR 3.9', res['books_lookup'] and res['books_lookup']['ar'] == 3.9, res['books_lookup'])

        res['books_store'] = await pg2.evaluate("""() => ({
          rec: store.records.map(r => ({id:r.id, ar:r.ar})),
          lent: store.lent.map(r => ({id:r.id, ar:r.ar}))
        })""")
        chk('서재 라이브 읽은 책 소급 AR 3.9', res['books_store']['rec'] and res['books_store']['rec'][0]['ar'] == 3.9, res['books_store']['rec'])
        chk('서재 라이브 빌린 책 소급 AR 3.9', res['books_store']['lent'] and res['books_store']['lent'][0]['ar'] == 3.9, res['books_store']['lent'])
        res['books_cache'] = await pg2.evaluate("() => JSON.parse(localStorage.getItem('luka.bookshelf.arfind.v1') || 'null')")
        chk('서재 라이브 옛 실패 캐시 청소', res['books_cache'] in ({}, None), res['books_cache'])

        res['books_arSum'] = await pg2.evaluate("""() => { renderAr(); const s = document.getElementById('arSum'); return s ? s.textContent.replace(/\\s+/g,' ').trim() : ''; }""")
        chk('서재 라이브 AR 통계 3.9', '3.9' in (res['books_arSum'] or ''), res['books_arSum'])

        res['errs_books'] = [e for e in errs2 if 'favicon' not in e]
        chk('라이브 서재 콘솔·페이지 에러 0', len(res['errs_books']) == 0, res['errs_books'])
        await ctx2.close()
        await b.close()
    print('\nRESULT', 'ALL PASS' if ok_all else 'SOME FAIL')
    res['ok'] = ok_all
    json.dump(res, open(os.path.join(OUT, 'live_report.json'), 'w'), ensure_ascii=False, indent=1)

asyncio.run(main())
