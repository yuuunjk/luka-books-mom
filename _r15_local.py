import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/luka-books-note'
PORT = 8797
OUT = '/workspace/work/luka-books-note/_r15'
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


SEED = """() => {
  localStorage.clear();
  const now = Date.now();
  const wish = [
    {id:'w1', title:'잠원 대출가능 책', author:'가', isbn:'9791111111111', createdAt:now-10, updatedAt:now-10},
    {id:'w2', title:'둘 다 대출중인 책', author:'나', isbn:'9792222222222', createdAt:now-9, updatedAt:now-9},
    {id:'w3', title:'반포 대출가능 책', author:'다', isbn:'9793333333333', createdAt:now-8, updatedAt:now-8},
    {id:'w4', title:'아직 확인 안 한 책', author:'라', isbn:'', createdAt:now-7, updatedAt:now-7}
  ];
  const lent = [
    {id:'l1', title:'빌린 잠원 책', author:'마', isbn:'9794444444444', lib:'wj', due:'2026-12-20', total:100, pages:100, createdAt:now-6, updatedAt:now-6},
    {id:'l2', title:'빌린 반포 책', author:'바', isbn:'9795555555555', lib:'bp', due:'2026-12-22', total:120, pages:120, createdAt:now-5, updatedAt:now-5},
    {id:'l3', title:'빌린 상호대차 책', author:'사', isbn:'9796666666666', lib:'il', due:'2026-12-28', total:140, pages:140, createdAt:now-4, updatedAt:now-4},
    {id:'l4', title:'빌린 곳 모르는 책', author:'아', isbn:'', lib:'', due:'', createdAt:now-3, updatedAt:now-3},
    {id:'l5', title:'빌린 기타 도서관 책', author:'자', isbn:'9797777777777', lib:'etc', due:'2026-12-30', total:160, pages:160, createdAt:now-2, updatedAt:now-2},
    {id:'l6', title:'빌린 곳 이상한 책', author:'차', isbn:'9798888888888', lib:'알수없음', due:'2026-12-31', total:180, pages:180, createdAt:now-1, updatedAt:now-1}
  ];
  localStorage.setItem('luka.mgr.store.v1', JSON.stringify({ v: 2, records: [], wish: wish, lent: lent }));
  const lib = {};
  lib['i:9791111111111'] = { t: now, d: { wj: { loan: '대출가능', pages: 88 }, bp: { loan: '대출중', pages: 88 }, others: [] } };
  lib['i:9792222222222'] = { t: now, d: { wj: { loan: '대출중', pages: 64 }, bp: { loan: '대출중', pages: 64 }, others: [] } };
  lib['i:9793333333333'] = { t: now, d: { wj: { loan: '대출중', pages: 72 }, bp: { loan: '대출가능', pages: 72 }, others: [] } };
  localStorage.setItem('luka.mgr.lib.v1', JSON.stringify(lib));
  localStorage.removeItem('luka.mgr.ui.v1');
}"""

CARDS = """() => ({
  n: [...document.querySelectorAll('#wishList .wish')].length,
  kinds: [...document.querySelectorAll('#wishList .wish')].map(c => c.dataset.kind || ''),
  titles: [...document.querySelectorAll('#wishList .wish .wtitle')].map(t => t.textContent),
  subs: [...document.querySelectorAll('#wishList .wish .wsub')].map(t => t.textContent),
  empty: (document.querySelector('#wishList .empty') || {}).textContent || '',
  wishChipsHidden: document.getElementById('wishChips').hidden,
  lentChipsHidden: document.getElementById('lentChips').hidden,
  wishChipOn: [...document.querySelectorAll('#wishChips .wchip.on')].map(b => b.dataset.f),
  lentChipOn: [...document.querySelectorAll('#lentChips .wchip.on')].map(b => b.dataset.f),
  lentChipText: [...document.querySelectorAll('#lentChips .wchip')].map(b => b.textContent.replace(/\\s+/g, ' ').trim())
})"""


async def cards(pg):
    return await pg.evaluate(CARDS)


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

        await pg.goto('http://127.0.0.1:%d/index.html?r15b=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(900)
        await pg.evaluate(SEED)
        await pg.goto('http://127.0.0.1:%d/index.html?r15b=2' % PORT, wait_until='load')
        await pg.wait_for_timeout(1200)
        await pg.evaluate("() => { window.__syncCount = 0; window.queueSync = () => { window.__syncCount++; }; }")

        # ---------- A. 찜 탭 기본 ----------
        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(600)
        res['wish_base'] = await cards(pg)
        await pg.click('#wishChips .wchip[data-f="avail"]')
        await pg.wait_for_timeout(400)
        res['wish_avail'] = await cards(pg)

        # ---------- B. 빌린 책 탭 — 5개 칩 ----------
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(500)
        res['lent_base'] = await cards(pg)

        # ---------- C. 각 칩 눌러 보기 (찜 필터 avail 은 걸린 채) ----------
        for f, want in [('bp', 1), ('wj', 1), ('il', 1), ('all', 6), ('etc', 2)]:
            await pg.click('#lentChips .wchip[data-f="%s"]' % f)
            await pg.wait_for_timeout(300)
            res['lent_' + f] = await cards(pg)

        # ---------- D. 두 필터가 서로 섞이지 않는지 (기타 칩 걸린 채 찜 탭 → 다시 빌린 탭) ----------
        await pg.click('#wishSeg button[data-k="wish"]')
        await pg.wait_for_timeout(400)
        res['wish_after_lent'] = await cards(pg)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(400)
        res['lent_after_wish'] = await cards(pg)

        # ---------- E. 새로고침 뒤 두 필터 유지 ----------
        await pg.reload(wait_until='load')
        await pg.wait_for_timeout(1300)
        res['reload_lent'] = await cards(pg)
        await pg.click('#wishSeg button[data-k="wish"]')
        await pg.wait_for_timeout(400)
        res['reload_wish'] = await cards(pg)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(300)
        await pg.click('#lentChips .wchip[data-f="all"]')
        await pg.wait_for_timeout(300)

        # ---------- F. 빌린 책 담기 — 쪽수 저장 ----------
        await pg.evaluate("() => openItem({ status: 'lent' })")
        await pg.wait_for_timeout(400)
        res['form_btn_text'] = await pg.evaluate("() => document.getElementById('btnCoverFind').textContent.trim()")
        await pg.fill('#fTitle', '쪽수 있는 빌린 책')
        await pg.fill('#fPages', '123')
        await pg.click('#fLib .chip[data-lib="wj"]')
        await pg.wait_for_timeout(200)
        await pg.click('#btnSave')
        await pg.wait_for_timeout(700)
        res['saved_pages'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.title === '쪽수 있는 빌린 책');
          return it ? {total: it.total, pages: it.pages, lib: it.lib} : null;
        }""")
        res['saved_card'] = await cards(pg)

        # 빈 화면에 쪽수 칸이 뜨는지 (고치기로 다시 열기)
        await pg.evaluate("""() => { const it = store.lent.find(x => x.title === '쪽수 있는 빌린 책');
          openItem({ item: { kind: 'lent', item: it }, status: 'lent' }); }""")
        await pg.wait_for_timeout(400)
        res['edit_pages'] = await pg.evaluate("() => document.getElementById('fPages').value")
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(250)

        # ---------- G. 찜 → 빌린 책 (쪽수 이어짐) ----------
        res['lend_from_wish'] = await pg.evaluate("""() => {
          const before = store.lent.length;
          lendFromWish('w1');
          const it = store.lent.slice(-1)[0];
          const out = { n: store.lent.length, before: before, title: it.title, total: it.total, pages: it.pages, lib: it.lib };
          closeSheet('sheetItem');
          return out;
        }""")
        await pg.wait_for_timeout(300)

        # ---------- H. 다 읽었어요 — 실제 쪽수로 기록 ----------
        res['to_done'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.title === '잠원 대출가능 책');
          if (!it) return { err: 'lent item missing' };
          const rBefore = store.records.length;
          lentToDone(it.id);
          const rec = store.records.filter(x => x.title === '잠원 대출가능 책').slice(-1)[0];
          return { added: store.records.length - rBefore, rec: rec ? { total: rec.total, pages: rec.pages, status: rec.status } : null };
        }""")
        # 쪽수 없는 빌린 책(도서관 정보 없는 책)도 0으로 안전한지
        res['to_done_no_pages'] = await pg.evaluate("""() => {
          const it = store.lent.find(x => x.title === '빌린 곳 모르는 책');
          if (!it) return { err: 'missing' };
          lentToDone(it.id);
          const rec = store.records.filter(x => x.title === '빌린 곳 모르는 책').slice(-1)[0];
          return rec ? { total: rec.total, pages: rec.pages } : null;
        }""")

        # ---------- I. 영어책 판별 ----------
        res['lang'] = await pg.evaluate("""() => {
          const nlEn = parseNl({ TITLE: "Charlotte's Web", AUTHOR: 'E. B. White', KDC: '843', PAGE: '184' }, '9780064400558');
          const nlKo = parseNl({ TITLE: '마당을 나온 암탉', AUTHOR: '황선미', KDC: '813', PAGE: '160' }, '');
          const nlEnNoKdc = parseNl({ TITLE: 'Magic Tree House #1', AUTHOR: 'Mary Pope Osborne', KDC: '', PAGE: '68' }, '');
          const gbEn = parseGoogleBooks({ volumeInfo: { title: 'Wonder', authors: ['R. J. Palacio'], language: 'en', pageCount: 315, industryIdentifiers: [{ type: 'ISBN_13', identifier: '9780375869020' }] } });
          const gbKo = parseGoogleBooks({ volumeInfo: { title: '아몬드', authors: ['손원평'], language: 'ko', pageCount: 264 } });
          const olEn = parseOL('9780064400558', { title: "Charlotte's Web", number_of_pages: 184, languages: [{ key: '/languages/eng' }] });
          const olKo = parseOL('', { title: '마당을 나온 암탉', number_of_pages: 160, languages: [{ key: '/languages/kor' }] });
          const scEn = parseSeocho({ title: 'The Wild Robot', author: 'Peter Brown', isbn: '9780316382431', page: '279', textLang: '영어', classNo: '843' }, '');
          const scKo = parseSeocho({ title: '마당을 나온 암탉', author: '황선미', isbn: '', page: '160', textLang: '한국어', classNo: '813' }, '');
          return {
            nlEn: nlEn && nlEn.lang, nlKo: nlKo && nlKo.lang, nlEnNoKdc: nlEnNoKdc && nlEnNoKdc.lang,
            gbEn: gbEn && gbEn.lang, gbKo: gbKo && gbKo.lang,
            olEn: olEn && olEn.lang, olKo: olKo && olKo.lang,
            scEn: scEn && scEn.lang, scKo: scKo && scKo.lang,
            nlEnTitle: nlEn && nlEn.title, nlEnPages: nlEn && nlEn.total
          };
        }""")

        # ---------- J. 화면 확인 ----------
        await pg.click('#tabbar .tab[data-tab="set"]')
        await pg.wait_for_timeout(500)
        res['ver'] = await pg.evaluate("() => document.getElementById('verTxt').textContent")

        for w, h, name in [(412, 915, '412'), (390, 844, '390'), (800, 1280, '800'), (1368, 855, '1368')]:
            await pg.set_viewport_size({'width': w, 'height': h})
            await pg.wait_for_timeout(450)
            await pg.click('#tabbar .tab[data-tab="wish"]')
            await pg.wait_for_timeout(300)
            await pg.click('#wishSeg button[data-k="lent"]')
            await pg.wait_for_timeout(350)
            res['ov_' + name] = await pg.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
            res['chips_w_' + name] = await pg.evaluate("() => { const b = document.getElementById('lentChips'); return [b.scrollWidth, b.clientWidth]; }")
            res['ovl_' + name] = await cards(pg)
        await pg.set_viewport_size({'width': 412, 'height': 915})
        await pg.wait_for_timeout(400)

        # ---------- 스크린샷 ----------
        await pg.click('#tabbar .tab[data-tab="wish"]')
        await pg.wait_for_timeout(300)
        await pg.click('#wishSeg button[data-k="lent"]')
        await pg.wait_for_timeout(300)
        await pg.click('#lentChips .wchip[data-f="all"]')
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r15_lent_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r15_lent_412.png'))

        res['errs'] = list(errs)
        await b.close()
    httpd.shutdown()

    print('==== 결과 ====')
    print(json.dumps(res, ensure_ascii=False, indent=1))

    chk('찜 탭 전체 4권', res['wish_base']['n'] == 4, res['wish_base']['n'])
    chk('찜 대출가능 필터 2권', res['wish_avail']['n'] == 2, res['wish_avail']['n'])
    chk('찜 탭에서 빌린 칩 숨김', res['wish_avail']['lentChipsHidden'] is True)
    chk('빌린 책 탭에 칩 보임', res['lent_base']['lentChipsHidden'] is False)
    chk('빌린 책 탭에서 찜 칩 숨김', res['lent_base']['wishChipsHidden'] is True)
    chk('빌린 책 칩 5개 문구·권수', res['lent_base']['lentChipText'] ==
        ['전체 6', '반포 1', '잠원 1', '상호대차 1', '기타 2'], res['lent_base']['lentChipText'])
    chk('빌린 책 기본 전체 6권', res['lent_base']['n'] == 6, res['lent_base']['n'])
    for f, want in [('bp', 1), ('wj', 1), ('il', 1), ('all', 6), ('etc', 2)]:
        got = res['lent_' + f]
        chk('빌린 칩 %s → %d권' % (f, want), got['n'] == want, got['n'])
        chk('빌린 칩 %s 표시 on' % f, got['lentChipOn'] == [f], got['lentChipOn'])
    chk('찜 필터는 기타 칩 걸린 채에도 avail 유지', res['wish_after_lent']['wishChipOn'] == ['avail'], res['wish_after_lent']['wishChipOn'])
    chk('찜 탭은 여전히 2권', res['wish_after_lent']['n'] == 2, res['wish_after_lent']['n'])
    chk('빌린 탭 기타 필터 유지', res['lent_after_wish']['n'] == 2 and res['lent_after_wish']['lentChipOn'] == ['etc'],
        res['lent_after_wish']['n'])
    chk('새로고침 뒤 빌린 기타 2권', res['reload_lent']['n'] == 2 and res['reload_lent']['lentChipOn'] == ['etc'], res['reload_lent']['n'])
    chk('새로고침 뒤 찜 avail 유지 2권', res['reload_wish']['n'] == 2 and res['reload_wish']['wishChipOn'] == ['avail'],
        res['reload_wish']['n'])
    chk('버튼 문구 = 정보 가져오기', res['form_btn_text'] == '정보 가져오기', res['form_btn_text'])
    chk('빌린 책 저장에 쪽수 123', res['saved_pages'] and res['saved_pages']['pages'] == 123 and res['saved_pages']['total'] == 123,
        res['saved_pages'])
    chk('카드에 123쪽 표시', any('123쪽' in s for s in res['saved_card']['subs']), res['saved_card']['subs'])
    chk('고치기로 열어도 쪽수 123', res['edit_pages'] == '123', res['edit_pages'])
    LF = res['lend_from_wish']
    chk('찜→빌린 책에 쪽수 88', LF['pages'] == 88 and LF['total'] == 88, LF)
    chk('찜→빌린 책이 잠원', LF['lib'] == 'wj', LF['lib'])
    TD = res['to_done']
    chk('다 읽었어요 → 기록 1건', TD.get('added') == 1, TD)
    chk('다 읽었어요 기록 쪽수 88 (1·0 아님)', TD.get('rec') and TD['rec']['pages'] == 88 and TD['rec']['total'] == 88, TD)
    chk('쪽수 없는 책은 0으로 안전', res['to_done_no_pages'] in ({'total': 0, 'pages': 0}, None), res['to_done_no_pages'])
    L = res['lang']
    chk('nl 영어책(KDC 있어도) en', L['nlEn'] == 'en', L)
    chk('nl 한글책 ko', L['nlKo'] == 'ko', L)
    chk('nl 영어책(KDC 없음) en', L['nlEnNoKdc'] == 'en', L)
    chk('googlebooks 영어 en / 한글 ko', L['gbEn'] == 'en' and L['gbKo'] == 'ko', L)
    chk('openlibrary 영어 en / 한글 ko', L['olEn'] == 'en' and L['olKo'] == 'ko', L)
    chk('seocho 영어 en / 한글 ko', L['scEn'] == 'en' and L['scKo'] == 'ko', L)
    chk('설정 판 = v1.0.0', res['ver'] == 'v1.0.0', res['ver'])
    for k in ['412', '390', '800', '1368']:
        chk('가로 넘침 0 (%s)' % k, res['ov_' + k][0] <= res['ov_' + k][1], res['ov_' + k])
        chk('빌린 칩 줄 넘침 없음 (%s)' % k, res['chips_w_' + k][0] <= res['chips_w_' + k][1] + 1, res['chips_w_' + k])
    chk('콘솔 에러 0', not res['errs'], res['errs'])
    print('ALL OK' if ok_all else 'SOME FAILED')


asyncio.run(main())
