# At the table: the players' view hides the secrets, notes go to a file and come back, a
# great city's lists are folded, and a phone's buttons are big enough for a thumb.
#   python3 tests/ui-table.py [seed]     (needs the site served on localhost:8000)
import sys, json
from playwright.sync_api import sync_playwright
seed = sys.argv[1] if len(sys.argv) > 1 else 'test'
fails = 0
def check(ok, msg):
    global fails
    print(('pass ' if ok else 'FAIL ') + msg)
    if not ok: fails += 1
READY = "() => document.getElementById('loading').hidden && document.body.classList.contains('mapped')"
IN_TOWN = "() => !document.querySelector('canvas').dataset.wait && /town=/.test(location.hash) && document.body.innerText.includes('Talk of the town')"
TEXT = "document.getElementById('stats').textContent + document.getElementById('panel').textContent"
with sync_playwright() as pw:
    b = pw.chromium.launch(); ctx = b.new_context(**{**pw.devices['Pixel 5'], 'accept_downloads': True}); pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    pg.goto(f'http://localhost:8000/#seed={seed}'); pg.wait_for_function(READY, timeout=240000)
    small = lambda: pg.evaluate("[...document.querySelectorAll('button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.height < 40 || r.width < 40) && !e.matches('.cardx, .linkish, .popx'); }).map((e) => e.id || e.textContent.trim())")
    check(not small(), f'every button on the map is 40 px or more ({small()})')
    z = float(pg.evaluate("document.querySelector('canvas').dataset.zoom")); pg.click('#zoomOut'); pg.wait_for_timeout(700)
    check(float(pg.evaluate("document.querySelector('canvas').dataset.zoom")) < z, 'the whole land is a press of the minus away from the opening view')
    # the world's page
    pg.click('#gazTab'); pg.wait_for_function("() => document.getElementById('panel').textContent.includes('Realms')")
    check('Threads' in pg.evaluate(TEXT), "the world's page has its threads for the game master")
    pg.click('#playerBtn'); pg.wait_for_timeout(300); t = pg.evaluate(TEXT)
    check('Realms' in t and 'Threads' not in t and 'What is happening now' not in t, "in the players' view it has its realms, and not its threads or news")
    pg.click('#playerBtn')
    town = 0
    pg.goto(f'http://localhost:8000/#seed={seed}&town={town}'); pg.wait_for_function(IN_TOWN, timeout=120000)
    check(not small(), f"every button on a town's page is 40 px or more ({small()})")
    n = pg.evaluate("document.querySelectorAll('details.fold').length"); shown = pg.evaluate("[...document.querySelectorAll('#panel a[data-b]')].filter((a) => a.offsetParent && a.getClientRects().length && !a.closest('details:not([open])')).length")
    check(n >= 4 and shown < 60, f"a capital's shops are folded by kind ({n} kinds, {shown} names in sight)")
    pg.evaluate("document.querySelector('details.fold summary').click()"); pg.wait_for_timeout(150)
    check(pg.evaluate("document.querySelector('details.fold').open && document.querySelector('details.fold a[data-b]').getClientRects().length > 0"), 'a kind opens at a tap')
    gm = pg.evaluate(TEXT)
    check('Underworld' in gm and pg.evaluate("document.querySelectorAll('.truth').length") > 0, "the game master's page has the underworld and what is true")
    pg.click('#playerBtn'); pg.wait_for_timeout(500); t = pg.evaluate(TEXT)
    check('Talk of the town' in t and pg.evaluate("document.querySelectorAll('.truth').length") == 0 and 'thieves' not in t.lower() and 'Threads that pass' not in t and 'Here now' not in t, "in the players' view there is the talk, and nothing of what is true, the underworld or the threads")
    front = pg.evaluate("""async () => { const w = document.querySelectorAll('a[data-b]').length; return w; }""")
    check(front > 0, 'the shops can still be gone to')
    pg.reload(); pg.wait_for_function(IN_TOWN, timeout=240000)
    check(pg.evaluate("document.body.classList.contains('players') && !document.querySelector('.truth')"), "the players' view is kept when the page is opened again")
    pg.click('#playerBtn')
    check(not pg.evaluate("document.body.classList.contains('players')"), 'the eye opens again at a tap')
    # notes to a file and back
    pg.evaluate(f"() => {{ localStorage.setItem('note:{seed}:55', 'A troll under the bridge'); }}")
    pg.click('#menuBtn')
    with pg.expect_download() as d: pg.click('#notesSave')
    f = json.load(open(d.value.path()))
    check(f['worlds'][seed]['notes']['55'] == 'A troll under the bridge', 'the notes are saved to a file')
    path = d.value.path(); pg.evaluate(f"() => localStorage.removeItem('note:{seed}:55')")
    pg.set_input_files('#notesFile', files=[{'name': 'n.json', 'mimeType': 'application/json', 'buffer': open(path, 'rb').read()}]); pg.wait_for_timeout(500)
    check(pg.evaluate(f"localStorage.getItem('note:{seed}:55')") == 'A troll under the bridge' and 'Brought back 1 note' in pg.inner_text('#notesWord'), 'and come back from it')
    pg.set_input_files('#notesFile', files=[{'name': 'n.json', 'mimeType': 'application/json', 'buffer': b'{}'}]); pg.wait_for_timeout(300)
    check('not a file of notes' in pg.inner_text('#notesWord'), 'a wrong file is refused, and said so')
    check(not errs, f'no errors on the page ({errs[:2]})')
    b.close()
sys.exit(1 if fails else 0)
