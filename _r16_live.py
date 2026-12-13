import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
LIVE = 'https://yuuunjk.github.io/luka-books-mom/'
OUT = '/workspace/work/luka-books-note/_r16'
DL = '/workspace/downloads'
os.makedirs(OUT, exist_ok=True)
os.makedirs(DL, exist_ok=True)

ok_all = True
def chk(name, cond, extra=''):
    global ok_all
    print(('PASS ' if cond else 'FAIL ') + name + ((' ' + str(extra)) if extra != '' else ''))
    if not cond:
        ok_all = False


MOCK = {'arfind': [], 'sync': [], 'strip': False}

def arfind_reply(title):
    t = title or ''
    if 'No Table' in t:
        return {'found': True, 'bl': 4.2, 'il': 'LG', 'pts': 3, 'quiz': '12345',
                'title': t, 'author': 'Jane Doe', 'isbn13': '', 'query': t}
    if 'Fast Book Two' in t:
        return {'found': True, 'bl': 2.2, 'il': 'LY', 'pts': 1, 'quiz': '22222', 'title': t, 'author': '', 'isbn13': '', 'query': t}
    return {'found': False, 'query': t}


def sync_reply(body):
    rec = body.get('records') or []
    wish = body.get('wishlist') or []
    bor = body.get('borrowed') or []
    if MOCK['strip']:
        keep = ('id', 'title', 'author', 'isbn', 'due', 'lib', 'deleted')
        bor = [{k: v for k, v in b.items() if k in keep} for b in bor]
    return {'ok': True, 'records': rec, 'wishlist': wish, 'borrowed': bor,
            'settings': {'hasNl': True, 'hasKakao': True}}


async def mock_handler(route):
    try:
        body = json.loads(route.request.post_data or '{}')
    except Exception:
        body = {}
    hdr = {'content-type': 'application/json', 'access-control-allow-origin': '*'}
    act = body.get('action')
    if act == 'api' and body.get('op') == 'arfind':
        MOCK['arfind'].append(body)
        title = body.get('title') or ''
        if 'Slow Book' in title:
            await asyncio.sleep(1.0)
        if 'Old Script' in title:
            await route.fulfill(status=200, headers=hdr, body=json.dumps({'ok': False, 'error': 'unknown_action'}))
            return
        if 'Ar Unreachable' in title:
            await route.fulfill(status=200, headers=hdr, body=json.dumps({'ok': False, 'error': 'ar_unreachable', 'provider': 'arfind'}))
            return
        await route.fulfill(status=200, headers=hdr,
                            body=json.dumps({'ok': True, 'provider': 'arfind', 'data': arfind_reply(title)}))
        return
    if act == 'sync':
        MOCK['sync'].append(body)
        await route.fulfill(status=200, headers=hdr, body=json.dumps(sync_reply(body)))
        return
    await route.fulfill(status=200, headers=hdr, body=json.dumps({'ok': False, 'error': 'unknown_action'}))


SEED1 = """() => {
  localStorage.clear();
  const now = Date.now();
  const lent = [
    {id:'l1', title:'Zyx 빌린 책', author:'가', isbn:'', lib:'wj', due:'2026-12-20', createdAt:now-5, updatedAt:now-5},
    {id:'l2', title:'The Paper Bag Princess', author:'Robert Munsch', isbn:'', lib:'bp', due:'2026-12-22', total:1, pages:1, createdAt:now-4, updatedAt:now-4},
    {id:'l3', title:'Frog and Toad Are Friends', author:'Arnold Lobel', isbn:'', lib:'', due:'', createdAt:now-3, updatedAt:now-3},
    {id:'l4', title:'마당을 나온 암탉', author:'황선미', isbn:'', lib:'', due:'', createdAt:now-2, updatedAt:now-2}
  ];
  localStorage.setItem('luka.mgr.store.v1', JSON.stringify({ v: 2, records: [], wish: [], lent: lent }));
  localStorage.removeItem('luka.mgr.ui.v1');
  localStorage.removeItem('luka.mgr.syncUrl.v1');
  localStorage.removeItem('luka.mgr.pass.v1');
}"""

SEED2 = """() => {
  localStorage.clear();
  const now = Date.now();
  const lent = [
    {id:'l1', title:'Zyx 영어 빌린 책', author:'가', isbn:'', lib:'wj', due:'2026-12-20', total:240, pages:240, lang:'en', genre:'science', ar:3.8, createdAt:now-5, updatedAt:now-5},
    {id:'l2', title:'The Paper Bag Princess', author:'Robert Munsch', isbn:'', lib:'bp', due:'2026-12-22', total:32, pages:32, lang:'en', genre:'picture', ar:3.1, createdAt:now-4, updatedAt:now-4}
  ];
  localStorage.setItem('luka.mgr.store.v1', JSON.stringify({ v: 2, records: [], wish: [], lent: lent }));
  localStorage.setItem('luka.mgr.syncUrl.v1', 'https://mock.invalid/exec');
  localStorage.setItem('luka.mgr.pass.v1', 'gajog');
  localStorage.removeItem('luka.mgr.ui.v1');
}"""

LENT = "() => store.lent.map(b => ({id:b.id, title:b.title, lang:b.lang, genre:b.genre, ar:b.ar, total:b.total, pages:b.pages}))"
CARDS = """() => ({
  n: [...document.querySelectorAll('#wishList .wish')].length,
  subs: [...document.querySelectorAll('#wishList .wish .wsub')].map(t => t.textContent.replace(/\\s+/g, ' ').trim()),
  arts: [...document.querySelectorAll('#wishList .wish .artag')].map(t => t.textContent.trim())
})"""


async def open_lent_form(pg, lid):
    await pg.evaluate("""(lid) => {
      const it = store.lent.find(x => x.id === lid);
      openItem({ item: { kind: 'lent', item: it }, status: 'lent' });
    }""", lid)
    await pg.wait_for_timeout(450)


async def form_vals(pg):
    return await pg.evaluate("""() => ({
      lang: document.getElementById('fLang').value,
      genre: document.getElementById('fGenre').value,
      pages: document.getElementById('fPages').value,
      ar: document.getElementById('fAr').value,
      arShown: !document.getElementById('fArWrap').hidden
    })""")


async def trigger_arfind(pg, title, author=''):
    await pg.fill('#fTitle', title)
    await pg.fill('#fAuthor', author)
    await pg.select_option('#fLang', 'en')
    await pg.evaluate("""() => {
      document.getElementById('fTitle').dispatchEvent(new Event('change'));
      document.getElementById('fAuthor').dispatchEvent(new Event('change'));
      if (!(ui.draft.ar > 0)) arFillDraft();
    }""")


async def main():
    res = {}
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])

        # ============ 1) 라이브 · 서비스 워커 끔 (412×915) ============
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, service_workers='block')
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        pg.on('response', lambda r: res.setdefault('bad', []).append((r.status, r.url)) if r.status >= 400 else None)
        await pg.goto(LIVE + '?r16L=1', wait_until='load')
        await pg.wait_for_timeout(1500)
        await pg.evaluate(SEED1)
        await pg.goto(LIVE + '?r16L=2', wait_until='load')
        await pg.wait_for_timeout(2800)
        res['seed1_after_boot'] = await pg.evaluate(LENT)
        await pg.evaluate("() => { window.queueSync = () => {}; }")

        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(500)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(700)
        res['cards1'] = await pg.evaluate(CARDS)

        await open_lent_form(pg, 'l1')
        res['form_l1_old'] = await form_vals(pg)
        await pg.fill('#fTitle', 'Zyx 영어 빌린 책')
        await pg.select_option('#fLang', 'en')
        await pg.select_option('#fGenre', 'science')
        await pg.fill('#fPages', '240')
        await pg.fill('#fAr', '3.8')
        await pg.click('#btnSave')
        await pg.wait_for_timeout(800)
        res['saved_l1'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.id === 'l1');
          return it ? {lang: it.lang, genre: it.genre, ar: it.ar, total: it.total, pages: it.pages} : null;
        }""")

        await open_lent_form(pg, 'l1')
        res['reopen_l1'] = await form_vals(pg)
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(250)

        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(2300)
        res['reload_store'] = await pg.evaluate(LENT)
        await open_lent_form(pg, 'l1')
        res['reload_l1'] = await form_vals(pg)
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(250)

        await pg.evaluate("() => openItem({ status: 'lent' })")
        await pg.wait_for_timeout(400)
        await pg.fill('#fTitle', 'Zyx 정보 가져온 책')
        await pg.fill('#fPages', '120')
        await pg.evaluate("""() => {
          applyBook({ title: 'Zyx 정보 가져온 책', author: '정보', lang: 'en', genre: 'science', total: 240, isbn: '', cover: '' });
          document.getElementById('fAr').value = '3.8';
        }""")
        await pg.wait_for_timeout(300)
        res['applybook_form'] = await form_vals(pg)
        await pg.click('#btnSave')
        await pg.wait_for_timeout(800)
        res['saved_applybook'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.title === 'Zyx 정보 가져온 책');
          return it ? {lang: it.lang, genre: it.genre, ar: it.ar, total: it.total, pages: it.pages} : null;
        }""")

        res['to_done'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.id === 'l1');
          if (!it) return { err: 'l1 missing' };
          lentToDone('l1');
          const rec = store.records.filter(x => x.title === 'Zyx 영어 빌린 책').slice(-1)[0];
          return rec ? {lang: rec.lang, genre: rec.genre, ar: rec.ar, total: rec.total, pages: rec.pages, status: rec.status} : null;
        }""")

        await pg.evaluate("() => { setTab('wish'); ui.wishSeg = 'lent'; saveUi(); renderAll(); }")
        await pg.wait_for_timeout(600)
        res['cards_after'] = await pg.evaluate(CARDS)
        res['detail_ar'] = await pg.evaluate("""() => {
          openDetail('lent', 'l2');
          const t = document.getElementById('detailBody').textContent.replace(/\\s+/g, ' ');
          closeSheet('sheetDetail');
          return t;
        }""")

        await pg.evaluate("() => openItem({ status: 'done' })")
        await pg.wait_for_timeout(400)
        await trigger_arfind(pg, 'Zyx Book Of No Table', 'Jane Doe')
        await pg.wait_for_timeout(600)
        res['nosync_hint'] = await pg.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['nosync_href'] = await pg.evaluate("() => document.getElementById('btnArFind').href")
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(200)

        await pg.click('#tabbar .tab[data-tab="set"]')
        await pg.wait_for_timeout(500)
        res['ver'] = await pg.evaluate("() => document.getElementById('verTxt').textContent")
        for w, h, k in [(412, 915, '412'), (390, 844, '390'), (800, 1280, '800'), (1368, 855, '1368')]:
            await pg.set_viewport_size({'width': w, 'height': h})
            await pg.wait_for_timeout(400)
            await pg.click('#tabbar .tab[data-tab="wish"]')
            await pg.wait_for_timeout(250)
            await pg.click('#wishSeg button[data-k="lent"]')
            await pg.wait_for_timeout(350)
            res['ov_' + k] = await pg.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        await pg.set_viewport_size({'width': 412, 'height': 915})
        await pg.wait_for_timeout(400)
        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(300)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(700)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r16_lent_ar_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r16_live_lent_ar_412.png'))
        res['errs1'] = list(errs)
        await ctx.close()

        # ============ 2) 라이브 · 서비스 워커 켬 ============
        errs2 = []
        ctx2 = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg2 = await ctx2.new_page()
        pg2.on('pageerror', lambda e: errs2.append('pageerror: ' + str(e)))
        pg2.on('console', lambda m: errs2.append('console: ' + m.text) if m.type == 'error' else None)
        await pg2.goto(LIVE + '?r16S=1', wait_until='load')
        await pg2.wait_for_timeout(1500)
        await pg2.evaluate(SEED1)
        await pg2.goto(LIVE + '?r16S=2', wait_until='load')
        await pg2.wait_for_timeout(3200)
        res['sw_controlled'] = await pg2.evaluate("() => !!navigator.serviceWorker.controller")
        res['sw_caches'] = await pg2.evaluate("() => caches.keys()")
        res['sw_code'] = await pg2.evaluate("""async () => {
          const c = await caches.open('books-note-v1.0.0-r16');
          const r = (await c.match('./app.js')) || (await c.match(location.origin + '/luka-books-mom/app.js'));
          if (!r) return 'no-entry';
          const t = await r.text();
          return [t.includes(\"serverApi_('arfind'\"), t.includes('lang: lang, genre: genre'),
                  t.includes('arfindCached'), t.includes(\"it.lang || (isKo(it.title) ? 'ko' : 'en')\"), t.includes('artag')];
        }""")
        await pg2.click('#tabbar .tab[data-tab="wish"]')
        await pg2.wait_for_timeout(600)
        await pg2.click('#wishSeg button[data-k="lent"]')
        await pg2.wait_for_timeout(700)
        res['sw_cards'] = await pg2.evaluate(CARDS)
        res['errs2'] = list(errs2)
        await ctx2.close()

        # ============ 3) 라이브 · 목 시트 (mergeShelf · arfind) ============
        errs3 = []
        ctx3 = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, service_workers='block')
        pg3 = await ctx3.new_page()
        pg3.on('pageerror', lambda e: errs3.append('pageerror: ' + str(e)))
        pg3.on('console', lambda m: errs3.append('console: ' + m.text) if m.type == 'error' else None)
        await pg3.route('https://mock.invalid/**', mock_handler)
        await pg3.goto(LIVE + '?r16M=1', wait_until='load')
        await pg3.wait_for_timeout(1400)
        await pg3.evaluate(SEED2)
        await pg3.goto(LIVE + '?r16M=2', wait_until='load')
        await pg3.wait_for_timeout(2800)
        res['cfg_ok'] = await pg3.evaluate("() => [syncConfigured(), arfindReady()]")
        res['before_merge'] = await pg3.evaluate(LENT)
        MOCK['strip'] = True
        await pg3.evaluate("() => syncBooks(true)")
        await pg3.wait_for_timeout(1400)
        res['after_merge'] = await pg3.evaluate(LENT)
        res['sync_n'] = len(MOCK['sync'])
        MOCK['strip'] = False

        await pg3.evaluate("() => openItem({ status: 'done' })")
        await pg3.wait_for_timeout(400)
        await trigger_arfind(pg3, 'Zyx Book Of No Table', 'Jane Doe')
        await pg3.wait_for_timeout(1000)
        res['srv_ar'] = await pg3.evaluate("() => document.getElementById('fAr').value")
        res['srv_hint'] = await pg3.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['srv_n'] = len(MOCK['arfind'])
        await pg3.screenshot(path=os.path.join(OUT, 'r16_live_arfind_412.png'))
        await pg3.click('#sheetItem .sheet-x')
        await pg3.wait_for_timeout(250)

        await pg3.evaluate("() => openItem({ status: 'done' })")
        await pg3.wait_for_timeout(400)
        await trigger_arfind(pg3, 'Zyx Book Of No Table', 'Jane Doe')
        await pg3.wait_for_timeout(700)
        res['cache_ar'] = await pg3.evaluate("() => document.getElementById('fAr').value")
        res['cache_n'] = len(MOCK['arfind'])
        await pg3.click('#sheetItem .sheet-x')
        await pg3.wait_for_timeout(250)

        await pg3.evaluate("() => openItem({ status: 'done' })")
        await pg3.wait_for_timeout(350)
        await trigger_arfind(pg3, 'Nope Book Zzz', 'Nobody')
        await pg3.wait_for_timeout(800)
        res['notfound_hint'] = await pg3.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        await pg3.click('#sheetItem .sheet-x')
        await pg3.wait_for_timeout(250)

        await pg3.evaluate("() => openItem({ status: 'done' })")
        await pg3.wait_for_timeout(350)
        await trigger_arfind(pg3, 'Ar Unreachable Book', 'Someone')
        await pg3.wait_for_timeout(800)
        res['unreach_hint'] = await pg3.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        await pg3.click('#sheetItem .sheet-x')
        await pg3.wait_for_timeout(250)

        await pg3.evaluate("() => openItem({ status: 'done' })")
        await pg3.wait_for_timeout(350)
        await trigger_arfind(pg3, 'Slow Book One', 'Slow')
        await pg3.wait_for_timeout(200)
        await pg3.fill('#fTitle', 'Fast Book Two')
        await pg3.evaluate("""() => {
          document.getElementById('fTitle').dispatchEvent(new Event('change'));
          if (!(ui.draft.ar > 0)) arFillDraft();
        }""")
        await pg3.wait_for_timeout(1900)
        res['late_ar'] = await pg3.evaluate("() => document.getElementById('fAr').value")
        res['late_hint'] = await pg3.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        await pg3.click('#sheetItem .sheet-x')
        await pg3.wait_for_timeout(250)

        res['pending_same'] = await pg3.evaluate("""async () => {
          const o = { isbn: '', title: 'Zyx Concurrency Book', author: 'Same' };
          const a = arfindAskOnce(o), c = arfindAskOnce(o);
          const same = a === c;
          await a;
          return { same: same };
        }""")

        res['old_before'] = await pg3.evaluate("() => SERVER_KEYS.ar")
        await pg3.evaluate("() => openItem({ status: 'done' })")
        await pg3.wait_for_timeout(350)
        await trigger_arfind(pg3, 'Old Script Book', 'Old')
        await pg3.wait_for_timeout(800)
        res['old_hint'] = await pg3.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['old_after'] = await pg3.evaluate("() => SERVER_KEYS.ar")
        n_before = len(MOCK['arfind'])
        await pg3.evaluate("() => openItem({ status: 'done' })")
        await pg3.wait_for_timeout(350)
        await trigger_arfind(pg3, 'Another Old Book', 'Old')
        await pg3.wait_for_timeout(800)
        res['old_next_delta'] = len(MOCK['arfind']) - n_before
        res['old_next_hint'] = await pg3.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        await pg3.click('#sheetItem .sheet-x')
        await pg3.wait_for_timeout(250)
        res['errs3'] = list(errs3)
        await ctx3.close()
        await b.close()

    print('==== 결과 ====')
    print(json.dumps(res, ensure_ascii=False, indent=1))

    S1 = {b['id']: b for b in res['seed1_after_boot']}
    chk('라이브: Paper Bag Princess AR 3.1 · 32쪽 소급 채움',
        S1['l2']['ar'] == 3.1 and S1['l2']['total'] == 32 and S1['l2']['pages'] == 32, S1['l2'])
    chk('라이브: Frog and Toad AR 2.9', S1['l3']['ar'] == 2.9, S1['l3'])
    chk('라이브: 한글 책 AR 없음', S1['l4']['ar'] == 0, S1['l4'])
    chk('라이브: 카드에 AR 3.1 배지', 'AR 3.1' in res['cards1']['arts'] and any('AR 3.1' in s for s in res['cards1']['subs']), res['cards1'])
    chk('라이브: 예전 빌린 책 폼 언어 = 한글책', res['form_l1_old']['lang'] == 'ko' and res['form_l1_old']['genre'] == 'etc', res['form_l1_old'])
    chk('라이브: 영어책·과학·240쪽·AR 3.8 저장', res['saved_l1'] == {'lang': 'en', 'genre': 'science', 'ar': 3.8, 'total': 240, 'pages': 240}, res['saved_l1'])
    chk('라이브: 다시 열어도 그대로', res['reopen_l1'] == {'lang': 'en', 'genre': 'science', 'pages': '240', 'ar': '3.8', 'arShown': True}, res['reopen_l1'])
    R = {b['id']: b for b in res['reload_store']}
    chk('라이브: 새로고침 뒤 저장값 유지', R['l1']['lang'] == 'en' and R['l1']['genre'] == 'science' and R['l1']['ar'] == 3.8 and R['l1']['total'] == 240, R['l1'])
    chk('라이브: 새로고침 뒤 폼 그대로', res['reload_l1'] == {'lang': 'en', 'genre': 'science', 'pages': '240', 'ar': '3.8', 'arShown': True}, res['reload_l1'])
    chk('라이브: 정보 가져오기 뒤 저장 유지', res['saved_applybook'] == {'lang': 'en', 'genre': 'science', 'ar': 3.8, 'total': 240, 'pages': 240}, res['saved_applybook'])
    chk('라이브: 다 읽었어요 → 언어·장르·AR·쪽수 유지',
        res['to_done'] and res['to_done']['lang'] == 'en' and res['to_done']['genre'] == 'science'
        and res['to_done']['ar'] == 3.8 and res['to_done']['pages'] == 240, res['to_done'])
    chk('라이브: 빌린 카드 AR 3.8 배지', 'AR 3.8' in res['cards_after']['arts'], res['cards_after'])
    chk('라이브: 상세에 AR 3.1 · 32쪽', 'AR 3.1' in res['detail_ar'] and '32쪽' in res['detail_ar'], res['detail_ar'][:120])
    chk('라이브: 미연동 폴백 링크 안내', 'AR BookFind에서 찾기' in res['nosync_hint'], res['nosync_hint'])
    chk('라이브: BookFind 링크에 제목·지은이', 'arbookfind.com/Search?q=' in res['nosync_href'], res['nosync_href'])
    chk('라이브: 설정 판 = v1.0.0', res['ver'] == 'v1.0.0', res['ver'])
    for k in ['412', '390', '800', '1368']:
        chk('라이브 가로 넘침 0 (%s)' % k, res['ov_' + k][0] <= res['ov_' + k][1], res['ov_' + k])
    chk('라이브 콘솔 에러 0', not res['errs1'], res['errs1'])
    chk('라이브 400 이상 응답 없음', not res.get('bad'), res.get('bad'))
    chk('SW 제어 중', res['sw_controlled'] is True, res['sw_controlled'])
    chk('SW 캐시 r16 하나뿐', res['sw_caches'] == ['books-note-v1.0.0-r16'], res['sw_caches'])
    chk('SW 캐시 app.js = r16 코드', res['sw_code'] == [True, True, True, True, True], res['sw_code'])
    chk('SW 상태에서도 AR 배지 · 4권', 'AR 3.1' in res['sw_cards']['arts'] and res['sw_cards']['n'] == 4, res['sw_cards'])
    chk('SW 콘솔 에러 0', not res['errs2'], res['errs2'])
    chk('목 시트 인식 · arfind 준비', res['cfg_ok'] == [True, True], res['cfg_ok'])
    AM = {b['id']: b for b in res['after_merge']}
    chk('목 시트가 빈 값 보내도 언어·장르·AR·쪽수 유지',
        AM['l1']['lang'] == 'en' and AM['l1']['genre'] == 'science' and AM['l1']['ar'] == 3.8
        and AM['l1']['total'] == 240 and AM['l1']['pages'] == 240, AM['l1'])
    chk('목 시트 동기화 실제로 나감', res['sync_n'] >= 1, res['sync_n'])
    chk('라이브 목 서버 arfind → AR 4.2', res['srv_ar'] == '4.2' and 'AR BookFind에서 찾았어요' in res['srv_hint'], (res['srv_ar'], res['srv_hint']))
    chk('캐시 뒤 다시 안 물음', res['cache_ar'] == '4.2' and res['cache_n'] == res['srv_n'], (res['cache_ar'], res['cache_n'], res['srv_n']))
    chk('없는 책 안내', '찾지 못했어요' in res['notfound_hint'], res['notfound_hint'])
    chk('접속 실패 안내', '지금 물어보지 못했어요' in res['unreach_hint'], res['unreach_hint'])
    chk('늦은 응답 무시 · 마지막 책 값', res['late_ar'] == '2.2' and '2.2' in res['late_hint'], (res['late_ar'], res['late_hint']))
    chk('동시 요청 하나로 합침', res['pending_same']['same'] is True, res['pending_same'])
    chk('옛 스크립트 → 링크 안내 · arfind 끔', 'AR BookFind에서 찾기' in res['old_hint'] and res['old_after'] is False, (res['old_hint'], res['old_after']))
    chk('옛 스크립트 뒤 서버에 더 안 물음', res['old_next_delta'] == 0, res['old_next_delta'])
    chk('목 시트 콘솔 에러 0', not res['errs3'], res['errs3'])
    print('ALL OK' if ok_all else 'SOME FAILED')


asyncio.run(main())
