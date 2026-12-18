# The start screen, in a real browser: a bare address builds nothing and asks for a seed;
# a seed typed there builds its world with a progress bar that keeps moving; the world is
# then listed on the start screen by name. Needs the site served on localhost:8000
# (python3 -m http.server 8000) and Playwright.  python3 tests/ui-start.py
import sys, time
from playwright.sync_api import sync_playwright
URL = 'http://localhost:8000/'
ok = True
def check(what, passed, detail=''):
    global ok
    ok = ok and passed
    print(('pass' if passed else 'FAIL'), what, detail)
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={'width': 412, 'height': 800}, device_scale_factor=2, is_mobile=True, has_touch=True).new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:200]))
    pg.goto(URL)
    time.sleep(3)
    check('a bare address shows the start screen', pg.is_visible('#start') and not pg.is_visible('#loading'))
    check('and builds nothing', '#seed' not in pg.url, pg.url)
    pg.fill('#startSeed', 'test')
    pg.click('#startForm button[type=submit]')
    seen, t0 = [], time.time()
    while time.time() - t0 < 300:
        s = pg.evaluate("(() => { const l = document.getElementById('loading'); return l.hidden ? null : document.getElementById('loadBar').style.width + ' ' + document.getElementById('loadLabel').textContent; })()")
        if s is None and seen: break
        if s and (not seen or seen[-1] != s): seen.append(s)
        time.sleep(0.05)
    check('the progress bar moves all through the build', len(seen) >= 40, f'{len(seen)} changes seen')
    anim = pg.evaluate("(() => { const b = document.getElementById('loadBar'); return [getComputedStyle(b, '::after').animationName, getComputedStyle(b.parentElement, '::after').animationName]; })()")
    check('and is animated between reports', anim == ['loadstripes', 'loadsweep'], str(anim))
    time.sleep(2)
    check('the world opens and the address names its seed', not pg.is_visible('#start') and 'seed=test' in pg.url, pg.url)
    pg.goto(URL)
    time.sleep(2.5)
    kept = pg.inner_text('#startKept')
    check('the start screen then lists that world', pg.is_visible('#start') and 'test' in kept, kept.replace('\n', ' | ')[:80])
    pg.click('#startKept button')
    time.sleep(6)
    check('and opens it from the list', not pg.is_visible('#start') and not pg.is_visible('#loading') and 'seed=test' in pg.url)
    # A kept world can be forgotten from the list: the first tap asks, the second forgets,
    # and with it goes the copy kept in the browser.
    pg.goto(URL); pg.reload()
    time.sleep(2.5)
    pg.click('#startKept button[data-forget="test"]'); time.sleep(0.3)
    asked = pg.inner_text('#startKept button[data-forget="test"]')
    still = 'test' in pg.evaluate("localStorage.getItem('worlds') || ''")
    pg.click('#startKept button[data-forget="test"]'); time.sleep(1.2)
    left = pg.evaluate("new Promise((res) => { const r = indexedDB.open('fantasy-worlds', 1); r.onsuccess = () => { const q = r.result.transaction('worlds').objectStore('worlds').getAllKeys(); q.onsuccess = () => res(q.result); }; r.onerror = () => res(['?']); })")
    check('a kept world is forgotten at the second tap, not the first', asked == 'Forget?' and still and 'test' not in pg.inner_text('#startKept') and 'test' not in (pg.evaluate("localStorage.getItem('worlds') || ''")), f'{asked} | {pg.inner_text("#startKept")[:60]}')
    check('and its copy in the browser goes with it', 'test' not in left, str(left))
    check('no errors on the page', not errs, str(errs[:3]))
    b.close()
sys.exit(0 if ok else 1)
