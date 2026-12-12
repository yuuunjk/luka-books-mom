import asyncio, os, time, json
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/bin/x86_64-linux-gnu'
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright
EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
BASE = 'https://yuuunjk.github.io/luka-books-mom/'
DL = '/workspace/downloads'


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        stamp = str(int(time.time()))

        # 배포 대기 — sw.js 가 r9 을 가리킬 때까지 (캐시 우회)
        for i in range(40):
            await pg.goto(BASE + '?probe=' + stamp + str(i), wait_until='load')
            sw = await pg.evaluate("fetch('./sw.js?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            print('try', i, 'sw r9:', 'books-note-v1.0.0-r9' in sw)
            if 'books-note-v1.0.0-r9' in sw:
                break
            await pg.wait_for_timeout(7000)

        # 잠금 켜진 상태 + 지난번 설정 탭 상태를 심고 새로 연다 (같은 컨텍스트여야 localStorage 가 남는다)
        await pg.evaluate("""() => {
          const k = 'luka.mgr.settings.v1';
          const s = JSON.parse(localStorage.getItem(k) || '{}');
          s.lock = { on: true, pin: '2580', pattern: '', mode: 'both' };
          localStorage.setItem(k, JSON.stringify(s));
          localStorage.setItem('luka.mgr.ui.v1', JSON.stringify({ tab: 'set' }));
        }""")
        await ctx.close()
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        await pg.goto(BASE + '?seed=1', wait_until='load')
        await pg.wait_for_timeout(1200)
        await pg.evaluate("""() => {
          const k = 'luka.mgr.settings.v1';
          const s = JSON.parse(localStorage.getItem(k) || '{}');
          s.lock = { on: true, pin: '2580', pattern: '', mode: 'both' };
          localStorage.setItem(k, JSON.stringify(s));
          localStorage.setItem('luka.mgr.ui.v1', JSON.stringify({ tab: 'set' }));
        }""")
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        bad = []
        pg.on('response', lambda r: bad.append(str(r.status) + ' ' + r.url) if r.status >= 400 else None)
        await pg.goto(BASE + '?r9live=' + stamp, wait_until='load')
        await pg.wait_for_timeout(2500)
        await pg.evaluate("navigator.serviceWorker.ready.then(()=>0)")
        await pg.wait_for_timeout(1000)

        print('ver:', await pg.evaluate("document.getElementById('verTxt') ? 1 : 0"),
              '| caches:', await pg.evaluate("caches.keys()"))
        print('lock:', await pg.evaluate("JSON.stringify(SETTINGS.lock)"))
        print('burst start — lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              '| paneRec:', await pg.evaluate("!document.getElementById('paneRec').hidden"))
        await pg.screenshot(path=os.path.join(DL, 'books_note_r9_boot_412.png'))

        # 네 탭 모두 잠금 없이
        for t, pane in [('wish', 'paneWish'), ('stats', 'paneStats'), ('rec', 'paneRec')]:
            await pg.click('.tab[data-tab="%s"]' % t)
            await pg.wait_for_timeout(350)
            print('free tab', t, ':', await pg.evaluate("!document.getElementById('%s').hidden" % pane),
                  'lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"))

        # 설정 탭 → 잠금 창 (r9 대표 스크린샷)
        await pg.click('.tab[data-tab="set"]')
        await pg.wait_for_timeout(600)
        print('lock modal:', await pg.evaluate("!document.getElementById('lockScreen').hidden"),
              '| tab stayed:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              '| paneSet hidden:', await pg.evaluate("document.getElementById('paneSet').hidden"),
              '| sub:', await pg.evaluate("document.getElementById('lockSub').textContent"),
              '| 1004 in lock:', '1004' in await pg.evaluate("document.getElementById('lockScreen').textContent"),
              '| cancel:', await pg.evaluate("document.getElementById('lockCancel').textContent"))
        await pg.screenshot(path=os.path.join(DL, 'books_note_r9_settings_lock_412.png'))

        # 틀린 비번 → 오류
        for d in '1111':
            await pg.click('#lockPad button[data-k="%s"]' % d)
        await pg.wait_for_timeout(500)
        print('wrong:', await pg.evaluate("document.getElementById('lockErr').textContent"),
              '| still locked:', await pg.evaluate("!document.getElementById('lockScreen').hidden"))

        # 비상 비번 1004 → 설정 진입
        for d in '1004':
            await pg.click('#lockPad button[data-k="%s"]' % d)
        await pg.wait_for_timeout(800)
        print('unlocked -> tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              '| lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              '| paneSet:', await pg.evaluate("!document.getElementById('paneSet').hidden"))
        print('set heads:', await pg.evaluate("[...document.querySelectorAll('.set-h')].map(e=>e.textContent.trim())"))
        print('앱 잠금 text left:', await pg.evaluate("document.body.innerHTML.includes('앱 잠금')"))
        print('lock help:', await pg.evaluate("[...document.querySelectorAll('.set-help')].map(e=>e.textContent.trim()).find(t=>t.includes('잠'))"))
        await pg.screenshot(path=os.path.join(DL, 'books_note_r9_settings_open_412.png'))

        # 세션 유지 — 다른 탭 갔다 와도 안 물음
        await pg.click('.tab[data-tab="rec"]'); await pg.wait_for_timeout(300)
        await pg.click('.tab[data-tab="set"]'); await pg.wait_for_timeout(400)
        print('session kept:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              'tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"))

        # 앱을 닫았다 다시 열면 다시 잠금
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(1800)
        print('reopen: lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              'tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"))
        await pg.click('.tab[data-tab="set"]'); await pg.wait_for_timeout(500)
        print('reopen lock again:', await pg.evaluate("!document.getElementById('lockScreen').hidden"))

        # 닫기 → 설정 안 들어감
        await pg.click('#lockCancel'); await pg.wait_for_timeout(400)
        print('cancel: lock hidden:', await pg.evaluate("document.getElementById('lockScreen').hidden"),
              'tab:', await pg.evaluate("document.querySelector('.tab.on').dataset.tab"),
              'paneSet hidden:', await pg.evaluate("document.getElementById('paneSet').hidden"))

        # 잠금 끄고 실제 앱 상태 복원 (사용자 기기는 아니지만 캡처 브라우저 정리)
        await pg.evaluate("""() => {
          const k = 'luka.mgr.settings.v1';
          const s = JSON.parse(localStorage.getItem(k) || '{}');
          s.lock = { on: false, pin: '', pattern: '', mode: 'both' };
          localStorage.setItem(k, JSON.stringify(s));
        }""")
        print('overflow:', await pg.evaluate("document.documentElement.scrollWidth"),
              'vs', await pg.evaluate("document.documentElement.clientWidth"))
        print('errors:', errs)
        print('bad responses:', bad[:6])
        await b.close()

asyncio.run(main())
