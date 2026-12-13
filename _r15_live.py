import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
LIVE = 'https://yuuunjk.github.io/luka-books-mom/'
OUT = '/workspace/work/luka-books-note/_r15'
DL = '/workspace/downloads'
os.makedirs(OUT, exist_ok=True)
os.makedirs(DL, exist_ok=True)

ok_all = True
def chk(name, cond, extra=''):
    global ok_all
    print(('PASS ' if cond else 'FAIL ') + name + ((' ' + str(extra)) if extra != '' else ''))
    if not cond:
        ok_all = False


SEED = """() => {
  localStorage.clear();
  const now = Date.now();
  const wish = [
    {id:'w1', title:'잠원 대출가능 책', author:'가', isbn:'9791111111111', createdAt:now-10, updatedAt:now-10},
    {id:'w2', title:'둘 다 대출중인 책', author:'나', isbn:'9792222222222', createdAt:now-9, updatedAt:now-9},
    {id:'w3', title:'반포 대출가능 책', author:'다', isbn:'9793333333333', createdAt:now-8, updatedAt:now-8},
    {id:'w4', title:'아직 확인 안 한 책', author:'라', isbn:'', createdAt:now-7, updatedAt:now-7}
  ];
  const lent = [
    {id:'l1', title:'빌린 잠원 책', author:'마', isbn:'9794444444444', lib:'wj', due:'2026-12-20', createdAt:now-6, updatedAt:now-6},
    {id:'l2', title:'빌린 반포 책', author:'바', isbn:'9795555555555', lib:'bp', due:'2026-12-22', createdAt:now-5, updatedAt:now-5},
    {id:'l3', title:'빌린 상호대차 책', author:'사', isbn:'9796666666666', lib:'il', due:'2026-12-28', createdAt:now-4, updatedAt:now-4},
    {id:'l4', title:'빌린 곳 모르는 책', author:'아', isbn:'', lib:'', due:'', createdAt:now-3, updatedAt:now-3}
  ];
  localStorage.setItem('luka.mgr.store.v1', JSON.stringify({ v: 2, records: [], wish: wish, lent: lent }));
  const lib = {};
  lib['i:9791111111111'] = { t: now, d: { wj: { loan: '대출가능' }, bp: { loan: '대출중' }, others: [] } };
  lib['i:9792222222222'] = { t: now, d: { wj: { loan: '대출중' }, bp: { loan: '대출중' }, others: [] } };
  lib['i:9793333333333'] = { t: now, d: { wj: { loan: '대출중' }, bp: { loan: '대출가능' }, others: [] } };
  localStorage.setItem('luka.mgr.lib.v1', JSON.stringify(lib));
  localStorage.removeItem('luka.mgr.ui.v1');
}"""

CARDS = """() => ({
  n: [...document.querySelectorAll('#wishList .wish')].length,
  kinds: [...document.querySelectorAll('#wishList .wish')].map(c => c.dataset.kind || ''),
  titles: [...document.querySelectorAll('#wishList .wish .wtitle')].map(t => t.textContent),
  empty: (document.querySelector('#wishList .empty') || {}).textContent || '',
  chipsHidden: document.getElementById('wishChips').hidden
})"""


async def cards(pg):
    return await pg.evaluate(CARDS)


async def main():
    res = {}
    errs = []
    errs_sw = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])

        # ===== 1) 서비스 워커를 끄고 배포된 코드 그대로 검증 =====
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, service_workers='block')
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        pg.on('response', lambda r: res.setdefault('bad', []).append((r.status, r.url)) if r.status >= 400 else None)
        pg.on('requestfailed', lambda r: res.setdefault('bad', []).append(('failed', r.url + ' ' + str(r.failure))))

        await pg.goto(LIVE + '?r15live=1', wait_until='load')
        await pg.wait_for_timeout(1500)
        res['ver_live'] = await pg.evaluate("() => { setTab('set'); return document.getElementById('verTxt').textContent; }")
        res['ver_html'] = await pg.evaluate("() => document.getElementById('verTxt').outerHTML")
        await pg.evaluate(SEED)
        await pg.goto(LIVE + '?r15live=2', wait_until='load')
        await pg.wait_for_timeout(1500)

        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(600)
        res['base'] = await cards(pg)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(400)
        res['base_lent'] = await cards(pg)

        for f in ['avail', 'wj', 'bp']:
            await pg.click('#wishSeg button[data-k="wish"]')
            await pg.wait_for_timeout(250)
            await pg.click('#wishChips .wchip[data-f="%s"]' % f)
            await pg.wait_for_timeout(400)
            res['wish_' + f] = await cards(pg)
            await pg.click('#wishSeg button[data-k="lent"]')
            await pg.wait_for_timeout(450)
            res['lent_' + f] = await cards(pg)
            await pg.click('#tabbar .tab[data-tab="stats"]')
            await pg.wait_for_timeout(250)
            await pg.click('#tabbar .tab[data-tab="wish"]')
            await pg.wait_for_timeout(450)
            res['lent_re_' + f] = await cards(pg)

        # 새로고침 뒤 (ui에 lent+bp 필터가 저장된 상태)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(300)
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(1500)
        res['after_reload'] = await cards(pg)

        for w, h, name in [(412, 915, '412'), (390, 844, '390'), (800, 1280, '800'), (1368, 855, '1368')]:
            await pg.set_viewport_size({'width': w, 'height': h})
            await pg.wait_for_timeout(450)
            res['ov_' + name] = await pg.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
            res['ovl_' + name] = await cards(pg)
        await pg.set_viewport_size({'width': 412, 'height': 915})
        await pg.wait_for_timeout(400)

        # 스크린샷: 대출가능 필터를 켠 채 빌린 책 탭
        await pg.click('#wishSeg button[data-k="wish"]')
        await pg.wait_for_timeout(300)
        await pg.click('#wishChips .wchip[data-f="avail"]')
        await pg.wait_for_timeout(350)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r15_lent_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r15_live_lent_412.png'))
        res['errs'] = list(errs)
        await ctx.close()

        # ===== 2) 실제 폰처럼 서비스 워커를 켠 상태 =====
        ctx2 = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg2 = await ctx2.new_page()
        pg2.on('pageerror', lambda e: errs_sw.append('pageerror: ' + str(e)))
        pg2.on('console', lambda m: errs_sw.append('console: ' + m.text) if m.type == 'error' else None)
        await pg2.goto(LIVE + '?r15sw=1', wait_until='load')
        await pg2.wait_for_timeout(1200)
        await pg2.evaluate(SEED)
        await pg2.goto(LIVE + '?r15sw=2', wait_until='load')
        await pg2.wait_for_timeout(2500)
        res['sw_controlled'] = await pg2.evaluate("() => !!navigator.serviceWorker.controller")
        res['sw_caches'] = await pg2.evaluate("() => caches.keys()")
        # 캐시에 든 app.js가 r15인지
        res['sw_appjs_has_fix'] = await pg2.evaluate("""async () => {
          const c = await caches.open('books-note-v1.0.0-r15');
          const r = await c.match('./app.js') || await c.match(location.origin + '/luka-books-mom/app.js');
          if (!r) return 'no-cache-entry';
          const t = await r.text();
          return t.includes('r15 — 칩 필터는') ? 'r15-fix' : 'old-code';
        }""")
        await pg2.click('#tabbar .tab[data-tab="wish"]')
        await pg2.wait_for_timeout(600)
        await pg2.click('#wishChips .wchip[data-f="avail"]')
        await pg2.wait_for_timeout(400)
        res['sw_wish_avail'] = await cards(pg2)
        await pg2.click('#wishSeg button[data-k="lent"]')
        await pg2.wait_for_timeout(500)
        res['sw_lent'] = await cards(pg2)
        res['errs_sw'] = list(errs_sw)
        await ctx2.close()
        await b.close()

    print('==== 결과 ====')
    print(json.dumps(res, ensure_ascii=False, indent=1))

    chk('라이브 설정 판 = v1.0.0', res['ver_live'] == 'v1.0.0', res['ver_live'])
    chk('판에 r15 문자열 없음', 'r15' not in res['ver_html'], res['ver_html'])
    chk('라이브 찜 전체 4권', res['base']['n'] == 4 and res['base']['empty'] == '', res['base'])
    chk('라이브 빌린 책 4권', res['base_lent']['n'] == 4, res['base_lent'])
    for f in ['avail', 'wj', 'bp']:
        chk('라이브 찜 필터 %s 동작' % f, res['wish_' + f]['n'] < 4, res['wish_' + f]['n'])
        chk('라이브 빌린 책 탭 — 필터 %s 걸린 채 4권' % f,
            res['lent_' + f]['n'] == 4 and not res['lent_' + f]['empty'] and all(k == 'lent' for k in res['lent_' + f]['kinds']),
            res['lent_' + f])
        chk('라이브 빌린 책 탭 — 탭 재진입 후에도 4권 (%s)' % f, res['lent_re_' + f]['n'] == 4, res['lent_re_' + f]['n'])
    chk('라이브 새로고침 뒤에도 4권', res['after_reload']['n'] == 4, res['after_reload'])
    for k in ['412', '390', '800', '1368']:
        chk('라이브 가로 넘침 0 (%s)' % k, res['ov_' + k][0] <= res['ov_' + k][1], res['ov_' + k])
        chk('라이브 빌린 책 4권 (%s)' % k, res['ovl_' + k]['n'] == 4, res['ovl_' + k]['n'])
    chk('라이브 콘솔 에러 0', not res['errs'], res['errs'])
    chk('SW 제어 하에 있음', res['sw_controlled'] is True, res['sw_controlled'])
    chk('SW 캐시 r15 (r14 없음)', res['sw_caches'] == ['books-note-v1.0.0-r15'], res['sw_caches'])
    chk('SW 캐시 app.js = r15 코드', res['sw_appjs_has_fix'] == 'r15-fix', res['sw_appjs_has_fix'])
    chk('SW 상태 — 찜 필터 동작', res['sw_wish_avail']['n'] < 4, res['sw_wish_avail']['n'])
    chk('SW 상태 — 빌린 책 4권', res['sw_lent']['n'] == 4, res['sw_lent'])
    chk('SW 콘솔 에러 0', not res['errs_sw'], res['errs_sw'])
    print('ALL OK' if ok_all else 'SOME FAILED')


asyncio.run(main())
