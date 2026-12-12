import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright
EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
URL = 'http://127.0.0.1:8765/index.html?r9local=1'
OUT = '/workspace/work/luka-books-note/_r9'

LOCK_PIN = {'on': True, 'pin': '2580', 'pattern': '', 'mode': 'both'}


async def main():
    os.makedirs(OUT, exist_ok=True)
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)

        # 잠금 켜진 상태를 미리 심어 둔다 (설정 탭에서 켠 것과 같은 상태)
        await pg.goto(URL, wait_until='load')
        await pg.wait_for_timeout(600)
        await pg.evaluate("s => localStorage.setItem('luka.mgr.settings.v1', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('luka.mgr.settings.v1')||'{}'), {lock: s})))", LOCK_PIN)
        await pg.evaluate("localStorage.setItem('luka.mgr.ui.v1', JSON.stringify({tab:'set'}))")  # 지난번에 설정 탭에 있었던 상태
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(1200)

        print('LOCK =', await pg.evaluate("JSON.stringify(SETTINGS.lock)"))

        # 1) 앱 시작 — 잠금 없이 바로 열리고, 설정 탭이었어도 기록부터
        print('1 lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"))
        print('1 tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              '| paneRec visible:', await pg.evaluate("!document.getElementById('paneRec').hidden"))
        await pg.screenshot(path=os.path.join(OUT, 'r9_local_boot_412.png'))

        # 기록·빌린찜·통계·회원증 모두 잠금 없이
        await pg.click('.tab[data-tab="wish"]'); await pg.wait_for_timeout(400)
        print('1 wish pane:', await pg.evaluate("!document.getElementById('paneWish').hidden"),
              'lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"))
        await pg.click('.tab[data-tab="stats"]'); await pg.wait_for_timeout(400)
        print('1 stats pane:', await pg.evaluate("!document.getElementById('paneStats').hidden"),
              'lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"))
        await pg.click('#cardBtn'); await pg.wait_for_timeout(500)
        print('1 cards modal:', await pg.evaluate("!document.getElementById('sheetCards').hidden"),
              'lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"))
        await pg.click('#sheetCards [data-close="sheetCards"]'); await pg.wait_for_timeout(300)
        await pg.click('.tab[data-tab="rec"]'); await pg.wait_for_timeout(300)

        # 2) 설정 탭 → 잠금 창
        await pg.click('.tab[data-tab="set"]'); await pg.wait_for_timeout(500)
        print('2 lock shown:', await pg.evaluate("!document.getElementById('lockScreen').hidden"),
              '| tab still:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              '| paneSet hidden:', await pg.evaluate("document.getElementById('paneSet').hidden"))
        print('2 sub:', await pg.evaluate("document.getElementById('lockSub').textContent"),
              '| cancel:', await pg.evaluate("document.getElementById('lockCancel').textContent"),
              'cancel hidden:', await pg.evaluate("document.getElementById('lockCancel').hidden"))
        print('2 pin mode:', await pg.evaluate("!document.getElementById('lockPinWrap').hidden"))
        print('2 1004 in lock text:', '1004' in await pg.evaluate("document.getElementById('lockScreen').textContent"))
        await pg.screenshot(path=os.path.join(OUT, 'r9_local_lock_412.png'))

        # 3) 틀린 비번 → 오류, 그대로 잠김
        for d in '1111':
            await pg.click('#lockPad button[data-k="%s"]' % d)
        await pg.wait_for_timeout(500)
        print('3 wrong err:', await pg.evaluate("document.getElementById('lockErr').textContent"),
              '| still locked:', await pg.evaluate("!document.getElementById('lockScreen').hidden"),
              '| tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"))

        # 4) 1004 → 해제 + 설정 진입
        for d in '1004':
            await pg.click('#lockPad button[data-k="%s"]' % d)
        await pg.wait_for_timeout(700)
        print('4 lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              '| paneSet:', await pg.evaluate("!document.getElementById('paneSet').hidden"))
        print('4 settings lock head:', ' / '.join((await pg.evaluate("document.querySelectorAll('.set-card')")and  await pg.evaluate("[...document.querySelectorAll('.set-h')].map(e=>e.textContent.trim())"))))
        print('4 앱 잠금 left:', await pg.evaluate("document.body.innerHTML.includes('앱 잠금')"))
        print('4 settings help:', await pg.evaluate("document.querySelectorAll('.set-help')[2] ? document.querySelectorAll('.set-help')[2].textContent : ''"))
        await pg.screenshot(path=os.path.join(OUT, 'r9_local_settings_412.png'))

        # 5) 세션 안에서 다른 탭 갔다 와도 다시 안 물음
        await pg.click('.tab[data-tab="rec"]'); await pg.wait_for_timeout(300)
        await pg.click('.tab[data-tab="set"]'); await pg.wait_for_timeout(400)
        print('5 reenter no lock:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"))

        # 6) 새로 열면 다시 잠금 (세션 초기화)
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(1200)
        print('6 boot lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| boot tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"))
        await pg.click('.tab[data-tab="set"]'); await pg.wait_for_timeout(400)
        print('6 lock again:', await pg.evaluate("!document.getElementById('lockScreen').hidden"))

        # 7) 닫기 → 설정 안 들어감
        await pg.click('#lockCancel'); await pg.wait_for_timeout(400)
        print('7 cancel: lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              '| paneSet hidden:', await pg.evaluate("document.getElementById('paneSet').hidden"))

        # 8) 패턴만 있는 잠금 → 패턴 화면
        await pg.evaluate("s => localStorage.setItem('luka.mgr.settings.v1', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('luka.mgr.settings.v1')||'{}'), {lock: s})))",
                          {'on': True, 'pin': '', 'pattern': '0125', 'mode': 'both'})
        await pg.reload(wait_until='load'); await pg.wait_for_timeout(1200)
        print('8 boot lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"))
        await pg.click('.tab[data-tab="set"]'); await pg.wait_for_timeout(400)
        print('8 pattern shown:', await pg.evaluate("!document.getElementById('lockPatWrap').hidden"),
              'pin hidden:', await pg.evaluate("document.getElementById('lockPinWrap').hidden"))
        await pg.screenshot(path=os.path.join(OUT, 'r9_local_pattern_412.png'))

        # 9) 잠금 꺼짐 → 설정 바로
        await pg.evaluate("s => localStorage.setItem('luka.mgr.settings.v1', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('luka.mgr.settings.v1')||'{}'), {lock: s})))",
                          {'on': False, 'pin': '2580', 'pattern': '', 'mode': 'both'})
        await pg.reload(wait_until='load'); await pg.wait_for_timeout(1200)
        await pg.click('.tab[data-tab="set"]'); await pg.wait_for_timeout(400)
        print('9 off: lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"))

        # 가로 넘침
        print('overflow:', await pg.evaluate("document.documentElement.scrollWidth"),
              'vs', await pg.evaluate("document.documentElement.clientWidth"))
        print('errors:', errs)
        await b.close()

asyncio.run(main())
