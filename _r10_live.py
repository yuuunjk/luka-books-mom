import asyncio, os, time
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright
EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
BASE = 'https://yuuunjk.github.io/luka-books-mom/'
DL = '/workspace/downloads'
GEOM = """() => {
  const bs = [...document.querySelectorAll('#lockPad button')];
  return bs.map(b => {
    const r = b.getBoundingClientRect();
    return {k: b.dataset.k, t: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height),
            x: Math.round(r.x), y: Math.round(r.y), clip: b.scrollWidth > b.clientWidth + 0.5};
  });
}"""
DOTS = "[...document.querySelectorAll('#lockDots i')].filter(e=>e.classList.contains('on')).length"


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        stamp = str(int(time.time()))

        # 배포 대기 — sw.js 가 r10 을 가리킬 때까지 (캐시 우회)
        for i in range(40):
            await pg.goto(BASE + '?probe=' + stamp + str(i), wait_until='load')
            sw = await pg.evaluate("fetch('./sw.js?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            html = await pg.evaluate("fetch('./index.html?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            print('try', i, '| sw r10:', 'books-note-v1.0.0-r10' in sw, '| deployed 전체삭제:', '전체삭제' in html)
            if 'books-note-v1.0.0-r10' in sw and '전체삭제' in html:
                break
            await pg.wait_for_timeout(7000)

        # 잠금 켠 상태를 심고 새로 연다
        await pg.evaluate("""() => {
          const k = 'luka.mgr.settings.v1';
          const s = JSON.parse(localStorage.getItem(k) || '{}');
          s.lock = { on: true, pin: '2580', pattern: '', mode: 'pin' };
          localStorage.setItem(k, JSON.stringify(s));
        }""")
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        bad = []
        pg.on('response', lambda r: bad.append(str(r.status) + ' ' + r.url) if r.status >= 400 else None)

        await pg.goto(BASE + '?r10live=' + stamp, wait_until='load')
        await pg.wait_for_timeout(2500)
        await pg.evaluate("navigator.serviceWorker.ready.then(()=>0)")
        await pg.wait_for_timeout(1000)
        print('caches:', await pg.evaluate("caches.keys()"))
        print('sw controller:', await pg.evaluate("!!navigator.serviceWorker.controller"))
        print('boot lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"))

        # 설정 탭 → 잠금 키패드
        await pg.click('.tab[data-tab="set"]')
        await pg.wait_for_timeout(700)
        print('lock modal:', await pg.evaluate("!document.getElementById('lockScreen').hidden"),
              '| pin mode:', await pg.evaluate("!document.getElementById('lockPinWrap').hidden"),
              '| sub:', await pg.evaluate("document.getElementById('lockSub').textContent"))
        print('labels:', await pg.evaluate("[...document.querySelectorAll('#lockPad button')].map(b=>b.textContent.trim())"))
        g = await pg.evaluate(GEOM)
        for r in g:
            print('  cell', r)
        rows = {}
        for r in g:
            rows.setdefault(r['y'], []).append(r)
        print('all same width:', len(set(r['w'] for r in g)) == 1,
              '| all same height:', len(set(r['h'] for r in g)) == 1,
              '| no clipping:', not any(r['clip'] for r in g))
        for y, cells in sorted(rows.items()):
            print('  row y=%s w=%s h=%s' % (y, [c['w'] for c in cells], sorted(set(c['h'] for c in cells))))
        labels_ok = await pg.evaluate("[...document.querySelectorAll('#lockPad button')].map(b=>b.textContent.trim()).join('|')") == '1|2|3|4|5|6|7|8|9|전체삭제|0|⌫'
        print('label order ok:', labels_ok)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r10_keypad_412.png'))
        print('shot ->', os.path.join(DL, 'books_note_r10_keypad_412.png'))

        # 1자리 지우기 — 2, 2 넣고 ⌫
        await pg.click('#lockPad button[data-k="2"]'); await pg.click('#lockPad button[data-k="2"]')
        await pg.wait_for_timeout(250)
        print('typed 22: dots', await pg.evaluate(DOTS), 'pin', await pg.evaluate("lockCtx.pin"))
        await pg.click('#lockPad button.kp-del'); await pg.wait_for_timeout(300)
        print('after ⌫: dots', await pg.evaluate(DOTS), 'pin', await pg.evaluate("lockCtx.pin"),
              '| still locked:', await pg.evaluate("!document.getElementById('lockScreen').hidden"))
        await pg.screenshot(path=os.path.join(DL, 'books_note_r10_after_del_412.png'))

        # 전체삭제 — 5 붙여 세 자리 만든 뒤
        await pg.click('#lockPad button[data-k="5"]'); await pg.wait_for_timeout(200)
        print('typed 5: pin', await pg.evaluate("lockCtx.pin"))
        await pg.click('#lockPad button.kp-clear'); await pg.wait_for_timeout(300)
        print('after 전체삭제: dots', await pg.evaluate(DOTS), 'pin', repr(await pg.evaluate("lockCtx.pin")),
              '| locked:', await pg.evaluate("!document.getElementById('lockScreen').hidden"))
        await pg.screenshot(path=os.path.join(DL, 'books_note_r10_after_clear_412.png'))

        # 2580 → 설정 진입
        for d in '2580':
            await pg.click('#lockPad button[data-k="%s"]' % d)
        await pg.wait_for_timeout(900)
        print('unlock 2580 -> lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              '| paneSet:', await pg.evaluate("!document.getElementById('paneSet').hidden"))

        print('overflow:', await pg.evaluate("document.documentElement.scrollWidth"),
              'vs', await pg.evaluate("document.documentElement.clientWidth"))
        print('errors:', errs)
        print('bad responses:', bad[:6])

        # 캡처 브라우저의 잠금 상태 정리
        await pg.evaluate("""() => {
          const k = 'luka.mgr.settings.v1';
          const s = JSON.parse(localStorage.getItem(k) || '{}');
          s.lock = { on: false, pin: '', pattern: '', mode: 'both' };
          localStorage.setItem(k, JSON.stringify(s));
        }""")
        await b.close()

asyncio.run(main())
