import asyncio, os, time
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
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)

        # 배포 대기 — sw.js 가 r8 을 가리킬 때까지 (캐시 우회)
        stamp = str(int(time.time()))
        for i in range(40):
            await pg.goto(BASE + '?probe=' + stamp + str(i), wait_until='load')
            sw = await pg.evaluate("fetch('./sw.js?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            appjs = await pg.evaluate("fetch('./app.js?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            html = await pg.evaluate("fetch('./index.html?x='+Date.now(),{cache:'no-store'}).then(r=>r.text())")
            print('try', i, 'sw r8:', "books-note-v1.0.0-r8" in sw,
                  '| app barcode icon:', 'fill="currentColor" aria-hidden="true"' in appjs,
                  '| settings btn gone:', '설정에서 등록' not in appjs,
                  '| html barcode btn:', 'aria-hidden="true"' in html)
            if 'books-note-v1.0.0-r8' in sw and '설정에서 등록' not in appjs:
                break
            await pg.wait_for_timeout(6000)

        # 캐시가 남지 않은 새 컨텍스트로 실제 화면
        await ctx.close()
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        await pg.goto(BASE + '?r8live=' + stamp, wait_until='load')
        await pg.wait_for_timeout(2500)
        await pg.evaluate("navigator.serviceWorker.ready.then(()=>0)")
        await pg.wait_for_timeout(1200)

        print('ver:', await pg.evaluate("document.getElementById('verTxt').textContent"))
        print('cache keys:', await pg.evaluate("caches.keys()"))
        print('header bars:', await pg.evaluate("document.querySelectorAll('#cardBtn svg rect').length"),
              'fill:', await pg.evaluate("getComputedStyle(document.querySelector('#cardBtn svg rect')).fill"))
        print('card icon leftovers:', await pg.evaluate(
            "[...document.querySelectorAll('svg rect')].filter(r=>r.getAttribute('width')==='18').length"))

        # 1) 헤더 (바코드 아이콘)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r8_header_412.png'))

        # 2) 회원증 창 빈 상태
        await pg.evaluate("localStorage.removeItem('luka.mgr.cards.v1')")
        await pg.click('#cardBtn')
        await pg.wait_for_timeout(600)
        body = await pg.evaluate("document.getElementById('cardsBody').textContent")
        print('modal open:', await pg.evaluate("!document.getElementById('sheetCards').hidden"))
        print('empty body:', ' '.join(body.split()))
        print('empty buttons:', await pg.evaluate(
            "[...document.querySelectorAll('#cardsBody button')].map(b=>b.textContent.trim()+'|'+b.dataset.act)"))
        await pg.screenshot(path=os.path.join(DL, 'books_note_r8_empty_modal_412.png'))

        # 등록 폼 · 저장까지 (빈 상태 버튼이 실제로 동작하는지)
        await pg.click('#cardsBody [data-act="new"]')
        await pg.wait_for_timeout(400)
        print('form fields:', await pg.evaluate("!!document.getElementById('mcNo')"))
        await pg.fill('#mcNo', '99990000111122')
        await pg.click('#cardsBody [data-act="save"]')
        await pg.wait_for_timeout(600)
        print('barcode rendered:', await pg.evaluate("!!document.querySelector('#cardsBody .bc-svg')"))
        await pg.screenshot(path=os.path.join(DL, 'books_note_r8_barcode_412.png'))

        # 설정 탭 회원증 관리 유지
        await pg.click('#sheetCards [data-close="sheetCards"]')
        await pg.wait_for_timeout(300)
        await pg.evaluate("document.querySelector('.tab[data-tab=\\\"set\\\"]').click()")
        await pg.wait_for_timeout(500)
        print('settings row:', await pg.evaluate("document.querySelectorAll('#cardList .crow').length"),
              'badge:', await pg.evaluate("document.getElementById('cardBadge').textContent"))
        await pg.screenshot(path=os.path.join(DL, 'books_note_r8_settings_412.png'))
        print('errors:', errs)
        await b.close()

asyncio.run(main())
