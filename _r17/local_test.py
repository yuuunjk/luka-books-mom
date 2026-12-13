import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/luka-books-note'
PORT = 8821
OUT = '/workspace/work/luka-books-note/_r17'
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


# 실제 서초 응답 그대로 — 해비 슬럼펜버거의 크리스마스 선물(9781844288335)
#   반포(AA) `1v.` · 양재(AE) `[48] p.` · 내곡(AH) `[48] p.`
HARVEY = {
    "result": {"code": "Y", "message": "SUCCESS"},
    "contents": {"totalCount": 3, "bookList": [
        {"title": "Harvey Slumfenburger's Christmas present", "author": "by John Burningham",
         "publisher": "Walker Books", "isbn": "9781844288335", "classNo": "843",
         "classNoLdesc": "문학", "classNoMdesc": "영미문학", "classNoSdesc": "소설", "textLang": "영어",
         "coverUrl": "https://bookthumb-phinf.pstatic.net/cover/039/628/03962826.jpg",
         "page": "1v.", "manageCode": "AA", "callNo": "F 843-16-267", "loanStatus": "대출가능",
         "workingStatus": "비치중", "returnPlanDate": "", "bookKey": "1"},
        {"title": "Harvey Slumfenburger's Christmas present", "author": "by John Burningham",
         "publisher": "Walker Books", "isbn": "9781844288335", "classNo": "843",
         "classNoLdesc": "문학", "classNoMdesc": "영미문학", "classNoSdesc": "소설", "textLang": "영어",
         "coverUrl": "https://bookthumb-phinf.pstatic.net/cover/039/628/03962826.jpg",
         "page": "[48] p.", "manageCode": "AE", "callNo": "F 843-B966h", "loanStatus": "대출가능",
         "workingStatus": "비치중", "returnPlanDate": "", "bookKey": "2"},
        {"title": "Harvey Slumfenburger's Christmas present", "author": "by John Burningham",
         "publisher": "Walker Books", "isbn": "9781844288335", "classNo": "843",
         "classNoLdesc": "문학", "classNoMdesc": "영미문학", "classNoSdesc": "소설", "textLang": "영어",
         "coverUrl": "https://bookthumb-phinf.pstatic.net/cove", "page": "[48] p.", "manageCode": "AH",
         "callNo": "F 843-B966ha", "loanStatus": "대출중", "workingStatus": "비치중",
         "returnPlanDate": "", "bookKey": "3"}
    ]}
}

# 표지가 없는 `[48] p.` 소장본 + 표지 있는 `1v.` 소장본 — 표지는 다른 소장본에서 빌려 오는지
COVER_BORROW = {
    "result": {"code": "Y"},
    "contents": {"totalCount": 2, "bookList": [
        {"title": "Test Coverless Forty Eight", "author": "by Someone", "isbn": "9788999999999",
         "classNo": "843", "textLang": "영어", "coverUrl": "https://bookthumb-phinf.pstatic.net/no-image.png",
         "page": "[48] p.", "manageCode": "AE", "callNo": "F 843-T1", "loanStatus": "대출가능", "bookKey": "11"},
        {"title": "Test Coverless Forty Eight", "author": "by Someone", "isbn": "9788999999999",
         "classNo": "843", "textLang": "영어", "coverUrl": "https://bookthumb-phinf.pstatic.net/cover/111/222/111222.jpg",
         "page": "1 v.", "manageCode": "AA", "callNo": "F 843-T2", "loanStatus": "대출가능", "bookKey": "12"}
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
        ctx = await b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        pg.on('console', lambda m: errs.append('console: ' + m.text) if m.type == 'error' else None)

        seocho_hits = {'n': 0}

        async def route(r):
            url = r.request.url
            if 'seocholib.or.kr' in url:
                seocho_hits['n'] += 1
                body = json.loads(r.request.post_data or '{}')
                kw = str(body.get('searchKeyword') or '')
                data = HARVEY if ('9781844288335' in kw or kw.lower().startswith('harvey')) else (COVER_BORROW if '9788999999999' in kw else
                                                             {"contents": {"totalCount": 0, "bookList": []}, "result": {"code": "Y"}})
                await r.fulfill(status=200, headers={'content-type': 'application/json', 'access-control-allow-origin': '*'}, body=json.dumps(data))
                return
            await r.continue_()

        await pg.route('**/*', route)

        # ---------- 1) 유닛: parsePagesText ----------
        await pg.goto('http://127.0.0.1:%d/index.html?r17u=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(900)
        got = await pg.evaluate('(ks) => ks.map(k => parsePagesText(k))', PW)
        exp = [0, 0, 0, 48, 48, 48, 152, 48, 734, 0, 0, 0, 0, 0, 48, 0]
        chk('parsePagesText 표', got == exp, {'got': got, 'exp': exp})
        chk('예전 파서와 다름 확인(1 v. → 0)', got[0] == 0 and got[1] == 0)
        res['unit'] = got

        # ---------- 2) seochoByIsbn: 반포 `1v.` 대신 `[48] p.` ----------
        res['seocho'] = await pg.evaluate("""async () => {
          const b = await seochoByIsbn('9781844288335');
          return b ? { title: b.title, total: b.total, isbn: b.isbn, cover: !!b.cover } : null;
        }""")
        chk('ISBN 조회 48쪽', res['seocho'] and res['seocho']['total'] == 48, res['seocho'])
        res['seocho_borrow'] = await pg.evaluate("""async () => {
          const b = await seochoByIsbn('9788999999999');
          return b ? { total: b.total, cover: !!b.cover } : null;
        }""")
        chk('쪽수 있는 소장본 고르고 표지는 다른 소장본에서', res['seocho_borrow'] == {'total': 48, 'cover': True}, res['seocho_borrow'])

        # seochoListByTitle — `1 v.` 소장본이 먼저 와도 48쪽을 잃지 않는지
        res['seocho_list'] = await pg.evaluate("""async () => {
          const l = await seochoListByTitle('Harvey Slumfenburger');
          return l.map(x => ({ t: x.title, pg: x.total }));
        }""")
        chk('제목 검색 결과 48쪽', res['seocho_list'] and res['seocho_list'][0]['pg'] == 48, res['seocho_list'])

        # lookupByIsbn 전체 사슬 (서초만 응답하도록 다른 소스는 실패)
        res['byisbn'] = await pg.evaluate("""async () => {
          const b = await lookupByIsbn('9781844288335', true);
          return b ? { title: b.title, total: b.total } : null;
        }""")
        chk('lookupByIsbn 48쪽', res['byisbn'] and res['byisbn']['total'] == 48, res['byisbn'])

        # 도서관 대출 조회(lookupLibrary)도 `1v.`를 1쪽으로 저장하지 않는지
        res['lib'] = await pg.evaluate("""async () => {
          const d = await lookupLibrary({ isbn: '9781844288335', title: 'Harvey Slumfenburger' }, true);
          return { wj: d.wj && d.wj.pages, bp: d.bp && d.bp.pages, others: d.others.length };
        }""")
        chk('도서관 캐시 쪽수 1 아님', (res['lib']['wj'] or 0) != 1 and (res['lib']['bp'] or 0) != 1, res['lib'])

        # ---------- 3) 폼: 1쪽이던 빌린 책 → 정보 가져오기 → 48쪽 → 저장 ----------
        res['form'] = await pg.evaluate("""async () => {
          localStorage.clear();
          const now = Date.now();
          const lent = [{ id:'l1', title:'Harvey Slumfenburger\\'s Christmas present', author:'John Burningham',
                          isbn:'9781844288335', lib:'bp', due:'2026-12-27', total:1, pages:1, lang:'en', genre:'picture',
                          createdAt:now-9, updatedAt:now-9 }];
          localStorage.setItem('luka.mgr.store.v1', JSON.stringify({v:2, records:[], wish:[], lent:lent}));
          /* 이 폰이 예전에 서초를 조회해 둔 캐시 — 반포 소장본은 `1v.`(1쪽)으로 저장돼 있었다 */
          localStorage.setItem('luka.mgr.lib.v1', JSON.stringify({'i:9781844288335': {t: now, d: {
            at: now, count: 3,
            wj: null,
            bp: { callNo:'F 843-16-267', shelf:'외국어 서가', loan:'대출가능', work:'비치중', due:'', key:'1', pages:48, title:'Harvey', isbn:'9781844288335' },
            others: [{ code:'AE', name:'양재', callNo:'F 843-B966h', shelf:'', loan:'대출가능', due:'', key:'2' }]
          }}}));
          return true;
        }""")
        await pg.goto('http://127.0.0.1:%d/index.html?r17f=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(1500)
        res['after_boot'] = await pg.evaluate("() => store.lent.map(x => ({id:x.id, total:x.total, pages:x.pages}))")
        chk('부팅 때 소급 복구(1쪽 → 48쪽)', res['after_boot'] and res['after_boot'][0]['total'] == 48, res['after_boot'])

        # 캐시에도 1쪽(권수 오파싱)만 있으면 그 1을 다시 쓰지 않는다 — 쪽수 없음으로
        res['poison'] = await pg.evaluate("""() => {
          const it = store.lent[0];
          it.total = 1; it.pages = 1; saveStore();
          const c = JSON.parse(localStorage.getItem('luka.mgr.lib.v1'));
          c['i:9781844288335'].d.bp.pages = 1;
          c['i:9781844288335'].d.others = [];
          localStorage.setItem('luka.mgr.lib.v1', JSON.stringify(c));
          const n = recoverPages(true);
          return { n: n, total: it.total, shown: itemPages(it) };
        }""")
        chk('1쪽 캐시로는 복구하지 않음', res['poison']['n'] == 0 and res['poison']['shown'] == 0, res['poison'])

        # 다시 1쪽으로 되돌린 뒤, 고치기 → 정보 가져오기 → 저장
        await pg.evaluate("() => { const it = store.lent[0]; it.total = 1; it.pages = 1; saveStore(); renderAll(); }")
        await pg.evaluate("() => { const it = store.lent.find(x => x.id === 'l1'); openItem({ item: { kind:'lent', item: it }, status:'lent' }); }")
        await pg.wait_for_timeout(500)
        res['form_before'] = await pg.evaluate("() => document.getElementById('fPages').value")
        await pg.evaluate("() => { window.__syncCount = 0; window.queueSync = () => { window.__syncCount++; }; }")
        await pg.click('#btnCoverFind')
        await pg.wait_for_timeout(1800)
        res['form_after'] = await pg.evaluate("() => document.getElementById('fPages').value")
        chk('정보 가져오기로 폼에 48', res['form_after'] == '48', {'before': res['form_before'], 'after': res['form_after']})
        await pg.click('#btnSave')
        await pg.wait_for_timeout(700)
        res['saved'] = await pg.evaluate("() => store.lent.map(x => ({id:x.id, total:x.total, pages:x.pages, ar:x.ar}))")
        chk('저장된 쪽수 48', res['saved'] and res['saved'][0]['total'] == 48, res['saved'])
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(1500)
        res['reload'] = await pg.evaluate("() => store.lent.map(x => x.total)")
        chk('새로고침 뒤에도 48', res['reload'] == [48], res['reload'])

        # 예전 캐시가 1쪽이면 쪽수 없음으로 돌려주고, 강제 조회는 48쪽을 다시 받아 온다
        res['stale_cache'] = await pg.evaluate("""async () => {
          const now = Date.now();
          localStorage.setItem('luka.mgr.isbn.v1', JSON.stringify({'9781844288335': {t: now, d: {
            title: 'Harvey Slumfenburger\\'s Christmas present', total: 1, cover: 'https://x/y.jpg' }}}));
          const c = getIsbnCached('9781844288335');
          const soft = await lookupByIsbn('9781844288335', false);
          const hard = await lookupByIsbn('9781844288335', true);
          return { cached: c && c.total, soft: soft && soft.total, hard: hard && hard.total };
        }""")
        chk('1쪽 캐시는 쪽수 없음 · 강제 조회는 48쪽', res['stale_cache'] == {'cached': 0, 'soft': 0, 'hard': 48}, res['stale_cache'])

        # ---------- 4) 빌린 책 카드·상세에 48쪽 ----------
        await pg.evaluate("() => { setTab('wish'); ui.wishSeg = 'lent'; saveUi(); renderAll(); }")
        await pg.wait_for_timeout(600)
        res['card'] = await pg.evaluate("""() => {
          const c = document.querySelector('#wishList .wish');
          return c ? c.textContent.replace(/\\s+/g, ' ').trim() : '';
        }""")
        chk('카드에 48쪽', '48쪽' in res['card'], res['card'])
        res['detail'] = await pg.evaluate("""() => {
          openDetail('lent', 'l1');
          const t = document.getElementById('detailBody').textContent.replace(/\\s+/g, ' ').trim();
          closeSheet('sheetDetail');
          return t;
        }""")
        chk('상세에 48쪽', '48쪽' in res['detail'], res['detail'])

        # 1쪽짜리는 「1쪽」으로 보이지 않게 (쪽수 없음)
        res['one_page'] = await pg.evaluate("""() => {
          const now = Date.now();
          store.lent.push(normLent({ id:'l9', title:'Zyx 쪽수 모르는 책', author:'', isbn:'', due:'2026-12-28',
                                     total:1, pages:1, createdAt:now, updatedAt:now }));
          saveStore(); renderAll();
          const c = [...document.querySelectorAll('#wishList .wish')].find(x => /Zyx 쪽수 모르는/.test(x.textContent));
          return c ? c.textContent.replace(/\\s+/g, ' ').trim() : '';
        }""")
        chk('1쪽은 쪽수 없음으로 표시', '1쪽' not in res['one_page'], res['one_page'])

        # ---------- 5) 화면 크기·넘침·스크린샷 ----------
        res['ver'] = await pg.evaluate("() => document.getElementById('verTxt').textContent")
        chk('화면 판 v1.0.0', res['ver'] == 'v1.0.0', res['ver'])
        for w, h, k in [(412, 915, '412'), (390, 844, '390'), (800, 1280, '800'), (1368, 855, '1368')]:
            await pg.set_viewport_size({'width': w, 'height': h})
            await pg.wait_for_timeout(350)
            await pg.click('#tabbar .tab[data-tab="wish"]')
            await pg.wait_for_timeout(250)
            await pg.click('#wishSeg button[data-k="lent"]')
            await pg.wait_for_timeout(350)
            res['ov_' + k] = await pg.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
            chk('넘침 없음 %s' % k, res['ov_' + k][0] <= res['ov_' + k][1], res['ov_' + k])
        await pg.set_viewport_size({'width': 412, 'height': 915})
        await pg.wait_for_timeout(400)
        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(250)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r17_lent_pages_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r17_lent_pages_412.png'))

        # ---------- 6) 서비스워커 캐시 이름 ----------
        res['sw'] = await pg.evaluate("""async () => {
          const r = await fetch('sw.js', {cache:'no-store'});
          const t = await r.text();
          const m = t.match(/const CACHE = '([^']+)'/);
          return m ? m[1] : '';
        }""")
        chk('SW 캐시 r17', res['sw'] == 'books-note-v1.0.0-r17', res['sw'])

        res['errs'] = [e for e in errs if 'favicon' not in e]
        chk('콘솔·페이지 에러 0', len(res['errs']) == 0, res['errs'])

        # 시작 복구가 도서관 캐시 없이도 ISBN 캐시로 채우는지
        res['isbn_cache_recover'] = await pg.evaluate("""() => {
          localStorage.clear();
          const now = Date.now();
          localStorage.setItem('luka.mgr.store.v1', JSON.stringify({v:2, records:[], wish:[], lent:[
            {id:'l2', title:'Test Coverless Forty Eight', author:'by Someone', isbn:'9788999999999',
             lib:'', due:'', total:0, pages:0, createdAt:now, updatedAt:now}]}));
          localStorage.setItem('luka.mgr.isbn.v1', JSON.stringify({'9788999999999': {t: now, d:{title:'Test Coverless Forty Eight', total:48, cover:'https://x/y.jpg'}}}));
          return true;
        }""")
        await pg.goto('http://127.0.0.1:%d/index.html?r17g=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(1400)
        res['isbn_recover'] = await pg.evaluate("() => store.lent.map(x => x.total)")
        chk('ISBN 캐시로 0쪽 → 48쪽 복구', res['isbn_recover'] == [48], res['isbn_recover'])

        # 읽은 책도 캐시에서 전체 쪽수만 채우고, 읽는 중인 책의 읽은 쪽수는 건드리지 않는다
        res['rec_recover'] = await pg.evaluate("""() => {
          const now = Date.now();
          store.records.push(normRecord({ id:'r1', title:'Test Coverless Forty Eight', author:'', isbn:'9788999999999',
                                          total:1, pages:1, status:'done', createdAt:now, updatedAt:now }));
          store.records.push(normRecord({ id:'r2', title:'Test Coverless Forty Eight', author:'', isbn:'9788999999999',
                                          total:0, pages:3, status:'reading', createdAt:now, updatedAt:now }));
          saveStore();
          recoverPages(true);
          return store.records.map(r => ({id:r.id, total:r.total, pages:r.pages}));
        }""")
        chk('읽은 책도 쪽수 복구 · 읽는 중 진행은 그대로',
            res['rec_recover'] == [{'id': 'r1', 'total': 48, 'pages': 48}, {'id': 'r2', 'total': 48, 'pages': 3}], res['rec_recover'])

        await ctx.close()
        await b.close()
    httpd.shutdown()
    print('\nRESULT', 'ALL PASS' if ok_all else 'SOME FAIL', '| seocho calls:', seocho_hits['n'])
    json.dump(res, open(os.path.join(OUT, 'local_report.json'), 'w'), ensure_ascii=False, indent=1)

asyncio.run(main())
