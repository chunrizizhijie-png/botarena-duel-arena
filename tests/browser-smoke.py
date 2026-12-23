"""Offline, real Chrome UI regressions; requires playwright and a local Chrome."""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--chrome', type=Path, required=True)
args = parser.parse_args()
game = (Path(__file__).resolve().parents[1] / 'game' / 'index.html').as_uri()


def check(page):
    requests, errors = [], []
    page.on('request', lambda r: requests.append(urlsplit(r.url).scheme))
    page.on('pageerror', lambda e: errors.append(str(e)))
    tab = lambda name: page.locator(f'nav button[data-screen="{name}"]').click()
    el = lambda name: page.locator('#' + name)
    click = lambda name: el(name).click()
    value = lambda name: el(name).input_value()
    text = lambda name: el(name).inner_text()
    page.goto(game, wait_until='load')

    # Use two non-default competitors and a non-default seed.
    el('arena-a').select_option('marge')
    el('arena-b').select_option('zufall-fix')
    el('arena-seed').fill('smoke-import')
    click('arena-new')
    original_hash = text('arena-hash')
    assert not text('arena-result')
    click('arena-play')
    page.wait_for_function("Number(document.querySelector('#arena-slider').value) >= 1")
    tab('developer')
    paused_at = value('arena-slider')
    page.wait_for_timeout(850)
    assert value('arena-slider') == paused_at
    tab('arena')
    assert 'Play' in text('arena-play')

    # Replay immediately and after pressing Open again must be the same duel.
    tab('developer')
    click('export-btn')
    raw = value('log-json')
    log = json.loads(raw)
    assert (log['seed'], log['botA'], log['botB']) == ('smoke-import', 'marge', 'zufall-fix')
    click('import-btn')
    assert el('screen-replay').is_visible()
    assert [value(f'replay-{i}') for i in ('seed', 'a', 'b')] == [log['seed'], log['botA'], log['botB']]
    assert text('replay-hash') == original_hash
    click('replay-open')
    assert text('replay-hash') == original_hash and text('replay-seed-show') == 'smoke-import'
    click('replay-fwd')
    replay_step = text('replay-stage')
    tab('arena')
    el('arena-slider').evaluate("(e) => {e.value = 1; e.dispatchEvent(new Event('input'))}")
    assert text('arena-stage') == replay_step
    assert page.get_by_role('slider', name='Arena order').count() == 1
    tab('replay')
    assert page.get_by_role('slider', name='Replay order').count() == 1

    # Invalid input reports the issue in the existing view, not a page crash.
    tab('developer')
    el('log-json').fill('{')
    click('import-btn')
    assert text('import-status').startswith('Import failed:') and el('screen-developer').is_visible()

    # A syntactically valid archive may come from another seed or bot build.
    # Even an intact archive is not accepted as this engine's replay unless
    # the local simulation reproduces it. Keep the last known-good controls.
    archived = page.evaluate('''(raw) => {
        const copy = JSON.parse(raw); delete copy.hash; copy.seed = 'old-season';
        copy.hash = BotArena.shortHash(copy); return JSON.stringify(copy);
    }''', raw)
    unknown = page.evaluate('''(raw) => {
        const copy = JSON.parse(raw); delete copy.hash; copy.botA = 'retired-bot';
        copy.hash = BotArena.shortHash(copy); return JSON.stringify(copy);
    }''', raw)
    damaged = json.loads(raw)
    damaged['seed'] = 'not-the-saved-seed'
    for bad in (archived, unknown, json.dumps(damaged)):
        el('log-json').fill(bad)
        click('import-btn')
        assert el('screen-developer').is_visible()
        assert text('import-status').startswith(('Import failed:', 'Import rejected:'))
        tab('replay')
        assert text('replay-hash') == original_hash
        assert [value(f'replay-{i}') for i in ('seed', 'a', 'b')] == [log['seed'], log['botA'], log['botB']]
        tab('developer')

    for width in (320, 360, 390):
        page.set_viewport_size({'width': width, 'height': 800})
        for screen in ('arena', 'replay', 'leaderboard', 'versions', 'developer'):
            tab(screen)
            assert el('screen-' + screen).is_visible()
            measured = page.evaluate('document.documentElement.scrollWidth')
            assert measured <= width, (screen, width, measured)
    assert not errors, errors
    assert requests and set(requests) == {'file'}, requests
    return original_hash


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=str(args.chrome.resolve()),
            args=['--disable-component-update', '--no-first-run', '--disable-background-networking'])
        try:
            ctx = browser.new_context(viewport={'width': 1280, 'height': 800},
                offline=True, service_workers='block', reduced_motion='reduce')
            result = check(ctx.new_page())
            print(f'PASS: offline Chrome {browser.version}, replay {result}, pause & widths 320/360/390')
        finally:
            browser.close()

