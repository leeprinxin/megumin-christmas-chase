"""Exercise timeout UI, keyboard input, failed Cubism loading and missing assets."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    page = browser.new_page(viewport={'width': 1000, 'height': 900})
    # Deterministic Huihui: no feints and the longest pickup window.
    page.add_init_script('Math.random = () => 0.99')
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.clock.install()
    page.goto('http://127.0.0.1:5173')
    page.wait_for_selector('#loading', state='hidden')
    page.locator('#start').click()
    page.keyboard.press('ArrowRight')
    page.keyboard.press('Space')
    page.clock.run_for(970)
    assert page.locator('#game').get_attribute('data-state') == 'tug'
    page.keyboard.press('Space')
    page.clock.run_for(60)
    assert page.locator('#tap-count').inner_text() == '1 連點'
    page.keyboard.press('Escape')
    assert page.locator('#modal-title').inner_text() == '聖誕夜，稍息一下'
    # Let the HUD refresh once after pausing so the timer reading is settled.
    page.clock.run_for(100)
    timer = page.locator('#timer').inner_text()
    page.clock.run_for(5000)
    assert page.locator('#timer').inner_text() == timer
    page.keyboard.press('Escape')
    page.clock.run_for(61000)
    assert page.locator('#game').get_attribute('data-state') == 'lost'
    assert page.locator('#modal-title').inner_text() == '惠惠把禮物偷光了！'
    assert page.locator('#gifts').inner_text() == '0'
    page.screenshot(path=str(ROOT / 'artifacts' / 'desktop-lost.png'))
    page.locator('#modal-secondary').click()
    assert page.locator('#game').get_attribute('data-state') == 'intro'
    page.screenshot(path=str(ROOT / 'artifacts' / 'desktop-home.png'))
    assert not errors, errors

    fallback = browser.new_page()
    fallback.route('**/models/live2d.json', lambda route: route.fulfill(json={
        'enabled': True, 'core': './vendor/missing-core.js', 'pixi': './vendor/missing-pixi.js', 'display': './vendor/missing-display.js', 'model': './models/missing.model3.json'
    }))
    fallback.goto('http://127.0.0.1:5173')
    fallback.wait_for_function("document.querySelector('#feedback').textContent.includes('Live2D 載入失敗')")
    assert fallback.locator('#live2d').is_hidden()
    fallback.locator('#start').click()
    assert fallback.locator('#game').get_attribute('data-state') == 'roam'

    missing = browser.new_page()
    missing.route('**/assets/huihui-empty.png', lambda route: route.abort())
    missing.goto('http://127.0.0.1:5173')
    missing.wait_for_function("document.querySelector('#loading p').textContent.includes('角色素材載入失敗')")
    assert missing.locator('#loading').is_visible()
    result = {'result': 'passed', 'keyboard': True, 'allGiftsStolenDefeat': True, 'pauseClock': True, 'live2dFallback': True, 'missingAssetMessage': True, 'pageErrors': errors}
    (ROOT / 'artifacts' / 'browser-edge-test.json').write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding='utf-8')
    print(json.dumps(result))
    browser.close()
