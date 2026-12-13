import asyncio, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright
EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        pg = await b.new_page(viewport={'width': 1368, 'height': 855})
        errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('https://yuuunjk.github.io/luka-books/?shot=r29', wait_until='load')
        await pg.wait_for_timeout(3000)
        await pg.screenshot(path='r29_live_home_1368.png')
        print('errs', errs)
        await b.close()
asyncio.run(main())
