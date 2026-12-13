import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright

EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
BASE = '/workspace/work/luka-books-note/_r17'

CASES = [
  ['1 v. (unpaged)', 0], ['1v.', 0], ['1 v.', 0], ['1 vol.', 0],
  ['1책', 0], ['1책 ', 0], ['1 책', 0], ['1책.', 0], ['1책;', 0],
  ['1책:천연색삽화,', 0], ['1책(쪽수 없음)', 0], ['1책 (면수없음)', 0],
  ['2책 ', 0], ['3책', 0], ['4책', 0], ['6책', 0], ['3책.', 0],
  ['6 v', 0], ['3 v', 0], ['5 v', 0], ['436 v', 0], ['1冊', 0],
  ['책', 0], [' 책 ', 0], ['p.', 0], ['    p. ', 0], ['', 0], [None, 0],
  ['0p.', 0], ['DVD 1매(189분)', 0], ['DVD 1개(64분):', 0],
  ['2013.11.30p.', 0], ['2015.09p.', 0], ['2002p.', 0],
  ['아동6p.', 0], ['유아6p.', 0], ['문학8p.', 0],
  ['오디오북 1책(77분 20초)', 0], ['전자책 1책,', 0],
  ['[48] p.', 48], ['[48]p.', 48], ['[48] p. ', 48], ['[32] p.', 32],
  ['[30 p.]', 30], ['[40 p.]', 40], ['[31]p.', 31], ['[34]p', 34],
  ['[24] p.;', 24], ['[24] p. (일부접지)', 24], ['[100] p.', 100],
  ['[326] p.', 326], ['[149] p.', 149],
  ['48 p.', 48], ['48p', 48], ['48쪽', 48], ['48 쪽', 48],
  ['159p.', 159], ['159 p.', 159], ['176p.', 176], ['100p,', 100],
  ['258p,', 258], ['188p,', 188],
  ['1 v. : 48 p.', 48], ['1 v. : [48] p.', 48], ['1책 (48쪽)', 48], ['1책48쪽', 48],
  ['p.152', 152], ['p. 368', 368], ['p.614', 614], ['275.p', 275], ['168.p', 168],
  ['xi, 734 p.', 734], ['xxiv, 86 p.', 86], ['x,759 p.', 759], ['xvi, 759 p.', 759],
  ['vi, 309 p. ', 309], ['x, 1447, 13 p.', 13],
  ['62, [1]p.', 62], ['166,[10] p.', 166], ['[43], [7] p. ', 43],
  ['350 p., 도판 [12] p.', 350], ['151 p., [1]장 (접지) ', 151],
  ['48 p. ; 22 cm', 48], ['159', 159], ['144', 144], ['279', 279], [' 208 ', 208],
  ['1,234 p.', 1234], ['48', 48], [48, 48], ['48.0', 48], ['9999 p.', 9999],
  ['<b>48</b> p.', 48]
]


async def main():
    src = open(os.path.join(BASE, 'parse.js'), encoding='utf-8').read()
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        pg = await b.new_page()
        await pg.goto('about:blank')
        await pg.add_script_tag(content=src.replace('module.exports = { parsePagesText };', ''))
        got = await pg.evaluate('(cases) => cases.map(c => parsePagesText(c[0]))', CASES)
        bad = 0
        for (inp, exp), g in zip(CASES, got):
            if g != exp:
                bad += 1
                print('FAIL', json.dumps(inp, ensure_ascii=False), 'expected', exp, 'got', g)
        print(('ALL %d PASS' % len(CASES)) if bad == 0 else ('%d FAILED of %d' % (bad, len(CASES))))

        # 실제 서초 응답 코퍼스(984가지 쪽수 표기) — 0이 아닌 값/0인 값 분포와 이상값 점검
        corpus = json.load(open(os.path.join(BASE, 'pages_corpus.json'), encoding='utf-8'))
        rows = await pg.evaluate('(keys) => keys.map(k => [k, parsePagesText(k)])', list(corpus.keys()))
        odd = [(k, v) for k, v in rows if v == 0 and k.strip() not in ('', '책', ' 책 ', 'p.', '    p. ')]
        print('corpus: %d distinct, parsed 0 on %d' % (len(rows), len(odd)))
        for k, v in sorted(odd, key=lambda x: -corpus[x[0]])[:40]:
            print('  ZERO', corpus[k], json.dumps(k, ensure_ascii=False))
        big = [(k, v) for k, v in rows if v >= 1000]
        print('1000+ :', [(k, v) for k, v in sorted(big, key=lambda x: -x[1])[:15]])
        await b.close()

asyncio.run(main())
