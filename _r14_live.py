import asyncio, json, os, time
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
BASE = 'https://yuuunjk.github.io/luka-books-mom/'
DL = '/workspace/downloads'
OUT = '/workspace/work/luka-books-note/_r14'
os.makedirs(OUT, exist_ok=True)

ok_all = True
def chk(name, cond, extra=''):
    global ok_all
    print(('PASS ' if cond else 'FAIL ') + name + ((' ' + str(extra)) if extra != '' else ''))
    if not cond:
        ok_all = False


async def main():
    errs = []
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        stamp = str(int(time.time()))

        # ---------- 배포 대기 ----------
        for i in range(40):
            await pg.goto(BASE + '?probe=' + stamp + '-' + str(i), wait_until='load')
            sw = await pg.evaluate("fetch('./sw.js?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            html = await pg.evaluate("fetch('./index.html?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            js = await pg.evaluate("fetch('./app.js?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            good = ('books-note-v1.0.0-r14' in sw) and ('fLibWrap' in html) and ('function libLabel' in js)
            print('try', i, '| sw r14:', 'books-note-v1.0.0-r14' in sw, '| html chips:', 'fLibWrap' in html, '| js libLabel:', 'function libLabel' in js)
            if good:
                break
            await pg.wait_for_timeout(7000)

        # ---------- 새 상태로 시작 ----------
        await pg.goto(BASE + '?r14live=' + stamp, wait_until='load')
        await pg.wait_for_timeout(2000)
        await pg.evaluate("navigator.serviceWorker.ready.then(()=>0)")
        await pg.wait_for_timeout(800)
        res['sw'] = await pg.evaluate("caches.keys()")
        await pg.evaluate("""() => {
          localStorage.clear();
          window.__syncCount = 0; window.queueSync = () => { window.__syncCount++; };
        }""")
        await pg.goto(BASE + '?r14live2=' + stamp, wait_until='load')
        await pg.wait_for_timeout(1800)
        await pg.evaluate("() => { window.__syncCount = 0; window.queueSync = () => { window.__syncCount++; }; }")
        res['ver'] = await pg.evaluate("() => document.getElementById('verTxt').textContent")

        # ---------- A. 빌린 책 담기 — 칩 ----------
        await pg.evaluate("() => openItem({ status: 'lent' })")
        await pg.wait_for_timeout(400)
        res['A_visible'] = await pg.evaluate("() => !document.getElementById('fLibWrap').hidden")
        res['A_chips'] = await pg.evaluate("() => [...document.querySelectorAll('#fLib .chip')].map(b => b.textContent.trim() + (b.classList.contains('on') ? '*' : ''))")
        await pg.fill('#fTitle', '도서관 배지 확인')
        await pg.click('#fLib .chip[data-lib="wj"]')
        await pg.wait_for_timeout(200)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r14_lib_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'live_form_412.png'))
        await pg.click('#btnSave')
        await pg.wait_for_timeout(700)
        res['A_lent'] = await pg.evaluate("() => store.lent.map(x => ({t:x.title, lib:x.lib}))")
        res['A_syncs'] = await pg.evaluate("() => window.__syncCount")

        # ---------- B. 목록 배지 ----------
        await pg.evaluate("() => { ui.wishSeg = 'lent'; setTab('wish'); }")
        await pg.wait_for_timeout(700)
        res['B_cards'] = await pg.evaluate("() => [...document.querySelectorAll('#wishList .wish')].map(c => ({t:(c.querySelector('.wtitle')||{}).textContent||'', tag:(c.querySelector('.libtag')||{}).textContent||''}))")
        await pg.screenshot(path=os.path.join(DL, 'books_note_r14_list_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'live_list_412.png'))

        # ---------- C. 고치기 재열기 ----------
        res['C'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.title === '도서관 배지 확인');
          openItem({ item: { kind: 'lent', item: it }, status: 'lent' });
          return [...document.querySelectorAll('#fLib .chip')].map(b => b.textContent.trim() + (b.classList.contains('on') ? '*' : ''));
        }""")
        await pg.wait_for_timeout(300)

        # ---------- D. 기타 선택 · 해제 ----------
        await pg.click('#fLib .chip[data-lib="etc"]')
        await pg.wait_for_timeout(150)
        await pg.click('#btnSave')
        await pg.wait_for_timeout(600)
        res['D_lent'] = await pg.evaluate("() => store.lent.map(x => ({t:x.title, lib:x.lib}))")

        # ---------- E. 새로고침 유지 ----------
        await pg.goto(BASE + '?r14live3=' + stamp, wait_until='load')
        await pg.wait_for_timeout(1800)
        await pg.evaluate("() => { ui.wishSeg = 'lent'; setTab('wish'); }")
        await pg.wait_for_timeout(700)
        res['E'] = await pg.evaluate("() => ({lent: store.lent.map(x => ({t:x.title, lib:x.lib})), cards: [...document.querySelectorAll('#wishList .wish')].map(c => (c.querySelector('.libtag')||{}).textContent || '')})")

        # ---------- F. 이상한 lib 원시값 — 크래시 안 나는지 ----------
        res['F'] = await pg.evaluate("""() => {
          const raw = [
            {id:'z1', title:'알수없는 도서관 책', author:'저자', lib:'알수없음', due:'2026-12-28', createdAt:2, updatedAt:2},
            {id:'z2', title:'빈 값 책', author:null, lib:null, due:null, createdAt:3, updatedAt:3},
            {id:'z3', title:'기타 문자열 책', author:'저자', lib:'기타', due:'2026-13-40', createdAt:4, updatedAt:4}
          ];
          store.lent = store.lent.concat(raw);
          let err = '';
          try { renderWish(); } catch (e) { err = String(e); }
          const cards = [...document.querySelectorAll('#wishList .wish')];
          return {err: err, n: cards.length,
                  tags: cards.map(c => (c.querySelector('.libtag')||{}).textContent || ''),
                  subs: cards.map(c => (c.querySelector('.wsub')||{}).textContent || '')};
        }""")

        # ---------- G. 넘침 ----------
        res['ov'] = await pg.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        res['errs'] = list(errs)
        await b.close()

    print('==== 결과 ====')
    print(json.dumps(res, ensure_ascii=False, indent=1))
    chk('r14 캐시', any('r14' in c for c in (res['sw'] or [])), res['sw'])
    chk('화면 버전 v1.0.0', res['ver'] == 'v1.0.0', res['ver'])
    chk('칩 보임', res['A_visible'] is True)
    chk('칩 4개 미선택', res['A_chips'] == ['잠원', '반포', '상호대차', '기타'], res['A_chips'])
    chk('저장 lib=wj', res['A_lent'] and res['A_lent'][0]['lib'] == 'wj', res['A_lent'])
    chk('queueSync 호출', res['A_syncs'] >= 1, res['A_syncs'])
    chk('카드 배지 잠원', any('잠원' in c['tag'] for c in res['B_cards']), res['B_cards'])
    chk('고치기 재열기 잠원 선택', res['C'] == ['잠원*', '반포', '상호대차', '기타'], res['C'])
    chk('기타 저장 lib=etc', res['D_lent'][0]['lib'] == 'etc', res['D_lent'])
    chk('새로고침 유지', res['E']['lent'] and res['E']['lent'][0]['lib'] == 'etc', res['E']['lent'])
    chk('새로고침 뒤 배지 기타', any('기타' in t for t in res['E']['cards']), res['E']['cards'])
    chk('원시값 크래시 없음', res['F']['err'] == '', res['F']['err'])
    chk('카드 모두 렌더', res['F']['n'] == 4, res['F']['n'])
    chk('모르는 값 배지', any('알수없음' in t for t in res['F']['tags']), res['F']['tags'])
    chk('가로 넘침 0', res['ov'][0] <= res['ov'][1], res['ov'])
    chk('콘솔 에러 0', not res['errs'], res['errs'])
    print('ALL OK' if ok_all else 'SOME FAILED')


asyncio.run(main())
