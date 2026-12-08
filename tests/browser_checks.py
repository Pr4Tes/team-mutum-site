import argparse
import functools
import http.server
import json
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright, expect


SIZES = [(360, 800), (390, 844), (412, 915), (768, 1024), (1280, 720), (1366, 768),
         (1920, 1080), (1920, 1200), (2560, 1440), (3840, 2160)]


def check(browser, url, output, baseline):
    stats = []
    for width, height in SIZES:
        with browser.new_context(viewport={'width': width, 'height': height}) as context:
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(url, wait_until='load')
            expect(page.locator('#home-maps')).not_to_contain_text('Carregando partidas')
            expect(page.locator('#home-kills-ranking')).not_to_contain_text('temporariamente indisponível')
            expect(page.locator('img[src*="escudo-mutum"]').first).to_be_visible()
            assert page.locator('img[src*="escudo-mutum"]').first.evaluate('(img) => img.naturalWidth > 0')
            if not baseline:
                expect(page.locator('#status-sync')).to_contain_text('Steam')
                expect(page.locator('#roster tbody tr, #roster > tr')).to_have_count(13)
                page.locator('#activity').select_option('desconhecida')
                assert page.locator('#roster > tr').count() < 13
                page.locator('#activity').select_option('')
            page.evaluate('window.scrollTo(0,0)')
            if width in (390, 1920):
                page.screenshot(path=output / f'home-{width}.png', animations='disabled')
            assert not errors, errors
            stats.append({'viewport': f'{width}x{height}', **page.evaluate("""() => {
              const nav = performance.getEntriesByType('navigation')[0];
              const entries = performance.getEntriesByType('resource').filter(r => r.name.startsWith(location.origin));
              return {load_ms: Math.round(nav.loadEventEnd), resource_count: entries.length,
                transferred_bytes: entries.reduce((sum, r) => sum + r.transferSize, nav.transferSize),
                overflow_px: document.documentElement.scrollWidth - innerWidth};
            }""")})
            assert stats[-1]['overflow_px'] <= 0, stats[-1]
            for route in ('historico', 'ficha', 'comparar'):
                page.evaluate('(route) => location.hash = route', route)
                expect(page.locator(f'[data-page="{route}"]')).to_be_visible()
                if route == 'historico':
                    page.locator('#match-period').select_option('all')
                    score = page.locator('.match-card-row').first
                    expect(score).to_be_visible()
                    score.click()
                    page.locator('#match-rows').locator('..').locator('summary').click()
                    expect(page.locator('#match-rows table')).to_be_visible()
                    if not baseline:
                        page.locator('#match-period').select_option('30days')
                        page.locator('#match-period').select_option('all')
                if route == 'ficha':
                    expect(page.locator('#player-stats')).to_be_visible()
                if route == 'comparar':
                    assert page.locator('#checks input').count() > 0
                    page.locator('#checks input').first.check()
                    expect(page.locator('#comparison table')).to_be_visible()
                assert not errors, errors
    (output / 'browser.json').write_text(json.dumps(stats, indent=2), encoding='utf-8')
    print(f'{len(stats)} resoluções verificadas')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--root', type=Path, default=Path('.'))
    parser.add_argument('--output', type=Path, default=Path('test-results'))
    parser.add_argument('--baseline', action='store_true')
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(args.root.resolve()))
    with http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch()
                check(browser, f'http://127.0.0.1:{server.server_port}/', args.output, args.baseline)
        finally:
            server.shutdown()


if __name__ == '__main__':
    main()
