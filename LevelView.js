// The viewport of the Level Editor. World coordinates have x to the right and y up; screen objects (HUD) use 800 x 600 with y down.
const LevelView = (() => {
  const SCREEN = [800, 600], WALLS = ['', '#ff5050', '#ffb040', '#c070ff', '#40b0ff'], HANDLE = 6, RADIANS = Math.PI / 180, FLATTEN = Math.SQRT1_2;
  const layers = { floor: true, models: true, front: true, hidden: true, patrol: true, walls: false };
  const camera = { x: 0, y: 0, zoom: 0.25 };
  const tinted = new WeakMap(), shots = new Map(), FRAME_RATE = 12, MOST_PIXELS = 6e7, hiddenKeys = new Set(), pending = [];
  let host = null, canvas = null, context = null, mode = 'world', waiting = false, drag = null, hover = null, wallImage = null, wallSource = null, tool = 'select', brush = { value: 1, size: 1 }, lit = false, animating = false, ticking = 0, framePixels = 0, frameZoom = 0;

  const isScreen = object => object.flat && (LevelFormat.isOn(object.get('IS_HUD')) || !LevelFormat.isOn(object.get('IS_WORLD')));
  const inMode = object => object.has('POSITION') && object.has('SCALE') && isScreen(object) === (mode === 'screen');
  const isPatrol = object => object.type === '3PAT';
  const isVisible = object => LevelFormat.isOn(object.get('IS_VISIBLE'));
  const isBehind = object => object.flat && LevelFormat.isOn(object.get('IS_BEHIND'));
  const flip = () => mode === 'world' ? -1 : 1;
  const toScreen = (x, y) => [(x - camera.x) * camera.zoom + canvas.width / 2, flip() * (y - camera.y) * camera.zoom + canvas.height / 2];
  const toWorld = (x, y) => [(x - canvas.width / 2) / camera.zoom + camera.x, flip() * (y - canvas.height / 2) / camera.zoom + camera.y];

  function layerOf(object) {
    if (isPatrol(object)) return 'patrol';
    if (!isVisible(object)) return 'hidden';
    return object.solid ? 'models' : isBehind(object) ? 'floor' : 'front';
  }

  const shown = object => inMode(object) && layers[layerOf(object)] && !hiddenKeys.has(object.key);

  // Things behind first, then the models from the back to the front, and then the rest.
  function drawOrder(objects) {
    const rank = { floor: 0, models: 1, front: 2, hidden: 3, patrol: 4 };
    return objects.map((object, i) => ({ object, i })).filter(({ object }) => shown(object)).map(({ object, i }) => {
      const kind = rank[layerOf(object)], [, y] = LevelFormat.numbers(object.get('POSITION'), 3);
      return { object, i, kind, depth: kind === 1 ? -y : kind === 0 || kind === 2 ? Number(object.get('LAYER')) || 0 : 0 };
    }).sort((a, b) => a.kind - b.kind || a.depth - b.depth || a.i - b.i).map(({ object }) => object);
  }

  const modelOf = object => object.solid ? LevelWorld.find(object.get('FILE'))?.path ?? null : null;

  // The size of an object in the level, around its position: { left, right, down, up, turn }.
  function boxOf(object) {
    const [wide, high] = LevelFormat.numbers(object.get('SCALE'), 3), turn = object.solid ? 0 : LevelFormat.numbers(object.get('ROTATION'), 3)[2];
    if (isPatrol(object)) return { left: -24, right: 24, down: -24, up: 24, turn: 0 };
    if (!object.solid) return { left: -Math.abs(wide) / 2, right: Math.abs(wide) / 2, down: -Math.abs(high) / 2, up: Math.abs(high) / 2, turn };
    const shot = shotOf(object);
    if (shot?.box) return { ...shot.box, turn: 0 };
    const low = LevelFormat.numbers(object.get('BBOXMIN'), 3), top = LevelFormat.numbers(object.get('BBOXMAX'), 3), half = Math.max(20, (top[0] - low[0]) * Math.abs(wide) / 2);
    return { left: -half, right: half, down: Math.min(0, low[1] * high), up: Math.max(40, top[1] * high * 0.7), turn: 0 };
  }

  // Turns a point the way the game does: around z, then x, then y.
  function spinner(rotation) {
    const [x, y, z] = rotation.map(angle => angle * RADIANS), [sx, cx, sy, cy, sz, cz] = [Math.sin(x), Math.cos(x), Math.sin(y), Math.cos(y), Math.sin(z), Math.cos(z)];
    return ([a, b, c]) => {
      const a1 = a * cz - b * sz, b1 = a * sz + b * cz, b2 = b1 * cx - c * sx, c2 = b1 * sx + c * cx;
      return [a1 * cy + c2 * sy, b2, c2 * cy - a1 * sy];
    };
  }

  // Places a point of a model. The art faces the right when nothing is turned. The game shows IS_ORTHO models
  // from 45 degrees above, by first turning the model around the axis of the camera as seen from the model.
  function turner(rotation, scale, tilted) {
    const spin = spinner(rotation), [x, y, z] = spin([-45, 0, 0]), tilt = tilted ? spinner([x, y, -z]) : point => point;
    return ([mx, my, mz]) => spin(tilt([-mz, my, -mx]).map((value, i) => value * scale[i]));
  }

  // Models are drawn once for every size and direction, a few in each frame, and kept as pictures.
  function shotOf(object) {
    const path = modelOf(object);
    if (!path) return null;
    const rotation = LevelFormat.numbers(object.get('ROTATION'), 3).map(angle => Math.round(angle)), scale = LevelFormat.numbers(object.get('SCALE'), 3), level = Math.max(-5, Math.min(1, Math.ceil(Math.log2(camera.zoom))));
    const tilted = LevelFormat.isOn(object.get('IS_ORTHO')), base = `${path}|${rotation}|${scale.map(value => value.toFixed(2))}|${tilted}`, key = `${base}|${level}`;
    if (!shots.has(key)) {
      if (!SceneMeshes.model(path)) return null;
      shots.set(key, { old: shots.get(base) });
      pending.push({ key, base, path, rotation, scale, tilted, density: 2 ** level });
    }
    const shot = shots.get(key);
    return shot.box ? shot : shot.old ?? null;
  }

  // The picture of a model in its idle animation now. The pictures are drawn one after another, and the still one is shown until then.
  function frameOf(shot) {
    const model = animating && shot.from && SceneMeshes.model(shot.from.path), animation = model && SceneMeshes.idleFor(model);
    if (!animation) return shot;
    if (frameZoom !== shot.from.density) {
      clearFrames();
      frameZoom = shot.from.density;
    }
    const count = Math.max(2, Math.min(24, Math.round(animation.duration * FRAME_RATE))), now = Math.floor(performance.now() / 1000 / animation.duration * count) % count;
    shot.frames ??= [];
    if (shot.frames.length < count && !shot.waiting && framePixels < MOST_PIXELS) {
      shot.waiting = true;
      pending.push({ ...shot.from, shot, layer: { animation, time: shot.frames.length * animation.duration / count } });
    }
    return shot.frames.length === count ? shot.frames[now] : shot;
  }

  function animate(on) {
    animating = on;
    clearInterval(ticking);
    if (on) ticking = setInterval(() => { if (!document.hidden && host.level()) refresh(); }, 1000 / FRAME_RATE);
    else clearFrames();
    refresh();
  }

  function clearFrames() {
    for (const shot of shots.values()) if (shot) delete shot.frames;
    framePixels = 0;
  }

  function takeShot({ key, base, path, rotation, scale, tilted, density, shot: still, layer }) {
    // After a refresh the model may still have to be read again.
    if (!SceneMeshes.model(path)) {
      if (still) still.waiting = false;
      else shots.delete(key);
      return;
    }
    const shot = still ?? shots.get(key), model = layer ? SceneAnimation.pose(SceneMeshes.model(path), layer) : path, extent = SceneMeshes.extent(model), units = SceneMeshes.model(path).units || ModelFiles.UNITS;
    if (still) still.waiting = false;
    if (!shot || !extent || still && !still.frames) return;
    if (!lit) {
      LevelFiles.light();
      lit = true;
    }
    const factor = units / ModelFiles.UNITS, turn = turner(rotation, scale.map(value => value * factor), tilted), corners = [0, 1, 2, 3, 4, 5, 6, 7].map(bits => turn(extent.center.map((value, i) => value + (bits >> i & 1 ? 0.5 : -0.5) * extent.size[i])));
    const box = { left: Math.min(...corners.map(p => p[0])), right: Math.max(...corners.map(p => p[0])), down: Math.min(...corners.map(p => p[1])), up: Math.max(...corners.map(p => p[1])) };
    const size = Math.max(box.right - box.left, box.up - box.down), scaleTo = Math.min(density, (still ? 384 : 1024) / Math.max(1, size)), image = document.createElement('canvas');
    image.width = Math.max(1, Math.ceil((box.right - box.left) * scaleTo));
    image.height = Math.max(1, Math.ceil((box.up - box.down) * scaleTo));
    SceneMeshes.draw(model, turn, ([x, y, z]) => ({ x: (x - box.left) * scaleTo, y: (box.up - y) * scaleTo, depth: z }), () => [], image.getContext('2d'), false, false);
    if (still) {
      still.frames.push({ box, image });
      framePixels += image.width * image.height;
      return;
    }
    Object.assign(shot, { box, image, old: null, from: { path, rotation, scale, tilted, density } });
    shots.set(base, shot);
  }

  function work() {
    const end = performance.now() + 14;
    let done = 0;
    while (pending.length && (!done || performance.now() < end)) {
      try {
        takeShot(pending.pop());
      } catch (error) {
        console.warn(error);
      }
      done++;
    }
    if (shots.size > 3000) {
      shots.clear();
      framePixels = 0;
    }
    if (done) refresh();
  }

  function refresh() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      draw();
      work();
    });
  }

  // The colour of an object is multiplied with its picture.
  function colouredImage(image, colour) {
    const parts = colour.slice(0, 3).map(value => Math.round(Math.max(0, Math.min(1, value)) * 255));
    if (parts.every(value => value > 250)) return image;
    if (!tinted.has(image)) tinted.set(image, new Map());
    const known = tinted.get(image), key = parts.join();
    if (!known.has(key)) {
      const copy = document.createElement('canvas'), paint = copy.getContext('2d');
      copy.width = image.width;
      copy.height = image.height;
      paint.drawImage(image, 0, 0);
      paint.globalCompositeOperation = 'multiply';
      paint.fillStyle = `rgb(${key})`;
      paint.fillRect(0, 0, copy.width, copy.height);
      paint.globalCompositeOperation = 'destination-in';
      paint.drawImage(image, 0, 0);
      known.set(key, copy);
    }
    return known.get(key);
  }

  function outside(object, box) {
    const [x, y] = LevelFormat.numbers(object.get('POSITION'), 3), [a, b] = toScreen(x, y), reach = Math.hypot(Math.max(-box.left, box.right), Math.max(-box.down, box.up)) * camera.zoom + 4;
    return a + reach < 0 || b + reach < 0 || a - reach > canvas.width || b - reach > canvas.height;
  }

  function placeAt(object) {
    const [x, y] = LevelFormat.numbers(object.get('POSITION'), 3), [a, b] = toScreen(x, y);
    context.setTransform(1, 0, 0, 1, a, b);
    if (!object.solid) context.rotate(flip() * LevelFormat.numbers(object.get('ROTATION'), 3)[2] * RADIANS);
  }

  function outline(box, colour, dash = [], width = 1) {
    const z = camera.zoom;
    context.strokeStyle = colour;
    context.lineWidth = width;
    context.setLineDash(dash);
    context.strokeRect(box.left * z, -box.up * z, (box.right - box.left) * z, (box.up - box.down) * z);
    context.setLineDash([]);
  }

  function drawObject(object) {
    const box = boxOf(object);
    if (outside(object, box)) return;
    placeAt(object);
    const z = camera.zoom, wide = (box.right - box.left) * z, high = (box.up - box.down) * z;
    if (isPatrol(object)) {
      context.fillStyle = '#50d080';
      context.strokeStyle = 'black';
      context.lineWidth = 1;
      context.beginPath();
      context.arc(0, 0, Math.max(4, Math.min(9, 24 * z)), 0, Math.PI * 2);
      context.fill();
      context.stroke();
      if (z > 0.15) label(object.name, 11, 4);
      return;
    }
    const colour = LevelFormat.numbers(object.get('COLOR_RGBA') ?? '1,1,1,1', 4);
    context.globalAlpha = Math.max(0, Math.min(1, LevelFormat.numbers(object.get('TRANSLUCENCY') ?? '1', 1)[0])) * (isVisible(object) ? 1 : 0.35);
    if (object.solid) {
      const still = shotOf(object), shot = still && frameOf(still);
      if (shot?.image) context.drawImage(shot.image, shot.box.left * z, -shot.box.up * z, (shot.box.right - shot.box.left) * z, (shot.box.up - shot.box.down) * z);
      else outline(box, '#80b0ff', [4, 4]);
    } else {
      const { image, failed } = LevelWorld.picture(object.get('FILE'));
      if (image) {
        const [sx, sy] = LevelFormat.numbers(object.get('SCALE'), 3);
        context.scale(sx < 0 ? -1 : 1, sy < 0 ? -1 : 1);
        context.drawImage(colouredImage(image, colour), -wide / 2, -high / 2, wide, high);
      } else if (failed && isVisible(object)) {
        context.globalAlpha = 1;
        outline(box, '#ff70c0', [4, 4]);
      }
    }
    context.globalAlpha = 1;
    if (!isVisible(object)) {
      placeAt(object);
      outline(box, '#ffe060', [6, 4]);
      if (z > 0.12) label(object.name || LevelFields.typeName(object), 4, 12, box);
    }
  }

  function label(text, x, y, box) {
    if (!text) return;
    context.font = '12px Trebuchet MS, Arial, sans-serif';
    context.lineWidth = 3;
    context.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    context.fillStyle = 'white';
    const left = (box ? box.left * camera.zoom : 0) + x, top = (box ? -box.up * camera.zoom : 0) + y;
    context.strokeText(text, left, top);
    context.fillText(text, left, top);
  }

  function arrow(from, to, colour) {
    const [x, y] = to, angle = Math.atan2(y - from[1], x - from[0]);
    context.strokeStyle = context.fillStyle = colour;
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(...from);
    context.lineTo(x, y);
    context.stroke();
    if (Math.hypot(x - from[0], y - from[1]) < 45) return;
    context.beginPath();
    context.moveTo(x - 9 * Math.cos(angle), y - 9 * Math.sin(angle));
    context.lineTo(x - 18 * Math.cos(angle - 0.35), y - 18 * Math.sin(angle - 0.35));
    context.lineTo(x - 18 * Math.cos(angle + 0.35), y - 18 * Math.sin(angle + 0.35));
    context.fill();
  }

  const pointOf = object => toScreen(...LevelFormat.numbers(object.get('POSITION'), 2));

  function drawRoutes(objects, selection) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    const points = new Map(objects.filter(object => isPatrol(object) && object.name).map(object => [object.name.toUpperCase(), object]));
    for (const object of objects) {
      const next = points.get((object.get('NEXTPATROL') ?? '').toUpperCase());
      if (!next || next === object || !inMode(object) || hiddenKeys.has(object.key)) continue;
      if (isPatrol(object) ? layers.patrol : selection.has(object.key)) arrow(pointOf(object), pointOf(next), isPatrol(object) ? '#50d080' : '#ffd050');
    }
  }

  function drawWalls(grid) {
    if (wallSource !== grid) {
      const size = LevelFormat.CELLS, image = new ImageData(size, size), colours = WALLS.map(colour => colour ? [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16)) : null);
      for (let i = 0; i < grid.length; i++) if (grid[i]) image.data.set([...(colours[grid[i]] ?? [255, 255, 255]), 130], 4 * ((i % size) * size + Math.floor(i / size)));
      wallImage ??= Object.assign(document.createElement('canvas'), { width: size, height: size });
      wallImage.getContext('2d').putImageData(image, 0, 0);
      wallSource = grid;
    }
    const [x, y] = toScreen(-LevelFormat.EDGE, LevelFormat.EDGE), size = LevelFormat.CELLS * LevelFormat.CELL * camera.zoom;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.imageSmoothingEnabled = false;
    context.drawImage(wallImage, x, y, size, size);
    context.imageSmoothingEnabled = true;
    context.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    context.lineWidth = 1;
    context.strokeRect(x, y, size, size);
  }

  // The lines that objects snap to, or every second, fourth and so on when they would be too close together.
  function drawGrid() {
    let step = host.snap();
    if (!step) return;
    while (step * camera.zoom < 12) step *= 2;
    const [x1, y1] = toWorld(0, 0), [x2, y2] = toWorld(canvas.width, canvas.height);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    context.lineWidth = 1;
    context.beginPath();
    for (let x = Math.ceil(x1 / step) * step; x <= x2; x += step) {
      const at = Math.round(toScreen(x, 0)[0]) + 0.5;
      context.moveTo(at, 0);
      context.lineTo(at, canvas.height);
    }
    for (let y = Math.ceil(Math.min(y1, y2) / step) * step; y <= Math.max(y1, y2); y += step) {
      const at = Math.round(toScreen(0, y)[1]) + 0.5;
      context.moveTo(0, at);
      context.lineTo(canvas.width, at);
    }
    context.stroke();
  }

  function draw() {
    if (!canvas) return;
    const width = Math.max(1, Math.round(canvas.clientWidth)), height = Math.max(1, Math.round(canvas.clientHeight)), level = host.level(), selection = new Set(host.selection().map(({ key }) => key));
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = '#101418';
    context.fillRect(0, 0, width, height);
    if (!level) return;
    if (mode === 'screen') {
      const [x, y] = toScreen(0, 0);
      context.fillStyle = '#28303a';
      context.fillRect(x, y, SCREEN[0] * camera.zoom, SCREEN[1] * camera.zoom);
    }
    for (const object of drawOrder(level.objects)) drawObject(object);
    if (mode === 'world') {
      drawRoutes(level.objects, selection);
      if (layers.walls || tool === 'walls') drawWalls(drag?.grid ?? level.grid);
    } else {
      const [x, y] = toScreen(0, 0);
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.strokeStyle = 'white';
      context.strokeRect(x, y, SCREEN[0] * camera.zoom, SCREEN[1] * camera.zoom);
    }
    drawGrid();
    for (const object of host.selection()) {
      if (!inMode(object)) continue;
      placeAt(object);
      outline(boxOf(object), '#ffffff', [], 2);
      outline(boxOf(object), '#2080ff', [5, 5], 2);
    }
    const handles = handlesOf();
    context.setTransform(1, 0, 0, 1, 0, 0);
    for (const { kind, x, y } of handles) {
      context.fillStyle = kind === 'turn' ? '#ffd050' : 'white';
      context.strokeStyle = 'black';
      context.lineWidth = 1;
      context.beginPath();
      if (kind === 'turn') context.arc(x, y, HANDLE, 0, Math.PI * 2);
      else context.rect(x - HANDLE + 1, y - HANDLE + 1, HANDLE * 2 - 2, HANDLE * 2 - 2);
      context.fill();
      context.stroke();
    }
    if (drag?.kind === 'box') {
      const { start, now } = drag;
      context.fillStyle = 'rgba(80, 150, 255, 0.2)';
      context.strokeStyle = '#80b0ff';
      context.fillRect(start[0], start[1], now[0] - start[0], now[1] - start[1]);
      context.strokeRect(start[0], start[1], now[0] - start[0], now[1] - start[1]);
    }
    if (tool === 'walls' && hover && mode === 'world') {
      const [column, row] = LevelFormat.cellAt(...toWorld(...hover)), cell = LevelFormat.CELL * camera.zoom, from = Math.floor((brush.size - 1) / 2);
      const [x, y] = toScreen((column - from) * LevelFormat.CELL - LevelFormat.EDGE, LevelFormat.EDGE - (row - from) * LevelFormat.CELL);
      context.strokeStyle = 'white';
      context.strokeRect(x, y, cell * brush.size, cell * brush.size);
    }
  }

  // The four corners change the size and the round handle turns the object. Only a single object has them.
  function handlesOf() {
    const chosen = host.selection(), [object] = chosen;
    if (chosen.length !== 1 || tool !== 'select' || !inMode(object) || isPatrol(object) || !shown(object)) return [];
    const box = boxOf(object), [x, y] = pointOf(object), z = camera.zoom, angle = flip() * box.turn * RADIANS, spin = (a, b) => ({ x: x + a * Math.cos(angle) - b * Math.sin(angle), y: y + a * Math.sin(angle) + b * Math.cos(angle) });
    const corners = [[box.left, -box.up], [box.right, -box.up], [box.right, -box.down], [box.left, -box.down]].map(([a, b]) => ({ kind: 'size', ...spin(a * z, b * z) }));
    // Small objects have no corners, because those would leave no room to drag the object itself.
    if (Math.min(box.right - box.left, box.up - box.down) * z < 40) corners.length = 0;
    if (!object.solid) return [...corners, { kind: 'turn', ...spin(0, -box.up * z - 22) }];
    // A model is turned on the ground, so its handle shows the way it looks.
    const yaw = LevelFormat.numbers(object.get('ROTATION'), 3)[1] * RADIANS, reach = Math.max(34, (box.right - box.left) * z / 2 + 14);
    return [...corners, { kind: 'turn', x: x + Math.cos(yaw) * reach, y: y + Math.sin(yaw) * reach * FLATTEN }];
  }

  function hits(object, px, py) {
    const box = boxOf(object), [x, y] = pointOf(object), angle = -flip() * box.turn * RADIANS, a = px - x, b = py - y, u = (a * Math.cos(angle) - b * Math.sin(angle)) / camera.zoom, v = -(a * Math.sin(angle) + b * Math.cos(angle)) / camera.zoom, slack = 3 / camera.zoom;
    return u >= box.left - slack && u <= box.right + slack && v >= box.down - slack && v <= box.up + slack;
  }

  const under = (x, y) => drawOrder(host.level().objects).reverse().filter(object => hits(object, x, y));
  const spot = event => {
    const area = canvas.getBoundingClientRect();
    return [event.clientX - area.left, event.clientY - area.top];
  };

  function paint(from, to) {
    const { CELLS } = LevelFormat, steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / Math.max(1, LevelFormat.CELL * camera.zoom / 2))), reach = Math.floor((brush.size - 1) / 2);
    for (let step = 0; step <= steps; step++) {
      const [column, row] = LevelFormat.cellAt(...toWorld(from[0] + (to[0] - from[0]) * step / steps, from[1] + (to[1] - from[1]) * step / steps));
      for (let a = 0; a < brush.size; a++) for (let b = 0; b < brush.size; b++) {
        const at = LevelFormat.cellIndex(column - reach + a, row - reach + b);
        if (at >= 0 && at < CELLS * CELLS) drag.grid[at] = brush.value;
      }
    }
    wallSource = null;
  }

  function down(event) {
    if (!host.level() || drag) return;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    event.preventDefault();
    const start = spot(event), base = { start, now: start, moved: false };
    if (event.button || event.altKey) drag = { ...base, kind: 'pan', view: { ...camera } };
    else if (tool === 'walls' && mode === 'world') {
      drag = { ...base, kind: 'paint', grid: host.level().grid.slice() };
      paint(start, start);
    } else {
      const handle = handlesOf().find(({ x, y }) => Math.hypot(x - start[0], y - start[1]) < HANDLE + 4), chosen = host.selection().filter(shown), on = chosen.some(object => hits(object, ...start));
      if (handle) drag = { ...base, kind: handle.kind, objects: chosen, left: true };
      else if (event.shiftKey) drag = { ...base, kind: 'box', left: true };
      else if (on) drag = { ...base, kind: 'move', objects: chosen, left: true };
      else drag = { ...base, kind: 'pan', view: { ...camera }, left: true };
    }
    refresh();
  }

  const snapTo = value => {
    const step = host.snap();
    return step ? Math.round(value / step) * step : value;
  };

  function move(event) {
    hover = spot(event);
    if (!drag) {
      if (host.level()) host.hover(...toWorld(...hover), mode);
      if (tool === 'walls') refresh();
      canvas.style.cursor = tool === 'walls' ? 'crosshair' : handlesOf().some(({ x, y }) => Math.hypot(x - hover[0], y - hover[1]) < HANDLE + 4) ? 'pointer' : host.level() && host.selection().some(object => shown(object) && hits(object, ...hover)) ? 'move' : 'default';
      return;
    }
    const { start, kind } = drag, before = drag.now;
    drag.now = hover;
    if (!drag.moved && Math.hypot(hover[0] - start[0], hover[1] - start[1]) < 4 && kind !== 'paint') return;
    drag.moved = true;
    const dx = (hover[0] - start[0]) / camera.zoom, dy = flip() * (hover[1] - start[1]) / camera.zoom;
    if (kind === 'pan') Object.assign(camera, { x: drag.view.x - dx, y: drag.view.y - dy });
    else if (kind === 'paint') paint(before, hover);
    else if (kind === 'move') {
      const [x, y] = LevelFormat.numbers(drag.objects[0].get('POSITION'), 3), stepX = snapTo(x + dx) - x, stepY = snapTo(y + dy) - y;
      host.edit(drag.objects.map(object => moved(object, stepX, stepY)), 'drag');
    } else if (kind === 'size') {
      const [object] = drag.objects, scale = LevelFormat.numbers(object.get('SCALE'), 3), [x, y] = pointOf(object);
      if (object.solid) {
        const grow = Math.max(0.05, Math.hypot(hover[0] - x, hover[1] - y) / Math.max(1, Math.hypot(start[0] - x, start[1] - y)));
        host.edit([LevelFormat.change(object, { SCALE: LevelFormat.vector(scale.map(value => value * grow)) })], 'drag');
      } else {
        const angle = -flip() * LevelFormat.numbers(object.get('ROTATION'), 3)[2] * RADIANS, turned = ([a, b]) => [Math.abs((a - x) * Math.cos(angle) - (b - y) * Math.sin(angle)), Math.abs((a - x) * Math.sin(angle) + (b - y) * Math.cos(angle))];
        const [a, b] = turned(hover), [oldA, oldB] = turned(start), even = Math.max(a / Math.max(1, oldA), b / Math.max(1, oldB)), sides = event.ctrlKey ? [Math.max(1, 2 * a / camera.zoom), Math.max(1, 2 * b / camera.zoom)] : [Math.abs(scale[0]) * even, Math.abs(scale[1]) * even];
        host.edit([LevelFormat.change(object, { SCALE: LevelFormat.vector([sides[0] * (Math.sign(scale[0]) || 1), sides[1] * (Math.sign(scale[1]) || 1), scale[2]]) })], 'drag');
      }
    } else if (kind === 'turn') {
      const [object] = drag.objects, rotation = LevelFormat.numbers(object.get('ROTATION'), 3), [x, y] = pointOf(object), angle = ([a, b]) => Math.atan2((b - y) / (object.solid ? FLATTEN : 1), a - x) / RADIANS, at = object.solid ? 1 : 2;
      let value = rotation[at] + (object.solid ? 1 : flip()) * (angle(hover) - angle(start));
      if (event.shiftKey) value = Math.round(value / 15) * 15;
      rotation[at] = (value % 360 + 360) % 360;
      host.edit([LevelFormat.change(object, { ROTATION: LevelFormat.vector(rotation) })], 'drag');
    }
    refresh();
  }

  // Lets go of what is dragged or painted without keeping it.
  function drop() {
    drag = wallSource = null;
    refresh();
  }

  function up() {
    if (!drag) return;
    const { kind, moved: dragged, start, now, grid, left } = drag, [object] = under(...start);
    drag = null;
    if (kind === 'paint') host.paint(grid);
    else if (kind === 'box' && dragged) {
      const [x1, x2] = [start[0], now[0]].sort((a, b) => a - b), [y1, y2] = [start[1], now[1]].sort((a, b) => a - b);
      host.select(host.level().objects.filter(item => {
        if (!shown(item)) return false;
        const box = boxOf(item), [x, y] = pointOf(item), z = camera.zoom, turn = Math.abs(box.turn * RADIANS), wide = (box.right - box.left) / 2 * z, high = (box.up - box.down) / 2 * z, a = wide * Math.abs(Math.cos(turn)) + high * Math.abs(Math.sin(turn)), b = wide * Math.abs(Math.sin(turn)) + high * Math.abs(Math.cos(turn));
        const middle = [x + (box.left + box.right) / 2 * z, y - (box.up + box.down) / 2 * z];
        return middle[0] - a >= x1 && middle[0] + a <= x2 && middle[1] - b >= y1 && middle[1] + b <= y2;
      }));
    } else if (left && !dragged) {
      const all = under(...start), chosen = host.selection(), at = all.findIndex(({ key }) => chosen.some(item => item.key === key));
      if (kind === 'box') {
        if (object) host.select(chosen.some(({ key }) => key === object.key) ? chosen.filter(({ key }) => key !== object.key) : [...chosen, object]);
      } else if (kind === 'move' || kind === 'pan') host.select(all.length ? [all[(at + 1) % all.length]] : []);
    } else if (['move', 'size', 'turn'].includes(kind) && dragged) host.settle();
    refresh();
  }

  // The outer sides of an object in the level or on the screen: { x: [low, high], y: [low, high] }.
  function extentOf(object) {
    const [x, y] = LevelFormat.numbers(object.get('POSITION'), 3), box = boxOf(object), angle = Math.abs(box.turn * RADIANS), wide = (box.right - box.left) / 2, high = (box.up - box.down) / 2;
    const a = wide * Math.abs(Math.cos(angle)) + high * Math.abs(Math.sin(angle)), b = wide * Math.abs(Math.sin(angle)) + high * Math.abs(Math.cos(angle)), mx = x + (box.left + box.right) / 2, my = y + (box.up + box.down) / 2;
    return { x: [mx - a, mx + a], y: [my - b, my + b] };
  }

  function moved(object, dx, dy) {
    const [x, y, z] = LevelFormat.numbers(object.get('POSITION'), 3);
    return LevelFormat.change(object, { POSITION: LevelFormat.vector([x + dx, y + dy, z]) });
  }

  function zoomAt(x, y, amount) {
    const before = toWorld(x, y);
    camera.zoom = Math.max(0.01, Math.min(8, camera.zoom * amount));
    const after = toWorld(x, y);
    camera.x += before[0] - after[0];
    camera.y += before[1] - after[1];
    refresh();
  }

  // Shows every object, or only the given ones.
  function fit(objects) {
    const level = host.level();
    if (!level) return;
    const list = (objects ?? level.objects).filter(inMode);
    let area = mode === 'screen' ? [0, 0, ...SCREEN] : [0, 0, 1000, 1000];
    if (list.length && (objects || mode === 'world')) {
      const boxes = list.map(object => {
        const [x, y] = LevelFormat.numbers(object.get('POSITION'), 3), box = boxOf(object);
        return [x + box.left, y - Math.max(box.up, -box.down), x + box.right, y + Math.max(box.up, -box.down)];
      });
      area = [0, 1, 2, 3].map(i => boxes.reduce((best, box) => (i < 2 ? Math.min : Math.max)(best, box[i]), i < 2 ? Infinity : -Infinity));
    }
    const width = canvas.clientWidth || 640, height = canvas.clientHeight || 480;
    camera.x = (area[0] + area[2]) / 2;
    camera.y = (area[1] + area[3]) / 2;
    camera.zoom = Math.max(0.01, Math.min(objects ? 1 : 8, 0.92 * Math.min(width / Math.max(1, area[2] - area[0]), height / Math.max(1, area[3] - area[1]))));
    if (objects) camera.zoom = Math.min(camera.zoom, 0.6 * Math.min(width / Math.max(1, area[2] - area[0]), height / Math.max(1, area[3] - area[1])));
    refresh();
  }

  // Brings objects into view, but only moves when they are not already there.
  function show(objects) {
    const [object] = objects;
    if (!object?.has('POSITION')) return;
    if (isScreen(object) !== (mode === 'screen')) setMode(isScreen(object) ? 'screen' : 'world');
    const [x, y] = pointOf(object);
    if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) [camera.x, camera.y] = LevelFormat.numbers(object.get('POSITION'), 2);
    refresh();
  }

  function setMode(next) {
    mode = next;
    host.modeChanged(mode);
    fit();
  }

  function init(options) {
    host = options;
    canvas = options.canvas;
    context = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', () => {
      drop();
      host.settle();
    });
    canvas.addEventListener('pointerleave', () => {
      hover = null;
      refresh();
    });
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      zoomAt(...spot(event), Math.exp(-event.deltaY * 0.0015));
    }, { passive: false });
    SceneMeshes.onReady(refresh);
    new ResizeObserver(refresh).observe(canvas);
  }

  return {
    init, refresh, fit, show, animate, modelOf, setMode, moved, extentOf, WALLS, layers, isScreen, inMode,
    mode: () => mode, tool: () => tool, isDragging: () => Boolean(drag), drop,
    centre: () => [camera.x, camera.y],
    setTool: next => { tool = next; refresh(); }, setBrush: next => { brush = { ...brush, ...next }; refresh(); },
    isHidden: object => hiddenKeys.has(object.key), hiddenCount: () => hiddenKeys.size,
    hide: (objects, hidden) => { objects.forEach(({ key }) => hidden ? hiddenKeys.add(key) : hiddenKeys.delete(key)); refresh(); },
    showAll: () => { hiddenKeys.clear(); refresh(); },
    forget: () => { shots.clear(); framePixels = 0; pending.length = 0; hiddenKeys.clear(); }
  };
})();
