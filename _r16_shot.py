import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
LIVE = 'https://yuuunjk.github.io/luka-books-mom/'
OUT = '/workspace/work/luka-books-note/_r16'
DL = '/workspace/downloads'
os.makedirs(OUT, exist_ok=True)


async def mock_handler(route):
    try:
        body = json.loads(route.request.post_data or '{}')
    except Exception:
        body = {}
    hdr = {'content-type': 'application/json', 'access-control-allow-origin': '*'}
    if body.get('action') == 'api' and body.get('op') == 'arfind':
        await route.fulfill(status=200, headers=hdr, body=json.dumps({
            'ok': True, 'provider': 'arfind',
            'data': {'found': True, 'bl': 4.2, 'il': 'LG', 'pts': 3, 'quiz': '12345',
                     'title': 'The Wild Robot', 'author': 'Peter Brown', 'isbn13': '', 'query': ''}}))
        return
    if body.get('action') == 'sync':
        await route.fulfill(status=200, headers=hdr, body=json.dumps({
            'ok': True, 'records': body.get('records') or [], 'wishlist': body.get('wishlist') or [],
            'borrowed': body.get('borrowed') or [], 'settings': {'hasNl': True, 'hasKakao': True}}))
        return
    await route.fulfill(status=200, headers=hdr, body=json.dumps({'ok': False, 'error': 'unknown_action'}))


SEED = """() => {
  localStorage.clear();
  const now = Date.now();
  const lent = [
    {id:'l1', title:'Zyx 영어 빌린 책', author:'가', isbn:'', lib:'wj', due:'2026-12-20', total:240, pages:240, lang:'en', genre:'science', ar:3.8, createdAt:now-5, updatedAt:now-5},
    {id:'l2', title:'The Paper Bag Princess', author:'Robert Munsch', isbn:'', lib:'bp', due:'2026-12-22', total:32, pages:32, lang:'en', genre:'picture', ar:3.1, createdAt:now-4, updatedAt:now-4},
    {id:'l3', title:'Frog and Toad Are Friends', author:'Arnold Lobel', isbn:'', lib:'', due:'', createdAt:now-3, updatedAt:now-3}
  ];
  localStorage.setItem('luka.mgr.store.v1', JSON.stringify({ v: 2, records: [], wish: [], lent: lent }));
  localStorage.setItem('luka.mgr.syncUrl.v1', 'https://mock.invalid/exec');
  localStorage.setItem('luka.mgr.pass.v1', 'gajog');
  localStorage.removeItem('luka.mgr.ui.v1');
}"""


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        await pg.route('https://mock.invalid/**', mock_handler)
        await pg.goto(LIVE + '?r16shot=1', wait_until='load')
        await pg.wait_for_timeout(1400)
        await pg.evaluate(SEED)
        await pg.goto(LIVE + '?r16shot=2', wait_until='load')
        await pg.wait_for_timeout(2600)
        await pg.evaluate("() => { window.queueSync = () => {}; }")

        # 1) 빌린 책 카드 — AR 배지
        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(400)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r16_lent_ar_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r16_lent_ar_412.png'))

        # 2) 빌린 책 상세 — AR 태그
        await pg.evaluate("() => openDetail('lent', 'l2')")
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r16_lent_detail_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r16_lent_detail_412.png'))
        await pg.evaluate("() => closeSheet('sheetDetail')")
        await pg.wait_for_timeout(300)

        # 3) 담기 화면 — 서버 arfind 자동 채움 안내
        await pg.evaluate("() => openItem({ status: 'done' })")
        await pg.wait_for_timeout(400)
        await pg.fill('#fTitle', 'Zyx Book Not In Table')
        await pg.fill('#fAuthor', 'Jane Doe')
        await pg.select_option('#fLang', 'en')
        await pg.evaluate("""() => {
          document.getElementById('fTitle').dispatchEvent(new Event('change'));
          document.getElementById('fAuthor').dispatchEvent(new Event('change'));
          if (!(ui.draft.ar > 0)) arFillDraft();
        }""")
        await pg.wait_for_timeout(1200)
        await pg.evaluate("() => document.getElementById('fArWrap').scrollIntoView({ block: 'center' })")
        await pg.wait_for_timeout(400)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r16_arfind_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r16_arfind_412.png'))
        print(await pg.evaluate("() => [document.getElementById('fAr').value, document.getElementById('fArHint').textContent.trim()]"))
        await b.close()


asyncio.run(main())
