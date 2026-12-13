import asyncio, os, threading, functools, http.server, socketserver
os.environ['LD_LIBRARY_PATH'] = '/workspace/.wstmp/alllibs/usr/lib/x86_64-linux-gnu'
from playwright.async_api import async_playwright
EXE='/workspace/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
ROOT='/workspace/work/books-repo'; PORT=8843
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self,*a): pass
handler=functools.partial(Q,directory=ROOT)
socketserver.TCPServer.allow_reuse_address=True
httpd=socketserver.TCPServer(('127.0.0.1',PORT),handler)
threading.Thread(target=httpd.serve_forever,daemon=True).start()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path=EXE,args=['--no-sandbox'])
        pg=await (await b.new_context(viewport={'width':1368,'height':855})).new_page()
        await pg.goto('http://127.0.0.1:%d/index.html?dbg=1'%PORT, wait_until='load')
        await pg.wait_for_timeout(1200)
        await pg.evaluate("""() => {
          overlayOpen();
          showFill({ title: "Harvey Slumfenburger's Christmas Present", author:'John Burningham', isbn:'9781844288335', lang:'en', pages:48, total:48 }, {found:false});
          arAutoFillDraft();
        }""")
        await pg.wait_for_timeout(900)
        print(await pg.evaluate("""() => {
          const o=document.getElementById('overlay'), s=document.getElementById('sheet');
          const co=getComputedStyle(o), cs=getComputedStyle(s);
          return {oHidden:o.hidden, oDisplay:co.display, oZ:co.zIndex, oRect:o.getBoundingClientRect().toJSON(),
                  sDisplay:cs.display, sRect:s.getBoundingClientRect().toJSON(),
                  stepFill:document.getElementById('stepFill').hidden,
                  ar:document.getElementById('arInput').value,
                  scrollTop:o.scrollTop};
        }"""))
        await pg.screenshot(path=os.path.join(ROOT,'..','luka-books-note','_r18','dbg_modal.png'))
        await b.close()
asyncio.run(main())
