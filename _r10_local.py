import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright
EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
BASE = 'http://127.0.0.1:8765/index.html'
OUT = '/workspace/work/luka-books-note/_r10'

LOCK_PIN = {'on': True, 'pin': '2580', 'pattern': '', 'mode': 'pin'}
GEOM = """() => {
  const bs = [...document.querySelectorAll('#lockPad button')];
  return bs.map(b => {
    const r = b.getBoundingClientRect();
    return {k: b.dataset.k, t: b.textContent.trim(), w: Math.round(r.width*10)/10, h: Math.round(r.height*10)/10,
            x: Math.round(r.x*10)/10, y: Math.round(r.y*10)/10,
            clip: b.scrollWidth > b.clientWidth + 0.5, lines: Math.round(r.height)};
  });
}"""


async def main():
    os.makedirs(OUT, exist_ok=True)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)

        await pg.goto(BASE + '?r10local=1', wait_until='load')
        await pg.wait_for_timeout(600)
        await pg.evaluate("s => localStorage.setItem('luka.mgr.settings.v1', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('luka.mgr.settings.v1')||'{}'), {lock: s})))", LOCK_PIN)
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(1000)

        await pg.click('.tab[data-tab="set"]'); await pg.wait_for_timeout(500)
        print('lock shown:', await pg.evaluate("!document.getElementById('lockScreen').hidden"),
              '| pin mode:', await pg.evaluate("!document.getElementById('lockPinWrap').hidden"))

        # 1) 라벨
        print('labels:', await pg.evaluate("[...document.querySelectorAll('#lockPad button')].map(b=>b.textContent.trim())"))
        g = await pg.evaluate(GEOM)
        for r in g:
            print('  cell', r)
        rows = {}
        for r in g:
            rows.setdefault(r['y'], []).append(r)
        print('row count', len(rows))
        for y, cells in sorted(rows.items()):
            print('  row y=%s widths=%s heights=%s' % (y, [c['w'] for c in cells], sorted(set(c['h'] for c in cells))))
        print('all same width:', len(set(r['w'] for r in g)) == 1,
              '| no clipping:', not any(r['clip'] for r in g),
              '| bottom row heights equal:', len(set(c['h'] for c in sorted(rows.values(), key=lambda v: v[0]['y'])[-1])) == 1)
        await pg.screenshot(path=os.path.join(OUT, 'r10_keypad_412.png'))

        # 2) 1자리 지우기 — 2를 두 번 넣고 ⌫ 한 번
        await pg.click('#lockPad button[data-k="2"]'); await pg.click('#lockPad button[data-k="2"]')
        await pg.wait_for_timeout(200)
        print('typed 22 dots:', await pg.evaluate("[...document.querySelectorAll('#lockDots i')].filter(e=>e.classList.contains('on')).length"),
              '| pin:', await pg.evaluate("lockCtx.pin"))
        await pg.click('#lockPad button.kp-del'); await pg.wait_for_timeout(250)
        print('after ⌫ dots:', await pg.evaluate("[...document.querySelectorAll('#lockDots i')].filter(e=>e.classList.contains('on')).length"),
              '| pin:', await pg.evaluate("lockCtx.pin"),
              '| err:', await pg.evaluate("document.getElementById('lockErr').textContent"),
              '| still locked:', await pg.evaluate("!document.getElementById('lockScreen').hidden"))
        await pg.screenshot(path=os.path.join(OUT, 'r10_after_del_412.png'))

        # 3) 전체삭제 — 세 자리 채운 뒤
        await pg.click('#lockPad button[data-k="2"]'); await pg.click('#lockPad button[data-k="5"]')
        await pg.wait_for_timeout(250)
        print('typed more pin:', await pg.evaluate("lockCtx.pin"))
        await pg.click('#lockPad button.kp-clear'); await pg.wait_for_timeout(250)
        print('after 전체삭제 dots:', await pg.evaluate("[...document.querySelectorAll('#lockDots i')].filter(e=>e.classList.contains('on')).length"),
              '| pin:', repr(await pg.evaluate("lockCtx.pin")),
              '| locked:', await pg.evaluate("!document.getElementById('lockScreen').hidden"))
        await pg.screenshot(path=os.path.join(OUT, 'r10_after_clear_412.png'))

        # 4) 기존 동작 — 2580 넣으면 풀린다
        for d in '2580':
            await pg.click('#lockPad button[data-k="%s"]' % d)
        await pg.wait_for_timeout(800)
        print('unlock 2580 -> lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"))

        # 5) 다른 폭에서도 줄바꿈 없음
        for w, h in [(390, 844), (800, 1280), (1368, 855)]:
            await pg.set_viewport_size({'width': w, 'height': h})
            await pg.wait_for_timeout(300)
            await pg.evaluate("showLock('unlock')")
            await pg.wait_for_timeout(300)
            gg = await pg.evaluate(GEOM)
            bot = [c for c in gg if c['k'] in ('clear', '0', 'del')]
            print('%dx%d' % (w, h), 'bottom:', bot, '| clip:', any(c['clip'] for c in gg))
            await pg.screenshot(path=os.path.join(OUT, 'r10_keypad_%d.png' % w))
            await pg.evaluate("hideLock()")
        print('overflow:', await pg.evaluate("document.documentElement.scrollWidth"),
              'vs', await pg.evaluate("document.documentElement.clientWidth"))
        print('errors:', errs)
        await b.close()

asyncio.run(main())
