"""Real Chromium checks for touch play, victory, pause and responsive layout."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(channel='chrome', headless=True)
        context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        page = context.new_page()
        # Deterministic Huihui: no feints and the longest pickup window.
        page.add_init_script('Math.random = () => 0.99')
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto('http://127.0.0.1:5173')
        page.wait_for_selector('#loading', state='hidden')
        page.screenshot(path=str(ROOT / 'artifacts' / 'mobile-home.png'))
        assert page.locator('#game').get_attribute('data-state') == 'intro'
        page.locator('#help').tap()
        assert page.locator('#modal-title').inner_text() == '惠惠，禮物留下！'
        page.locator('#modal-main').tap()
        # Sound and music default to on; the button toggles them off and back on.
        assert page.locator('#sound').get_attribute('aria-pressed') == 'true'
        page.locator('#sound').tap()
        assert page.locator('#sound').get_attribute('aria-pressed') == 'false'
        page.locator('#sound').tap()
        assert page.locator('#sound').get_attribute('aria-pressed') == 'true'
        page.locator('#start').tap()
        page.locator('#pause').tap()
        frozen = page.locator('#timer').inner_text()
        gifts = page.locator('#gifts').inner_text()
        page.wait_for_timeout(600)
        assert page.locator('#timer').inner_text() == frozen
        assert page.locator('#gifts').inner_text() == gifts
        page.locator('#modal-main').tap()

        for round_index in range(3):
            for attempt in range(12):
                state = page.locator('#game').get_attribute('data-state')
                if state == 'tug':
                    break
                if state == 'roam':
                    box = page.locator('#game').bounding_box()
                    page.wait_for_function("document.querySelector('#game').dataset.behavior === 'pickup'")
                    # First gift is at x=245 (Huihui stops at x=185); after retreating left, she re-enters for x=50 (stops at x=65).
                    x = 185 if round_index == 0 else 65
                    page.touchscreen.tap(box['x'] + box['width'] * x / 450, box['y'] + box['height'] * 455 / 800)
                page.wait_for_timeout(980)
            assert page.locator('#game').get_attribute('data-state') == 'tug'
            if round_index == 0:
                page.screenshot(path=str(ROOT / 'artifacts' / 'mobile-tug.png'))
            for _ in range(40):
                if page.locator('#game').get_attribute('data-state') != 'tug':
                    break
                # The button squashes while pressed; skip the stability wait so taps stay fast.
                page.locator('#action').tap(force=True)
                page.wait_for_timeout(65)
            assert page.locator('#captures').inner_text() == f'{round_index + 1} / 3'
            if round_index < 2:
                page.wait_for_function("document.querySelector('#game').dataset.state === 'roam'")

        assert page.locator('#game').get_attribute('data-state') == 'won'
        assert page.locator('#modal-title').inner_text() == '聖誕禮物保住了！'
        page.screenshot(path=str(ROOT / 'artifacts' / 'mobile-win.png'))
        assert page.evaluate("JSON.parse(localStorage.getItem('huihui-best-v2')).gifts") > 0
        page.locator('#modal-main').tap()
        assert page.locator('#captures').inner_text() == '0 / 3'
        assert page.locator('#gifts').inner_text() == '12'
        page.locator('#pause').tap()
        page.locator('#modal-secondary').tap()
        assert page.locator('#game').get_attribute('data-state') == 'roam'
        page.locator('#help').tap()
        assert page.locator('#modal').is_visible()
        page.locator('#modal-main').tap()
        assert not page.locator('#modal').is_visible()

        layouts = []
        for width, height in [(320, 568), (390, 844), (430, 932), (844, 390), (1280, 900)]:
            page.set_viewport_size({'width': width, 'height': height})
            box = page.locator('#game').bounding_box()
            assert abs(box['width'] / box['height'] - 9 / 16) < .005
            assert box['x'] >= -1 and box['y'] >= -1
            assert box['x'] + box['width'] <= width + 1
            assert box['y'] + box['height'] <= height + 1
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            action = page.locator('#action').bounding_box()
            assert action['y'] + action['height'] < box['y'] + box['height']
            layouts.append(f'{width}x{height}')
        assert not errors, errors
        result = {'result': 'passed', 'captures': 3, 'touch': True, 'pause': True, 'restart': True, 'audio': True, 'layouts': layouts, 'pageErrors': errors}
        (ROOT / 'artifacts' / 'browser-test.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
        print(json.dumps(result, ensure_ascii=False))
        browser.close()


if __name__ == '__main__':
    run()
