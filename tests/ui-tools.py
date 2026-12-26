"""What a game master takes away from the page: floor plans, pictures, notes, searches.
On a phone and on a wide page.  python3 tests/ui-tools.py [seed]  (needs the site at localhost:8000)"""
import sys, time, tempfile, os, struct
from playwright.sync_api import sync_playwright
SEED = sys.argv[1] if len(sys.argv) > 1 else 'test'
AT = 'http://localhost:8000/index.html'
n = bad = 0
def check(what, ok, more=''):
    global n, bad
    n += 1
    if not ok: bad += 1
    print(('ok   ' if ok else 'FAIL ') + what + (f'  [{more}]' if more and not ok else ''))
def png(path):
    with open(path, 'rb') as f: h = f.read(26)
    return struct.unpack('>II', h[16:24])
def pixels(pg, path):  # the picture as the page sees it: how much of it is not one flat colour
    import base64
    return pg.evaluate("""async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 120; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 120, 120); const p = g.getImageData(0, 0, 120, 120).data, s = new Set(); let clear = 0; for (let k = 0; k < p.length; k += 4) { s.add((p[k] >> 3) + ',' + (p[k + 1] >> 3) + ',' + (p[k + 2] >> 3)); if (p[k + 3] < 250) clear++; } return [s.size, clear]; }""", base64.b64encode(open(path, 'rb').read()).decode())
def run(p, tag, narrow, opts, tmp):
    b = p.chromium.launch(); c = b.new_context(accept_downloads=True, **opts); pg = c.new_page(); pg.set_default_timeout(60000); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    vis = lambda s: pg.is_visible(s)
    def tool(s):
        if narrow and not vis(s): pg.click('#trayBtn'); time.sleep(.2)
        pg.click(s); time.sleep(.3)
    def shut(): pg.keyboard.press('Escape'); time.sleep(.2)
    def go(hash_, ready): pg.evaluate("(h) => { location.hash = h; }", hash_); pg.wait_for_function(ready); time.sleep(1.2)
    def save(sel, name):
        with pg.expect_download() as d: pg.click(sel)
        f = os.path.join(tmp, f'{tag}-{name}.png'); d.value.save_as(f); time.sleep(.4)
        return d.value.suggested_filename, png(f), f
    # The cover: how many realms, and what the world checker is.
    pg.goto(AT); pg.wait_for_selector('#start:not([hidden])')
    words = pg.inner_text('.startmore')
    check(f'{tag}: the cover says what the world checker is for', 'World checker' in words and 'do not need it to play' in words, words)
    pg.fill('#startSeed', SEED); pg.select_option('#startRealms', '5'); pg.click('#startForm button[type=submit]')
    pg.wait_for_function("document.body.classList.contains('mapped') && document.getElementById('loading').hidden", timeout=180000); time.sleep(1.5)
    pg.click('#menuBtn'); told = pg.inner_text('#menuWorld')
    check(f'{tag}: five realms asked for are five realms, and the address keeps it', '5 realms' in told and '7E5' in pg.evaluate('location.hash').replace('~', '%7E') and pg.input_value('#seed') == SEED and pg.input_value('#menuRealms') == '5', told + pg.evaluate('location.hash'))
    shut()
    # Searching by kind.
    tool('#search')
    count = lambda q: (pg.fill('#q', q), time.sleep(.15), pg.evaluate("document.querySelectorAll('#results .res').length"))[2]
    got = {q: count(q) for q in ('castle', 'fort', 'mine', 'ruin', 'bridge')}
    check(f'{tag}: castles, forts, mines, ruins and bridges are found by those words', all(got.values()), str(got))
    check(f'{tag}: in the singular or the plural', count('bridges') == got['bridge'] and count('RUINS') == got['ruin'])
    check(f'{tag}: five castles at least, one to a realm', got['castle'] >= 5, str(got))
    check(f'{tag}: and nothing is found for nothing', count('qqzzqq') == 0 and 'Nothing' in pg.inner_text('#results'))
    pg.fill('#q', ''); pg.click('[data-find=ruin]'); time.sleep(.15)
    check(f'{tag}: a kind is a button too', pg.input_value('#q') == 'ruin' and pg.evaluate("document.querySelector('[data-find=ruin]').classList.contains('on')"))
    check(f'{tag}: what is found are buttons', pg.evaluate("[...document.querySelectorAll('#results .res')].every((e) => e.tagName === 'BUTTON' && e.type === 'button')"))
    pg.focus('#q'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowDown'); second = pg.evaluate("[...document.querySelectorAll('#results .res')].indexOf(document.activeElement)")
    pg.keyboard.press('Enter'); time.sleep(.8)
    check(f'{tag}: gone down by the arrows and taken by Enter', second == 1 and not vis('#pop') and pg.evaluate("location.hash").count('=') >= 1, str(second))
    # The fog.
    tool('#layers'); check(f'{tag}: the fog is a layer', pg.is_checked('[data-layer=fog]'))
    pg.click('[data-layer=fog]'); time.sleep(1.5); whole = pg.evaluate("document.getElementById('map').dataset.zoom"); pg.click('[data-layer=fog]'); time.sleep(1); back = pg.evaluate("document.getElementById('map').dataset.zoom")
    check(f'{tag}: cleared away, the page shows the whole land and not only what is known', float(whole) < float(back), f'{whole} {back}')
    shut()
    # Pictures of the map.
    tool('#exportBtn'); box = pg.evaluate("(() => { const c = document.getElementById('map'); return [c.width, c.height]; })()")
    name, size, f = save('[data-pic=view]', 'view'); shades, clear = pixels(pg, f)
    check(f'{tag}: this view is saved sharper than the page', size[0] >= box[0] * 1.2 and shades > 40 and clear == 0, f'{size} of {box}, {shades} shades')
    name, size, f = save('[data-pic=whole]', 'whole'); shades, clear = pixels(pg, f)
    check(f'{tag}: and the whole map larger than any page', max(size) >= 4000 and size[0] * size[1] <= 16.8e6 and shades > 40 and clear == 0, f'{size} {shades}')
    check(f'{tag}: the page is as it was after them', pg.evaluate("(() => { const c = document.getElementById('map'); return [c.width, c.height]; })()") == box); shut()
    # A town.
    go(f'#seed={SEED}~5&town=0', "document.body.classList.contains('sheet') && document.querySelector('#stats h2')")
    r = pg.evaluate("""(() => { const s = document.getElementById('stats').getBoundingClientRect(), p = document.getElementById('panel').getBoundingClientRect(), m = document.querySelector('.stage').getBoundingClientRect(), b = document.querySelector('.statblock'); return { w: innerWidth, sw: s.width, pw: p.width, sy: s.top, my: m.bottom, py: p.top, sb: s.bottom, cut: b.scrollHeight - b.clientHeight, over: document.getElementById('stats').scrollHeight - document.getElementById('stats').clientHeight, wide: document.documentElement.scrollWidth, cols: getComputedStyle(document.querySelector('.page')).columnCount }; })()""")
    if narrow: check(f'{tag}: a town is one column: the map, the particulars at their own height, the book', r['sw'] > r['w'] - 4 and r['pw'] > r['w'] - 4 and r['sy'] >= r['my'] - 1 and r['py'] >= r['sb'] - 1 and r['over'] <= 1 and r['wide'] <= r['w'] and r['cols'] in ('auto', '1'), str(r))
    else: check(f'{tag}: a town has its map beside its book', r['sw'] < r['w'] * .6, str(r))
    check(f'{tag}: a town may be made a home', vis('[data-act=home]') or pg.evaluate("!!document.querySelector('#panel [data-act=home]')"))
    pg.fill('textarea.note', 'The mayor owes us.')
    tool('#exportBtn'); name, size, f = save('[data-pic=whole]', 'town'); shades, clear = pixels(pg, f)
    check(f'{tag}: the whole town is saved', max(size) >= 3000 and shades > 30 and clear == 0, f'{size} {shades}'); shut()
    # A house in it.
    go(f'#seed={SEED}~5&town=0&b=3', "location.hash.includes('b=3') && document.querySelector('#stats .tabs')")
    if narrow:
        over = pg.evaluate("""(() => { const A = [...document.querySelectorAll('.statblock .acts .btn, .statblock .tabs button')].map((e) => e.getBoundingClientRect()), P = [...document.querySelectorAll('.statblock p, .statblock h2, .statblock .sub')].map((e) => e.getBoundingClientRect()); return A.filter((a) => P.some((p) => a.left < p.right && a.right > p.left && a.top < p.bottom - 1 && a.bottom > p.top + 1)).length; })()""")
        check(f'{tag}: no button lies over the words', over == 0, str(over))
    pg.fill('textarea.note', 'A door behind the barrels.')
    tool('#layers'); marks = pg.evaluate("[...document.querySelectorAll('#pop [data-layer]')].map((e) => e.dataset.layer + e.checked).join()")
    check(f'{tag}: a plan has its squares, its furniture and its names to show or not', 'squares' in marks and 'thingstrue' in marks and 'namestrue' in marks, marks)
    look = "document.getElementById('map').toDataURL().length"
    before = pg.evaluate(look); pg.click('[data-layer=squares]'); time.sleep(.4); ruled = pg.evaluate(look); pg.click('[data-layer=things]'); time.sleep(.4); empty = pg.evaluate(look); pg.click('[data-layer=things]'); time.sleep(.3)
    check(f'{tag}: and each changes the plan', len({before, ruled, empty}) == 3, f'{before} {ruled} {empty}'); shut()
    tool('#exportBtn'); name, size, f = save('[data-pic=floor]', 'floor'); shades, clear = pixels(pg, f)
    nx, ny = [int(x) for x in name[:-4].split(' ')[-1].split('x')]
    check(f'{tag}: a floor is saved in whole squares, and its name says how many', size[0] % nx == 0 and size[1] % ny == 0 and size[0] // nx == size[1] // ny and size[0] // nx >= 20 and shades > 12 and clear == 0, f'{name} {size} {shades}'); shut()
    pg.evaluate("document.getElementById('map').scrollIntoView()"); m = pg.evaluate("(() => { const r = document.getElementById('map').getBoundingClientRect(); return [r.x + r.width * .55, r.y + r.height * .45]; })()")
    pg.mouse.click(*m); time.sleep(.4); sel = pg.inner_text('#panel')
    check(f'{tag}: a room tapped says its size in feet', 'Selected:' in sel and 'feet' in sel, sel[:80])
    # Notes are where they were left, are told of, are the game master's own, and go into the file.
    go(f'#seed={SEED}~5&town=0', "!location.hash.includes('b=') && document.querySelector('textarea.note')")
    check(f'{tag}: a town keeps its note, and tells of its houses that have one', pg.input_value('textarea.note') == 'The mayor owes us.' and 'You have written of' in pg.inner_text('#panel'))
    pg.click('#playerBtn'); time.sleep(.5); check(f'{tag}: the players do not see them', pg.evaluate("document.querySelectorAll('textarea.note').length") == 0); pg.click('#playerBtn')
    pg.click('#menuBtn')
    with pg.expect_download() as d: pg.click('#notesSave')
    kept = open(d.value.path()).read(); check(f'{tag}: and both are in the file of notes', 'The mayor owes us.' in kept and 'behind the barrels' in kept and '"t0b3"' in kept); shut()
    # A village cannot be a home, and says why.
    v = pg.evaluate("(async () => { const { loadSavedWorld } = await import('/js/ui/store.js'); const w = await loadSavedWorld(new URLSearchParams(location.hash.slice(1)).get('seed')); const s = w && w.settlements.find((s) => s.tier === 'village'); return s ? [s.id, s.name] : null; })()")
    check(f'{tag}: the world is kept in the browser under its whole seed', bool(v))
    if v:
        v, called = v
        go(f'#seed={SEED}~5&town={v}', f"document.querySelector('#stats h2') && document.querySelector('#stats h2').textContent.trim() === {called!r} && document.querySelector('#panel .trust')")
        t = pg.inner_text('#panel .trust')
        check(f'{tag}: a village is no home, and says why and where to go', 'market town' in t and pg.evaluate("!document.querySelector('[data-act=home]')") and pg.evaluate("!!document.querySelector('#panel .trust [data-city]')"), t)
    # A route, and into a place on it.
    pg.evaluate(f"location.hash = '#seed={SEED}~5'"); time.sleep(1.5)
    ends = pg.evaluate("(async () => { const { loadSavedWorld } = await import('/js/ui/store.js'); const w = await loadSavedWorld(new URLSearchParams(location.hash.slice(1)).get('seed')); const c = w.settlements.filter((s) => s.tier === 'capital'); return c.slice(0, 2).map((s) => s.name); })()")
    tool('#zoomFit'); tool('#routeBtn')
    mid = pg.evaluate("(() => { const r = document.getElementById('map').getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; })()")
    done = False
    for a, z in (((.35, .5), (.62, .52)), ((.4, .45), (.7, .5)), ((.45, .55), (.6, .4)), ((.3, .55), (.55, .6))):
        for u, w in (a, z): pg.mouse.click(mid[0] + mid[2] * u, mid[1] + mid[3] * w); time.sleep(.5)
        if narrow and not vis('#panel') and vis('#gazTab'): pg.click('#gazTab'); time.sleep(.3)
        if pg.evaluate("!!document.querySelector('#panel dd [data-city]')"): done = True; break
        tool('#routeBtn') if pg.evaluate("document.getElementById('routeBtn').classList.contains('on')") else None
        tool('#routeBtn')
    check(f'{tag}: the places on a route are links', done, pg.inner_text('#panel')[:200] if vis('#panel') else '')
    if done:
        name = pg.inner_text('#panel dd [data-city] >> nth=0'); pg.click('#panel dd [data-city] >> nth=0'); pg.wait_for_function("document.body.classList.contains('sheet')"); time.sleep(.5)
        check(f'{tag}: and go straight into the place', pg.inner_text('#stats h2').strip() == name.strip(), name)
    check(f'{tag}: no errors on the page', not errs, '; '.join(errs)[:400])
    b.close()
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    run(p, 'phone', True, dict(viewport={'width': 412, 'height': 820}, device_scale_factor=2, has_touch=True, is_mobile=True), tmp)
    run(p, 'wide', False, dict(viewport={'width': 1280, 'height': 860}), tmp)
print(f'{bad} of {n} FAILED' if bad else f'all {n} checks passed'); sys.exit(1 if bad else 0)
