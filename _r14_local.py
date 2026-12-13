import asyncio, json, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT = '/workspace/work/luka-books-note'
PORT = 8795
OUT = '/workspace/work/luka-books-note/_r14'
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


LENT_STATE = """() => store.lent.map(b => ({id:b.id, t:b.title, lib:b.lib, due:b.due}))"""
CHIPS = """() => [...document.querySelectorAll('#fLib .chip')].map(b => ({v:b.dataset.lib, n:b.textContent.trim(), on:b.classList.contains('on')}))"""
CARDS = """() => [...document.querySelectorAll('#wishList .wish')].map(c => ({
  t: (c.querySelector('.wtitle')||{}).textContent || '',
  tag: (c.querySelector('.libtag')||{}).textContent || '',
  sub: (c.querySelector('.wsub')||{}).textContent || ''
}))"""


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

        await pg.goto('http://127.0.0.1:%d/index.html?r14local=1' % PORT, wait_until='load')
        await pg.wait_for_timeout(1000)
        await pg.evaluate("""() => {
          localStorage.clear();
          window.__syncCount = 0; window.queueSync = () => { window.__syncCount++; };
        }""")
        await pg.goto('http://127.0.0.1:%d/index.html?r14local=2' % PORT, wait_until='load')
        await pg.wait_for_timeout(1000)
        await pg.evaluate("() => { window.__syncCount = 0; window.queueSync = () => { window.__syncCount++; }; }")

        # ---------- A. 빌린 책 담기 — 칩 노출 · 미선택 → 잠원 ----------
        await pg.evaluate("() => openItem({ status: 'lent' })")
        await pg.wait_for_timeout(300)
        res['A_visible'] = await pg.evaluate("() => !document.getElementById('fLibWrap').hidden")
        res['A_label'] = await pg.evaluate("() => document.querySelector('#fLibWrap > span').textContent.trim()")
        res['A_chips'] = await pg.evaluate(CHIPS)
        await pg.fill('#fTitle', '도서관 테스트 하나')
        await pg.click('#fLib .chip[data-lib="wj"]')
        await pg.wait_for_timeout(200)
        res['A_after_click'] = await pg.evaluate(CHIPS)
        await pg.click('#btnSave')
        await pg.wait_for_timeout(600)
        res['A_lent'] = await pg.evaluate(LENT_STATE)
        res['A_syncs'] = await pg.evaluate("() => window.__syncCount")

        # ---------- B. 목록 카드 배지 ----------
        await pg.evaluate("() => { ui.wishSeg = 'lent'; setTab('wish'); }")
        await pg.wait_for_timeout(600)
        res['B_cards'] = await pg.evaluate(CARDS)

        # ---------- C. 고치기로 다시 열기 — 저장된 값이 선택된 채 ----------
        rid = res['A_lent'][0]['id']
        await pg.evaluate("id => { const it = store.lent.find(x => x.id === id); openItem({ item: { kind: 'lent', item: it }, status: 'lent' }); }", rid)
        await pg.wait_for_timeout(400)
        res['C_chips'] = await pg.evaluate(CHIPS)

        # ---------- D. 다시 눌러 해제 → 반포 선택 → 저장 ----------
        await pg.click('#fLib .chip[data-lib="wj"]')
        await pg.wait_for_timeout(150)
        res['D_off'] = await pg.evaluate(CHIPS)
        await pg.click('#fLib .chip[data-lib="bp"]')
        await pg.wait_for_timeout(150)
        await pg.click('#btnSave')
        await pg.wait_for_timeout(500)
        res['D_lent'] = await pg.evaluate(LENT_STATE)

        # ---------- E. 기타 · 상호대차 ----------
        async def set_lib(v):
            it = await pg.evaluate("t => { const x = store.lent.find(y => y.title === t); return x ? x.id : ''; }", '도서관 테스트 하나')
            await pg.evaluate("id => { const it = store.lent.find(x => x.id === id); openItem({ item: { kind: 'lent', item: it }, status: 'lent' }); }", it)
            await pg.wait_for_timeout(300)
            await pg.click('#fLib .chip[data-lib="%s"]' % v)
            await pg.wait_for_timeout(150)
            await pg.click('#btnSave')
            await pg.wait_for_timeout(450)
            return await pg.evaluate(LENT_STATE)
        res['E_etc'] = await set_lib('etc')
        res['E_il'] = await set_lib('il')

        # ---------- F. 새로고침 뒤 유지 ----------
        await pg.goto('http://127.0.0.1:%d/index.html?r14local=3' % PORT, wait_until='load')
        await pg.wait_for_timeout(1200)
        await pg.evaluate("() => { ui.wishSeg = 'lent'; setTab('wish'); }")
        await pg.wait_for_timeout(600)
        res['F_lent'] = await pg.evaluate(LENT_STATE)
        res['F_cards'] = await pg.evaluate(CARDS)

        # ---------- G. 담을 곳을 바꾸면 칩이 숨는다 ----------
        await pg.evaluate("() => openItem({ status: 'lent' })")
        await pg.wait_for_timeout(250)
        await pg.click('#fStatus .chip[data-v="done"]')
        await pg.wait_for_timeout(200)
        res['G_done_hidden'] = await pg.evaluate("() => document.getElementById('fLibWrap').hidden")
        await pg.click('#fStatus .chip[data-v="lent"]')
        await pg.wait_for_timeout(200)
        res['G_lent_visible'] = await pg.evaluate("() => !document.getElementById('fLibWrap').hidden")
        await pg.click('#sheetItem .sheet-x')
        await pg.wait_for_timeout(200)

        # ---------- H. 이상한 시트 데이터 — 목록이 멈추지 않는지 ----------
        res['H'] = await pg.evaluate("""() => {
          const raw = [
            {id:'raw1', title:'알수없는 도서관 책', author:'저자', lib:'알수없음', due:'2026-12-28', createdAt:2, updatedAt:2},
            {id:'raw2', title:'빈 값 책', author:null, lib:null, due:null, createdAt:3, updatedAt:3},
            {id:'raw3', title:'기타 문자열 책', author:'저자', lib:'기타', due:'2026-13-40', createdAt:4, updatedAt:4},
            {id:'raw4', title:'대문자 코드 책', author:'저자', lib:'WJ', due:'', createdAt:5, updatedAt:5}
          ];
          store.lent = store.lent.concat(raw);   /* 정규화를 거치지 않은 원시 값 */
          let err = '';
          try { renderWish(); } catch (e) { err = String(e); }
          const cards = [...document.querySelectorAll('#wishList .wish')];
          return {
            err: err,
            n: cards.length,
            list: store.lent.map(x => ({t:x.title, lib:x.lib, label:(typeof libLabel === 'function' ? libLabel(x.lib) : '?')})),
            tags: cards.map(c => (c.querySelector('.libtag')||{}).textContent || ''),
            titles: cards.map(c => (c.querySelector('.wtitle')||{}).textContent || ''),
            empty: !!document.querySelector('#wishList .empty')
          };
        }""")

        # ---------- I. 상세 시트 배지 ----------
        res['I'] = await pg.evaluate("""() => out = (() => {
          const it = store.lent.find(x => x.id === 'raw1');
          openDetail('lent', 'raw1');
          const tags = [...document.querySelectorAll('#detailBody .detail-meta .tag')].map(t => t.textContent.trim());
          closeSheet('sheetDetail');
          return tags;
        })()""")

        # ---------- J. 넘침·에러 ----------
        for w, h, name in [(412, 915, '412'), (390, 844, '390'), (800, 1280, '800')]:
            await pg.set_viewport_size({'width': w, 'height': h})
            await pg.wait_for_timeout(500)
            res['ov_' + name] = await pg.evaluate("() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]")
        await pg.set_viewport_size({'width': 412, 'height': 915})
        await pg.wait_for_timeout(400)

        # ---------- 스크린샷 1: 담기 화면 칩 ----------
        await pg.evaluate("""() => {
          const it = store.lent.find(x => x.title === '도서관 테스트 하나');
          openItem({ item: { kind: 'lent', item: it }, status: 'lent' });
        }""")
        await pg.wait_for_timeout(500)
        await pg.evaluate("() => document.getElementById('fLibWrap').scrollIntoView({block:'center'})")
        await pg.wait_for_timeout(400)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r14_lib_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r14_form_412.png'))

        # ---------- 스크린샷 2: 빌린 책 목록 ----------
        await pg.evaluate("() => closeSheet('sheetItem')")
        await pg.wait_for_timeout(300)
        await pg.evaluate("() => { ui.wishSeg = 'lent'; setTab('wish'); }")
        await pg.wait_for_timeout(700)
        await pg.screenshot(path=os.path.join(DL, 'books_note_r14_list_412.png'))
        await pg.screenshot(path=os.path.join(OUT, 'r14_list_412.png'))

        res['errs'] = list(errs)
        await b.close()
    httpd.shutdown()

    print('==== 결과 ====')
    print(json.dumps(res, ensure_ascii=False, indent=1))

    chk('A 빌린 책일 때 칩 보임', res['A_visible'] is True)
    chk('A 물음 문구', res['A_label'] == '어느 도서관인가요?', res['A_label'])
    chk('A 칩 4개 · 기본 미선택', [c['n'] for c in res['A_chips']] == ['잠원', '반포', '상호대차', '기타']
        and not any(c['on'] for c in res['A_chips']), res['A_chips'])
    chk('A 잠원 누르면 선택', [c['v'] for c in res['A_after_click'] if c['on']] == ['wj'], res['A_after_click'])
    chk('A 저장 lib=wj', res['A_lent'] and res['A_lent'][0]['lib'] == 'wj', res['A_lent'])
    chk('A 시트 동기화 호출', res['A_syncs'] >= 1, res['A_syncs'])
    chk('B 카드에 🏛️ 잠원 배지', any('잠원' in c['tag'] for c in res['B_cards']), res['B_cards'])
    chk('C 고치기 재열기 — 잠원 선택됨', [c['v'] for c in res['C_chips'] if c['on']] == ['wj'], res['C_chips'])
    chk('D 다시 누르면 해제', not any(c['on'] for c in res['D_off']), res['D_off'])
    chk('D 반포로 저장', res['D_lent'][0]['lib'] == 'bp', res['D_lent'])
    chk('E 기타 저장 lib=etc', res['E_etc'][0]['lib'] == 'etc', res['E_etc'])
    chk('E 상호대차 저장 lib=il', res['E_il'][0]['lib'] == 'il', res['E_il'])
    chk('F 새로고침 뒤 유지', res['F_lent'] and res['F_lent'][0]['lib'] == 'il', res['F_lent'])
    chk('F 새로고침 뒤 배지', any('상호대차' in c['tag'] for c in res['F_cards']), res['F_cards'])
    chk('G 읽은 책이면 숨김', res['G_done_hidden'] is True)
    chk('G 빌린 책이면 다시 보임', res['G_lent_visible'] is True)
    H = res['H']
    chk('H 원시 값에도 렌더 안 멈춤', H['err'] == '', H['err'])
    chk('H 카드 5장 모두', H['n'] == 5 and not H['empty'], H['n'])
    chk('H 모르는 값은 그대로 배지', any('알수없음' in t for t in H['tags']), H['tags'])
    chk('H 기타 문자열 → 기타', any('기타' in t for t in H['tags']), H['tags'])
    chk('H 대문자 WJ → 잠원', any('잠원' in t for t in H['tags']), H['tags'])
    chk('H lib 없는 책은 배지 없음', sum(1 for t in H['tags'] if t == '') == 1, H['tags'])
    chk('I 상세 배지', any('알수없음' in t for t in res['I']), res['I'])
    for k in ['412', '390', '800']:
        chk('J 가로 넘침 0 (%s)' % k, res['ov_' + k][0] <= res['ov_' + k][1], res['ov_' + k])
    chk('콘솔 에러 0', not res['errs'], res['errs'])
    print('ALL OK' if ok_all else 'SOME FAILED')


asyncio.run(main())
