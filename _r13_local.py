import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/luka-books-note'
PORT = 8792
OUT = '/workspace/work/luka-books-note/_r13'
os.makedirs(OUT, exist_ok=True)


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Q, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


STATE = """() => ({
  wish: store.wish.map(w => ({id:w.id, t:w.title, i:w.isbn, d:!!w.deleted})),
  viewWish: viewWish().map(w => ({id:w.id, t:w.title})),
  lent: store.lent.map(b => ({id:b.id, t:b.title, i:b.isbn})),
  grave: (JSON.parse(localStorage.getItem('luka.mgr.grave.v1')||'{}').wish||[]).map(x=>({id:x.id,t:x.title,d:!!x.deleted})),
  syncs: window.__syncCount||0,
  toast: (document.getElementById('toast')||{}).textContent||''
})"""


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
        await pg.goto('http://127.0.0.1:%d/index.html?r13local=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(1200)
        await pg.evaluate("() => { window.__syncCount = 0; window.queueSync = () => { window.__syncCount++; }; }")
        print('ready:', await pg.evaluate("() => typeof saveItem + '/' + typeof clearWishForLent + '/' + typeof lendFromWish"))

        async def add(title, isbn, status):
            await pg.evaluate("s => openItem({ status: s })", status)
            await pg.wait_for_timeout(250)
            await pg.fill('#fTitle', title)
            if isbn:
                await pg.fill('#fIsbn', isbn)
            await pg.click('#btnSave')
            await pg.wait_for_timeout(450)

        # ---------- A. 제목 일치 · 직접 입력 ----------
        await add('드래곤 마스터 5', '', 'wish')
        print('A-찜:', (await pg.evaluate(STATE))['wish'])
        await add('드래곤마스터 5', '', 'lent')
        res['A'] = await pg.evaluate(STATE)
        print('A:', json.dumps(res['A'], ensure_ascii=False))

        # ---------- B. ISBN 일치 ----------
        await add('해리 포터와 마법사의 돌', '9788983920721', 'wish')
        await add('제인 구달', '', 'wish')
        print('B-찜:', (await pg.evaluate(STATE))['wish'])
        await add('해리포터와 마법사의 돌', '9788983920721', 'lent')
        res['B'] = await pg.evaluate(STATE)
        print('B:', json.dumps(res['B'], ensure_ascii=False))

        # ---------- C. 찜 → 빌린 책 (lendFromWish) ----------
        await add('마법천자문 1', '', 'wish')
        wid = await pg.evaluate("() => (store.wish.find(w => w.title === '마법천자문 1')||{}).id")
        await pg.evaluate("id => lendFromWish(id)", wid)
        await pg.wait_for_timeout(600)
        res['C'] = await pg.evaluate(STATE)
        print('C:', json.dumps(res['C'], ensure_ascii=False))

        # ---------- D. 찜에 없는 책 ----------
        await add('완전히 다른 책', '', 'lent')
        res['D'] = await pg.evaluate(STATE)
        print('D:', json.dumps(res['D'], ensure_ascii=False))

        await pg.screenshot(path=OUT + '/r13_local_lent.png')
        print('errors:', errs)
        await b.close()
    httpd.shutdown()

    ok = True
    def chk(name, cond, extra=''):
        nonlocal ok
        print(('PASS ' if cond else 'FAIL ') + name + (' ' + extra if extra else ''))
        if not cond: ok = False

    A = res['A']
    chk('A 빌린 책 담김', any(b['t'] == '드래곤마스터 5' for b in A['lent']))
    chk('A 찜에서 사라짐', all(w['t'] != '드래곤 마스터 5' for w in A['viewWish']))
    chk('A 삭제 표식', any(g['t'] == '드래곤 마스터 5' and g['d'] for g in A['grave']), str(A['grave']))
    chk('A 시트 동기화', A['syncs'] >= 1, str(A['syncs']))

    B = res['B']
    chk('B ISBN 찜 사라짐', all(w['t'] != '해리 포터와 마법사의 돌' for w in B['viewWish']))
    chk('B 다른 찜 남음', any(w['t'] == '제인 구달' for w in B['viewWish']))
    chk('B 삭제 표식 2건', len([g for g in B['grave'] if g['d']]) == 2, str(B['grave']))

    C = res['C']
    chk('C 이동: 빌린 책', any(b['t'] == '마법천자문 1' for b in C['lent']))
    chk('C 이동: 찜에서 빠짐', all(w['t'] != '마법천자문 1' for w in C['viewWish']))
    chk('C 제인 구달 남음', any(w['t'] == '제인 구달' for w in C['viewWish']))

    D = res['D']
    chk('D 찜 그대로 1권', len(D['viewWish']) == 1 and D['viewWish'][0]['t'] == '제인 구달', str(D['viewWish']))
    chk('D 빌린 책 4권', len(D['lent']) == 4)
    chk('콘솔 에러 0', not [e for e in errs if 'Failed to load resource' not in e and 'net::ERR' not in e], str(errs))
    print('ALL OK' if ok else 'SOME FAILED')


asyncio.run(main())
