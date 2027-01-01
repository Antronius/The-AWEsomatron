// Model geometry and projected rendering shared by the scene viewports.
const SceneMeshes = (() => {
  let models = [], omts = [], redraw = () => {}, running = 0;
  const cache = new Map(), paths = new Map(), suggestions = new Map(), pictures = new Map(), geometry = new WeakMap(), extents = new WeakMap(), skeletons = new WeakMap(), boneMatrices = new WeakMap(), images = new WeakMap(), outfits = new WeakMap(), fitted = new WeakMap(), sources = new WeakMap(), idle = new WeakMap(), queue = [];
  const surface = document.createElement('canvas'), surfaceContext = surface.getContext('2d');
  // Scene headings use each game's forward direction. The Granny art axes
  // describe the export basis, whose back vector points toward the models' faces.
  const GAME_FACING = {
    sb4: 180, sb5: 180, car: 180, brt: 180,
    scn: 180, stoo: 180, scn3: 180
  };
  let sceneDepth = null, sceneWidth = 0, sceneHeight = 0, lights = null, ambient = [0.55, 0.55, 0.55], lightingOn = true;
  let omtLighting = false, eye = [0, 0, 0];
  // A 2D picture separates groups of 3D geometry in the scene draw order.
  function clearDepth() { sceneDepth?.fill(-Infinity); }
  function bindLightingToggle(redraw) {
    const toggle = document.getElementById('sceneLighting');
    lightingOn = toggle.checked;
    toggle.onchange = () => { lightingOn = toggle.checked; redraw(); };
  }
  const channel = (e, prefix, fallback) => ['R', 'G', 'B'].map((c, i) => Number.isFinite(e?.[prefix + c]) ? Math.max(0, e[prefix + c]) : fallback[i]);
  function beginFrame(width, height, scene) {
    if (sceneWidth !== width || sceneHeight !== height) {
      sceneWidth = width;
      sceneHeight = height;
      sceneDepth = new Float32Array(width * height);
    }
    sceneDepth.fill(-Infinity);
    const camera = scene?.elements.find(e => e.tag === 'CAMR');
    const omt = omtLighting = Boolean(scene && ['scn', 'stoo', 'scn3'].includes(scene.game));
    eye = [camera?.x || 0, camera?.y || 0, camera?.z || 0];
    ambient = channel(camera, 'ambient', [0.55, 0.55, 0.55]).map(v => omt && camera ? v / 255 : v);
    lights = (scene?.elements ?? []).filter(e => e.tag === 'LITE' && e.on).map(e => ({
      ...e, point: [e.x || 0, e.y || 0, e.z || 0], direction: [e.dirX || 0, e.dirY || 0, e.dirZ || 0],
      diffuse: channel(e, 'diffuse', [1, 1, 1]), shade: channel(e, 'ambient', [0, 0, 0]),
      specular: channel(e, 'specular', [0, 0, 0]), omt
    }));
  }
  const stem = path => (path ?? '').replaceAll(String.fromCharCode(92), '/').split('/').pop().replace(/\.[^.]+$/, '').toLowerCase();
  const family = path => stem(path).replace(/_model.*$/i, '');
  const parent = path => path.split('/').slice(0, -1).join('/').toLowerCase();
  const read = async item => new Uint8Array(await (await item.handle.getFile()).arrayBuffer());
  function nearest(item, choices) {
    const here = parent(item.path).split('/');
    const distance = other => {
      const parts = parent(other.path).split('/');
      let n = 0;
      while (n < parts.length && parts[n] === here[n]) n++;
      return n;
    };
    return [...choices].sort((a, b) => distance(b) - distance(a) || a.path.localeCompare(b.path));
  }
  async function texturesFor(result, item) {
    const local = omts.filter(other => parent(other.path) === parent(item.path));
    const candidates = nearest(item, local.filter(other => family(other.path) === family(item.path)));
    const known = [];
    for (const other of candidates) {
      try {
        if (!pictures.has(other.path)) pictures.set(other.path, read(other).then(ModelImage.readOMT));
        const groups = await pictures.get(other.path);
        known.push(...ModelImage.texturesOf(groups));
        for (const canvas of groups.find(group => group.type === 'Canv')?.entries ?? []) known.push({ name: canvas.name, canvas });
        for (const material of ModelImage.materialsOf(groups)) {
          const target = result.materials.find(entry => stem(entry.name) === stem(material.name));
          if (target && material.transparency) {
            target.colour = [...(target.colour ?? [1, 1, 1, 1])];
            target.colour[3] = 1 - material.transparency;
            target.alphaMode = 'BLEND';
          }
        }
      } catch { pictures.delete(other.path); }
    }
    for (const texture of result.textures) {
      const hit = known.find(entry => stem(entry.name) === stem(texture.name));
      if (!hit?.canvas) continue;
      try {
        const { width, height, data } = ModelImage.readCanvas(hit.canvas.data);
        Object.assign(texture, { width, height, read: () => data });
      } catch { /* Leave the embedded texture available if possible. */ }
    }
  }
  const index = new Map();
  function onReady(callback) { redraw = callback; }
  function setLibrary(next, art) {
    models = [...next].sort((a, b) => a.path.localeCompare(b.path));
    omts = [...art];
    cache.clear();
    pictures.clear();
    suggestions.clear();
    index.clear();
    paths.clear();
    for (const item of models) {
      paths.set(item.path.toLowerCase(), item);
      for (const key of new Set([stem(item.path), family(item.path)])) {
        if (!index.has(key)) index.set(key, []);
        index.get(key).push(item);
      }
    }
  }
  function pump() {
    while (running < 4 && queue.length) {
      const { item, entry } = queue.shift();
      running++;
      (async () => {
        const bytes = await read(item), title = stem(item.path);
        let model;
        if (ModelGranny2.isGranny2(bytes)) model = ModelFiles.fromGranny2(ModelGranny2.read(bytes), title);
        else if (ModelGranny1.isGranny1(bytes)) model = ModelFiles.fromGranny1(ModelGranny1.read(bytes), title);
        else throw new Error('Unsupported model');
        await texturesFor(model, item);
        entry.model = model;
        sources.set(model, item);
      })().catch(() => { entry.failed = true; }).finally(() => {
        entry.finish();
        running--;
        redraw();
        pump();
      });
    }
  }
  function get(reference) {
    if (reference && typeof reference === 'object') return reference;
    if (!reference) return null;
    const item = resolve(reference);
    if (!item) return null;
    if (!cache.has(item.path)) {
      let finish;
      const ready = new Promise(resolve => { finish = resolve; }), entry = { ready, finish };
      cache.set(item.path, entry);
      queue.push({ item, entry });
      pump();
    }
    return cache.get(item.path).model ?? null;
  }
  function resolve(reference) {
    if (!reference) return null;
    const path = reference.replaceAll(String.fromCharCode(92), '/').toLowerCase();
    const exact = paths.get(path);
    if (exact) return exact;
    const key = stem(reference), choices = index.get(key) ?? index.get(family(reference));
    if (!choices?.length) return null;
    return choices.find(item => stem(item.path) === key) ?? choices[0];
  }
  function orient(game, transform) {
    const degrees = GAME_FACING[game] ?? 0;
    if (!degrees) return transform;
    const angle = degrees * Math.PI / 180, sin = Math.sin(angle), cos = Math.cos(angle);
    return ([x, y, z]) => transform([x * cos + z * sin, y, z * cos - x * sin]);
  }
  async function ready(reference) {
    if (reference && typeof reference === 'object') return reference;
    get(reference);
    const item = resolve(reference);
    if (!item) return null;
    const entry = cache.get(item.path);
    await entry.ready;
    return entry.model ?? null;
  }
  function idleFor(model) {
    if (!model) return null;
    if (!idle.has(model)) {
      idle.set(model, null);
      const item = sources.get(model);
      const named = animation => /idle/i.test(animation.name) && animation.duration > 0;
      const own = model.animations.find(named);
      if (own) { idle.set(model, own); return own; }
      if (!item) return null;
      const base = stem(item.path).replace(/_model.*$/i, '');
      const candidates = models.filter(other => {
        const name = stem(other.path);
        return name.startsWith(base + '_idle') && name !== stem(item.path);
      });
      if (candidates.length) {
        (async () => {
          for (const other of nearest(item, candidates)) {
            const file = await ready(other.path);
            const animation = file?.animations.find(named) ?? file?.animations[0];
            if (animation?.duration && model.bones.some(bone => animation.tracks.has(bone.name))) {
              idle.set(model, animation);
              redraw();
              break;
            }
          }
        })().catch(() => {});
      }
    }
    return idle.get(model);
  }
  function fitsOutfit(base, extra) {
    if (!base || !extra) return false;
    if (ModelScene.belongs(base, extra)) return true;
    const names = new Set(base.bones.map(bone => bone.name)), used = new Set();
    let matched = 0, total = 0;
    for (const mesh of extra.meshes) mesh.joints.forEach((joint, i) => {
      const weight = mesh.weights[i] || 0;
      if (!weight) return;
      total += weight;
      if (names.has(extra.bones[joint]?.name)) { matched += weight; used.add(joint); }
    });
    return used.size >= 4 && total > 0 && matched / total >= 0.9;
  }
  function fitOutfit(base, reference) {
    if (!base) return null;
    if (!fitted.has(base)) fitted.set(base, new Map());
    const known = fitted.get(base);
    if (!known.has(reference)) {
      const entry = { model: null };
      known.set(reference, entry);
      ready(reference).then(extra => {
        if (fitsOutfit(base, extra)) entry.model = ModelScene.dress(extra, base, null);
      }).catch(() => {}).finally(redraw);
    }
    return known.get(reference).model;
  }
  function suggestedOutfits(reference, clothing, element, scene) {
    const commands = element?.sub?.MODL?.outfits ?? [];
    const key = JSON.stringify([reference, clothing, scene?.game, scene?.source, commands]);
    if (suggestions.has(key)) return suggestions.get(key);
    const result = findSuggested(reference, clothing, commands, scene);
    suggestions.set(key, result);
    return result;
  }
  function findSuggested(reference, clothing, commands, scene) {
    const base = resolve(reference);
    if (clothing && resolve(clothing)) return [resolve(clothing).path];
    if (!base) return [];
    const home = parent(base.path), game = scene?.game;
    const chapter = game === 'sb4' ? SceneWorld.chapterOf(scene.source || '') ||
      SceneWorld.placesOf(scene).map(place => SceneWorld.chapterOf(place.name) || SceneWorld.chapterOf(place.path)).find(Boolean) : 0;
    const byName = (name, folder) => {
      const key = stem(name), exact = paths.get(name.replaceAll(String.fromCharCode(92), '/').toLowerCase());
      if (exact) return exact;
      const matches = models.filter(item => stem(item.path) === key);
      const preferred = matches.filter(item => folder && folder.test(parent(item.path)));
      const candidates = preferred.length ? preferred : matches;
      return candidates.length === 1 ? candidates[0] : null;
    };
    const clothingFolder = game === 'sb4' && chapter ? new RegExp('(^|/)items/chapter' + chapter + '$', 'i') :
      game === 'sb5' ? /(^|\/)clothing$/i : null;
    const explicit = [];
    for (const { when, then } of commands) {
      if (when?.trim() || !then?.trim()) continue;
      if (game === 'brt') {
        const item = byName(then, null);
        if (item) explicit.push(item.path);
        continue;
      }
      for (const command of then.split(',')) {
        const [verb, name, number] = command.trim().split(/\s+/);
        if (!name || !/^(wear|costume)$/i.test(verb)) continue;
        const titles = /^costume$/i.test(verb) && number
          ? [name + number + 'b_model', name + 'b_model' + number, name + number]
          : [name + 'b_model'];
        const item = titles.map(title => byName(title, clothingFolder)).find(Boolean);
        if (item) explicit.push(item.path);
      }
    }
    if (explicit.length) return [...new Set(explicit)];
    if (game === 'sb4' && /^pat(?:rick\d*|\d*)_model$/i.test(stem(base.path))) {
      const pants = models.filter(item => stem(item.path) === 'patpantsb_model' &&
        /(^|\/)items\/chapter\d+$/i.test(parent(item.path)));
      const inChapter = chapter && pants.find(item => SceneWorld.chapterOf(parent(item.path)) === chapter);
      if (inChapter || pants.length) return [(inChapter || pants[0]).path];
    }
    if (/^sb_model\.gr2$/i.test(base.handle.name)) {
      if (game === 'sb4' && chapter) {
        const usual = byName('clothesb_model', clothingFolder);
        if (usual) return [usual.path];
      }
      const usual = models.find(item => (parent(item.path) === home || parent(item.path).startsWith(home + '/')) && /^clothesb_model\.gr2$/i.test(item.handle.name));
      if (usual) return [usual.path];
    }
    const parts = ['upper', 'lower', 'feet', 'hair'].map(part => models.find(item =>
      parent(item.path) === parent(base.path) && stem(item.path) === family(base.path) + '_' + part + '1'));
    return parts.filter(Boolean).map(item => item.path);
  }
  function outfitRefs(element, reference, clothing, scene) {
    return outfits.has(element) ? outfits.get(element) : suggestedOutfits(reference, clothing, element, scene);
  }
  function drawCharacter(element, reference, clothing, transform, project, clip, ctx, perspective, scene) {
    const base = get(reference), box = draw(SceneAnimation.posed(base, element), transform, project, clip, ctx, perspective, true, element);
    if (base) for (const outfit of outfitRefs(element, reference, clothing, scene)) {
      const model = fitOutfit(base, outfit);
      if (model) draw(SceneAnimation.posed(model, element, base), transform, project, clip, ctx, perspective, true, element);
    }
    return box;
  }
  function chooseOutfit(element, reference, clothing, scene) {
    const base = resolve(reference), current = outfitRefs(element, reference, clothing, scene);
    const root = base ? parent(base.path).replace(/\/[^/]*$/, '') : '';
    const clothingFile = item => /(^|\/)clothing\//i.test(item.path) || /(?:b_model|_(?:upper|lower|feet|hair)\d*)\.gr2$/i.test(item.handle.name);
    const choices = [...models];
    const rank = item => root && (parent(item.path) === root || parent(item.path).startsWith(root + '/')) ? 0 : 1;
    choices.sort((a, b) => rank(a) - rank(b) || a.path.localeCompare(b.path));
    return new Promise(resolveChoice => {
      const dialog = document.createElement('dialog'), title = document.createElement('h1'), search = document.createElement('input'), list = document.createElement('select');
      title.textContent = 'Preview clothing';
      search.type = 'search';
      search.placeholder = 'Search clothing files';
      list.multiple = true;
      list.size = 12;
      const selected = new Set(current), all = document.createElement('input'), label = document.createElement('label');
      all.type = 'checkbox';
      label.append(all, ' Show all models');
      const fill = () => {
        const query = search.value.toLowerCase();
        list.replaceChildren(...choices.filter(item => (all.checked || clothingFile(item) || selected.has(item.path)) && item.path.toLowerCase().includes(query)).map(item => {
          const option = new Option(item.handle.name, item.path, false, selected.has(item.path));
          option.title = item.path;
          return option;
        }));
      };
      list.onchange = () => { for (const option of list.options) option.selected ? selected.add(option.value) : selected.delete(option.value); };
      search.oninput = fill;
      all.onchange = fill;
      const use = document.createElement('button'), clear = document.createElement('button'), reset = document.createElement('button'), cancel = document.createElement('button');
      use.textContent = 'Preview selected';
      clear.textContent = 'No clothing';
      reset.textContent = 'Automatic';
      cancel.textContent = 'Cancel';
      let changed = false;
      use.onclick = async () => {
        use.disabled = true;
        try {
          const wearer = await ready(reference);
          const parts = await Promise.all([...selected].map(async path => ({ path, model: await ready(path) })));
          const incompatible = parts.filter(({ model }) => !fitsOutfit(wearer, model));
          if (incompatible.length) {
            note.textContent = 'Could not fit these files to the character skeleton: ' + incompatible.map(({ path }) => path.split('/').pop()).join(', ');
            return;
          }
          outfits.set(element, [...selected]);
          changed = true;
          dialog.close();
        } finally { use.disabled = false; }
      };
      clear.onclick = () => { outfits.set(element, []); changed = true; dialog.close(); };
      reset.onclick = () => { outfits.delete(element); changed = true; dialog.close(); };
      cancel.onclick = () => dialog.close();
      const note = document.createElement('p');
      note.textContent = 'Select one or more clothing meshes. Compatible skeletons are fitted for preview. This does not change the scene file.';
      dialog.append(title, search, label, list, note, use, clear, reset, cancel);
      dialog.addEventListener('close', () => { dialog.remove(); if (changed) redraw(); resolveChoice(changed); }, { once: true });
      document.body.append(dialog);
      fill();
      dialog.showModal();
    });
  }
  function boneMatrix(model, name) {
    if (!name?.trim()) return [...ModelMath.MATRIX];
    if (!model) return null;
    if (!boneMatrices.has(model)) boneMatrices.set(model, new Map());
    const known = boneMatrices.get(model), key = name.trim().toLowerCase();
    if (known.has(key)) return known.get(key);
    const index = model.bones.findIndex(bone => bone.name?.toLowerCase() === key);
    if (index < 0) return null;
    const matrix = ModelMath.worlds(model.bones)[index];
    const { right, up, back } = model.axes ?? ModelFiles.AXES, scale = ModelFiles.UNITS / (model.units || ModelFiles.UNITS);
    const raw = p => [0, 1, 2].map(i => (right[i] * p[0] + up[i] * p[1] - back[i] * p[2]) / scale);
    const local = p => [dot(p, right) * scale, dot(p, up) * scale, -dot(p, back) * scale];
    const at = p => local(ModelMath.point(matrix, raw(p))), origin = at([0, 0, 0]), result = [...ModelMath.MATRIX];
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((axis, column) => {
      const point = at(axis);
      for (let row = 0; row < 3; row++) result[column * 4 + row] = point[row] - origin[row];
    });
    for (let i = 0; i < 3; i++) result[12 + i] = origin[i];
    known.set(key, result);
    return result;
  }
  function attachment(parent, toBone, child, fromBone) {
    const parentModel = get(parent), childModel = get(child);
    if (!parentModel || !childModel) return null;
    const to = boneMatrix(parentModel, toBone), from = boneMatrix(childModel, fromBone);
    if (!to || !from) return null;
    const matrix = ModelMath.multiply(to, ModelMath.invert(from));
    return point => ModelMath.point(matrix, point);
  }
  function skeleton(reference) {
    const model = get(reference);
    if (!model) return null;
    if (!skeletons.has(model)) {
      const { right, up, back } = model.axes ?? ModelFiles.AXES, scale = ModelFiles.UNITS / (model.units || ModelFiles.UNITS);
      const matrices = ModelMath.worlds(model.bones);
      skeletons.set(model, model.bones.map((bone, i) => {
        const p = matrices[i].slice(12, 15);
        return { name: bone.name, parent: bone.parent, point: [dot(p, right) * scale, dot(p, up) * scale, -dot(p, back) * scale] };
      }));
    }
    return skeletons.get(model);
  }
  function drawSkeleton(reference, transform, project, ctx, element) {
    const model = get(reference);
    const bones = element && model ? (() => {
      const { right, up, back } = model.axes ?? ModelFiles.AXES, scale = ModelFiles.UNITS / (model.units || ModelFiles.UNITS);
      return SceneAnimation.worlds(model, element).map((matrix, i) => {
        const p = matrix.slice(12, 15), bone = model.bones[i];
        return { parent: bone.parent, point: [dot(p, right) * scale, dot(p, up) * scale, -dot(p, back) * scale] };
      });
    })() : skeleton(reference);
    if (!bones) return;
    const points = bones.map(bone => project(transform(bone.point)));
    ctx.save();
    ctx.strokeStyle = 'rgb(255 210 90)';
    ctx.fillStyle = 'white';
    ctx.lineWidth = 1.5;
    for (const [i, bone] of bones.entries()) {
      const p = points[i], parent = points[bone.parent];
      if (!p) continue;
      if (parent) {
        ctx.beginPath();
        ctx.moveTo(parent.x, parent.y);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  async function chooseBone(reference, selected) {
    const model = await ready(reference);
    if (!model?.bones.length) return { error: 'No bones were found for this model.' };
    return new Promise(resolve => {
      const dialog = document.createElement('dialog'), title = document.createElement('h1');
      title.textContent = 'Choose a bone';
      const search = document.createElement('input'), list = document.createElement('select');
      search.type = 'search';
      search.placeholder = 'Search bones';
      list.size = 12;
      const fill = () => {
        const query = search.value.toLowerCase();
        list.replaceChildren(...model.bones.filter(bone => bone.name?.toLowerCase().includes(query)).map(bone => new Option(bone.name, bone.name)));
        if ([...list.options].some(option => option.value === selected)) list.value = selected;
      };
      const use = document.createElement('button'), cancel = document.createElement('button');
      use.type = cancel.type = 'button';
      use.textContent = 'Use bone';
      cancel.textContent = 'Cancel';
      let answer = null;
      use.onclick = () => { if (list.value) { answer = list.value; dialog.close(); } };
      cancel.onclick = () => dialog.close();
      search.oninput = fill;
      list.ondblclick = use.onclick;
      dialog.append(title, search, list, use, cancel);
      dialog.addEventListener('close', () => { dialog.remove(); resolve({ value: answer }); }, { once: true });
      document.body.append(dialog);
      fill();
      dialog.showModal();
    });
  }
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function meshData(model) {
    if (geometry.has(model)) return geometry.get(model);
    const { right, up, back } = model.axes ?? ModelFiles.AXES;
    const scale = ModelFiles.UNITS / (model.units || ModelFiles.UNITS);
    const drawn = model.meshes.some(mesh => !mesh.helper && mesh.groups.some(group => group.count && group.material !== null));
    const parts = model.meshes.filter(mesh => !mesh.helper && (!drawn || mesh.groups.some(group => group.count && group.material !== null))).map(mesh => {
      const vertices = [];
      for (let i = 0; i < mesh.positions.length; i += 3) {
        const p = mesh.positions.slice(i, i + 3);
        vertices.push([dot(p, right) * scale, dot(p, up) * scale, -dot(p, back) * scale]);
      }
      const normals = [];
      for (let i = 0; i < mesh.normals.length; i += 3) {
        const n = mesh.normals.slice(i, i + 3);
        normals.push([dot(n, right), dot(n, up), -dot(n, back)]);
      }
      return { mesh, vertices, normals };
    });
    geometry.set(model, parts);
    return parts;
  }
  function texture(model, material) {
    const source = model.textures[material?.texture];
    if (!source?.read) return null;
    if (!images.has(source)) {
      try {
        const pixels = new Uint8ClampedArray(source.read());
        let alpha = false, partial = false;
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] !== 255) alpha = true;
          if (pixels[i] > 0 && pixels[i] < 255) { partial = true; break; }
        }
        const levels = [{ pixels, width: source.width, height: source.height }];
        while (levels.at(-1).width > 1 || levels.at(-1).height > 1) {
          const last = levels.at(-1), width = Math.max(1, Math.floor(last.width / 2)), height = Math.max(1, Math.floor(last.height / 2));
          const reduced = new Uint8ClampedArray(width * height * 4);
          for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            let a = 0, r = 0, g = 0, b = 0;
            for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
              const at = (Math.min(last.height - 1, y * 2 + dy) * last.width + Math.min(last.width - 1, x * 2 + dx)) * 4;
              const alpha = last.pixels[at + 3] / 255;
              a += alpha; r += last.pixels[at] * alpha; g += last.pixels[at + 1] * alpha; b += last.pixels[at + 2] * alpha;
            }
            const at = (y * width + x) * 4;
            if (a) { reduced[at] = r / a; reduced[at + 1] = g / a; reduced[at + 2] = b / a; }
            reduced[at + 3] = a * 255 / 4;
          }
          levels.push({ pixels: reduced, width, height });
        }
        images.set(source, { levels, alpha, partial });
      } catch { images.set(source, null); }
    }
    return images.get(source);
  }
  function bounds(points) {
    const visible = points.filter(Boolean);
    if (!visible.length) return null;
    let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity;
    for (const p of visible) {
      x = Math.min(x, p.x); y = Math.min(y, p.y);
      right = Math.max(right, p.x); bottom = Math.max(bottom, p.y);
    }
    return { x, y, w: right - x, h: bottom - y };
  }
  function projected(reference, transform, project) {
    const model = get(reference);
    if (!model) return null;
    const parts = meshData(model).map(({ mesh, vertices, normals }) => {
      const world = vertices.map(transform);
      return { mesh, world, normals, screen: world.map(project) };
    });
    return { model, parts };
  }
  function boundsOf(reference, transform, project) {
    const data = projected(reference, transform, project);
    return data && bounds(data.parts.flatMap(part => part.screen));
  }
  function extent(reference) {
    const model = get(reference);
    if (!model) return null;
    if (extents.has(model)) return extents.get(model);
    const points = meshData(model).flatMap(part => part.vertices);
    if (!points.length) return null;
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (const point of points) point.forEach((v, i) => { low[i] = Math.min(low[i], v); high[i] = Math.max(high[i], v); });
    const result = { center: low.map((v, i) => (v + high[i]) / 2), size: high.map((v, i) => v - low[i]) };
    extents.set(model, result);
    return result;
  }
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const minus = (a, b) => a.map((v, i) => v - b[i]);
  function lighting(transform, element) {
    const diffuseColour = channel(element, 'diffuse', [1, 1, 1]);
    if (!lightingOn || element?.lit === 0) return () => diffuseColour;
    // OMT stores the camera ambient in byte range. Use a modest material
    // ambient response so the default white camera light retains surface detail.
    const ambientColour = channel(element, 'ambient', omtLighting ? [0.25, 0.25, 0.25] : [1, 1, 1]);
    const shine = channel(element, 'specular', omtLighting ? [0.15, 0.15, 0.15] : [0, 0, 0]);
    const emission = channel(element, 'emissive', [0, 0, 0]);
    const origin = transform([0, 0, 0]);
    const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map(axis => minus(transform(axis), origin));
    const cofactors = [cross(axes[1], axes[2]), cross(axes[2], axes[0]), cross(axes[0], axes[1])];
    const sign = dot(axes[0], cofactors[0]) < 0 ? -1 : 1;
    return (normal, point) => {
      if (!normal) return ambient;
      const n = [0, 1, 2].map(i => sign * (normal[0] * cofactors[0][i] + normal[1] * cofactors[1][i] + normal[2] * cofactors[2][i]));
      const length = Math.hypot(...n);
      if (!length) return ambient;
      const out = ambient.map((v, i) => v * ambientColour[i] + emission[i]);
      for (const light of lights ?? []) {
        let toward, strength = 1;
        if (!light.omt && light.type === 3) toward = light.direction.map(v => -v);
        else {
          toward = minus(light.point, point);
          const distance = Math.hypot(...toward), reach = light.omt ? light.radius : light.range;
          if (reach > 0 && distance >= reach) continue;
          if (light.omt) {
            const fraction = reach > 0 ? distance / reach : 0;
            strength = (1 - fraction * fraction) / Math.max(1, 1 + (light.attenuation || 0) * fraction);
          }
          else {
            const fall = (light.fade0 || 0) + (light.fade1 || 0) * distance + (light.fade2 || 0) * distance * distance;
            strength = fall > 0 ? Math.min(1, 1 / fall) : reach > 0 ? 1 - distance / reach : 1;
            if (light.type === 2) {
              const dirLength = Math.hypot(...light.direction), dist = distance || 1;
              if (!dirLength) continue;
              const cone = -dot(toward, light.direction) / (dist * dirLength);
              const inner = Math.cos((light.inner ?? 0) / 2), outer = Math.cos((light.outer ?? Math.PI / 2) / 2);
              strength *= inner > outer ? Math.max(0, Math.min(1, (cone - outer) / (inner - outer))) : Number(cone >= outer);
            }
          }
        }
        const distance = Math.hypot(...toward);
        const diffuse = distance ? Math.max(0, dot(n, toward) / (length * distance)) : 1;
        let specular = 0;
        if (diffuse > 0 && light.specular.some(v => v > 0) && shine.some(v => v > 0)) {
          const toEye = minus(eye, point), eyeLength = Math.hypot(...toEye) || 1;
          const half = toward.map((v, i) => v / (distance || 1) + toEye[i] / eyeLength);
          const halfLength = Math.hypot(...half) || 1;
          specular = Math.pow(Math.max(0, dot(n, half) / (length * halfLength)), Math.max(1, element?.shine || 16));
        }
        for (let i = 0; i < 3; i++) out[i] += strength * (light.shade[i] * ambientColour[i] + light.diffuse[i] * diffuse * diffuseColour[i] + light.specular[i] * specular * shine[i]);
      }
      return out.map(v => Math.max(0, Math.min(1, v)));
    };
  }
  // Rasterize into a cropped buffer with a depth test and perspective-correct UVs.
  function raster(triangle, target, perspective) {
    const { points: p, uv, light, image, colour, blend } = triangle;
    const [a, b, c] = p, { left, top, width, height, pixels, depth } = target;
    const det = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (!Number.isFinite(det) || Math.abs(det) < 0.01) return;
    const minX = Math.max(left, Math.floor(Math.min(a.x, b.x, c.x))), maxX = Math.min(left + width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const minY = Math.max(top, Math.floor(Math.min(a.y, b.y, c.y))), maxY = Math.min(top + height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    const dxB = (c.y - a.y) / det, dyB = -(c.x - a.x) / det;
    const dxC = -(b.y - a.y) / det, dyC = (b.x - a.x) / det;
    let level = null;
    if (image) {
      const base = image.levels[0], duB = uv[1][0] - uv[0][0], duC = uv[2][0] - uv[0][0];
      const dvB = uv[1][1] - uv[0][1], dvC = uv[2][1] - uv[0][1];
      const across = Math.hypot((duB * dxB + duC * dxC) * base.width, (dvB * dxB + dvC * dxC) * base.height);
      const down = Math.hypot((duB * dyB + duC * dyC) * base.width, (dvB * dyB + dvC * dyC) * base.height);
      const mip = Math.max(0, Math.min(image.levels.length - 1, Math.floor(Math.log2(Math.max(1, across, down)))));
      level = image.levels[mip];
    }
    const inv = perspective ? p.map(v => 1 / Math.max(0.0001, v.depth)) : [1, 1, 1];
    const edge = (v, w) => (v.y < w.y || v.y === w.y && v.x > w.x) === (det > 0);
    const inclusive = [edge(b, c), edge(c, a), edge(a, b)];
    for (let y = minY; y <= maxY; y++) {
      let wb = (minX + 0.5 - a.x) * dxB + (y + 0.5 - a.y) * dyB;
      let wc = (minX + 0.5 - a.x) * dxC + (y + 0.5 - a.y) * dyC;
      for (let x = minX; x <= maxX; x++, wb += dxB, wc += dxC) {
        const wa = 1 - wb - wc;
        if (wa < -1e-7 || wb < -1e-7 || wc < -1e-7) continue;
        if (Math.abs(wa) < 1e-7 && !inclusive[0] || Math.abs(wb) < 1e-7 && !inclusive[1] || Math.abs(wc) < 1e-7 && !inclusive[2]) continue;
        const reciprocal = wa * inv[0] + wb * inv[1] + wc * inv[2];
        const z = perspective ? reciprocal : -(wa * a.depth + wb * b.depth + wc * c.depth);
        const index = (y - top) * width + x - left;
        if (z <= depth[index]) continue;
        const fa = wa * inv[0] / reciprocal, fb = wb * inv[1] / reciprocal, fc = wc * inv[2] / reciprocal;
        let red = colour[0] * 255, green = colour[1] * 255, blue = colour[2] * 255, alpha = colour[3] ?? 1;
        if (image) {
          const u = fa * uv[0][0] + fb * uv[1][0] + fc * uv[2][0], v = fa * uv[0][1] + fb * uv[1][1] + fc * uv[2][1];
          const sx = u * level.width - 0.5, sy = v * level.height - 0.5;
          const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
          const x0 = ((ix % level.width) + level.width) % level.width, y0 = ((iy % level.height) + level.height) % level.height;
          const x1 = (x0 + 1) % level.width, y1 = (y0 + 1) % level.height;
          const p00 = (y0 * level.width + x0) * 4, p10 = (y0 * level.width + x1) * 4;
          const p01 = (y1 * level.width + x0) * 4, p11 = (y1 * level.width + x1) * 4, texels = level.pixels;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          red *= (texels[p00] * w00 + texels[p10] * w10 + texels[p01] * w01 + texels[p11] * w11) / 255;
          green *= (texels[p00 + 1] * w00 + texels[p10 + 1] * w10 + texels[p01 + 1] * w01 + texels[p11 + 1] * w11) / 255;
          blue *= (texels[p00 + 2] * w00 + texels[p10 + 2] * w10 + texels[p01 + 2] * w01 + texels[p11 + 2] * w11) / 255;
          alpha *= (texels[p00 + 3] * w00 + texels[p10 + 3] * w10 + texels[p01 + 3] * w01 + texels[p11 + 3] * w11) / 255;
        }
        if (alpha <= 0.01 || !blend && alpha < 0.5) continue;
        const at = index * 4;
        red *= fa * light[0][0] + fb * light[1][0] + fc * light[2][0];
        green *= fa * light[0][1] + fb * light[1][1] + fc * light[2][1];
        blue *= fa * light[0][2] + fb * light[1][2] + fc * light[2][2];
        if (!blend) {
          pixels[at] = red; pixels[at + 1] = green; pixels[at + 2] = blue; pixels[at + 3] = 255;
          depth[index] = z;
        } else {
          const old = pixels[at + 3] / 255, out = alpha + old * (1 - alpha);
          pixels[at] = (red * alpha + pixels[at] * old * (1 - alpha)) / out;
          pixels[at + 1] = (green * alpha + pixels[at + 1] * old * (1 - alpha)) / out;
          pixels[at + 2] = (blue * alpha + pixels[at + 2] * old * (1 - alpha)) / out;
          pixels[at + 3] = out * 255;
        }
      }
    }
  }
  function draw(reference, transform, project, clip, ctx, perspective = true, sharedDepth = true, element = null) {
    const data = projected(reference, transform, project);
    if (!data) return null;
    const box = bounds(data.parts.flatMap(part => part.screen));
    if (!box) return null;
    const left = Math.max(0, Math.floor(box.x)), top = Math.max(0, Math.floor(box.y));
    const width = Math.min(ctx.canvas.width, Math.ceil(box.x + box.w)) - left;
    const height = Math.min(ctx.canvas.height, Math.ceil(box.y + box.h)) - top;
    if (width <= 0 || height <= 0) return null;
    const target = { left, top, width, height, pixels: new Uint8ClampedArray(width * height * 4), depth: new Float32Array(width * height).fill(-Infinity) };
    const shared = sharedDepth && sceneDepth && sceneWidth === ctx.canvas.width && sceneHeight === ctx.canvas.height;
    if (shared) for (let y = 0; y < height; y++) {
      const start = (top + y) * sceneWidth + left;
      target.depth.set(sceneDepth.subarray(start, start + width), y * width);
    }
    const opaque = [], transparent = [], shade = lighting(transform, element);
    for (const { mesh, world, screen, normals } of data.parts) {
      const vertexLights = normals.map((normal, i) => shade(normal, world[i]));
      for (const group of mesh.groups) {
        const material = data.model.materials[group.material], image = texture(data.model, material);
        const colour = material?.colour ?? [0.7, 0.7, 0.7, 1];
        const blend = material?.alphaMode === 'BLEND' || (colour[3] ?? 1) < 1 || Boolean(image?.partial);
        for (let i = group.start; i + 2 < group.start + group.count; i += 3) {
          const ids = mesh.indices.slice(i, i + 3), shown = ids.map(id => screen[id]);
          const points = shown.every(Boolean) ? shown : clip(ids.map(id => world[id]));
          if (points.length < 3) continue;
          for (let k = 1; k + 1 < points.length; k++) {
            const whole = shown.every(Boolean), tri = [points[0], points[k], points[k + 1]];
            const uv = whole ? ids.map(id => mesh.uvs.slice(id * 2, id * 2 + 2)) : [[0, 0], [0, 0], [0, 0]];
            const valid = whole && uv.every(pair => pair.length === 2);
            const entry = { points: tri, uv, image: valid ? image : null, colour, blend,
              light: whole ? ids.map(id => vertexLights[id] ?? ambient) : [ambient, ambient, ambient],
              distance: tri.reduce((sum, point) => sum + point.depth, 0) / 3 };
            (blend ? transparent : opaque).push(entry);
          }
        }
      }
    }
    for (const tri of opaque) raster(tri, target, perspective);
    transparent.sort((a, b) => b.distance - a.distance);
    for (const tri of transparent) raster(tri, target, perspective);
    if (shared) for (let y = 0; y < height; y++) {
      sceneDepth.set(target.depth.subarray(y * width, (y + 1) * width), (top + y) * sceneWidth + left);
    }
    if (surface.width !== width || surface.height !== height) {
      surface.width = width;
      surface.height = height;
    }
    surfaceContext.putImageData(new ImageData(target.pixels, width, height), 0, 0);
    ctx.drawImage(surface, left, top);
    return box;
  }
  return { setLibrary, onReady, extent, beginFrame, clearDepth, bindLightingToggle, draw, drawCharacter, chooseOutfit, orient, attachment, chooseBone, drawSkeleton, ready, idleFor, model: get, pathOf: reference => resolve(reference)?.path ?? null, animationFiles: () => models.map(item => item.path) };
})();
