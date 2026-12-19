import sys, json, asyncio
from playwright.async_api import async_playwright
# usage: shot.py out.png "query" [w h] [times...]
async def main():
    out, query = sys.argv[1], sys.argv[2]
    w, h = int(sys.argv[3]) if len(sys.argv) > 3 else 1280, int(sys.argv[4]) if len(sys.argv) > 4 else 720
    times = [float(x) for x in sys.argv[5:]]
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        pg = await b.new_page(viewport={'width': w, 'height': h})
        logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text))
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        await pg.goto('http://localhost:8765/tests/view.html?' + query)
        try:
            await pg.wait_for_function('window.ready === true', timeout=60000)
        except Exception as e:
            print('TIMEOUT', e)
        info = await pg.evaluate('window.info')
        print(json.dumps(info)[:1500])
        if not times:
            await pg.screenshot(path=out)
        for k, t in enumerate(times):
            await pg.evaluate(f'show({t})')
            await pg.screenshot(path=out.replace('.png', f'_{k}.png'))
        for l in logs[:30]: print(l)
        await b.close()
asyncio.run(main())
