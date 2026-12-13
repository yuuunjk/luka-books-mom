import asyncio, json, os
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright
EXE = '/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
async def main():
    src = open('parse.js', encoding='utf-8').read().replace('module.exports = { parsePagesText };', '')
    corpus = json.load(open('pages_corpus.json', encoding='utf-8'))
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
        pg = await b.new_page(); await pg.goto('about:blank')
        await pg.add_script_tag(content=src)
        rows = await pg.evaluate('(ks)=>ks.map(k=>[k, parseInt((String(k||"").match(/(\\d+)/)||[0,0])[1],10)||0, parsePagesText(k)])', list(corpus.keys()))
        diff = [(k, o, n) for k, o, n in rows if o != n]
        print('diff %d of %d' % (len(diff), len(rows)))
        for k, o, n in sorted(diff, key=lambda x: -corpus[x[0]]):
            print('  %5d  old=%-6s new=%-6s %s' % (corpus[k], o, n, json.dumps(k, ensure_ascii=False)))
asyncio.run(main())
