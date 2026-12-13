import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/books-repo'
PORT = 8823
OUT = '/workspace/work/luka-books-note/_r17'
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


HARVEY = {
    "result": {"code": "Y", "message": "SUCCESS"},
    "contents": {"totalCount": 3, "bookList": [
        {"title": "Harvey Slumfenburger's Christmas Present", "author": "by John Burningham",
         "publisher": "Walker Books", "isbn": "9781844288335", "classNo": "843",
         "classNoLdesc": "문학", "coverUrl": "https://bookthumb-phinf.pstatic.net/cover/039/628/03962826.jpg",
         "page": "1v.", "manageCode": "AA", "callNo": "F 843-16-267", "loanStatus": "대출가능", "bookKey": "1"},
        {"title": "Harvey Slumfenburger's Christmas Present", "author": "by John Burningham",
         "publisher": "Walker Books", "isbn": "9781844288335", "classNo": "843",
         "classNoLdesc": "문학", "coverUrl": "https://bookthumb-phinf.pstatic.net/cover/039/628/03962826.jpg",
         "page": "[48] p.", "manageCode": "AE", "callNo": "F 843-B966h", "loanStatus": "대출가능", "bookKey": "2"},
        {"title": "Harvey Slumfenburger's Christmas Present", "author": "by John Burningham",
         "publisher": "Walker Books", "isbn": "9781844288335", "classNo": "843",
         "classNoLdesc": "문학", "coverUrl": "https://bookthumb-phinf.pstatic.net/cover/039/628/03962827.jpg",
         "page": "[48] p.", "manageCode": "AH", "callNo": "F 843-B966ha", "loanStatus": "대출중", "bookKey": "3"}
    ]}
}

PW = ['1 v. (unpaged)', '1v.', '1책', '[48] p.', '1 v. : 48 p.', '1책 (48쪽)', 'p. 152', '48쪽',
      'xi, 734 p.', '0p.', 'DVD 1매(189분)', '2013.11.30p.', '6 v', '436 v', '48 p.', '아동6p.']


async def main():
    httpd = serve()
    errs = []
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 1368, 'height': 855}, device_scale_factor=1)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)

        async def route(r):
            if 'seocholib.or.kr' in r.request.url:
                body = json.loads(r.request.post_data or '{}')
                kw = str(body.get('searchKeyword') or '')
                data = HARVEY if ('9781844288335' in kw or kw.lower().startswith('harvey')) else \
                    {"contents": {"totalCount": 0, "bookList": []}, "result": {"code": "Y"}}
                await r.fulfill(status=200, headers={'content-type': 'application/json', 'access-control-allow-origin': '*'}, body=json.dumps(data))
                return
            await r.continue_()

        await pg.route('**/*', route)
        await pg.goto('http://127.0.0.1:%d/index.html?r29=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(2500)
        chk('앱이 뜸', await pg.evaluate("() => typeof parsePagesText === 'function'"))

        got = await pg.evaluate('(ks) => ks.map(k => parsePagesText(k))', PW)
        exp = [0, 0, 0, 48, 48, 48, 152, 48, 734, 0, 0, 0, 0, 0, 48, 0]
        chk('parsePagesText 표', got == exp, {'got': got, 'exp': exp})

        res['seocho'] = await pg.evaluate("""async () => {
          const b = await seochoByIsbn('9781844288335');
          return b ? { title: b.title, total: b.total, cover: !!b.cover } : null;
        }""")
        chk('서초 ISBN 조회 48쪽', res['seocho'] and res['seocho']['total'] == 48, res['seocho'])

        res['lib'] = await pg.evaluate("""async () => {
          const d = await lookupLibrary({ isbn: '9781844288335', title: 'Harvey Slumfenburger' }, true);
          return { bp: d.bp && d.bp.pages, other: (d.others || []).length };
        }""")
        chk('도서관 캐시 쪽수 1 아님', (res['lib']['bp'] or 0) != 1, res['lib'])

        res['byisbn'] = await pg.evaluate("""async () => {
          const b = await lookupByIsbn('9781844288335', { refresh: true });
          return b ? { total: b.total, cover: !!b.cover, sources: b.sources } : null;
        }""")
        chk('lookupByIsbn 48쪽', res['byisbn'] and res['byisbn']['total'] == 48, res['byisbn'])

        res['ver'] = await pg.evaluate("""async () => {
          const t = await (await fetch('sw.js', {cache:'no-store'})).text();
          const m = t.match(/const VERSION = "([^"]+)"/);
          return m ? m[1] : '';
        }""")
        chk('SW 캐시 r29', res['ver'] == 'books-v3.3.0-r29', res['ver'])

        res['sheet'] = await pg.evaluate("""() => [parsePagesText('48쪽'), parsePagesText('1 v.'), parsePagesText(48)]""")
        chk('엑셀·숫자 칸', res['sheet'] == [48, 0, 48], res['sheet'])

        res['errs'] = [e for e in errs if 'favicon' not in e]
        chk('콘솔·페이지 에러 0', len(res['errs']) == 0, res['errs'])
        await ctx.close()
        await b.close()
    httpd.shutdown()
    print('\nRESULT', 'ALL PASS' if ok_all else 'SOME FAIL')
    json.dump(res, open(os.path.join(OUT, 'books_repo_report.json'), 'w'), ensure_ascii=False, indent=1)

asyncio.run(main())
