# The site opens and works with the network gone: the page, a saved world, a town.
#   python3 tests/ui-offline.py     (needs the site served on localhost:8000)
import sys
from playwright.sync_api import sync_playwright

fails = 0
def check(ok, msg):
    global fails
    print(('pass ' if ok else 'FAIL ') + msg)
    if not ok: fails += 1

READY = "() => document.getElementById('loading').hidden && document.body.classList.contains('mapped')"
with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(viewport={'width': 412, 'height': 800})
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    pg.goto('http://localhost:8000/#seed=test')
    pg.wait_for_function(READY, timeout=240000)
    pg.wait_for_function("() => navigator.serviceWorker && navigator.serviceWorker.controller", timeout=60000)
    kept = pg.evaluate("async () => { const c = await caches.open('world-files-v1'); return (await c.keys()).length; }")
    check(kept >= 140, f'the site\'s files are kept by the browser ({kept})')
    man = pg.evaluate("async () => (await (await fetch(document.querySelector('link[rel=manifest]').href)).json()).short_name")
    check(man == 'Worlds', 'the page links a manifest that can be read')
    pg.wait_for_timeout(1500)  # (the world is saved in the background)
    ctx.set_offline(True)
    pg.reload()
    try:
        pg.wait_for_function(READY, timeout=120000)
        check(True, 'with the network gone the page opens and shows its saved world')
    except Exception as e:
        check(False, f'with the network gone the page opens and shows its saved world ({str(e)[:80]})')
    pg.goto('http://localhost:8000/#seed=test&town=0')
    try:
        pg.wait_for_function("() => location.hash.includes('town=0') && document.querySelector('canvas').dataset.wait === '' && document.querySelector('#panel h2, #side h2, h2')", timeout=120000)
        check(True, 'with the network gone a town opens')
    except Exception as e:
        check(False, f'with the network gone a town opens ({str(e)[:80]})')
    side = pg.evaluate("document.body.innerText.length")
    check(side > 500, 'the town\'s page is written')
    check(not errs, f'no errors on the page ({errs[:2]})')
    b.close()
sys.exit(1 if fails else 0)
