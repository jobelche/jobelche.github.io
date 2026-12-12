# The sojourner's panel, in a real browser on a phone-sized screen: the link on the start
# screen opens it; a world named there is built and walked in a worker with a bar that
# moves; the world's row then shows its miles, towns and contradictions; the journal can
# be read; and the record saves as a file of JSON that holds the journey. Needs the site
# served on localhost:8000 (python3 -m http.server 8000) and Playwright.
#   python3 tests/ui-sojourner.py [seed]
import sys, time, json
from playwright.sync_api import sync_playwright
URL = 'http://localhost:8000/'
SEED = sys.argv[1] if len(sys.argv) > 1 else 'dune'
ok = True
def check(what, passed, detail=''):
    global ok
    ok = ok and passed
    print(('pass' if passed else 'FAIL'), what, detail)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width': 412, 'height': 800}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
    pg.goto(URL)
    time.sleep(2.5)
    pg.click('#startSojourner')
    time.sleep(1.5)
    check('the link on the start screen opens the panel', pg.is_visible('#sojourner') and not pg.is_visible('#start') and '#sojourner' in pg.url, pg.url)
    pg.fill('#sjSeeds', SEED)
    pg.fill('#sjJobs', '1')
    pg.click('#sjRun')
    seen, t0, done = set(), time.time(), False
    while time.time() - t0 < 420:
        s = pg.evaluate("(() => { const r = document.querySelector('#sjRows .sjrow'); if (!r) return null; if (r.classList.contains('done')) return 'done'; if (r.classList.contains('failed')) return 'failed: ' + r.innerText; const bar = r.querySelector('.loadbar'); return (bar ? bar.style.width : '') + ' ' + r.querySelector('.sub').textContent; })()")
        if s == 'done': done = True; break
        if s and s.startswith('failed'): print(s); break
        if s: seen.add(s)
        time.sleep(0.1)
    check('the world is built and walked', done, f'{round(time.time() - t0)} s')
    check('with a bar that moves', len(seen) >= 25, f'{len(seen)} changes seen')
    row = pg.inner_text('#sjRows .sjrow')
    check('its row tells miles, towns and contradictions', 'miles' in row and 'towns' in row and 'contradiction' in row, row.replace('\n', ' | ')[:140])
    check('what does not agree is listed', pg.is_visible('#sjSummary .sjtable') or 'found nothing' in pg.inner_text('#sjSummary'), pg.inner_text('#sjSummary')[:80].replace('\n', ' | '))
    pg.screenshot(path='/tmp/ui/sojourner-done.png', full_page=False)
    pg.click('#sjRows [data-read]')
    time.sleep(0.5)
    text = pg.inner_text('#sjJournal')
    check('the journal can be read', pg.is_visible('#sjJournal') and 'THE JOURNEY OF' in text and 'home again' in text, f'{len(text)} characters')
    pg.screenshot(path='/tmp/ui/sojourner-journal.png', full_page=False)
    with pg.expect_download() as d:
        pg.click('#sjJson')
    path = d.value.path()
    rec = json.load(open(path))
    w = rec['worlds'][0]
    check('the record saves as JSON', rec['format'] == 'sojourner/1' and w['seed'] == SEED and len(w['stops']) > 3 and len(w['legs']) == len(w['stops']) - 1 and 'checks' in w['audit'], f"{d.value.suggested_filename}, {w['world']['name']}, {len(w['stops'])} stops")
    check('every town stopped at has its page copied out', all('counts' in s['facts'] for s in w['stops'] if s['kind'] == 'town'), '')
    pg.click('#sjBack')
    time.sleep(0.5)
    check('Back returns to the start screen', pg.is_visible('#start') and not pg.is_visible('#sojourner'))
    check('no errors on the page', not errs, '; '.join(errs)[:400])
    b.close()
sys.exit(0 if ok else 1)
