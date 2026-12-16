// Official Cubism Web renderer. Falls back to the skeletal mesh renderer
// until a Cubism .moc3 model is exported and enabled in models/live2d.json.
const script = (src) => new Promise((resolve, reject) => {
  const el = document.createElement('script');
  el.src = src;
  el.onload = resolve;
  el.onerror = () => reject(new Error(`無法載入 ${src}`));
  document.head.append(el);
});

export async function loadLive2D(canvas) {
  const response = await fetch('./models/live2d.json');
  if (!response.ok) throw new Error('無法讀取 Live2D 設定');
  const config = await response.json();
  if (!config.enabled) return null;
  await script(config.core);
  await script(config.pixi);
  await script(config.display);
  const PIXI = window.PIXI;
  const app = new PIXI.Application({
    view: canvas,
    width: 450,
    height: 800,
    backgroundAlpha: 0,
    autoStart: false,
    resolution: Math.min(devicePixelRatio || 1, 2),
  });
  let model;
  try {
    model = await PIXI.live2d.Live2DModel.from(config.model, { autoInteract: false, autoUpdate: false });
  } catch (error) {
    app.destroy(false);
    throw error;
  }
  const baseScale = config.targetWidth && model.internalModel.originalWidth
    ? config.targetWidth / model.internalModel.originalWidth
    : config.scale;
  model.anchor.set(0.5, 1);
  model.scale.set(baseScale);
  model.position.set(238, 573);
  app.stage.addChild(model);
  canvas.hidden = false;
  let time = 0;
  let state = { state: 'intro', x: 238, y: 573, aim: { x: 225 }, paused: false, facing: 1, actorVisible: true, phaseClock: 0 };
  const params = config.parameters || {};
  const setParam = (core, id, value) => {
    if (id) core.setParameterValueById(id, value);
  };
  model.internalModel.on('beforeModelUpdate', () => {
    const core = model.internalModel.coreModel;
    const tug = state.state === 'tug';
    const secure = state.state === 'secure';
    setParam(core, params.angleX, ((state.aim?.x ?? 225) - 225) / 225 * 6);
    setParam(core, params.angleZ, Math.sin(time * (tug ? 12 : 3)) * (tug ? 6 : 2));
    setParam(core, params.bodyAngleX, Math.sin(time * (tug ? 10 : 4)) * (tug ? 0.65 : 0.2));
    setParam(core, params.breath, (Math.sin(time * 2.8) + 1) / 2);
    const blink = (time % (tug ? 2.5 : 4.6) < 0.14 || (secure && state.phaseClock < 0.7)) ? 0 : 1;
    setParam(core, params.eyeOpenL, blink);
    setParam(core, params.eyeOpenR, blink);
    setParam(core, params.tail, Math.sin(time * (tug ? 14 : 5)));
    setParam(core, params.pull, tug ? 0.5 + 0.5 * Math.sin(time * 16) : 0);
  });
  let wasVisible = true;
  return {
    update(game, dt) {
      state = game;
      if (!game.paused) time += dt;
      const intro = game.state === 'intro';
      const scale = intro ? baseScale * (255 / 262) : baseScale;
      const facing = intro ? 1 : game.facing;
      const shake = game.state === 'tug' ? Math.sin(time * 30) * 3 : 0;
      const visible = intro || game.actorVisible;
      model.visible = visible;
      model.scale.set(scale * facing, scale);
      model.position.set((intro ? 238 : game.x) + shake, intro ? 573 : game.y);
      if (visible) {
        if (!game.paused || !wasVisible) model.update(dt * 1000);
        app.render();
      } else if (wasVisible) {
        app.render();
      }
      wasVisible = visible;
    },
    destroy() {
      app.destroy(false);
      canvas.hidden = true;
    },
  };
}
