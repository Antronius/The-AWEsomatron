// The viewport of the OPK Editor. It uses the places of the big background picture of a zone, 2560 x 1920 with y down.
const OPKView = (() => {
  const SIZE = [2560, 1920], LOWER = 11, POINT = 14, PATH = '#ffd050';
  const layers = { ground: true, objects: true, front: true, people: true, hidden: true, paths: true, map: false };
  const camera = { x: SIZE[0] / 2, y: SIZE[1] / 2, zoom: 0.4 }, hiddenKeys = new Set();
  let host = null, canvas = null, context = null, waiting = false, drag = null, hover = null, ticking = 0;

  const toScreen = (x, y) => [(x - camera.x) * camera.zoom + canvas.width / 2, (y - camera.y) * camera.zoom + canvas.height / 2];
  const toWorld = (x, y) => [(x - canvas.width / 2) / camera.zoom + camera.x, (y - canvas.height / 2) / camera.zoom + camera.y];
  const hasPlace = object => object.kind !== 'zone';
  const isVisible = object => Boolean(OPKFormat.get(object, 'visible'));
  const about = object => OPKProgram.type(object.type)?.fields ?? {};

  function layerOf(object) {
    if (object.kind === 'trigger') return 'paths';
    if (!isVisible(object)) return 'hidden';
    if (object.kind === 'person' || object.kind === 'player') return 'people';
    return about(object).layer === 2 ? 'front' : 'objects';
  }

  const shown = object => hasPlace(object) && layers[layerOf(object)] && !hiddenKeys.has(object.key);
  const spriteOf = object => object.kind === 'trigger' ? null : OPKTypes.sprite(object.type, OPKFormat.zoneOf(host.level()), OPKFormat.has(object, 'animation') ? OPKFormat.get(object, 'animation') : '', ticking ? performance.now() / 1000 : 0);

  // Where the picture of an object is: { x, y, width, height }.
  function boxOf(object, sprite = spriteOf(object)) {
    const [x, y] = OPKFormat.placeOf(object), width = sprite?.width ?? POINT * 2, height = sprite?.height ?? POINT * 2, lower = sprite ? LOWER + (about(object).lower ?? 0) : 0;
    return { x: x - Math.trunc(width / 2), y: y + lower - Math.trunc(height / 2), width, height };
  }

  // The game sorts by the place plus the "base" of an object, and draws the things in front after that (419AB0, 41B687).
  function drawOrder() {
    return host.level().objects.map((object, i) => ({ object, i })).filter(({ object }) => shown(object)).map(({ object, i }) => {
      const { layer = 1, step = 1 } = about(object), kind = object.kind === 'trigger' ? 9 : layer === 2 ? 1 + step : 1;
      return { object, i, kind, depth: kind === 1 ? OPKFormat.placeOf(object)[1] + OPKFormat.get(object, 'base') : 0 };
    }).sort((a, b) => a.kind - b.kind || a.depth - b.depth || a.i - b.i).map(({ object }) => object);
  }

  function refresh() {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      draw();
    });
  }

  function animate(on) {
    clearInterval(ticking);
    ticking = on ? setInterval(() => { if (!document.hidden && host.level()) refresh(); }, 60) : 0;
    refresh();
  }

  function arrow(from, to, colour, faint) {
    const [x1, y1] = toScreen(...from), [x2, y2] = toScreen(...to), length = Math.hypot(x2 - x1, y2 - y1);
    if (length < 8) return;
    const angle = Math.atan2(y2 - y1, x2 - x1), middle = [(x1 + x2) / 2, (y1 + y2) / 2];
    context.globalAlpha = faint ? 0.45 : 0.9;
    context.strokeStyle = context.fillStyle = colour;
    context.lineWidth = faint ? 1 : 2;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
    context.beginPath();
    context.moveTo(middle[0] + Math.cos(angle) * 8, middle[1] + Math.sin(angle) * 8);
    for (const side of [2.5, -2.5]) context.lineTo(middle[0] + Math.cos(angle + side) * 8, middle[1] + Math.sin(angle + side) * 8);
    context.fill();
    context.globalAlpha = 1;
  }

  // Fixed ways are always shown, and the random ones only for what is selected.
  function drawPaths(chosen) {
    const objects = host.level().objects, byTag = new Map();
    for (const object of objects) if (hasPlace(object)) {
      const tag = OPKFormat.get(object, 'tag').toUpperCase();
      if (!byTag.has(tag)) byTag.set(tag, object);
    }
    for (const object of objects) {
      const selected = chosen.has(object.key), isPath = object.kind === 'trigger' && OPKFormat.get(object, 'action') === OPKFormat.GOTO;
      if (!hasPlace(object) || hiddenKeys.has(object.key) || !(selected || isPath)) continue;
      const event = OPKFormat.get(object, 'event'), names = OPKFormat.targets(event);
      if (names.length > 1 && !selected) continue;
      for (const name of names) {
        const target = byTag.get(name.toUpperCase());
        if (target && target !== object) arrow(OPKFormat.placeOf(object), OPKFormat.placeOf(target), PATH, names.length > 1);
      }
    }
  }

  function drawPoint(object) {
    const [x, y] = toScreen(...OPKFormat.placeOf(object)), size = Math.max(5, Math.min(12, POINT * camera.zoom)), tag = OPKFormat.get(object, 'tag');
    context.fillStyle = object.kind === 'trigger' ? PATH : '#a0d0ff';
    context.strokeStyle = 'black';
    context.lineWidth = 1;
    context.beginPath();
    context.arc(x, y, size, 0, Math.PI * 2);
    context.fill();
    context.stroke();
    if (camera.zoom < 0.25) return;
    context.font = '12px sans-serif';
    context.lineWidth = 3;
    context.strokeText(tag, x + size + 3, y + 4);
    context.fillStyle = 'white';
    context.fillText(tag, x + size + 3, y + 4);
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
    const width = canvas.clientWidth, height = canvas.clientHeight, level = host.level();
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!level) return;
    const zone = OPKFormat.zoneOf(level), chosen = new Set(host.selection().map(({ key }) => key)), [left, top] = toScreen(0, 0), zoom = camera.zoom;
    const picture = (name, colour) => {
      const { image } = OPKPictures.get(`zone${zone}/z${zone}${name}.pcx`, false, colour);
      if (image) context.drawImage(image, left, top, SIZE[0] * zoom, SIZE[1] * zoom);
    };
    context.fillStyle = '#202830';
    context.fillRect(left, top, SIZE[0] * zoom, SIZE[1] * zoom);
    if (layers.ground) picture('bg');
    for (const object of drawOrder()) {
      const sprite = spriteOf(object);
      if (!sprite) {
        drawPoint(object);
        continue;
      }
      const box = boxOf(object, sprite), [x, y] = toScreen(box.x, box.y);
      if (x > canvas.width || y > canvas.height || x + sprite.image.width * zoom < 0 || y + sprite.image.height * zoom < 0) continue;
      context.globalAlpha = isVisible(object) ? 1 : 0.5;
      context.drawImage(sprite.image, x, y, sprite.image.width * zoom, sprite.image.height * zoom);
      context.globalAlpha = 1;
    }
    if (layers.map) picture('bt', groundColour);
    drawGrid();
    if (layers.paths) drawPaths(chosen);
    for (const object of host.selection().filter(object => shown(object))) {
      const box = boxOf(object), [x, y] = toScreen(box.x, box.y), radius = OPKFormat.get(object, 'radius');
      for (const [colour, dash] of [['white', []], ['#2080ff', [5, 5]]]) {
        context.strokeStyle = colour;
        context.lineWidth = 2;
        context.setLineDash(dash);
        context.strokeRect(x, y, box.width * zoom, box.height * zoom);
      }
      context.setLineDash([]);
      if (radius > 1) {
        context.strokeStyle = '#60ff90';
        context.lineWidth = 1;
        context.beginPath();
        context.arc(...toScreen(...OPKFormat.placeOf(object)), radius * zoom, 0, Math.PI * 2);
        context.stroke();
      }
    }
    if (drag?.kind === 'box') {
      const { start, now } = drag;
      context.fillStyle = 'rgba(80, 150, 255, 0.2)';
      context.strokeStyle = '#80b0ff';
      context.fillRect(start[0], start[1], now[0] - start[0], now[1] - start[1]);
      context.strokeRect(start[0], start[1], now[0] - start[0], now[1] - start[1]);
    }
  }

  // What the numbers of the ground picture mean: 255 stops everybody, 253 only the townspeople, 254 is off the ground, and the rest is how high the ground is.
  const groundColour = value => value === 255 ? [255, 0, 255, 110] : value === 253 ? [255, 60, 0, 130] : value === 254 ? [0, 80, 255, 110] : [value, value, value, 90];

  function groundAt(x, y) {
    const zone = OPKFormat.zoneOf(host.level()), { picture } = OPKPictures.get(`zone${zone}/z${zone}bt.pcx`, false, groundColour);
    if (!picture || x < 0 || y < 0 || x >= picture.width || y >= picture.height) return '';
    const value = picture.pixels[Math.floor(y) * picture.width + Math.floor(x)];
    return value === 255 ? 'blocked' : value === 253 ? 'blocked for townspeople' : value === 254 ? 'off the ground' : `ground height ${value}`;
  }

  // A click on the empty part of a picture goes through it.
  function hits(object, px, py, exact = true) {
    const sprite = spriteOf(object), [x, y] = toWorld(px, py);
    if (!sprite) {
      const [a, b] = toScreen(...OPKFormat.placeOf(object));
      return Math.hypot(a - px, b - py) <= Math.max(8, Math.min(14, POINT * camera.zoom + 2));
    }
    const box = boxOf(object, sprite), u = Math.floor(x - box.x), v = Math.floor(y - box.y), { image } = sprite, slack = Math.ceil(2 / camera.zoom);
    if (u < -slack || v < -slack || u >= image.width + slack || v >= image.height + slack) return false;
    if (!exact || Math.min(image.width, image.height) * camera.zoom < 16) return true;
    const { data } = image.getContext('2d').getImageData(u - slack, v - slack, slack * 2 + 1, slack * 2 + 1);
    return data.some((value, i) => i % 4 === 3 && value);
  }

  const under = (x, y) => drawOrder().reverse().filter(object => hits(object, x, y));
  const spot = event => {
    const area = canvas.getBoundingClientRect();
    return [event.clientX - area.left, event.clientY - area.top];
  };

  function down(event) {
    if (!host.level() || drag) return;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    event.preventDefault();
    const start = spot(event), base = { start, now: start, moved: false }, chosen = host.selection().filter(shown);
    if (event.button || event.altKey) drag = { ...base, kind: 'pan', view: { ...camera } };
    else if (event.shiftKey) drag = { ...base, kind: 'box', left: true };
    else if (chosen.some(object => hits(object, ...start, false))) drag = { ...base, kind: 'move', objects: chosen, left: true };
    else drag = { ...base, kind: 'pan', view: { ...camera }, left: true };
  }

  function move(event) {
    hover = spot(event);
    if (!host.level()) return;
    if (!drag) {
      const place = toWorld(...hover);
      host.hover(...place, groundAt(...place));
      canvas.style.cursor = host.selection().some(object => shown(object) && hits(object, ...hover, false)) ? 'move' : 'default';
      return;
    }
    const { start, kind } = drag;
    drag.now = hover;
    if (!drag.moved && Math.hypot(hover[0] - start[0], hover[1] - start[1]) < 4) return;
    drag.moved = true;
    const dx = (hover[0] - start[0]) / camera.zoom, dy = (hover[1] - start[1]) / camera.zoom;
    if (kind === 'pan') Object.assign(camera, { x: drag.view.x - dx, y: drag.view.y - dy });
    else if (kind === 'move') {
      const [x, y] = OPKFormat.placeOf(drag.objects[0]), step = host.snap(), near = value => step ? Math.round(value / step) * step : Math.round(value), right = near(x + dx) - x, below = near(y + dy) - y;
      host.edit(drag.objects.map(object => OPKFormat.moveBy(object, right, below)), 'drag');
    }
    refresh();
  }

  // Lets go of what is dragged.
  function drop() {
    drag = null;
    refresh();
  }

  function up() {
    if (!drag) return;
    const { kind, moved, start, now, left } = drag;
    drag = null;
    if (kind === 'box' && moved) {
      const [x1, x2] = [start[0], now[0]].sort((a, b) => a - b), [y1, y2] = [start[1], now[1]].sort((a, b) => a - b);
      host.select(host.level().objects.filter(object => {
        const [x, y] = hasPlace(object) ? toScreen(...OPKFormat.placeOf(object)) : [NaN, NaN];
        return shown(object) && x >= x1 && x <= x2 && y >= y1 && y <= y2;
      }));
    } else if (left && !moved) {
      const all = under(...start), chosen = host.selection(), at = all.findIndex(({ key }) => chosen.some(item => item.key === key)), [object] = all;
      if (kind !== 'box') host.select(all.length ? [all[(at + 1) % all.length]] : []);
      else if (object) host.select(chosen.some(({ key }) => key === object.key) ? chosen.filter(({ key }) => key !== object.key) : [...chosen, object]);
    } else if (kind === 'move' && moved) host.settle();
    refresh();
  }

  function zoomAt(x, y, amount) {
    const before = toWorld(x, y);
    camera.zoom = Math.max(0.05, Math.min(8, camera.zoom * amount));
    const after = toWorld(x, y);
    camera.x += before[0] - after[0];
    camera.y += before[1] - after[1];
    refresh();
  }

  // Shows the whole zone, or only the given objects.
  function fit(objects) {
    const boxes = (objects ?? []).filter(hasPlace).map(object => boxOf(object)), low = key => Math.min(...boxes.map(box => box[key])), high = (key, size) => Math.max(...boxes.map(box => box[key] + box[size]));
    const area = boxes.length ? [low('x'), low('y'), high('x', 'width'), high('y', 'height')] : [0, 0, ...SIZE], width = canvas.clientWidth || 640, height = canvas.clientHeight || 480;
    camera.x = (area[0] + area[2]) / 2;
    camera.y = (area[1] + area[3]) / 2;
    camera.zoom = Math.max(0.05, Math.min(boxes.length ? 1 : 8, (boxes.length ? 0.6 : 0.97) * Math.min(width / Math.max(1, area[2] - area[0]), height / Math.max(1, area[3] - area[1]))));
    refresh();
  }

  // Brings an object into view, but only moves when it is not already there.
  function show([object] = []) {
    if (!object || !hasPlace(object)) return;
    const [x, y] = toScreen(...OPKFormat.placeOf(object));
    if (x < 0 || y < 0 || x > canvas.width || y > canvas.height) [camera.x, camera.y] = OPKFormat.placeOf(object);
    refresh();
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
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      zoomAt(...spot(event), Math.exp(-event.deltaY * 0.0015));
    }, { passive: false });
    new ResizeObserver(refresh).observe(canvas);
  }

  return {
    init, refresh, fit, show, animate, layers, hasPlace, boxOf, groundColour, isDragging: () => Boolean(drag), drop, centre: () => [camera.x, camera.y],
    isHidden: object => hiddenKeys.has(object.key), hiddenCount: () => hiddenKeys.size,
    hide: (objects, hidden) => { objects.forEach(({ key }) => hidden ? hiddenKeys.add(key) : hiddenKeys.delete(key)); refresh(); },
    showAll: () => { hiddenKeys.clear(); refresh(); }, forget: () => hiddenKeys.clear()
  };
})();
