import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/luka-books-note'
PORT = 8817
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


class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Q, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(('127.0.0.1', PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


MOCK_URL = 'https://mock.invalid/exec'
MOCK = {'arfind': [], 'sync': [], 'strip': False, 'arfind_ok': True}


def arfind_reply(title):
    t = title or ''
    if 'No Table' in t:
        return {'found': True, 'bl': 4.2, 'il': 'LG', 'pts': 3, 'quiz': '12345',
                'title': t, 'author': 'Jane Doe', 'isbn13': '', 'query': t}
    if 'Fast Book Two' in t:
        return {'found': True, 'bl': 2.2, 'il': 'LY', 'pts': 1, 'quiz': '22222',
                'title': t, 'author': '', 'isbn13': '', 'query': t}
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
    req = route.request
    try:
        body = json.loads(req.post_data or '{}')
    except Exception:
        body = {}
    act = body.get('action')
    hdr = {'content-type': 'application/json', 'access-control-allow-origin': '*'}
    if act == 'api' and body.get('op') == 'arfind':
        MOCK['arfind'].append(body)
        title = body.get('title') or ''
        if 'Slow Book' in title:
            await asyncio.sleep(1.0)
        if not MOCK['arfind_ok'] or 'Old Script' in title:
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

LENT = """() => store.lent.map(b => ({id:b.id, title:b.title, lang:b.lang, genre:b.genre, ar:b.ar, total:b.total, pages:b.pages}))"""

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
      const t = document.getElementById('fTitle');
      t.dispatchEvent(new Event('change'));
      if (!(ui.draft.ar > 0)) arFillDraft();
    }""")


async def main():
    httpd = serve()
    errs = []
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])

        # ============ 1) 시트 미연동: 리셋 버그 · AR 소급 채움 · 배지 ============
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await pg.goto('http://127.0.0.1:%d/index.html?r16a=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(900)
        await pg.evaluate(SEED1)
        await pg.goto('http://127.0.0.1:%d/index.html?r16a=2' % PORT, wait_until='load')
        await pg.wait_for_timeout(2600)   # 시작 arBackfill (1300ms) + 내장 표 로드
        await pg.evaluate("() => { window.__syncCount = 0; window.queueSync = () => { window.__syncCount++; }; }")

        res['seed1_after_boot'] = await pg.evaluate(LENT)
        res['arfind_ready_nosync'] = await pg.evaluate("() => arfindReady()")

        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(500)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(600)
        res['cards1'] = await pg.evaluate(CARDS)

        # A. 빌린 책 고치기 → 영어책·과학·240쪽·AR 3.8 저장
        await open_lent_form(pg, 'l1')
        res['form_l1_old'] = await form_vals(pg)
        await pg.fill('#fTitle', 'Zyx 영어 빌린 책')
        await pg.select_option('#fLang', 'en')
        await pg.select_option('#fGenre', 'science')
        await pg.fill('#fPages', '240')
        await pg.fill('#fAr', '3.8')
        await pg.click('#btnSave')
        await pg.wait_for_timeout(700)
        res['saved_l1'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.id === 'l1');
          return it ? {lang: it.lang, genre: it.genre, ar: it.ar, total: it.total, pages: it.pages} : null;
        }""")

        # B. 다시 고치기로 열기
        await open_lent_form(pg, 'l1')
        res['reopen_l1'] = await form_vals(pg)
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(250)

        # C. 새로고침 뒤에도 유지
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(2200)
        res['reload_store'] = await pg.evaluate(LENT)
        await open_lent_form(pg, 'l1')
        res['reload_l1'] = await form_vals(pg)
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(250)

        # D. 정보 가져오기(applyBook)로 언어·장르·쪽수를 맞춘 뒤 저장해도 남는지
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
        await pg.wait_for_timeout(700)
        res['saved_applybook'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.title === 'Zyx 정보 가져온 책');
          return it ? {lang: it.lang, genre: it.genre, ar: it.ar, total: it.total, pages: it.pages} : null;
        }""")

        # E. 찜 → 빌린 책으로 넘길 때 언어·장르를 이어받는지
        res['wish_to_lent'] = await pg.evaluate("""() => {
          const now = Date.now();
          store.wish.push(normWish({ id:'w9', title:'Zyx 찜한 영어책', author:'찜', isbn:'', lang:'en', total:64, pages:64, createdAt:now, updatedAt:now }));
          saveStore();
          lendFromWish('w9');
          const it = store.lent.slice(-1)[0];
          const out = { title: it.title, lang: it.lang, genre: it.genre, total: it.total, ar: it.ar };
          closeSheet('sheetItem');
          return out;
        }""")
        await pg.wait_for_timeout(300)

        # F. 다 읽었어요 → 기록이 언어·장르·AR·쪽수를 이어받는지
        res['to_done'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.id === 'l1');
          if (!it) return { err: 'l1 missing' };
          lentToDone('l1');
          const rec = store.records.filter(x => x.title === 'Zyx 영어 빌린 책').slice(-1)[0];
          return rec ? {lang: rec.lang, genre: rec.genre, ar: rec.ar, total: rec.total, pages: rec.pages, status: rec.status} : null;
        }""")

        # G. 빌린 책 카드·상세에 AR 배지
        await pg.evaluate("() => { setTab('wish'); ui.wishSeg = 'lent'; saveUi(); renderAll(); }")
        await pg.wait_for_timeout(500)
        res['cards_after'] = await pg.evaluate(CARDS)
        res['detail_ar'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.id === 'l2');
          openDetail('lent', 'l2');
          const t = document.getElementById('detailBody').textContent.replace(/\\s+/g, ' ');
          closeSheet('sheetDetail');
          return t;
        }""")

        # H. 시트 미연동 + 내장 표에도 없는 영어책 → 링크 안내로 되돌아감
        await pg.evaluate("() => openItem({ status: 'done' })")
        await pg.wait_for_timeout(400)
        await trigger_arfind(pg, 'Zyx Book Of No Table', 'Jane Doe')
        await pg.wait_for_timeout(500)
        res['nosync_hint'] = await pg.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['nosync_href'] = await pg.evaluate("() => document.getElementById('btnArFind').href")
        res['nosync_ar'] = await pg.evaluate("() => document.getElementById('fAr').value")
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(200)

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
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r16_lent_ar_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r16_lent_ar_412.png'))
        res['errs1'] = list(errs)
        await ctx.close()

        # ============ 2) 시트 연동(목): mergeShelf 보존 · op arfind ============
        errs2 = []
        ctx2 = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg2 = await ctx2.new_page()
        pg2.on('pageerror', lambda e: errs2.append('pageerror: ' + str(e)))
        pg2.on('console', lambda m: errs2.append('console: ' + m.text) if m.type == 'error' else None)
        await pg2.route('https://mock.invalid/**', mock_handler)
        await pg2.goto('http://127.0.0.1:%d/index.html?r16b=1' % PORT, wait_until='load')
        await pg2.wait_for_timeout(800)
        await pg2.evaluate(SEED2)
        await pg2.goto('http://127.0.0.1:%d/index.html?r16b=2' % PORT, wait_until='load')
        await pg2.wait_for_timeout(2600)
        res['cfg_sync_ok'] = await pg2.evaluate("() => syncConfigured()")
        res['cfg_arfind_ready'] = await pg2.evaluate("() => arfindReady()")
        res['before_merge'] = await pg2.evaluate(LENT)

        # 시트가 lang·genre·ar·pages·total을 비워 보내도 이 폰 값이 남는지
        MOCK['strip'] = True
        await pg2.evaluate("() => syncBooks(true)")
        await pg2.wait_for_timeout(1200)
        res['after_merge'] = await pg2.evaluate(LENT)
        res['sync_n'] = len(MOCK['sync'])
        MOCK['strip'] = False

        # A. 내장 표에 없는 영어책 → 서버 arfind로 AR 자동 채움
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(400)
        await trigger_arfind(pg2, 'Zyx Book Of No Table', 'Jane Doe')
        await pg2.wait_for_timeout(900)
        res['srv_ar'] = await pg2.evaluate("() => document.getElementById('fAr').value")
        res['srv_hint'] = await pg2.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['srv_href'] = await pg2.evaluate("() => document.getElementById('btnArFind').href")
        res['srv_n'] = len(MOCK['arfind'])
        res['arfind_titles'] = [m.get('title') for m in MOCK['arfind']]
        res['srv_req'] = MOCK['arfind'][-1] if MOCK['arfind'] else None
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # B. 같은 책을 다시 열면 30일 캐시로 다시 묻지 않는다
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(400)
        await trigger_arfind(pg2, 'Zyx Book Of No Table', 'Jane Doe')
        await pg2.wait_for_timeout(600)
        res['cache_ar'] = await pg2.evaluate("() => document.getElementById('fAr').value")
        res['cache_n'] = len(MOCK['arfind'])
        res['cache_hint'] = await pg2.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # C. BookFind에도 없는 책
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(350)
        await trigger_arfind(pg2, 'Nope Book Zzz', 'Nobody')
        await pg2.wait_for_timeout(700)
        res['notfound_hint'] = await pg2.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['notfound_ar'] = await pg2.evaluate("() => document.getElementById('fAr').value")
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # D. BookFind에 지금 물어보지 못했을 때
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(350)
        await trigger_arfind(pg2, 'Ar Unreachable Book', 'Someone')
        await pg2.wait_for_timeout(700)
        res['unreach_hint'] = await pg2.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # E. 늦게 온 응답은 버리고 마지막 책의 값만 반영
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(350)
        await trigger_arfind(pg2, 'Slow Book One', 'Slow')
        await pg2.wait_for_timeout(200)
        await trigger_arfind(pg2, 'Fast Book Two', 'Fast')
        await pg2.wait_for_timeout(1800)
        res['late_ar'] = await pg2.evaluate("() => document.getElementById('fAr').value")
        res['late_hint'] = await pg2.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['late_n'] = len(MOCK['arfind'])
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # F. 같은 책 동시 요청은 한 번만 (promise 합침)
        res['pending_same'] = await pg2.evaluate("""async () => {
          const o = { isbn: '', title: 'Zyx Concurrency Book', author: 'Same' };
          const a = arfindAskOnce(o), c = arfindAskOnce(o);
          const same = a === c;
          const r = await a;
          return { same: same, bl: r && r.bl, found: r && r.found };
        }""")

        # G. 옛 스크립트(unknown_action)면 더 묻지 않고 링크 안내
        res['old_before'] = await pg2.evaluate("() => SERVER_KEYS.ar")
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(350)
        await trigger_arfind(pg2, 'Old Script Book', 'Old')
        await pg2.wait_for_timeout(700)
        res['old_hint'] = await pg2.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['old_after'] = await pg2.evaluate("() => SERVER_KEYS.ar")
        n_before = len(MOCK['arfind'])
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(350)
        await trigger_arfind(pg2, 'Another Old Book', 'Old')
        await pg2.wait_for_timeout(700)
        res['old_next_hint'] = await pg2.evaluate("() => document.getElementById('fArHint').textContent.trim()")
        res['old_next_delta'] = len(MOCK['arfind']) - n_before
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        res['errs2'] = list(errs2)
        await pg2.screenshot(path=os.path.join(OUT, 'r16_arfind_412.png'))
        await ctx2.close()
        await b.close()
    httpd.shutdown()

    print('==== 결과 ====')
    print(json.dumps(res, ensure_ascii=False, indent=1))

    S1 = {b['id']: b for b in res['seed1_after_boot']}
    chk('빌린 영어책 Paper Bag Princess AR 3.1 · 32쪽 자동 채움',
        S1['l2']['ar'] == 3.1 and S1['l2']['total'] == 32 and S1['l2']['pages'] == 32, S1['l2'])
    chk('빌린 영어책 Frog and Toad AR 2.9 자동 채움', S1['l3']['ar'] == 2.9, S1['l3'])
    chk('한글 빌린 책에는 AR 안 붙음', S1['l4']['ar'] == 0, S1['l4'])
    chk('시트 미연동이면 arfindReady false', res['arfind_ready_nosync'] is False, res['arfind_ready_nosync'])
    chk('카드에 AR 3.1 배지', any(c == 'AR 3.1' for c in res['cards1']['arts']) and any('AR 3.1' in s for s in res['cards1']['subs']),
        res['cards1'])
    chk('예전 빌린 책 폼: 언어 비었으면 제목으로 한글책',
        res['form_l1_old']['lang'] == 'ko' and res['form_l1_old']['genre'] == 'etc', res['form_l1_old'])
    chk('영어책·과학·240쪽·AR 3.8 저장',
        res['saved_l1'] == {'lang': 'en', 'genre': 'science', 'ar': 3.8, 'total': 240, 'pages': 240}, res['saved_l1'])
    chk('다시 열어도 언어·장르·쪽수·AR 그대로',
        res['reopen_l1'] == {'lang': 'en', 'genre': 'science', 'pages': '240', 'ar': '3.8', 'arShown': True}, res['reopen_l1'])
    R = {b['id']: b for b in res['reload_store']}
    chk('새로고침 뒤 저장값 유지(l1)',
        R['l1']['lang'] == 'en' and R['l1']['genre'] == 'science' and R['l1']['ar'] == 3.8 and R['l1']['total'] == 240, R['l1'])
    chk('새로고침 뒤 다시 열어도 그대로',
        res['reload_l1'] == {'lang': 'en', 'genre': 'science', 'pages': '240', 'ar': '3.8', 'arShown': True}, res['reload_l1'])
    chk('정보 가져오기로 맞춘 폼(영어·과학·240)',
        res['applybook_form']['lang'] == 'en' and res['applybook_form']['genre'] == 'science', res['applybook_form'])
    chk('정보 가져오기 뒤 저장해도 언어·장르·쪽수·AR 유지',
        res['saved_applybook'] == {'lang': 'en', 'genre': 'science', 'ar': 3.8, 'total': 240, 'pages': 240}, res['saved_applybook'])
    chk('찜→빌린 책 언어 이어받음 · 장르는 제목으로 추정',
        res['wish_to_lent']['lang'] == 'en' and res['wish_to_lent']['genre'] in ('story', 'picture', 'science', 'history', 'social', 'comic', 'etc')
        and res['wish_to_lent']['total'] == 64, res['wish_to_lent'])
    chk('다 읽었어요 → 언어·장르·AR·쪽수 그대로 기록',
        res['to_done'] and res['to_done']['lang'] == 'en' and res['to_done']['genre'] == 'science'
        and res['to_done']['ar'] == 3.8 and res['to_done']['pages'] == 240 and res['to_done']['status'] == 'done', res['to_done'])
    chk('빌린 카드에 AR 3.8 배지', any(c == 'AR 3.8' for c in res['cards_after']['arts']), res['cards_after'])
    chk('빌린 책 상세에 AR 3.1 · 32쪽', 'AR 3.1' in res['detail_ar'] and '32쪽' in res['detail_ar'], res['detail_ar'][:120])
    chk('미연동 폴백: 링크로 확인 안내', 'AR BookFind에서 찾기' in res['nosync_hint'], res['nosync_hint'])
    chk('AR BookFind 링크에 제목·지은이', 'arbookfind.com/Search?q=' in res['nosync_href'] and 'Zyx%20Book%20Of%20No%20Table' in res['nosync_href'],
        res['nosync_href'])
    chk('미연동이면 AR 비움', res['nosync_ar'] == '', res['nosync_ar'])
    chk('설정 판 = v1.0.0', res['ver'] == 'v1.0.0', res['ver'])
    for k in ['412', '390', '800', '1368']:
        chk('가로 넘침 0 (%s)' % k, res['ov_' + k][0] <= res['ov_' + k][1], res['ov_' + k])
    chk('로컬 콘솔 에러 0', not res['errs1'], res['errs1'])

    chk('시트 연동 상태 인식', res['cfg_sync_ok'] is True and res['cfg_arfind_ready'] is True,
        (res['cfg_sync_ok'], res['cfg_arfind_ready']))
    AM = {b['id']: b for b in res['after_merge']}
    chk('시트가 빈 값으로 보내도 언어·장르 유지',
        AM['l1']['lang'] == 'en' and AM['l1']['genre'] == 'science', AM['l1'])
    chk('시트가 빈 값으로 보내도 AR·쪽수 유지',
        AM['l1']['ar'] == 3.8 and AM['l1']['total'] == 240 and AM['l1']['pages'] == 240, AM['l1'])
    chk('동기화 요청 실제로 나감', res['sync_n'] >= 1, res['sync_n'])
    chk('서버 arfind로 AR 4.2 자동 채움', res['srv_ar'] == '4.2', res['srv_ar'])
    chk('「AR BookFind에서 찾았어요」 안내', 'AR BookFind에서 찾았어요' in res['srv_hint'] and '4.2' in res['srv_hint'], res['srv_hint'])
    chk('arfind 요청에 제목·지은이·op', res['srv_req'] and res['srv_req'].get('op') == 'arfind'
        and res['srv_req'].get('title') == 'Zyx Book Of No Table', res['srv_req'])
    chk('버튼 링크에 제목·지은이', 'arbookfind.com/Search?q=' in res['srv_href'] and 'Jane%20Doe' in res['srv_href'], res['srv_href'])
    chk('30일 캐시: 다시 열어도 AR 4.2', res['cache_ar'] == '4.2', res['cache_ar'])
    chk('30일 캐시: 서버 다시 안 묻음', res['cache_n'] == res['srv_n'], (res['srv_n'], res['cache_n']))
    chk('BookFind에도 없으면 안내', 'AR BookFind에도 찾지 못했어요' in res['notfound_hint'], res['notfound_hint'])
    chk('못 찾았으면 AR 비움', res['notfound_ar'] == '', res['notfound_ar'])
    chk('BookFind 접속 실패 안내', '지금 물어보지 못했어요' in res['unreach_hint'], res['unreach_hint'])
    chk('늦은 응답은 버리고 마지막 책 값만', res['late_ar'] == '2.2' and '2.2' in res['late_hint'], (res['late_ar'], res['late_hint']))
    chk('동시 요청은 하나로 합침', res['pending_same']['same'] is True, res['pending_same'])
    chk('옛 스크립트 unknown_action → 링크 안내', 'AR BookFind에서 찾기' in res['old_hint'], res['old_hint'])
    chk('옛 스크립트면 arfind 끔(SERVER_KEYS.ar=false)', res['old_after'] is False, res['old_after'])
    chk('옛 스크립트 뒤에는 서버에 더 안 물음', res['old_next_delta'] == 0 and 'AR BookFind에서 찾기' in res['old_next_hint'],
        (res['old_next_delta'], res['old_next_hint']))
    chk('연동 콘솔 에러 0', not res['errs2'], res['errs2'])
    print('ALL OK' if ok_all else 'SOME FAILED')


asyncio.run(main())
