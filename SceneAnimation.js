/* Automatic idle previews for scene models. */
const SceneAnimation = (() => {
  const rest = new WeakMap(), poses = new WeakMap(), sprites = new WeakMap();
  let spritesOn = false, modelsOn = false, autoFrame = 0, autoTime = 0, autoLast = 0, redraw;
  function autoTick(now) {
    if (!spritesOn && !modelsOn) return;
    if (!autoLast || now - autoLast >= 50) {
      autoTime = now / 1000;
      autoLast = now;
      if (!document.hidden) redraw();
    }
    autoFrame = requestAnimationFrame(autoTick);
  }
  function layerFor(model, element, base = model) {
    const idle = modelsOn && SceneMeshes.idleFor(base);
    return idle ? { animation: idle, time: autoTime % idle.duration } : null;
  }
  const posed = (model, element, base = model) => model?.bones.length ? pose(model, layerFor(model, element, base)) : model;
  // Gives the model as it looks at { animation, time }.
  function pose(model, layer) {
    if (!layer) return model;
    const previous = poses.get(model);
    if (previous?.animation === layer.animation && previous.time === layer.time) return previous.model;
    if (!rest.has(model)) rest.set(model, ModelMath.worlds(model.bones).map(ModelMath.invert));
    const moves = ModelMath.layered(model.bones, [layer]).map((m, i) => ModelMath.multiply(m, rest.get(model)[i]));
    const meshes = model.meshes.map(mesh => {
      const positions = [], normals = [];
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const p = mesh.positions.slice(i, i + 3), n = mesh.normals.slice(i, i + 3), at = i / 3 * 4;
        let v = [0, 0, 0], d = [0, 0, 0], total = 0;
        for (let j = at; j < at + 4; j++) {
          const w = mesh.weights[j], m = moves[mesh.joints[j]];
          if (!w || !m) continue;
          const a = ModelMath.point(m, p), b = ModelMath.direction(m, n);
          for (let k = 0; k < 3; k++) { v[k] += w * a[k]; d[k] += w * b[k]; }
          total += w;
        }
        positions.push(...(total ? v : p)); normals.push(...(total ? ModelMath.unit(d) : n));
      }
      return { ...mesh, positions, normals };
    });
    const result = { ...model, meshes };
    poses.set(model, { ...layer, model: result });
    return result;
  }
  function worlds(model, element) {
    const layer = layerFor(model, element);
    return layer ? ModelMath.layered(model.bones, [layer]) : ModelMath.worlds(model.bones);
  }
  function spriteFrames(element, key, load) {
    let entry = sprites.get(element);
    if (!entry || entry.key !== key) {
      entry = { key, frames: [] };
      sprites.set(element, entry);
      load().then(frames => {
        entry.frames = frames;
        if (spritesOn && sprites.get(element) === entry) redraw();
      }).catch(() => {});
    }
    return entry.frames;
  }
  function sceneSprite(element, color) {
    // The scene editor calls flag 2 "Loop forever".
    if (!spritesOn || element.tag !== '2DAN' || !(element.sub?.['2DSP']?.flags & 2) ||
        (element.sub['2DSP'].flags & (1 | 4 | 32 | 128))) return null;
    const match = element.file?.match(/^(.*?)(\d{2})(\.[^./\\]+)$/);
    if (!match) return null;
    const [, prefix, first, ext] = match;
    const frames = spriteFrames(element, element.file, async () => {
      const paths = [];
      for (let i = Number(first); i <= 99; i++) {
        const path = prefix + String(i).padStart(2, '0') + ext;
        if (!SceneImages.has(path)) break;
        paths.push(path);
      }
      if (paths.length) await SceneImages.load(paths, false);
      return paths;
    });
    const fps = Math.max(0, Number(element.sub?.['2DSP']?.fps) || 0);
    if (!frames.length || !fps) return null;
    const start = Number(element.sub?.['2DSP']?.startFrame) || 0;
    return SceneImages.get(frames[(Math.floor(autoTime * fps) + start) % frames.length], color);
  }
  function omtSprite(element, sceneName) {
    if (!spritesOn || element.tag !== 'ANIM' || !element.name || !element.continuous ||
        element.clickToPlay || element.framePerClick || element.interval) return null;
    const count = Math.max(1, Math.min(100, element.frames || 1));
    const frames = spriteFrames(element, sceneName + ':' + element.name + ':' + count, async () => {
      const images = await Promise.all(Array.from({ length: count }, (_, i) =>
        OMTSceneImages.picture(sceneName, OMTSceneImages.frameName(element.name, i + 1)).catch(() => null)));
      return images.filter(Boolean);
    });
    return frames.length ? frames[Math.floor(autoTime * Math.max(1, element.fps || 1)) % frames.length] : null;
  }
  function init(options) {
    redraw = options.redraw;
    function restart() {
      cancelAnimationFrame(autoFrame);
      autoLast = 0;
      if (spritesOn || modelsOn) autoFrame = requestAnimationFrame(autoTick);
      redraw();
    }
    const spritesToggle = document.getElementById('sceneAnimationAuto');
    const modelsToggle = document.getElementById('sceneModelAnimationAuto');
    spritesOn = spritesToggle.checked;
    modelsOn = modelsToggle.checked;
    spritesToggle.onchange = () => { spritesOn = spritesToggle.checked; restart(); };
    modelsToggle.onchange = () => { modelsOn = modelsToggle.checked; restart(); };
    if (spritesOn || modelsOn) restart();
  }
  return { init, posed, pose, worlds, sceneSprite, omtSprite };
})();
