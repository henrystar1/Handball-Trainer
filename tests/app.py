import sys, json, asyncio
from playwright.async_api import async_playwright
# usage: app.py name w h "steps-json"   steps: [["goto","?x"],["click","#id"],["wait",ms],["shot","file"],["eval","js"],["tap",x,y]]
async def main():
    name, w, h, steps = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), json.loads(sys.argv[4])
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
        ctx = await b.new_context(viewport={'width': w, 'height': h}, has_touch=('touch' in name), device_scale_factor=1)
        pg = await ctx.new_page()
        logs = []
        pg.on('console', lambda m: logs.append(m.type + ': ' + m.text) if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: ' + str(e)))
        for st in steps:
            k = st[0]
            try:
                if k == 'goto': await pg.goto('http://localhost:8765/' + st[1])
                elif k == 'click': await pg.click(st[1], timeout=8000)
                elif k == 'wait': await pg.wait_for_timeout(st[1])
                elif k == 'shot': await pg.screenshot(path=st[1])
                elif k == 'eval': r = await pg.evaluate(st[1]); print('EVAL', json.dumps(r)[:800])
                elif k == 'tap': await pg.mouse.click(st[1], st[2])
                elif k == 'path':
                    pts = st[1]; await pg.mouse.move(*pts[0]); await pg.mouse.down()
                    for i in range(1, len(pts)):
                        for j in range(1, 6): await pg.mouse.move(pts[i-1][0]+(pts[i][0]-pts[i-1][0])*j/5, pts[i-1][1]+(pts[i][1]-pts[i-1][1])*j/5)
                    await pg.mouse.up()
                elif k == 'drag':
                    await pg.mouse.move(st[1], st[2]); await pg.mouse.down(); 
                    for i in range(1,11): await pg.mouse.move(st[1]+(st[3]-st[1])*i/10, st[2]+(st[4]-st[2])*i/10)
                    await pg.mouse.up()
            except Exception as e:
                print('STEP FAIL', st, str(e)[:300])
        for l in logs:
            if 'GPU stall' in l or 'PCFSoftShadowMap' in l or 'GL Driver' in l: continue
            print(l[:400])
        await b.close()
asyncio.run(main())
