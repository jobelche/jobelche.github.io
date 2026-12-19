# Storylines on the page: the realm's news and the threads on the world's page, what is
# said on a town's page with whether it is so, and what is heard at a bar.
#   python3 tests/ui-stories.py [seed]     (needs the site served on localhost:8000)
import sys
from playwright.sync_api import sync_playwright

seed = sys.argv[1] if len(sys.argv) > 1 else 'test'
fails = 0
def check(ok, msg):
    global fails
    print(('pass ' if ok else 'FAIL ') + msg)
    if not ok: fails += 1

READY = "() => document.getElementById('loading').hidden && document.body.classList.contains('mapped')"
IN_TOWN = "() => document.querySelector('canvas').dataset.wait === '' && /town=/.test(location.hash)"
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for name, size in (('phone', {'width': 412, 'height': 800}), ('desktop', {'width': 1280, 'height': 800})):
        pg = b.new_page(viewport=size)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        pg.goto(f'http://localhost:8000/#seed={seed}')
        pg.wait_for_function(READY, timeout=240000)
        if pg.evaluate("!document.body.innerText.includes('Realms')"): pg.click('#gazTab')  # (the world's page is in the gazetteer, shut at first)
        pg.wait_for_function("() => document.body.innerText.includes('Realms')", timeout=20000)
        text = pg.evaluate("document.body.innerText")
        check('What is happening now' in text, f'{name}: the world\'s page tells what is happening now')
        n = pg.evaluate("document.querySelectorAll('details.thread').length")
        check(n >= 3, f'{name}: the world\'s page lists the threads ({n})')
        steps = pg.evaluate("Math.min(...[...document.querySelectorAll('details.thread')].map((d) => d.querySelectorAll('ol li').length))")
        check(steps >= 3, f'{name}: every thread has three steps or more ({steps})')
        check('{' not in text and '}' not in text, f'{name}: no line of the world\'s page has an unfilled slot')
        # a town a thread begins in
        town = pg.evaluate("(() => { const a = document.querySelector('details.thread ol li a[data-city]'); return a ? a.dataset.city : null; })()")
        check(town is not None, f'{name}: a thread names a town that can be gone to')
        pg.goto(f'http://localhost:8000/#seed={seed}&town={town}')
        pg.wait_for_function(IN_TOWN, timeout=120000)
        pg.wait_for_function("() => document.body.innerText.includes('Talk of the town')", timeout=30000)
        talk = pg.evaluate("document.querySelectorAll('ul.talk li').length")
        badges = pg.evaluate("document.querySelectorAll('ul.talk li .truth').length")
        check(talk >= 2 and badges == talk, f'{name}: the town\'s page has what is said, each with whether it is so ({talk})')
        check(pg.evaluate("document.body.innerText.includes('Threads that pass through here')"), f'{name}: the town\'s page shows the thread that passes through it')
        ttext = pg.evaluate("document.body.innerText")
        check('{' not in ttext and '}' not in ttext, f'{name}: no line of the town\'s page has an unfilled slot')
        # a link from a rumour or a thread goes somewhere
        went = pg.evaluate("(() => { const a = document.querySelector('ul.talk a[data-gohex], details.thread a[data-gohex]'); if (!a) return null; a.closest('details') && (a.closest('details').open = true); a.click(); return a.dataset.gohex; })()")
        if went is not None:
            pg.wait_for_timeout(800)
            check(pg.evaluate("!/town=/.test(location.hash)"), f'{name}: a place named in the talk can be gone to on the map')
        # a tavern of the town
        town = 0  # (the capital: it has inns)
        pg.goto(f'http://localhost:8000/#seed={seed}&town={town}')
        pg.wait_for_function(IN_TOWN, timeout=120000)
        pg.wait_for_function("() => document.querySelectorAll('a[data-b]').length > 3", timeout=30000)
        bid = pg.evaluate("(() => { const h = [...document.querySelectorAll('h3')].find((x) => /Inns/.test(x.textContent)), a = h && h.nextElementSibling ? h.nextElementSibling.querySelector('a[data-b]') : null; return a ? a.dataset.b : null; })()")
        if bid is not None:
            pg.goto(f'http://localhost:8000/#seed={seed}&town={town}&b={bid}')
            pg.wait_for_function("() => /b=/.test(location.hash) && document.body.innerText.includes('Menu')", timeout=60000)
            check(pg.evaluate("document.body.innerText.includes('Heard at the bar') && document.querySelectorAll('ul.talk li .truth').length >= 1"), f'{name}: a tavern\'s page has what is heard at its bar')
        else:
            print(f'note {name}: the town has no inn or tavern to try')
        check(not errs, f'{name}: no errors on the page ({errs[:2]})')
        pg.close()
    b.close()
sys.exit(1 if fails else 0)
