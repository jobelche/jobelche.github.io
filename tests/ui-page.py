# The page itself, in a real browser, at a desk's width and at a phone's: the cover with
# nothing but the cover on it; the map of the world with the whole page, and its gazetteer
# a drawer; a town picked by its mark, with a card and the way in; a second tap, or a
# double-click, going in; tools that belong to the view; sheets that shut by their cross,
# by Escape and by a touch outside them; a route given up by Escape; the advice at the
# foot of the map going once the map has been moved. Needs the site served on
# localhost:8000 (python3 -m http.server 8000) and Playwright.  python3 tests/ui-page.py [seed]
import sys, time
from playwright.sync_api import sync_playwright
URL = 'http://localhost:8000/'
SEED = sys.argv[1] if len(sys.argv) > 1 else 'test'
ok = True
def check(what, passed, detail=''):
    global ok
    ok = ok and bool(passed)
    print(('pass' if passed else 'FAIL'), what, detail)
def ready(pg):
    pg.wait_for_function("document.getElementById('loading').hidden && document.body.classList.contains('mapped')", timeout=400000); time.sleep(1.5)
shown = lambda pg, sel: pg.evaluate("(s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && !e.hidden && e.getBoundingClientRect().width > 0; }", sel)
has = lambda pg, cls: pg.evaluate("(c) => document.body.classList.contains(c)", cls)
def middle(pg):
    return pg.evaluate("(() => { const r = document.getElementById('map').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()")
def inside(pg):
    # (The address changes once the town is laid out, which takes a slow machine some seconds.)
    try: pg.wait_for_function("location.hash.includes('town=')", timeout=20000)
    except Exception: pass
def find_town(pg):
    # (The finder puts the first city it lists in the middle of the map, and picks it. A city: a lesser town is not drawn until the map is brought closer.)
    pg.click('#search'); pg.fill('#q', 'a'); time.sleep(0.3)
    name = pg.evaluate("(() => { const r = [...document.querySelectorAll('#results .res')].find((e) => /capital|city/i.test(e.querySelector('small').textContent)); r.click(); return r.firstChild.textContent.trim(); })()")
    time.sleep(0.8)
    return name
def run(p, tag, opts, narrow):
    b = p.chromium.launch()
    pg = b.new_context(**opts).new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    pg.goto(URL); time.sleep(2.5)
    check(f'{tag}: the cover shows nothing but the cover', pg.is_visible('#start') and not shown(pg, 'header') and not shown(pg, '#tools') and not shown(pg, '#panel') and not shown(pg, '#gazTab'))
    pg.goto(URL + '#seed=' + SEED); pg.reload(); ready(pg)
    box = pg.evaluate("(() => { const r = document.getElementById('map').getBoundingClientRect(), h = document.querySelector('header').getBoundingClientRect(); return [r.width, innerWidth, h.height, r.height, innerHeight]; })()")
    check(f'{tag}: the map of the world has the whole page', not has(pg, 'drawer') and not shown(pg, '#panel') and abs(box[0] - box[1]) < 2 and box[3] > box[4] - box[2] - 2, str(box))
    check(f'{tag}: under a top bar of one line', box[2] <= 50, f'{box[2]} px')
    check(f'{tag}: with the tab of its gazetteer at its edge', shown(pg, '#gazTab'))
    check(f'{tag}: and advice at its foot', shown(pg, '#hint') and not pg.evaluate("document.getElementById('hint').classList.contains('gone')"), pg.inner_text('#hint'))
    if narrow:
        check(f'{tag}: the tools past the first two are folded away', not shown(pg, '#layers') and shown(pg, '#zoomIn') and shown(pg, '#trayBtn'))
        pg.click('#trayBtn'); time.sleep(0.3)
        check(f'{tag}: and unfolded by the third', shown(pg, '#layers') and shown(pg, '#search'))
        pg.click('#trayBtn'); time.sleep(0.2)
    else:
        check(f'{tag}: its tools are the map\'s', all(shown(pg, s) for s in ['#layers', '#search', '#routeBtn', '#legendBtn', '#exportBtn', '#helpBtn']) and not any(shown(pg, s) for s in ['#planBtn', '#findBtn', '#floorUp', '#backBtn']))
    # The gazetteer.
    pg.click('#gazTab'); time.sleep(0.5)
    check(f'{tag}: the tab opens the gazetteer', has(pg, 'drawer') and shown(pg, '#panel') and len(pg.inner_text('#panel h2')) > 1, pg.inner_text('#panel h2'))
    text = pg.inner_text('#panel')
    check(f'{tag}: which tells of the world and not of the page', 'Realms' in text and 'Drag to pan' not in text and 'tools on the left' not in text and 'Seed:' not in text)
    pg.click('#panel .drawerx'); time.sleep(0.4)
    check(f'{tag}: and its cross shuts it', not has(pg, 'drawer') and shown(pg, '#gazTab'))
    # Sheets: by Escape, by a touch outside (which picks nothing), by the cross.
    if narrow: pg.click('#trayBtn')
    pg.click('#layers'); time.sleep(0.3)
    was = pg.evaluate('location.hash')
    check(f'{tag}: a tool opens its sheet and is inked in', shown(pg, '#pop') and pg.evaluate("document.getElementById('layers').classList.contains('on')"))
    check(f'{tag}: whose boxes take the page\'s ink', pg.evaluate("getComputedStyle(document.querySelector('#pop input[type=checkbox]')).accentColor").replace(' ', '') in ('rgb(138,59,31)', '#8a3b1f'), pg.evaluate("getComputedStyle(document.querySelector('#pop input[type=checkbox]')).accentColor"))
    pg.keyboard.press('Escape'); time.sleep(0.3)
    check(f'{tag}: Escape shuts it', not shown(pg, '#pop'))
    if narrow: pg.click('#trayBtn')
    pg.click('#legendBtn'); time.sleep(0.3)
    mx, my = middle(pg)
    # (Outside the sheet: on a narrow page that is the strip of map to its left, under the tools.)
    if narrow: pg.touchscreen.tap(24, my + 200)
    else: pg.mouse.click(mx + 200, my + 150)
    time.sleep(0.4)
    check(f'{tag}: a touch outside shuts it, and picks nothing', not shown(pg, '#pop') and pg.evaluate('location.hash') == was and not shown(pg, '#card'), pg.evaluate('location.hash'))
    if narrow: pg.click('#trayBtn')
    pg.click('#helpBtn'); time.sleep(0.3)
    helped = pg.inner_text('#pop')
    pg.click('#pop .popx'); time.sleep(0.3)
    check(f'{tag}: the help says how the page is used, and its cross shuts it', 'Drag to move' in helped and not shown(pg, '#pop'))
    # A route is given up by Escape.
    if narrow: pg.click('#trayBtn')
    pg.click('#routeBtn'); time.sleep(0.3)
    on = pg.evaluate("document.getElementById('routeBtn').classList.contains('on')")
    pg.keyboard.press('Escape'); time.sleep(0.3)
    check(f'{tag}: a route being planned inks its tool in, and Escape gives it up', on and not pg.evaluate("document.getElementById('routeBtn').classList.contains('on')"))
    # A town: its card, and the ways in.
    if narrow: pg.click('#trayBtn')
    name = find_town(pg)
    card = pg.inner_text('#card') if shown(pg, '#card') else ''
    check(f'{tag}: a town picked has its card on the map, with the way in', name in card and 'Enter' in card, card.replace('\n', ' | '))
    if narrow: check(f'{tag}: the book stays shut on a narrow page until asked for', not has(pg, 'drawer') and 'More' in card)
    mx, my = middle(pg)
    if not narrow:
        # (Over the town's own mark, which is where its card is hung: a town need not stand in the middle of its hex.)
        hx, hy = pg.evaluate("(() => { const c = document.getElementById('card'), r = document.getElementById('map').getBoundingClientRect(); return [r.x + +c.dataset.ax, r.y + +c.dataset.ay]; })()")
        pg.mouse.move(hx + 1, hy + 1); pg.mouse.move(hx, hy); time.sleep(0.2)
        check(f'{tag}: the pointer is a hand over a town', pg.evaluate("document.getElementById('map').classList.contains('over')"))
    pg.evaluate("document.querySelector('#map').dispatchEvent(new WheelEvent('wheel', { deltaY: -240, clientX: %f, clientY: %f, bubbles: true, cancelable: true }))" % (mx, my)); time.sleep(1.3)
    check(f'{tag}: the advice goes once the map has been moved', pg.evaluate("document.getElementById('hint').classList.contains('gone')"))
    pg.click('#card button[data-city]'); time.sleep(2.5); ready(pg)
    check(f'{tag}: Enter on the card goes into the town', 'town=' in pg.evaluate('location.hash') and name in pg.inner_text('#stats h2'), pg.evaluate('location.hash'))
    # The town's own tools.
    if narrow: pg.click('#trayBtn'); time.sleep(0.2)
    check(f'{tag}: a town has a town\'s tools', all(shown(pg, s) for s in ['#planBtn', '#findBtn', '#townKeyBtn']) and not any(shown(pg, s) for s in ['#layers', '#routeBtn', '#floorUp']))
    # (No sign on the page is one of the system's pictographs: each is drawn.)
    signs = pg.evaluate("(() => { const re = /[\\u{1F000}-\\u{1FAFF}\\u{2600}-\\u{27BF}\\u{2B00}-\\u{2BFF}\\u{FE0F}]/u; return { typed: re.test(document.body.innerText), drawn: document.querySelectorAll('#panel svg.sign, #stats svg.sign').length }; })()")
    check(f'{tag}: a town\'s signs are drawn in ink, not typed', not signs['typed'] and signs['drawn'] > 0, str(signs))
    # (A town is first shown as a map, in the map's own ink; its view from the air is asked for, and put away again.)
    first = pg.evaluate("(JSON.parse(localStorage.getItem('layers') || '{}')).air")
    pg.click('#planBtn'); time.sleep(0.8)
    air = pg.evaluate("JSON.parse(localStorage.getItem('layers')).air")
    if narrow: pg.click('#trayBtn'); time.sleep(0.2)
    pg.click('#planBtn'); time.sleep(0.8)
    back = pg.evaluate("JSON.parse(localStorage.getItem('layers')).air")
    check(f'{tag}: its view from the air is asked for without leaving it', not first and air is True and back is False and 'town=' in pg.evaluate('location.hash'))
    if narrow: pg.click('#trayBtn'); time.sleep(0.2)
    pg.click('#planBtn'); time.sleep(0.5)
    if narrow: pg.click('#trayBtn'); time.sleep(0.2)
    pg.click('#findBtn'); time.sleep(0.4)
    first = pg.evaluate("(() => { const r = document.querySelector('#results .res'); const n = r ? r.textContent.trim() : ''; if (r) r.click(); return n; })()")
    time.sleep(0.8)
    check(f'{tag}: its finder finds a building and picks it', bool(first) and pg.inner_text('#stats h2').strip() in first, f"{first[:50]} | {pg.inner_text('#stats h2')}")
    pg.click('#stats button[data-b]'); time.sleep(1.5)
    check(f'{tag}: and the building is gone into', '&b=' in pg.evaluate('location.hash'))
    # (The plan as it is first shown lies beside the tools, not under them.)
    wall, reach = pg.evaluate("(() => { const c = document.getElementById('map'), t = document.getElementById('tools').getBoundingClientRect(), r = c.getBoundingClientRect(); return [+c.dataset.plan, t.right - r.left]; })()")
    check(f'{tag}: its plan lies clear of the tools', wall >= reach, f'wall at {wall} px, tools to {round(reach)} px')
    if narrow: pg.click('#trayBtn'); time.sleep(0.2)
    check(f'{tag}: a building has its floors and the way back, and no more', shown(pg, '#floorUp') and shown(pg, '#floorDown') and shown(pg, '#backBtn') and all(shown(pg, s) for s in ['#layers', '#exportBtn', '#helpBtn']) and not any(shown(pg, s) for s in ['#planBtn', '#findBtn', '#search', '#routeBtn']))
    pg.click('#backBtn'); time.sleep(1.5)
    check(f'{tag}: back to the street', 'town=' in pg.evaluate('location.hash') and '&b=' not in pg.evaluate('location.hash'))
    # The world's own sheet.
    pg.click('#menuBtn'); time.sleep(0.3)
    check(f'{tag}: the world\'s chip opens its sheet, with its seed', shown(pg, '#menu') and SEED in pg.inner_text('#menuWorld') and pg.input_value('#seed') == SEED, pg.inner_text('#menuWorld'))
    pg.keyboard.press('Escape'); time.sleep(0.3)
    check(f'{tag}: and Escape shuts that too', not shown(pg, '#menu'))
    # A second tap on a picked town, and a double-click on one, go in.
    pg.goto(URL + '#seed=' + SEED); pg.reload(); ready(pg)
    if narrow: pg.click('#trayBtn')
    find_town(pg)
    # (On its mark, which the card stands beside and says where it is.)
    tx, ty = pg.evaluate("(() => { const c = document.getElementById('card'), r = document.getElementById('map').getBoundingClientRect(); return [r.x + +c.dataset.ax, r.y + +c.dataset.ay]; })()")
    if narrow: pg.touchscreen.tap(tx, ty)
    else: pg.mouse.click(tx, ty)
    inside(pg); ready(pg)
    check(f'{tag}: a second tap on a picked town goes in', 'town=' in pg.evaluate('location.hash'), pg.evaluate('location.hash'))
    if not narrow:
        pg.goto(URL + '#seed=' + SEED); pg.reload(); ready(pg)
        find_town(pg)
        tx, ty = pg.evaluate("(() => { const c = document.getElementById('card'), r = document.getElementById('map').getBoundingClientRect(); return [r.x + +c.dataset.ax, r.y + +c.dataset.ay]; })()")
        pg.keyboard.press('Escape'); time.sleep(0.4)
        unpicked = not shown(pg, '#card')
        # (Letting it go shut the book, and the map did not move under the pointer for that.)
        pg.mouse.dblclick(tx, ty); inside(pg); ready(pg)
        check(f'{tag}: a double-click on a town goes straight in', unpicked and 'town=' in pg.evaluate('location.hash'), pg.evaluate('location.hash'))
    check(f'{tag}: no errors on the page', not errs, '; '.join(errs)[:400])
    b.close()
with sync_playwright() as p:
    run(p, 'desk', {'viewport': {'width': 1300, 'height': 850}}, False)
    run(p, 'phone', {'viewport': {'width': 412, 'height': 800}, 'device_scale_factor': 2, 'is_mobile': True, 'has_touch': True}, True)
sys.exit(0 if ok else 1)
