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
    # The findings alone: what is needed to mend a flaw, and small.
    with pg.expect_download() as d2:
        pg.click('#sjFlaws')
    import os
    fpath = d2.value.path(); f = json.load(open(fpath))
    seeds = [x['seed'] for x in f['flawed']] + f['sound']
    check('the findings save alone, small, with every world\'s seed', f['format'] == 'sojourner-findings/1' and SEED in seeds and f['walked'] == len(rec['worlds']) and f['checks'] == len(w['audit']['checks']) and os.path.getsize(fpath) < os.path.getsize(path) / 20, f"{os.path.getsize(fpath)} bytes against {os.path.getsize(path)}")
    flawed_ids = sorted(c['id'] for c in w['audit']['checks'] if c['count'])
    mine = next((x for x in f['flawed'] if x['seed'] == SEED), None)
    check('the findings name every flaw the record has, and no check that found nothing', (sorted(c['id'] for c in mine['flaws']) if mine else []) == flawed_ids and sum(t['count'] for t in f['byCheck']) == sum(c['count'] for ww in rec['worlds'] for c in ww['audit']['checks']), str(flawed_ids))
    pg.click('#sjBack')
    time.sleep(0.5)
    check('Back returns to the start screen', pg.is_visible('#start') and not pg.is_visible('#sojourner'))
    check('no errors on the page', not errs, '; '.join(errs)[:400])
    b.close()
sys.exit(0 if ok else 1)
