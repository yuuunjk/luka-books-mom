import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
OUT = '/workspace/work/luka-books-note/_r17'
DL = '/workspace/downloads'
MOM = 'https://yuuunjk.github.io/luka-books-mom/'
BOOKS = 'https://yuuunjk.github.io/luka-books/'

ok_all = True
def chk(name, cond, extra=''):
    global ok_all
    print(('PASS ' if cond else 'FAIL ') + name + ((' ' + json.dumps(extra, ensure_ascii=False)) if extra != '' else ''))
    if not cond:
        ok_all = False


async def main():
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])

        # ================= 루카의 서재 매니저 (라이브) =================
        errs = []
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await pg.goto(MOM + '?r17live=1', wait_until='load')
        await pg.wait_for_timeout(1600)
        res['sw'] = await pg.evaluate("""async () => {
          const t = await (await fetch('sw.js', {cache:'no-store'})).text();
          const m = t.match(/const CACHE = '([^']+)'/);
          return m ? m[1] : '';
        }""")
        chk('라이브 SW r17', res['sw'] == 'books-note-v1.0.0-r17', res['sw'])
        res['ver'] = await pg.evaluate("() => document.getElementById('verTxt').textContent")
        chk('화면 판 v1.0.0', res['ver'] == 'v1.0.0', res['ver'])
        res['unit'] = await pg.evaluate("""() => ['1 v. (unpaged)','1v.','1책','[48] p.','1 v. : 48 p.','1책 (48쪽)','48쪽','xi, 734 p.','6 v','0p.'].map(parsePagesText)""")
        chk('라이브 parsePagesText', res['unit'] == [0, 0, 0, 48, 48, 48, 48, 734, 0, 0], res['unit'])

        # 실제 서초 API (라이브 네트워크)
        res['seocho'] = await pg.evaluate("""async () => {
          const out = {};
          for (const isbn of ['9781844288335', '9788953584037', '9791170283836']) {
            try { const b = await seochoByIsbn(isbn); out[isbn] = b ? { t: b.title, pg: b.total, cover: !!b.cover } : null; }
            catch (e) { out[isbn] = { err: String(e) }; }
          }
          return out;
        }""")
        chk('실서초 Harvey 48쪽', res['seocho'].get('9781844288335', {}) .get('pg') == 48, res['seocho'].get('9781844288335'))
        chk('실서초 구름빵 이빨빠진날 40쪽', res['seocho'].get('9788953584037', {}).get('pg') == 40, res['seocho'].get('9788953584037'))
        chk('실서초 구름빵 2 36쪽', res['seocho'].get('9791170283836', {}).get('pg') == 36, res['seocho'].get('9791170283836'))

        # 실사용 흐름: 빈 수첩으로 새로 열기 → 빌린 책 담기 → ISBN 조회 → 쪽수 채워짐 → 저장 → 카드에 48쪽
        await pg.evaluate("() => localStorage.clear()")
        await pg.goto(MOM + '?r17live=2', wait_until='load')
        await pg.wait_for_timeout(1200)
        # 예시 기록 모드를 벗어나도록 빌린 책 한 권을 심고 새로 연다
        await pg.evaluate("""() => {
          const now = Date.now();
          localStorage.setItem('luka.mgr.store.v1', JSON.stringify({v:2, records:[], wish:[], lent:[
            {id:'seed1', title:'Zyx 심어 둔 빌린 책', author:'', isbn:'', due:'2026-12-30', lib:'wj', createdAt:now, updatedAt:now}]}));
        }""")
        await pg.goto(MOM + '?r17live=3', wait_until='load')
        await pg.wait_for_timeout(1500)
        res['demo'] = await pg.evaluate("() => (typeof isDemo === 'function') ? isDemo() : null")
        await pg.evaluate("() => openItem({ status: 'lent' })")
        await pg.wait_for_timeout(500)
        await pg.fill('#qIsbn', '9781844288335')
        await pg.click('#btnFindIsbn')
        for _ in range(20):
            await pg.wait_for_timeout(700)
            v = await pg.evaluate("() => document.getElementById('fPages').value")
            if v == '48':
                break
        res['form'] = await pg.evaluate("""() => ({
          title: document.getElementById('fTitle').value,
          pages: document.getElementById('fPages').value,
          isbn: document.getElementById('fIsbn').value,
          state: (document.getElementById('findState') || {}).textContent || ''
        })""")
        chk('ISBN 조회로 폼에 48쪽', res['form']['pages'] == '48', res['form'])
        await pg.click('#btnSave')
        await pg.wait_for_timeout(900)
        res['saved'] = await pg.evaluate("() => store.lent.map(x => ({t:x.title, total:x.total, pages:x.pages, isbn:x.isbn}))")
        res['saved_harvey'] = [x for x in (res['saved'] or []) if 'Harvey' in x['t']]
        chk('저장된 빌린 책 48쪽', bool(res['saved_harvey']) and res['saved_harvey'][0]['total'] == 48, res['saved_harvey'])
        await pg.evaluate("() => { setTab('wish'); ui.wishSeg = 'lent'; saveUi(); renderAll(); }")
        await pg.wait_for_timeout(700)
        res['card'] = await pg.evaluate("""() => {
          const c = [...document.querySelectorAll('#wishList .wish')].find(x => /Harvey/.test(x.textContent));
          return c ? c.textContent.replace(/\\s+/g, ' ').trim() : '';
        }""")
        chk('라이브 카드에 48쪽', '48쪽' in res['card'], res['card'])
        await pg.screenshot(path=os.path.join(DL, 'books_note_r17_live_lent_pages_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r17_live_lent_pages_412.png'))
        res['errs_mom'] = [e for e in errs if 'favicon' not in e]
        chk('매니저 콘솔·페이지 에러 0', len(res['errs_mom']) == 0, res['errs_mom'])
        await ctx.close()

        # ================= 루카의 서재 (라이브) =================
        errs2 = []
        ctx2 = await b.new_context(viewport={'width': 1368, 'height': 855}, device_scale_factor=1)
        pg2 = await ctx2.new_page()
        pg2.on('pageerror', lambda e: errs2.append('pageerror: ' + str(e)))
        pg2.on('console', lambda m: errs2.append('console: ' + m.text) if m.type == 'error' else None)
        await pg2.goto(BOOKS + '?r29live=1', wait_until='load')
        await pg2.wait_for_timeout(2500)
        res['books_sw'] = await pg2.evaluate("""async () => {
          const t = await (await fetch('sw.js', {cache:'no-store'})).text();
          const m = t.match(/const VERSION = "([^"]+)"/);
          return m ? m[1] : '';
        }""")
        chk('서재 라이브 SW r29', res['books_sw'] == 'books-v3.3.0-r29', res['books_sw'])
        res['books_unit'] = await pg2.evaluate("""() => ['1 v. (unpaged)','1v.','1책','[48] p.','1 v. : 48 p.','1책 (48쪽)','48쪽','xi, 734 p.','6 v','0p.'].map(parsePagesText)""")
        chk('서재 라이브 parsePagesText', res['books_unit'] == [0, 0, 0, 48, 48, 48, 48, 734, 0, 0], res['books_unit'])
        res['books_seocho'] = await pg2.evaluate("""async () => {
          const out = {};
          for (const isbn of ['9781844288335', '9788953584037']) {
            try { const b = await seochoByIsbn(isbn); out[isbn] = b ? { pg: b.total, cover: !!b.cover } : null; }
            catch (e) { out[isbn] = { err: String(e) }; }
          }
          return out;
        }""")
        chk('서재 실서초 48쪽', res['books_seocho'].get('9781844288335', {}).get('pg') == 48, res['books_seocho'].get('9781844288335'))
        chk('서재 실서초 40쪽', res['books_seocho'].get('9788953584037', {}).get('pg') == 40, res['books_seocho'].get('9788953584037'))
        res['errs_books'] = [e for e in errs2 if 'favicon' not in e]
        chk('서재 콘솔·페이지 에러 0', len(res['errs_books']) == 0, res['errs_books'])
        await ctx2.close()
        await b.close()
    print('\nRESULT', 'ALL PASS' if ok_all else 'SOME FAIL')
    json.dump(res, open(os.path.join(OUT, 'live_report.json'), 'w'), ensure_ascii=False, indent=1)

asyncio.run(main())
