import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/luka-books-note'
PORT = 8841
OUT = '/workspace/work/luka-books-note/_r18'
DL = '/workspace/downloads'
os.makedirs(OUT, exist_ok=True)
os.makedirs(DL, exist_ok=True)

ok_all = True
def chk(name, cond, extra=''):
    global ok_all
    print(('PASS ' if cond else 'FAIL ') + name + ((' ' + json.dumps(extra, ensure_ascii=False)) if extra != '' else ''))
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


HARVEY_T = "Harvey Slumfenburger's Christmas present"

# ⓐ 시트 미연동 — 예전 실패 캐시 + 빌린 책·찜한 책에 Harvey(AR 0)
SEED_A = """() => {
  localStorage.clear();
  const now = Date.now();
  const lent = [
    {id:'h1', title:"Harvey Slumfenburger's Christmas present", author:'John Burningham', isbn:'9781844288335',
     lib:'bp', due:'2026-12-27', total:48, pages:48, lang:'en', genre:'picture', ar:0, createdAt:now-9, updatedAt:now-9},
    {id:'k1', title:'마당을 나온 암탉', author:'황선미', isbn:'', lib:'wj', due:'2026-12-20', createdAt:now-8, updatedAt:now-8}
  ];
  const wish = [
    {id:'w1', title:"Harvey Slumfenburger's Christmas present", author:'John Burningham', isbn:'9781844288335',
     lang:'en', ar:0, createdAt:now-7, updatedAt:now-7}
  ];
  localStorage.setItem('luka.mgr.store.v1', JSON.stringify({ v: 2, records: [], wish: wish, lent: lent }));
  /* r17까지의 버그가 남긴 실패 캐시 — 「못 찾음」이 30일 살아 있었다 */
  const bad = { at: now - 86400000, d: { found: false, query: "Harvey Slumfenburger's Christmas present" } };
  localStorage.setItem('luka.mgr.arfind.v1', JSON.stringify({
    'i:9781844288335': bad,
    't:harvey slumfenburger s christmas present|burningham': bad
  }));
  localStorage.removeItem('luka.mgr.ui.v1');
  localStorage.removeItem('luka.mgr.syncUrl.v1');
  localStorage.removeItem('luka.mgr.pass.v1');
}"""

# ⓑ 시트 연동(목) — 내장 표에 없는 책의 서버 조회 + 실패 캐시
SEED_B = """() => {
  localStorage.clear();
  const now = Date.now();
  const lent = [
    {id:'h1', title:"Harvey Slumfenburger's Christmas present", author:'John Burningham', isbn:'9781844288335',
     lib:'bp', due:'2026-12-27', total:48, pages:48, lang:'en', genre:'picture', ar:0, createdAt:now-9, updatedAt:now-9}
  ];
  localStorage.setItem('luka.mgr.store.v1', JSON.stringify({ v: 2, records: [], wish: [], lent: lent }));
  localStorage.setItem('luka.mgr.syncUrl.v1', 'https://mock.invalid/exec');
  localStorage.setItem('luka.mgr.pass.v1', 'gajog');
  /* 예전에 「못 찾음」으로 남은 캐시 — 이제 지워져 다시 물어봐야 한다 */
  localStorage.setItem('luka.mgr.arfind.v1', JSON.stringify({
    't:zyx book of no table|jane doe': { at: now - 86400000, d: { found: false, query: 'Zyx Book Of No Table' } }
  }));
  localStorage.removeItem('luka.mgr.ui.v1');
}"""

LENT = """() => store.lent.map(b => ({id:b.id, title:b.title, ar:b.ar, total:b.total, pages:b.pages}))"""
WISH = """() => store.wish.map(b => ({id:b.id, title:b.title, ar:b.ar}))"""

MOCK = {'arfind': [], 'sync': 0, 'mode': 'ok'}


def arfind_reply(title):
    t = title or ''
    if 'Nope' in t and MOCK['mode'] != 'late_ok':
        return {'found': False, 'query': t}
    if 'Nope' in t and MOCK['mode'] == 'late_ok':
        return {'found': True, 'bl': 3.4, 'il': 'LG', 'pts': 0.5, 'quiz': '999', 'title': t, 'author': 'Nobody'}
    return {'found': True, 'bl': 4.2, 'il': 'LG', 'pts': 3, 'quiz': '12345', 'title': t, 'author': 'Jane Doe'}


def sync_reply(body):
    return {'ok': True, 'records': body.get('records') or [], 'wishlist': body.get('wishlist') or [],
            'borrowed': body.get('borrowed') or [], 'settings': {'hasNl': True, 'hasKakao': True}}


async def mock_handler(route):
    try:
        body = json.loads(route.request.post_data or '{}')
    except Exception:
        body = {}
    hdr = {'content-type': 'application/json', 'access-control-allow-origin': '*'}
    act = body.get('action')
    if act == 'api' and body.get('op') == 'arfind':
        MOCK['arfind'].append(body)
        await route.fulfill(status=200, headers=hdr,
                            body=json.dumps({'ok': True, 'provider': 'arfind', 'data': arfind_reply(body.get('title'))}))
        return
    MOCK['sync'] += 1
    await route.fulfill(status=200, headers=hdr, body=json.dumps(sync_reply(body)))


async def trigger_arfind(pg, title, author=''):
    await pg.fill('#fTitle', title)
    await pg.fill('#fAuthor', author)
    await pg.select_option('#fLang', 'en')
    await pg.evaluate("""() => {
      const t = document.getElementById('fTitle');
      t.dispatchEvent(new Event('change'));
      if (!(ui.draft.ar > 0)) arFillDraft();
    }""")


HINT = """() => document.getElementById('fArHint').textContent.replace(/\\s+/g,' ').trim()"""
FAR = """() => document.getElementById('fAr').value"""


async def main():
    httpd = serve()
    errs, errs2, res = [], [], {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])

        # ================= ⓐ 시트 미연동: 내장 표 · 실패 캐시 청소 · 소급 채움 =================
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await pg.goto('http://127.0.0.1:%d/index.html?r18a=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(700)
        await pg.evaluate(SEED_A)
        await pg.goto('http://127.0.0.1:%d/index.html?r18a=2' % PORT, wait_until='load')
        await pg.wait_for_timeout(3200)   # 시작 arBackfill(1300ms) + 내장 표 로드

        res['sw'] = await pg.evaluate("""async () => {
          const t = await (await fetch('sw.js', {cache:'no-store'})).text();
          const m = t.match(/const CACHE = '([^']+)'/); return m ? m[1] : '';
        }""")
        chk('로컬 SW 캐시 r18', res['sw'] == 'books-note-v1.0.0-r18', res['sw'])

        res['lent_a'] = await pg.evaluate(LENT)
        res['wish_a'] = await pg.evaluate(WISH)
        h = [x for x in (res['lent_a'] or []) if x['title'].startswith('Harvey')]
        w = [x for x in (res['wish_a'] or []) if x['title'].startswith('Harvey')]
        chk('빌린 책 Harvey AR 3.9 소급 채움', bool(h) and h[0]['ar'] == 3.9, h)
        chk('찜한 책 Harvey AR 3.9 소급 채움', bool(w) and w[0]['ar'] == 3.9, w)
        chk('한글책은 그대로', all(x['ar'] == 0 for x in (res['lent_a'] or []) if x['id'] == 'k1'), res['lent_a'])

        res['cache_after'] = await pg.evaluate("() => JSON.parse(localStorage.getItem('luka.mgr.arfind.v1') || 'null')")
        chk('옛 실패 캐시 청소', res['cache_after'] in ({}, None), res['cache_after'])

        res['lookup'] = await pg.evaluate("""() => {
          const a = lookupAR({ title: "Harvey Slumfenburger's Christmas present", author: 'John Burningham' });
          const b = lookupAR({ title: "Harvey Slumfenburger's Christmas Present", author: 'Burningham' });
          const c = lookupAR({ title: 'Harvey slumfenburger’s christmas present' });
          return [a, b, c];
        }""")
        chk('내장 표 제목 매칭 AR 3.9 · 48쪽',
            all(x and x['ar'] == 3.9 and x['pages'] == 48 for x in res['lookup']), res['lookup'])

        res['arfind_ready_nosync'] = await pg.evaluate("() => arfindReady()")
        chk('시트 미연동이면 arfindReady false', res['arfind_ready_nosync'] is False, res['arfind_ready_nosync'])

        # 빌린 책 카드
        await pg.evaluate("() => { setTab('wish'); ui.wishSeg = 'lent'; saveUi(); renderAll(); }")
        await pg.wait_for_timeout(700)
        res['card'] = await pg.evaluate("""() => {
          const c = [...document.querySelectorAll('#wishList .wish')].find(x => /Harvey/.test(x.textContent));
          if (!c) return null;
          return {
            text: c.textContent.replace(/\\s+/g,' ').trim(),
            lib: (c.querySelector('.libtag') || {}).textContent || '',
            ar: (c.querySelector('.artag') || {}).textContent || '',
            sub: (c.querySelector('.wsub') || {}).textContent.replace(/\\s+/g,' ').trim() || ''
          };
        }""")
        chk('카드에 🏛️ 반포', res['card'] and '반포' in res['card']['lib'], res['card'])
        chk('카드에 48쪽', res['card'] and '48쪽' in res['card']['text'], res['card'])
        chk('카드에 AR 3.9', res['card'] and res['card']['ar'].strip() == 'AR 3.9', res['card'])
        await pg.screenshot(path=os.path.join(DL, 'books_note_r18_harvey_ar_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r18_lent_harvey_412.png'))

        # 상세 보기 — 🏛️ 반포 · 48쪽 · AR 3.9
        await pg.evaluate("() => openDetail('lent', 'h1')")
        await pg.wait_for_timeout(600)
        res['detail'] = await pg.evaluate("""() => {
          const s = document.getElementById('sheetDetail');
          return {
            text: ((s.querySelector('.detail-big') || {}).textContent || '').replace(/\\s+/g,' ').trim(),
            tags: [...s.querySelectorAll('.detail-meta .tag')].map(t => t.textContent.trim())
          };
        }""")
        chk('상세 태그 🏛️ 반포 · 48쪽 · AR 3.9',
            res['detail']['tags'][:3] == ['🏛️ 반포', '48쪽', 'AR 3.9'], res['detail'])
        await pg.screenshot(path=os.path.join(OUT, 'r18_lent_detail_412.png'))
        await pg.click('#sheetDetail .sheet-x')
        await pg.wait_for_timeout(250)

        # 고치기 폼 — 내장 표 안내
        await pg.evaluate("""() => {
          const it = store.lent.find(x => x.id === 'h1');
          openItem({ item: { kind: 'lent', item: it }, status: 'lent' });
        }""")
        await pg.wait_for_timeout(500)
        res['form_h'] = {'ar': await pg.evaluate(FAR), 'hint': await pg.evaluate(HINT)}
        chk('고치기 폼 AR 칸 3.9 · 내장 표 안내', res['form_h']['ar'] == '3.9' and '내장 표에서 찾았어요' in res['form_h']['hint'], res['form_h'])
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(250)

        # 레이아웃 — 가로 넘침 없음
        res['ovf'] = await pg.evaluate("""() => {
          const w = document.documentElement.clientWidth;
          const bad = [...document.querySelectorAll('body *')].filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && (r.right > w + 1.5 || r.left < -1.5);
          }).map(el => (el.className || el.tagName) + ':' + Math.round(el.getBoundingClientRect().left) + '..' + Math.round(el.getBoundingClientRect().right));
          return { w: w, n: bad.length, bad: bad.slice(0, 6) };
        }""")
        chk('412 가로 넘침 0', res['ovf']['n'] == 0, res['ovf'])
        res['errs_a'] = [e for e in errs if 'favicon' not in e]
        chk('ⓐ 콘솔·페이지 에러 0', len(res['errs_a']) == 0, res['errs_a'])
        await ctx.close()

        # ================= ⓑ 시트 연동(목): 실패 캐시 · 서버 조회 =================
        ctx2 = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg2 = await ctx2.new_page()
        pg2.on('pageerror', lambda e: errs2.append('pageerror: ' + str(e)))
        pg2.on('console', lambda m: errs2.append('console: ' + m.text) if m.type == 'error' else None)
        await pg2.route('https://mock.invalid/**', mock_handler)
        await pg2.goto('http://127.0.0.1:%d/index.html?r18b=1' % PORT, wait_until='load')
        await pg2.wait_for_timeout(700)
        await pg2.evaluate(SEED_B)
        await pg2.goto('http://127.0.0.1:%d/index.html?r18b=2' % PORT, wait_until='load')
        await pg2.wait_for_timeout(3200)

        res['cfg'] = await pg2.evaluate("() => [syncConfigured(), arfindReady()]")
        chk('시트 연동 인식', res['cfg'] == [True, True], res['cfg'])
        res['lent_b'] = await pg2.evaluate(LENT)
        chk('ⓑ 빌린 책 Harvey AR 3.9', res['lent_b'][0]['ar'] == 3.9, res['lent_b'])
        res['cache_b'] = await pg2.evaluate("() => JSON.parse(localStorage.getItem('luka.mgr.arfind.v1') || 'null')")
        chk('ⓑ 옛 실패 캐시 청소', res['cache_b'] in ({}, None), res['cache_b'])

        # 유닛: arfindSave / arfindCached
        res['unit'] = await pg2.evaluate("""() => {
          const out = {};
          arfindSave('t:unit miss', { found: false });
          out.miss_saved = 't:unit miss' in JSON.parse(localStorage.getItem('luka.mgr.arfind.v1') || '{}');
          arfindSave('t:unit zero', { found: true, bl: 0 });
          out.zero_saved = arfindCached('t:unit zero');
          arfindSave('t:unit ok', { found: true, bl: 3.9, title: 'Unit Ok' });
          out.ok_cached = arfindCached('t:unit ok');
          out.ok_store = JSON.parse(localStorage.getItem('luka.mgr.arfind.v1') || '{}');
          /* 예전 버전이 남긴 실패 엔트리를 직접 심고 읽어 본다 */
          const all = JSON.parse(localStorage.getItem('luka.mgr.arfind.v1') || '{}');
          all['t:unit old miss'] = { at: Date.now(), d: { found: false } };
          localStorage.setItem('luka.mgr.arfind.v1', JSON.stringify(all));
          out.old_miss_cached = arfindCached('t:unit old miss');
          out.after_read = JSON.parse(localStorage.getItem('luka.mgr.arfind.v1') || '{}');
          return out;
        }""")
        chk('arfindSave: 못 찾음은 저장 안 함', res['unit']['miss_saved'] is False, res['unit']['miss_saved'])
        chk('arfindSave: BL 0은 저장 안 함', res['unit']['zero_saved'] is None, res['unit']['zero_saved'])
        chk('arfindSave: 찾은 값은 캐시', res['unit']['ok_cached'] and res['unit']['ok_cached'].get('bl') == 3.9, res['unit']['ok_cached'])
        chk('arfindCached: 옛 실패 엔트리 null', res['unit']['old_miss_cached'] is None, res['unit']['old_miss_cached'])
        chk('arfindCached: 읽으면서 옛 실패 엔트리 삭제', 't:unit old miss' not in (res['unit']['after_read'] or {}), res['unit']['after_read'])

        # A. 내장 표에 없는 책 — 예전 실패 캐시가 있어도 다시 물어본다
        n0 = len(MOCK['arfind'])
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(400)
        await trigger_arfind(pg2, 'Zyx Book Of No Table', 'Jane Doe')
        await pg2.wait_for_timeout(900)
        res['A'] = {'hint': await pg2.evaluate(HINT), 'ar': await pg2.evaluate(FAR), 'delta': len(MOCK['arfind']) - n0}
        chk('예전 실패 캐시는 무시하고 서버에 다시 물음', res['A']['delta'] >= 1, res['A']['delta'])
        chk('서버가 찾으면 AR 4.2', res['A']['ar'] == '4.2', res['A'])
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # B. 같은 책 두 번째 — 이번엔 캐시에서 (서버에 다시 묻지 않음)
        n1 = len(MOCK['arfind'])
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(400)
        await trigger_arfind(pg2, 'Zyx Book Of No Table', 'Jane Doe')
        await pg2.wait_for_timeout(700)
        res['B'] = {'delta': len(MOCK['arfind']) - n1, 'ar': await pg2.evaluate(FAR)}
        chk('찾은 값은 캐시에서 (서버 재조회 0)', res['B']['delta'] == 0 and res['B']['ar'] == '4.2', res['B'])  # 캐시 힌트 경로
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # C. BookFind에도 없는 책 — 실패를 캐시하지 않는다
        n2 = len(MOCK['arfind'])
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(400)
        await trigger_arfind(pg2, 'Nope Book Zzz', 'Nobody')
        await pg2.wait_for_timeout(900)
        res['C'] = {'hint': await pg2.evaluate(HINT), 'ar': await pg2.evaluate(FAR),
                    'delta': len(MOCK['arfind']) - n2,
                    'store': await pg2.evaluate("() => JSON.parse(localStorage.getItem('luka.mgr.arfind.v1') || '{}')")}
        chk('못 찾음 안내', '찾지 못했어요' in res['C']['hint'], res['C']['hint'])
        k = await pg2.evaluate("""() => arfindKey({ title: 'Nope Book Zzz', author: 'Nobody' })""")
        res['C']['key'] = k
        chk('못 찾음은 캐시에 남지 않음', k not in (res['C']['store'] or {}), (k, list((res['C']['store'] or {}).keys())))
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # D. 같은 책을 다시 — 이제 서버가 찾아 주면 바로 채운다 (30일 차단 없음)
        MOCK['mode'] = 'late_ok'
        n3 = len(MOCK['arfind'])
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(400)
        await trigger_arfind(pg2, 'Nope Book Zzz', 'Nobody')
        await pg2.wait_for_timeout(900)
        res['D'] = {'delta': len(MOCK['arfind']) - n3, 'ar': await pg2.evaluate(FAR), 'hint': await pg2.evaluate(HINT)}
        chk('못 찾음 뒤에도 다시 묻는다', res['D']['delta'] >= 1, res['D'])
        chk('나중에 찾으면 AR 3.4', res['D']['ar'] == '3.4', res['D'])
        MOCK['mode'] = 'ok'
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        # E. 내장 표에 있는 Harvey — 서버에 묻지 않고 내장 표에서 바로
        n4 = len(MOCK['arfind'])
        await pg2.evaluate("() => openItem({ status: 'done' })")
        await pg2.wait_for_timeout(400)
        await trigger_arfind(pg2, HARVEY_T, 'John Burningham')
        await pg2.wait_for_timeout(800)
        res['E'] = {'hint': await pg2.evaluate(HINT), 'ar': await pg2.evaluate(FAR), 'delta': len(MOCK['arfind']) - n4}
        chk('Harvey는 서버 조회 없이 내장 표', res['E']['delta'] == 0, res['E'])
        chk('Harvey 폼에 AR 3.9', res['E']['ar'] == '3.9', res['E'])
        chk('Harvey 안내문', '내장 표에서 찾았어요' in res['E']['hint'] and '3.9' in res['E']['hint'], res['E']['hint'])
        await pg2.screenshot(path=os.path.join(OUT, 'r18_harvey_form_412.png'))
        await pg2.click('#sheetItem .sheet-x')
        await pg2.wait_for_timeout(250)

        res['errs_b'] = [e for e in errs2 if 'favicon' not in e]
        chk('ⓑ 콘솔·페이지 에러 0', len(res['errs_b']) == 0, res['errs_b'])
        await ctx2.close()
        await b.close()
    httpd.shutdown()
    print('\nRESULT', 'ALL PASS' if ok_all else 'SOME FAIL')
    res['ok'] = ok_all
    json.dump(res, open(os.path.join(OUT, 'local_report.json'), 'w'), ensure_ascii=False, indent=1)

asyncio.run(main())
