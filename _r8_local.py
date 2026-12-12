import asyncio, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright
EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
URL = 'http://127.0.0.1:8765/index.html?r8local=1'
OUT = '/workspace/work/luka-books-note/_r8'


async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append('pageerror:' + str(e)))
        pg.on('console', lambda m: errs.append('console:' + m.text) if m.type == 'error' else None)
        await pg.goto(URL, wait_until='load')
        await pg.wait_for_timeout(1200)

        print('header svg html:', await pg.evaluate("document.querySelector('#cardBtn svg').outerHTML.slice(0,120)"))
        print('header bars:', await pg.evaluate("document.querySelectorAll('#cardBtn svg rect').length"))
        print('header svg color:', await pg.evaluate("getComputedStyle(document.querySelector('#cardBtn svg')).color"))
        print('header fills:', await pg.evaluate("[...document.querySelectorAll('#cardBtn svg rect')].map(r=>getComputedStyle(r).fill)"))
        print('settings icon bars:', await pg.evaluate("document.querySelectorAll('.set-ico svg rect').length"))
        print('leftover card-rect icons:', await pg.evaluate("[...document.querySelectorAll('svg rect')].filter(r=>r.getAttribute('width')==='18'&&r.getAttribute('height')==='13.2').length"))

        await pg.screenshot(path=os.path.join(OUT, 'r8_local_header_412.png'))

        # 회원증 창 — 빈 상태 (localStorage 비어 있음)
        await pg.evaluate("localStorage.removeItem('luka.mgr.cards.v1')")
        await pg.click('#cardBtn')
        await pg.wait_for_timeout(500)
        print('modal open:', await pg.evaluate("!document.getElementById('sheetCards').hidden"))
        body = await pg.evaluate("document.getElementById('cardsBody').textContent")
        print('empty body text:', ' '.join(body.split()))
        print('buttons in empty:', await pg.evaluate("[...document.querySelectorAll('#cardsBody button')].map(b=>b.textContent.trim()+'|'+b.dataset.act)"))
        print('settings btn gone:', await pg.evaluate("!document.querySelector('#cardsBody [data-act=\\\"settings\\\"]')"))
        print('settings text gone:', '설정에서 등록' not in body)
        await pg.screenshot(path=os.path.join(OUT, 'r8_local_empty_modal_412.png'))

        # 회원증 등록 → 폼
        await pg.click('#cardsBody [data-act="new"]')
        await pg.wait_for_timeout(400)
        print('form open:', await pg.evaluate("!!document.getElementById('mcNo')"),
              'names:', await pg.evaluate("document.getElementById('cardsNames').textContent.trim()"))
        await pg.screenshot(path=os.path.join(OUT, 'r8_local_form_412.png'))
        await pg.fill('#mcName', '엄마')
        await pg.fill('#mcNo', '99990000111122')
        await pg.click('#cardsBody [data-act="save"]')
        await pg.wait_for_timeout(500)
        print('barcode svg after save:', await pg.evaluate("!!document.querySelector('#cardsBody .bc-svg')"))
        await pg.screenshot(path=os.path.join(OUT, 'r8_local_barcode_412.png'))

        # 설정 탭 회원증 관리 유지 확인
        await pg.click('#sheetCards [data-close="sheetCards"]')
        await pg.wait_for_timeout(250)
        await pg.evaluate("document.querySelector('.tab[data-tab=\\\"set\\\"]').click()")
        await pg.wait_for_timeout(400)
        print('settings card row:', await pg.evaluate("document.querySelectorAll('#cardList .crow').length"),
              'badge:', await pg.evaluate("document.getElementById('cardBadge').textContent"))
        await pg.screenshot(path=os.path.join(OUT, 'r8_local_settings_412.png'))

        # 콘솔 에러 확인 + 다시 빈 상태 (등록 후 지우고)
        print('errors:', errs)
        await b.close()

asyncio.run(main())
