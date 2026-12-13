import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/luka-books-note'
PORT = 8796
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


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Q, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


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
  chipsHidden: document.getElementById('wishChips').hidden,
  chipAllN: document.getElementById('chipAllN').textContent,
  seg: [...document.querySelectorAll('#wishSeg button')].filter(b => b.classList.contains('on')).map(b => b.dataset.k)
})"""


async def cards(pg):
    return await pg.evaluate(CARDS)


async def main():
    httpd = serve()
    errs = []
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)

        await pg.goto('http://127.0.0.1:%d/index.html?r15local=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(900)
        await pg.evaluate(SEED)
        await pg.goto('http://127.0.0.1:%d/index.html?r15local=2' % PORT, wait_until='load')
        await pg.wait_for_timeout(1100)

        # ---------- 기준: 찜 전체 · 빌린 전체 ----------
        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(500)
        res['base'] = await cards(pg)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(400)
        res['base_lent'] = await cards(pg)
        await pg.click('#wishSeg button[data-k="wish"]')
        await pg.wait_for_timeout(300)

        # ---------- 재현: 찜 필터를 켠 채 빌린 책 탭으로 ----------
        for f in ['avail', 'wj', 'bp']:
            await pg.click('#wishSeg button[data-k="wish"]')
            await pg.wait_for_timeout(250)
            await pg.click('#wishChips .wchip[data-f="%s"]' % f)
            await pg.wait_for_timeout(350)
            res['wish_' + f] = await cards(pg)
            await pg.click('#wishSeg button[data-k="lent"]')
            await pg.wait_for_timeout(400)
            res['lent_' + f] = await cards(pg)
            # 실제 사용자처럼 탭을 나갔다 다시 들어와도 그대로인지
            await pg.click('#tabbar .tab[data-tab="rec"]')
            await pg.wait_for_timeout(250)
            await pg.click('#tabbar .tab[data-tab="wish"]')
            await pg.wait_for_timeout(400)
            res['lent_re_' + f] = await cards(pg)

        # ---------- 새로고침 뒤에도 빌린 책 전부 ----------
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(300)
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(1100)
        res['after_reload'] = await cards(pg)

        # ---------- 좁은 화면 ----------
        for w, h, name in [(412, 915, '412'), (390, 844, '390'), (800, 1280, '800'), (1368, 855, '1368')]:
            await pg.set_viewport_size({'width': w, 'height': h})
            await pg.wait_for_timeout(450)
            res['ov_' + name] = await pg.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
            res['ovl_' + name] = await cards(pg)
        await pg.set_viewport_size({'width': 412, 'height': 915})
        await pg.wait_for_timeout(400)

        # ---------- 설정: 판 표기 ----------
        await pg.click('#tabbar .tab[data-tab="set"]')
        await pg.wait_for_timeout(600)
        res['ver'] = await pg.evaluate("() => document.getElementById('verTxt').textContent")
        res['ver_html'] = await pg.evaluate("() => document.getElementById('verTxt').outerHTML")

        # ---------- 스크린샷: 대출가능 필터를 켠 채 빌린 책 탭 ----------
        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(300)
        await pg.click('#wishSeg button[data-k="wish"]')
        await pg.wait_for_timeout(250)
        await pg.click('#wishChips .wchip[data-f="avail"]')
        await pg.wait_for_timeout(300)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r15_lent_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r15_lent_412.png'))

        res['errs'] = list(errs)
        await b.close()
    httpd.shutdown()

    print('==== 결과 ====')
    print(json.dumps(res, ensure_ascii=False, indent=1))

    chk('기준 찜 전체 4권', res['base']['n'] == 4 and res['base']['empty'] == '', res['base'])
    chk('기준 빌린 책 4권', res['base_lent']['n'] == 4 and not res['base_lent']['empty'], res['base_lent'])
    chk('기준 빌린 책은 칩 숨김', res['base_lent']['chipsHidden'] is True)
    chk('기준 카드 종류 lent', all(k == 'lent' for k in res['base_lent']['kinds']), res['base_lent']['kinds'])
    for f in ['avail', 'wj', 'bp']:
        chk('찜 필터 %s 가 찜 탭에서 그대로 동작' % f, res['wish_' + f]['n'] < 4, res['wish_' + f])
        chk('빌린 책 탭 — 필터 %s 상태에서 4권 전부' % f, res['lent_' + f]['n'] == 4 and not res['lent_' + f]['empty'], res['lent_' + f])
        chk('빌린 책 탭 — 탭 재진입 뒤에도 4권' % (), res['lent_re_' + f]['n'] == 4, res['lent_re_' + f])
        chk('빌린 책 탭 — 카드가 모두 lent' + ' (%s)' % f, all(k == 'lent' for k in res['lent_' + f]['kinds']), res['lent_' + f]['kinds'])
    chk('새로고침 뒤에도 빌린 책 4권', res['after_reload']['n'] == 4, res['after_reload'])
    chk('작은 화면에서도 빌린 책 4권', res['ovl_390']['n'] == 4, res['ovl_390']['n'])
    for k in ['412', '390', '800', '1368']:
        chk('가로 넘침 0 (%s)' % k, res['ov_' + k][0] <= res['ov_' + k][1], res['ov_' + k])
    chk('설정 판 = v1.0.0 (r15 표기 없음)', res['ver'] == 'v1.0.0', res['ver'])
    chk('설정 판에 r15 문자열 없음', 'r15' not in (res['ver_html'] or ''), res['ver_html'])
    chk('콘솔 에러 0', not res['errs'], res['errs'])
    print('ALL OK' if ok_all else 'SOME FAILED')


asyncio.run(main())
