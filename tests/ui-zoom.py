# Browser check: zoom steps between building, town and map by the − button, the wheel
# and a two-finger pinch, and a new world loads after visiting a building.
# Needs Python Playwright and the site served at http://localhost:8000 (python3 -m http.server).
# Run: python3 tests/ui-zoom.py
import asyncio
from playwright.async_api import async_playwright
def lvl(h): return 'building' if '&b=' in h else 'town' if ('town=' in h or 'place=' in h) else 'map'
async def ready(pg):
    # (Until a world is on the page: the loading screen is hidden before it is first shown, too.)
    await pg.wait_for_function("document.getElementById('loading').hidden && document.body.classList.contains('mapped')", timeout=400000); await pg.wait_for_timeout(1200)
async def run(b, device, tag, p):
    ctx = await b.new_context(**(p.devices[device] if device else {'viewport': {'width': 1300, 'height': 850}})); pg = await ctx.new_page()
    errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type=='error' and 'TUNNEL' not in m.text and errs.append(m.text))
    await pg.goto('http://localhost:8000/#seed=test&town=5&b=12'); await ready(pg)
    seq = [lvl(await pg.evaluate('location.hash'))]
    for k in range(40):
        await pg.click('#zoomOut'); await pg.wait_for_timeout(200)
        l = lvl(await pg.evaluate('location.hash'))
        if l != seq[-1]: seq.append(l)
    print(tag, 'minus button:', ' > '.join(seq), errs[:2]); assert seq == ['building', 'town', 'map'] and not errs
    # wheel
    await pg.goto('http://localhost:8000/#seed=test&town=5&b=14'); await pg.reload(); await ready(pg)
    box = await pg.evaluate("(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    seq = [lvl(await pg.evaluate('location.hash'))]
    for k in range(120):
        await pg.evaluate("([x, y]) => document.querySelector('canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, clientX: x, clientY: y, bubbles: true, cancelable: true }))", box)
        await pg.wait_for_timeout(40)
        l = lvl(await pg.evaluate('location.hash'))
        if l != seq[-1]: seq.append(l)
    print(tag, 'wheel out:', ' > '.join(seq), errs[:2]); assert seq == ['building', 'town', 'map'] and not errs
    # a real two-finger pinch out of a building
    if device:
        await pg.goto('http://localhost:8000/#seed=test&town=5&b=16'); await pg.reload(); await ready(pg)
        # (Both fingers on the map, clear of its buttons: beside a town's or a building's page it is narrower than the screen.)
        cx, cy, far = await pg.evaluate("(() => { const r = document.querySelector('canvas').getBoundingClientRect(), t = document.querySelector('.tools').getBoundingClientRect(), x0 = Math.max(r.x, t.right) + 24, x1 = r.right - 8; return [(x0 + x1) / 2, r.y + r.height / 2, Math.floor(Math.min(120, (x1 - x0) / 2))]; })()")
        cdp = await ctx.new_cdp_session(pg)
        seq = [lvl(await pg.evaluate('location.hash'))]
        for g in range(5):
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': cx - far, 'y': cy, 'id': 0}, {'x': cx + far, 'y': cy, 'id': 1}]})
            for d in range(far, 14, -6):
                await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': cx - d, 'y': cy, 'id': 0}, {'x': cx + d, 'y': cy, 'id': 1}]}); await pg.wait_for_timeout(16)
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await pg.wait_for_timeout(400)
            l = lvl(await pg.evaluate('location.hash'))
            if l != seq[-1]: seq.append(l)
        print(tag, 'pinch out:', ' > '.join(seq), errs[:2]); assert seq == ['building', 'town', 'map'] and not errs
    # A town is never shown beyond what is drawn of it: zoomed out as far as it goes and
    # dragged hard every way, the view's corner stays inside the town's drawn ground.
    await pg.goto('http://localhost:8000/#seed=test&town=5'); await pg.reload(); await ready(pg)
    box = await pg.evaluate("(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
    worst = 0
    for k in range(3):
        await pg.evaluate("([x, y]) => document.querySelector('canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: 120, clientX: x, clientY: y, bubbles: true, cancelable: true }))", box); await pg.wait_for_timeout(60)
    for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1)]:
        await pg.mouse.move(box[0], box[1]); await pg.mouse.down(); await pg.mouse.move(box[0] + dx * 90, box[1] + dy * 90, steps=6); await pg.mouse.up(); await pg.wait_for_timeout(120)
        worst = max(worst, float(await pg.evaluate("document.querySelector('canvas').dataset.edge || '9'")))
    print(tag, 'a town stays inside its drawn ground:', worst, lvl(await pg.evaluate('location.hash')), errs[:2]); assert worst <= 1.0 and lvl(await pg.evaluate('location.hash')) == 'town' and not errs
    # The map goes only so close (data/marks.json, "deepest"), and stays a map there.
    # (From a page of its own: going there from the town would only bring the map back to it, close up.)
    await pg.goto('about:blank'); await pg.goto('http://localhost:8000/#seed=test'); await ready(pg)
    ahead = 0
    for k in range(30):
        await pg.click('#zoomIn'); await pg.wait_for_timeout(120 if ahead else 350)
        # (Short of the close-up, and the map lying still: the country it is coming to is laid out ahead.)
        zz = float(await pg.evaluate("document.querySelector('canvas').dataset.zoom || '0'"))
        if not ahead and 9 <= zz < 22:
            try: await pg.wait_for_function("+(document.querySelector('canvas').dataset.ahead || 0) >= 2", timeout=60000)
            except Exception: pass
            ahead = int(await pg.evaluate("document.querySelector('canvas').dataset.ahead || '0'"))
    print(tag, 'districts laid out ahead of the close-up:', ahead); assert ahead >= 2
    z = float(await pg.evaluate("document.querySelector('canvas').dataset.zoom || '0'"))
    print(tag, 'the map goes this close, in pixels to the mile:', z, lvl(await pg.evaluate('location.hash')), errs[:2]); assert 60 <= z <= 100.5 and lvl(await pg.evaluate('location.hash')) == 'map' and not errs
    # a new world after having been inside a building
    await pg.goto('http://localhost:8000/#seed=test&town=5&b=12'); await pg.reload(); await ready(pg)
    await pg.click('#menuBtn'); await pg.click('#random'); await pg.wait_for_timeout(800); await ready(pg)
    print(tag, 'new world after a building:', await pg.evaluate('location.hash'), errs[:2]); assert not errs
    await ctx.close()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        await run(b, None, 'desktop', p); await run(b, 'Pixel 5', 'phone', p)
        await b.close()
asyncio.run(main())
