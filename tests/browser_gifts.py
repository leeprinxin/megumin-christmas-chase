"""Verify actual rendered parcels, pickup animation, exits and slow throws."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    page = browser.new_page(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True)
    # Deterministic Huihui: no feints and the longest pickup window.
    page.add_init_script('Math.random = () => 0.99')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.clock.install()
    page.goto('http://127.0.0.1:5173')
    page.wait_for_selector('#loading', state='hidden')
    # Observe real draw calls without exposing mutable game state in production.
    page.evaluate("""async () => {
      const { Renderer } = await import('/src/renderer.js');
      const render = Renderer.prototype.render;
      const draw = Renderer.prototype.drawGift;
      Renderer.prototype.render = function(game, dt) {
        window.giftFrame = [];
        window.actorFrame = { x: game.x, visible: game.actorVisible, carried: game.carriedGiftId };
        return render.call(this, game, dt);
      };
      Renderer.prototype.drawGift = function(ctx, gift, x, y, ...rest) {
        window.giftFrame.push({ id: gift.id, status: gift.status, x, y });
        return draw.call(this, ctx, gift, x, y, ...rest);
      };
    }""")
    page.clock.run_for(60)
    assert page.evaluate('giftFrame.length') == 12
    assert page.evaluate('new Set(giftFrame.map(g => g.id)).size') == 12
    page.locator('#start').tap()
    for _ in range(40):
        if page.locator('#game').get_attribute('data-behavior') == 'pickup':
            break
        page.clock.run_for(50)
    assert page.locator('#game').get_attribute('data-behavior') == 'pickup'
    box = page.locator('#game').bounding_box()
    # Deliberately miss, then check the rope still in flight after 600 ms.
    page.touchscreen.tap(box['x'] + box['width'] * .1, box['y'] + box['height'] * .37)
    page.clock.run_for(600)
    assert page.locator('#game').get_attribute('data-state') == 'throw'
    page.screenshot(path=str(ROOT / 'artifacts' / 'slow-lasso.png'))
    page.clock.run_for(420)
    assert page.locator('#game').get_attribute('data-state') == 'roam'
    for _ in range(20):
        if page.locator('#game').get_attribute('data-behavior') == 'exit':
            break
        page.clock.run_for(50)
    assert page.evaluate('giftFrame.some(g => g.status === "carried")')
    assert page.evaluate('giftFrame.filter(g => g.status === "ground").length') == 11
    assert page.locator('#gifts').inner_text() == '12'
    page.screenshot(path=str(ROOT / 'artifacts' / 'gift-carrying.png'))
    for _ in range(40):
        if page.locator('#game').get_attribute('data-behavior') == 'away':
            break
        page.clock.run_for(30)
    assert page.locator('#game').get_attribute('data-behavior') == 'away'
    assert page.evaluate('actorFrame.visible') is False
    assert page.locator('#gifts').inner_text() == '11'
    assert page.evaluate('giftFrame.length') == 11
    assert page.locator('#action').is_disabled()
    page.screenshot(path=str(ROOT / 'artifacts' / 'huihui-offscreen.png'))
    page.clock.run_for(600)
    assert page.evaluate('actorFrame.visible') is True
    assert page.locator('#game').get_attribute('data-behavior') == 'approach'
    assert page.locator('#gifts').inner_text() == '11'
    page.screenshot(path=str(ROOT / 'artifacts' / 'huihui-returning.png'))
    assert not errors, errors
    result = {'result': 'passed', 'renderedParcels': 12, 'pickupAndCarry': True, 'offscreenExit': True, 'reentry': True, 'slowLasso': True, 'pageErrors': errors}
    (ROOT / 'artifacts' / 'browser-gifts-test.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps(result))
    browser.close()
