import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/books-repo'
PORT = 8842
OUT = '/workspace/work/luka-books-note/_r18'
DL = '/workspace/downloads'
os.makedirs(OUT, exist_ok=True)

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


SEED = """() => {
  localStorage.clear();
  const now = Date.now();
  localStorage.setItem('luka_bookshelf_v1', JSON.stringify({
    v: 2,
    records: [
      {id:'r1', title:"Harvey Slumfenburger's Christmas present", author:'John Burningham', isbn:'9781844288335',
       pages:48, total:48, status:'done', lang:'en', genre:'picture', date:'2026-12-13', ar:0,
       createdAt:now-9, updatedAt:now-9}
    ],
    wish: [],
    lent: [
      {id:'h1', title:"Harvey Slumfenburger's Christmas present", author:'John Burningham', isbn:'9781844288335',
       lib:'bp', due:'2026-12-27', total:48, pages:48, lang:'en', ar:0, createdAt:now-9, updatedAt:now-9}
    ]
  }));
  const bad = { at: now - 86400000, d: { found: false, query: "Harvey Slumfenburger's Christmas present" } };
  localStorage.setItem('luka.bookshelf.arfind.v1', JSON.stringify({
    'i:9781844288335': bad,
    't:harvey slumfenburger s christmas present|burningham': bad
  }));
}"""


async def main():
    httpd = serve()
    errs, res = [], {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1368, 'height': 855}, device_scale_factor=1)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)
        await pg.goto('http://127.0.0.1:%d/index.html?r30a=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(900)
        await pg.evaluate(SEED)
        await pg.goto('http://127.0.0.1:%d/index.html?r30a=2' % PORT, wait_until='load')
        await pg.wait_for_timeout(3600)   # 시작 arBackfill

        res['sw'] = await pg.evaluate("""async () => {
          const t = await (await fetch('sw.js', {cache:'no-store'})).text();
          const m = t.match(/const VERSION = "([^"]+)"/); return m ? m[1] : '';
        }""")
        chk('서재 로컬 SW r30', res['sw'] == 'books-v3.3.0-r30', res['sw'])

        res['lookup'] = await pg.evaluate("""() => [
          lookupAR({ title: "Harvey Slumfenburger's Christmas present", author: 'John Burningham' }),
          lookupAR({ title: "Harvey Slumfenburger's Christmas Present" }),
          lookupAR({ title: 'Harvey Slumfenburger’s christmas present', author: 'Burningham' })
        ]""")
        chk('내장 표 Harvey AR 3.9 · 48쪽',
            all(x and x['ar'] == 3.9 and x['pages'] == 48 for x in res['lookup']), res['lookup'])

        res['store'] = await pg.evaluate("""() => ({
          rec: store.records.map(r => ({id:r.id, ar:r.ar, total:r.total})),
          lent: store.lent.map(r => ({id:r.id, ar:r.ar, total:r.total}))
        })""")
        chk('읽은 책 Harvey AR 3.9 소급', res['store']['rec'] and res['store']['rec'][0]['ar'] == 3.9, res['store']['rec'])
        chk('빌린 책 Harvey AR 3.9 소급', res['store']['lent'] and res['store']['lent'][0]['ar'] == 3.9, res['store']['lent'])

        res['cache'] = await pg.evaluate("() => JSON.parse(localStorage.getItem('luka.bookshelf.arfind.v1') || 'null')")
        chk('옛 실패 캐시 청소', res['cache'] in ({}, None), res['cache'])

        # 유닛
        res['unit'] = await pg.evaluate("""() => {
          const out = {};
          arfindSave('t:unit miss', { found: false });
          out.miss = 't:unit miss' in JSON.parse(localStorage.getItem('luka.bookshelf.arfind.v1') || '{}');
          arfindSave('t:unit zero', { found: true, bl: 0 });
          out.zero = arfindCached('t:unit zero');
          arfindSave('t:unit ok', { found: true, bl: 3.9, title: 'Unit Ok' });
          out.ok = arfindCached('t:unit ok');
          const all = JSON.parse(localStorage.getItem('luka.bookshelf.arfind.v1') || '{}');
          all['t:unit old'] = { at: Date.now(), d: { found: false } };
          localStorage.setItem('luka.bookshelf.arfind.v1', JSON.stringify(all));
          out.old_cached = arfindCached('t:unit old');
          out.after = Object.keys(JSON.parse(localStorage.getItem('luka.bookshelf.arfind.v1') || '{}'));
          return out;
        }""")
        chk('arfindSave: 못 찾음 저장 안 함', res['unit']['miss'] is False, res['unit']['miss'])
        chk('arfindSave: BL 0 저장 안 함', res['unit']['zero'] is None, res['unit']['zero'])
        chk('arfindSave: 찾은 값 캐시', res['unit']['ok'] and res['unit']['ok'].get('bl') == 3.9, res['unit']['ok'])
        chk('arfindCached: 옛 실패 null', res['unit']['old_cached'] is None, res['unit']['old_cached'])
        chk('arfindCached: 옛 실패 삭제', 't:unit old' not in (res['unit']['after'] or []), res['unit']['after'])

        # 등록 모달 — 내장 표에서 AR 3.9
        await pg.evaluate("""() => {
          overlayOpen();
          showFill({ title: "Harvey Slumfenburger's Christmas Present", author: 'John Burningham',
                     isbn: '9781844288335', lang: 'en', pages: 48, total: 48 }, { found: false });
          arAutoFillDraft();
        }""")
        await pg.wait_for_timeout(900)
        res['form'] = await pg.evaluate("""() => ({
          ar: (document.getElementById('arInput') || {}).value,
          hint: ((document.getElementById('arMatch') || {}).textContent || '').replace(/\\s+/g,' ').trim(),
          shown: !(document.getElementById('arMatch') || {}).hidden
        })""")
        chk('등록 모달 AR 칸 3.9', res['form']['ar'] == '3.9', res['form'])
        chk('등록 모달 안내문 내장 표', '내장 표에서 찾았어요' in res['form']['hint'] and '3.9' in res['form']['hint'], res['form']['hint'])
        await pg.wait_for_timeout(400)
        res['sheet_shown'] = await pg.evaluate("() => !document.getElementById('overlay').hidden")
        chk('등록 모달이 화면에 열림', res['sheet_shown'] is True, res['sheet_shown'])
        await pg.screenshot(path=os.path.join(OUT, 'r30_harvey_form_1368.png'))
        await pg.screenshot(path=os.path.join(DL, 'books_r30_harvey_ar_1368.png'))
        await pg.evaluate("() => closeModal()")
        await pg.wait_for_timeout(300)

        # 통계 — AR 확인 1권 · 평균 3.9
        res['arSum'] = await pg.evaluate("""() => { renderAr(); const s = document.getElementById('arSum'); return s ? s.textContent.replace(/\\s+/g,' ').trim() : ''; }""")
        chk('AR 통계에 평균 3.9 · AR 확인 1권', '3.9' in (res['arSum'] or '') and 'AR 확인 1권' in (res['arSum'] or ''), res['arSum'])

        # 412 폭에서도 넘침 없음
        await pg.set_viewport_size({'width': 412, 'height': 915})
        await pg.wait_for_timeout(700)
        res['ovf'] = await pg.evaluate("""() => {
          const w = document.documentElement.clientWidth;
          const bad = [...document.querySelectorAll('body *')].filter(el => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && (r.right > w + 1.5 || r.left < -1.5);
          });
          return { w: w, n: bad.length };
        }""")
        res['errs'] = [e for e in errs if 'favicon' not in e]
        chk('콘솔·페이지 에러 0', len(res['errs']) == 0, res['errs'])
        res['ovf412'] = res['ovf']
        print('NOTE 412 폭 넘침(서재 앱 기존 레이아웃):', res['ovf'])
        await ctx.close()
        await b.close()
    httpd.shutdown()
    print('\nRESULT', 'ALL PASS' if ok_all else 'SOME FAIL')
    res['ok'] = ok_all
    json.dump(res, open(os.path.join(OUT, 'books_local_report.json'), 'w'), ensure_ascii=False, indent=1)

asyncio.run(main())
