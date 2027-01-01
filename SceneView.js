const SceneView = (() => {
  const LAYERS = [['background', 'Background'], ['objects', '2D objects'], ['animations', '2D animations'], ['help', 'Help picture'], ['hotspots', 'Hotspots'], ['models', '3D elements'], ['previews', 'Model previews'], ['bones', 'Selected model bones'], ['floor', 'Walkable floor'], ['names', '3D names']];
  const VIEWS = [['game', 'Game camera'], ['free', 'Free view'], ['top', 'From above'], ['front', 'From the front'], ['side', 'From the side']];
  const SIZES = { PCXX: 120, NPCX: 120, DOOR: 120, ITEM: 60, INVI: 60, PART: 40, LITE: 40 };
  const BODIES = { PCXX: [100, 210, 100], NPCX: [100, 210, 100], DOOR: [130, 220, 20] };
  const COLORS = { PCXX: '120 220 120', NPCX: '255 190 90', DOOR: '190 140 255', ITEM: '255 130 180', INVI: '255 130 180', PART: '130 220 255', LITE: '255 240 120', SPOT: '255 80 80' };
  const shown = { background: true, objects: true, animations: true, help: false, hotspots: true, models: true, previews: true, bones: false, floor: false, names: true };
  const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const AXIS_COLORS = { x: 'rgb(255 90 90)', y: 'rgb(110 230 110)', z: 'rgb(100 160 255)', turn: 'rgb(255 220 90)' };
  const SLOT = 120, PAGE = 6;
  const orbit = { target: [0, 0, 0], yaw: 0, pitch: 0.45, size: 1200, k: 600 };
  let view = 'game';
  let canvas, g, host, queued = false, drag = null, meshBounds = new WeakMap();

  const rgb = (tag, alpha) => `rgb(${COLORS[tag] ?? '150 200 255'} / ${alpha})`;
  const flat = element => SceneFormat.FLAT.includes(element.tag);
  const baseName = path => path.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
  const isBackground = element => element.tag === '2DOB' && (/[\\/]backgrounds[\\/]/i.test(element.file) || element.z <= -5000);
  const hasArea = element => element.right > element.left && element.bottom > element.top;

  function layerOf(element) {
    if (element.tag === 'SPOT') return 'hotspots';
    if (element.tag === '2DAN' || element.tag === 'BINK') return 'animations';
    if (element.tag === 'MOVI') return 'objects';
    if (element.tag === '2DOB' && /(^|[\\/])help\.[^.\\/]+$/i.test(element.file)) return 'help';
    if (element.tag === '2DOB') return isBackground(element) ? 'background' : 'objects';
    return SIZES[element.tag] ? 'models' : null;
  }

  const colorOf = element => ['R', 'G', 'B'].map(c => element[(host.scene().game === 'car' ? 'diffuse' : 'emissive') + c] ?? 1);

  const cameraTag = () => host.scene().elements.find(({ tag }) => tag === 'CAMR');
  const player = () => host.scene().elements.find(({ tag }) => tag === 'PCXX');
  const carried = () => SceneWorld.isInventoryScene(host.scene());

  function basis(fw) {
    const flatLength = Math.hypot(fw[0], fw[2]);
    const right = flatLength < 0.0001 ? [1, 0, 0] : [-fw[2] / flatLength, 0, fw[0] / flatLength];
    return { right, up: [right[1] * fw[2] - right[2] * fw[1], right[2] * fw[0] - right[0] * fw[2], right[0] * fw[1] - right[1] * fw[0]] };
  }

  function gameCamera() {
    if (carried()) return { fw: [0, 0, -1], r: [1, 0, 0], u: [0, 1, 0], ortho: 1, near: -1e9, eye: [0, 0, 0] };
    const c = cameraTag();
    if (!c) return null;
    const off = [c.offsetX, c.offsetY, c.offsetZ], length = Math.hypot(...off) || 1;
    const fw = Math.hypot(...off) ? off.map(v => -v / length) : [0, 0, -1];
    const { right, up } = basis(fw), cos = Math.cos(c.roll), sin = Math.sin(c.roll);
    const r = right.map((v, i) => cos * v + sin * up[i]), u = up.map((v, i) => cos * v - sin * right[i]);
    return { fw, r, u, k: 300 / Math.tan(c.fov / 2), near: Math.max(1, c.near), eye: off.map((v, i) => v + c.x * r[i] + c.y * u[i] - c.z * fw[i]) };
  }

  function camera() {
    if (view === 'game') return gameCamera();
    const { target, yaw, pitch, size } = orbit;
    const fw = { top: [0, -1, 0], front: [0, 0, -1], side: [-1, 0, 0] }[view] ?? [-Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch), -Math.cos(pitch) * Math.cos(yaw)];
    const { right: r, up: u } = basis(fw);
    if (view !== 'free') return { fw, r, u, ortho: 600 / size, near: -1e9, eye: target };
    return { fw, r, u, k: orbit.k, near: Math.max(1, size / 50), eye: target.map((v, i) => v - fw[i] * size) };
  }

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const toCamera = (cam, point) => {
    const d = point.map((v, i) => v - cam.eye[i]);
    return [dot(d, cam.r), dot(d, cam.u), dot(d, cam.fw)];
  };
  const scaleAt = (cam, depth) => cam.ortho ?? cam.k / depth;
  const toScreen = (cam, [x, y, depth]) => ({ x: 400 + x * scaleAt(cam, depth), y: 300 - y * scaleAt(cam, depth), depth });

  function project(cam, point) {
    const seen = toCamera(cam, point);
    return seen[2] < cam.near ? null : toScreen(cam, seen);
  }

  function clip(cam, points) {
    const seen = points.map(point => toCamera(cam, point));
    const kept = seen.flatMap((a, i) => {
      const b = seen[(i + 1) % seen.length], out = a[2] >= cam.near ? [a] : [];
      if (a[2] >= cam.near !== b[2] >= cam.near) {
        const t = (cam.near - a[2]) / (b[2] - a[2]);
        out.push(a.map((v, n) => v + (b[n] - v) * t));
      }
      return out;
    });
    return kept.map(point => toScreen(cam, point));
  }

  function rayTo(cam, x, y, height) {
    const across = (x - 400) / (cam.ortho ?? cam.k), rise = (300 - y) / (cam.ortho ?? cam.k), bend = cam.fw.map((v, i) => cam.r[i] * across + cam.u[i] * rise);
    const from = cam.ortho ? cam.eye.map((v, i) => v + bend[i]) : cam.eye, d = cam.ortho ? cam.fw : cam.fw.map((v, i) => v + bend[i]);
    const t = (height - from[1]) / d[1];
    return Math.abs(d[1]) > 0.01 && (cam.ortho || t > 0 && t < 20000) ? from.map((v, i) => v + d[i] * t) : null;
  }

  function placed(element) {
    if (!['INVI', '2DAN'].includes(element.tag) || !carried()) return element;
    const all = host.scene().elements, slots = Math.max(1, all.filter(({ tag }) => tag === '2DAN').length), same = all.filter(({ tag }) => tag === element.tag);
    const index = same.indexOf(element), chosen = same.indexOf(host.selected()), pages = host.scene().game === 'sb5', shownSlots = pages ? Math.min(PAGE, slots) : slots;
    let at = index;
    if (pages) {
      at = element.tag === 'INVI' ? index - Math.floor(Math.max(0, chosen) / PAGE) * PAGE : index;
      if (at < 0 || at >= shownSlots) return null;
    } else if (element.tag === 'INVI' && (index >= slots || index === slots - 1 && chosen >= slots)) {
      if (index !== chosen) return null;
      at = slots - 1;
    }
    const left = (800 - shownSlots * SLOT) / 2 + at * SLOT;
    if (element.tag === '2DAN') return { ...element, x: left - 4, y: 0 };
    return { ...element, ...(pages ? { x: left - 351, y: 206 } : { x: left - 336, y: 236 }) };
  }

  function corners(element, body) {
    const size = SIZES[element.tag], [w, h, d] = body && BODIES[element.tag] || [size, size, size];
    const [sy, cy] = [Math.sin(element.heading ?? 0), Math.cos(element.heading ?? 0)], [sx, cx] = [Math.sin(element.pitch ?? 0), Math.cos(element.pitch ?? 0)], [sz, cz] = [Math.sin(element.roll ?? 0), Math.cos(element.roll ?? 0)];
    const at = (px, py, pz) => {
      const x0 = px * w * Math.abs(element.scaleX ?? 1) / 2, y0 = py * h * Math.abs(element.scaleY ?? 1), z0 = pz * d * Math.abs(element.scaleZ ?? 1) / 2;
      const x1 = x0 * cz - y0 * sz, y1 = x0 * sz + y0 * cz, y2 = y1 * cx - z0 * sx, z2 = y1 * sx + z0 * cx;
      return [element.x + x1 * cy + z2 * sy, element.y + y2, element.z + z2 * cy - x1 * sy];
    };
    return { points: [0, 1].flatMap(y => [at(-1, y, -1), at(1, y, -1), at(1, y, 1), at(-1, y, 1)]), front: [at(-1, 0, 1), at(1, 0, 1), at(0, 0, 3)] };
  }

  const FACES = [[[0, 1, 2, 3], 0.3], [[4, 5, 6, 7], 1], [[0, 1, 5, 4], 0.55], [[2, 3, 7, 6], 0.75], [[1, 2, 6, 5], 0.6], [[3, 0, 4, 7], 0.6]];

  function modelShape(element, cam, body) {
    if (!cam) return null;
    const spot = placed(element);
    if (!spot) return null;
    const shape = corners(spot, body);
    const faces = FACES.map(([face, light]) => {
      const points = clip(cam, face.map(i => shape.points[i]));
      return { points, light, depth: face.reduce((sum, i) => sum + toCamera(cam, shape.points[i])[2], 0) };
    }).filter(({ points }) => points.length > 2);
    if (!faces.length) return null;
    const all = faces.flatMap(({ points }) => points), xs = all.map(p => p.x), ys = all.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
    return { faces, front: clip(cam, shape.front), x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  function boundsOf(element, cam = camera()) {
    if (element.tag === 'SPOT') return { x: element.left, y: element.top, w: element.right - element.left, h: element.bottom - element.top };
    if (!flat(element)) return meshBounds.get(element) ?? modelShape(element, cam);
    const spot = placed(element);
    if (!spot) return null;
    element = spot;
    const image = SceneImages.get(element.file, [1, 1, 1]);
    if (!image) return isBackground(element) || element.tag === 'BINK' ? { x: element.x, y: element.y, w: 800, h: 600 } : { x: element.x, y: element.y, w: 100 * element.scaleX, h: 100 * element.scaleY };
    const single = image.width <= 256 && image.height <= 256;
    return { x: element.x, y: element.y, w: image.width * (single ? element.scaleX : 1), h: image.height * (single ? element.scaleY : 1) };
  }

  const fitOf = element => flat(element) ? boundsOf(element) : modelShape(element, gameCamera(), true);

  let picking = null, hidden = new WeakSet();

  function visible() {
    const cam = camera(), list = host.scene().elements.map((element, i) => ({ element, i, layer: layerOf(element) }))
      .filter(({ element }) => !hidden.has(element))
      .filter(({ element, layer }) => layer && (shown[layer] || element === marked()))
      .filter(({ element, layer }) => view === 'game' || layer === 'models')
      .filter(({ element }) => element.tag !== 'LITE' || element.type !== 3)
      .sort((a, b) => (a.element.order || a.element.z) - (b.element.order || b.element.z) || a.i - b.i)
      .map(({ element }) => element);
    if (!cam || carried()) return list;
    const distance = element => toCamera(cam, [element.x, element.y, element.z])[2];
    for (let from = 0; from < list.length;) {
      let to = from;
      while (to < list.length && !flat(list[to])) to++;
      if (to > from) list.splice(from, to - from, ...list.slice(from, to).sort((a, b) => distance(b) - distance(a)));
      from = to + 1;
    }
    return list;
  }

  function label(text, x, y, color) {
    g.font = '14px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.lineWidth = 3;
    g.strokeStyle = 'black';
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
  }

  function drawFlat(element) {
    const color = colorOf(element), box = boundsOf(element), image = SceneAnimation.sceneSprite(element, color) ?? SceneImages.get(element.file, color);
    if (!box) return;
    if (image) {
      g.imageSmoothingEnabled = element.sub.SPRT?.filter === 2;
      g.drawImage(image, box.x, box.y, box.w, box.h);
    } else if (element.tag !== 'SPOT') {
      g.setLineDash([6, 4]);
      g.lineWidth = 1;
      g.strokeStyle = 'rgb(150 150 150)';
      g.fillStyle = isBackground(element) ? 'rgb(60 70 90 / 0.25)' : 'rgb(120 160 200 / 0.25)';
      g.fillRect(box.x, box.y, box.w, box.h);
      g.strokeRect(box.x, box.y, box.w, box.h);
      g.setLineDash([]);
      if (!isBackground(element)) label(baseName(element.file) || 'No image', box.x + box.w / 2, box.y + box.h / 2, 'white');
    }
  }

  function drawSpot(element) {
    const { x, y, w, h } = boundsOf(element);
    if (element.file) {
      const image = SceneImages.get(element.file, colorOf(element));
      if (image) g.drawImage(image, element.x, element.y);
    }
    g.lineWidth = 2;
    g.fillStyle = rgb('SPOT', 0.2);
    g.strokeStyle = rgb('SPOT', 1);
    g.fillRect(x, y, w, h);
    g.strokeRect(x, y, w, h);
    label(element.label || 'Hotspot', x + w / 2, y + h / 2, 'white');
  }

  function polygon(points) {
    g.beginPath();
    points.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
    g.closePath();
  }

  function drawModel(element, cam) {
    const spot = placed(element);
    if (shown.previews && cam && spot && ['PCXX', 'NPCX', 'DOOR', 'ITEM', 'INVI'].includes(element.tag) && spot.file) {
      const { heading = 0, pitch = 0, roll = 0 } = spot;
      const [sy, cy, sx, cx, sz, cz] = [Math.sin(heading), Math.cos(heading), Math.sin(pitch), Math.cos(pitch), Math.sin(roll), Math.cos(roll)];
      const transform = SceneMeshes.orient(host.scene().game, ([x, y, z]) => {
        x *= spot.scaleX ?? 1; y *= spot.scaleY ?? 1; z *= spot.scaleZ ?? 1;
        const x1 = x * cz - y * sz, y1 = x * sz + y * cz, y2 = y1 * cx - z * sx, z2 = y1 * sx + z * cx;
        return [spot.x + x1 * cy + z2 * sy, spot.y + y2, spot.z + z2 * cy - x1 * sy];
      });
      const render = element.tag === 'PCXX' || element.tag === 'NPCX' ? SceneMeshes.drawCharacter : null;
      const box = render
        ? render(element, spot.file, '', transform, point => project(cam, point), points => clip(cam, points), g, !cam.ortho, host.scene())
        : SceneMeshes.draw(SceneAnimation.posed(SceneMeshes.model(spot.file), element), transform, point => project(cam, point), points => clip(cam, points), g, !cam.ortho, true, element);
      if (box) {
        meshBounds.set(element, box);
        if (shown.bones && element === marked()) SceneMeshes.drawSkeleton(spot.file, transform, point => project(cam, point), g, element);
        if (shown.names || element === marked()) label(baseName(spot.file).replace(/_model$/i, ''), box.x + box.w / 2, Math.max(14, box.y - 6), rgb(element.tag, 1));
        return;
      }
    }
    const shape = modelShape(element, cam);
    if (!shape) return;
    const name = element.file ? baseName(element.file).replace(/_model$/i, '') : element.tag === 'LITE' ? element.label || 'Light' : 'No model';
    g.lineWidth = 1.5;
    g.strokeStyle = rgb(element.tag, 1);
    [...shape.faces].sort((a, b) => b.depth - a.depth).forEach(({ points, light }) => {
      polygon(points);
      g.fillStyle = `rgb(${(COLORS[element.tag] ?? '150 200 255').split(' ').map(c => Math.round(c * light)).join(' ')} / 0.85)`;
      g.fill();
      g.stroke();
    });
    if (element.heading !== undefined && shape.front.length > 2) {
      polygon(shape.front);
      g.fillStyle = rgb(element.tag, 0.8);
      g.fill();
    }
    if (shown.names || element === marked()) label(name, shape.x + shape.w / 2, shape.y + shape.h > 0 ? Math.max(14, shape.y - 6) : shape.y - 6, rgb(element.tag, 1));
  }

  function line(cam, from, to, color, width = 1) {
    const points = clip(cam, [from, to]);
    if (points.length < 2) return;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(points[0].x, points[0].y);
    g.lineTo(points[1].x, points[1].y);
    g.stroke();
  }

  function drawRoom(cam) {
    const y = player()?.y ?? 0, step = 100, reach = 3200, [cx, , cz] = orbit.target.map(v => Math.round(v / step) * step);
    if (view === 'top' || view === 'free') {
      for (let v = -reach; v <= reach; v += step) {
        const color = v % 500 ? 'rgb(255 255 255 / 0.06)' : 'rgb(255 255 255 / 0.14)';
        line(cam, [cx + v, y, cz - reach], [cx + v, y, cz + reach], color);
        line(cam, [cx - reach, y, cz + v], [cx + reach, y, cz + v], color);
      }
    } else line(cam, orbit.target.map((v, i) => i === 1 ? y : v - cam.r[i] * 1e4), orbit.target.map((v, i) => i === 1 ? y : v + cam.r[i] * 1e4), 'rgb(255 255 255 / 0.3)');
    const eye = gameCamera();
    if (!eye) return;
    const tips = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, up]) => eye.eye.map((v, i) => v + 250 * (eye.fw[i] + eye.r[i] * x * 400 / eye.k + eye.u[i] * up * 300 / eye.k)));
    tips.forEach((tip, i) => {
      line(cam, eye.eye, tip, 'rgb(255 255 255 / 0.6)');
      line(cam, tip, tips[(i + 1) % 4], 'rgb(255 255 255 / 0.6)');
    });
    const at = project(cam, eye.eye);
    if (at) label('Game camera', at.x, at.y - 8, 'white');
  }

  function drawReach(element, cam) {
    const radius = element.tag === 'LITE' ? element.range : element.sub?.SYST?.radius;
    if (!cam || !radius || radius < 2 || carried()) return;
    const ring = i => [element.x + radius * Math.cos(i * Math.PI / 24), element.y, element.z + radius * Math.sin(i * Math.PI / 24)];
    for (let i = 0; i < 48; i++) line(cam, ring(i), ring(i + 1), rgb(element.tag, 0.6), 1.5);
    if (element.tag !== 'LITE' || element.type !== 2) return;
    const length = Math.hypot(element.dirX, element.dirY, element.dirZ) || 1, far = Math.min(radius, 400) / length;
    line(cam, [element.x, element.y, element.z], [element.x + element.dirX * far, element.y + element.dirY * far, element.z + element.dirZ * far], rgb('LITE', 1), 3);
  }

  function drawFloor(cam) {
    const c = cameraTag();
    if (!cam || !c?.grid) return;
    const n = c.gridSize, y = player()?.y ?? 0;
    g.lineWidth = 1;
    g.fillStyle = 'rgb(80 200 255 / 0.25)';
    g.strokeStyle = 'rgb(80 200 255 / 0.5)';
    for (let col = 0; col < n; col++) {
      for (let row = 0; row < n; row++) {
        if (c.grid[col * n + row] === 1) continue;
        const x = (col - n / 2) * c.cell, z = (n / 2 - row) * c.cell;
        const quad = clip(cam, [[x, y, z], [x + c.cell, y, z], [x + c.cell, y, z - c.cell], [x, y, z - c.cell]]);
        if (quad.length < 3) continue;
        polygon(quad);
        g.fill();
        g.stroke();
      }
    }
  }

  function scriptsOf(element) {
    if (!element) return [];
    if (element.tag === 'EVNT') return element.entries.map(({ then }) => then);
    return [element.script, ...(element.scripts ?? []).map(({ then }) => then), ...(element.sub?.IDLE?.routines ?? []).map(({ then }) => then), element.sub?.BINK?.endScript].filter(Boolean);
  }

  function drawWalks(element, cam) {
    const c = cameraTag();
    if (!cam || !c?.grid || carried()) return;
    const n = c.gridSize, y = player()?.y ?? 0, squares = new Map();
    scriptsOf(element).forEach(text => SceneScript.walks(text, host.scene()).forEach(({ col, row }, i) => {
      if (col < 0 || row < 0 || col >= n || row >= n) return;
      const key = `${col} ${row}`;
      squares.set(key, { col, row, steps: [...new Set([...(squares.get(key)?.steps ?? []), i + 1])] });
    }));
    squares.forEach(({ col, row, steps }) => {
      const x = (col - n / 2) * c.cell, z = (n / 2 - row) * c.cell, quad = clip(cam, [[x, y, z], [x + c.cell, y, z], [x + c.cell, y, z - c.cell], [x, y, z - c.cell]]);
      if (quad.length < 3) return;
      polygon(quad);
      g.fillStyle = 'rgb(255 230 90 / 0.35)';
      g.strokeStyle = 'rgb(255 230 90)';
      g.lineWidth = 2;
      g.fill();
      g.stroke();
      const at = project(cam, [x + c.cell / 2, y, z - c.cell / 2]), top = Math.min(...quad.map(point => point.y));
      if (at) label(`walk ${steps.join(', ')}`, at.x, top - 5, 'rgb(255 230 90)');
    });
  }

  function gizmo(element, cam) {
    if (!cam || !element || element.locked || flat(element) || !SIZES[element.tag] || element.tag === 'LITE' && element.type === 3 || carried()) return [];
    const origin = [element.x, element.y, element.z], foot = project(cam, origin), shape = modelShape(element, cam);
    if (!foot || !shape) return [];
    const unit = scaleAt(cam, foot.depth), grips = [];
    for (const [axis, way] of Object.entries(AXES)) {
      const length = (axis === 'y' ? Math.max(70, foot.y - shape.y + 36) : 90) / unit, tip = project(cam, origin.map((v, i) => v + way[i] * length));
      if (tip && Math.hypot(tip.x - foot.x, tip.y - foot.y) > 22) grips.push({ axis, x: tip.x, y: tip.y, foot, length });
    }
    if (element.heading !== undefined) {
      const length = 130 / unit, tip = project(cam, [element.x + Math.sin(element.heading) * length, element.y, element.z + Math.cos(element.heading) * length]);
      if (tip) grips.push({ axis: 'turn', x: tip.x, y: tip.y, foot, length });
    }
    return grips;
  }

  function drawGizmo(element, cam) {
    gizmo(element, cam).forEach(({ axis, x, y, foot }) => {
      g.strokeStyle = g.fillStyle = AXIS_COLORS[axis];
      g.lineWidth = axis === 'turn' ? 1.5 : 3;
      if (axis === 'turn') g.setLineDash([5, 4]);
      g.beginPath();
      g.moveTo(foot.x, foot.y);
      g.lineTo(x, y);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      g.arc(x, y, axis === 'turn' ? 8 : 7, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'black';
      g.lineWidth = 1.5;
      g.stroke();
    });
  }

  const pointsOf = (element, cam) => !cam ? [] : (element?.sub?.WALK?.points ?? []).map(point => ({ point, at: project(cam, [point.x, point.y, point.z]) })).filter(({ at }) => at);

  function handles(element) {
    if (!element || view !== 'game' || !hasArea(element) || element.locked) return [];
    return ['left', 'right'].flatMap(h => ['top', 'bottom'].map(v => ({ h, v, x: element[h], y: element[v] })));
  }

  function drawSelection(element, cam) {
    if (!element) return;
    if (view !== 'game' && flat(element)) return;
    const box = layerOf(element) && boundsOf(element, cam);
    g.lineWidth = 2;
    g.strokeStyle = 'white';
    if (box && element.tag !== 'SPOT') g.strokeRect(box.x, box.y, box.w, box.h);
    if (view === 'game' && element.tag !== 'SPOT' && hasArea(element)) {
      g.setLineDash([8, 5]);
      g.strokeStyle = rgb('SPOT', 1);
      g.strokeRect(element.left, element.top, element.right - element.left, element.bottom - element.top);
      g.setLineDash([]);
    }
    g.fillStyle = 'white';
    handles(element).forEach(({ x, y }) => g.fillRect(x - 5, y - 5, 10, 10));
    drawReach(element, cam);
    drawGizmo(element, cam);
    pointsOf(element, cam).forEach(({ point, at }) => {
      const ahead = 28 / scaleAt(cam, at.depth);
      line(cam, [point.x, point.y, point.z], [point.x + Math.sin(point.heading) * ahead, point.y, point.z + Math.cos(point.heading) * ahead], 'white', 3);
      g.beginPath();
      g.arc(at.x, at.y, 11, 0, Math.PI * 2);
      g.fillStyle = 'rgb(40 110 200)';
      g.fill();
      g.strokeStyle = 'white';
      g.stroke();
      label(point.id, at.x, at.y + 5, 'white');
    });
  }

  // The selected element, except in a picture that is saved.
  let isPicture = false;
  const marked = () => isPicture ? null : host.selected();
  const alsoMarked = () => isPicture ? [] : host.selection().slice(1);

  function draw() {
    queued = false;
    meshBounds = new WeakMap();
    SceneMeshes.beginFrame(canvas.width, canvas.height, host.scene());
    g.clearRect(0, 0, 800, 600);
    if (!host.scene()) return;
    const cam = camera(), items = visible();
    const behind = items.filter(element => layerOf(element) === 'background');
    behind.forEach(drawFlat);
    if (view !== 'game' && cam) drawRoom(cam);
    if (shown.floor) drawFloor(cam);
    items.filter(element => !behind.includes(element)).forEach(element => {
      if (element.tag === 'SPOT') drawSpot(element);
      else if (flat(element)) drawFlat(element);
      else drawModel(element, cam);
    });
    drawWalks(marked(), cam);
    drawOthers(cam);
    if (!hidden.has(marked())) drawSelection(marked(), cam);
  }

  // The box around the other selected elements, and the one that is dragged to select more.
  function drawOthers(cam) {
    g.lineWidth = 2;
    g.strokeStyle = 'rgb(120 200 255)';
    for (const element of alsoMarked()) {
      const box = !hidden.has(element) && (view === 'game' || !flat(element)) && boundsOf(element, cam);
      if (box) g.strokeRect(box.x, box.y, box.w, box.h);
    }
    if (drag?.mode !== 'box' || !drag.moved) return;
    g.setLineDash([6, 4]);
    g.strokeStyle = 'white';
    g.strokeRect(drag.from.x, drag.from.y, drag.now.x - drag.from.x, drag.now.y - drag.from.y);
    g.setLineDash([]);
  }

  function picture() {
    isPicture = true;
    try {
      draw();
      return new Promise(resolve => canvas.toBlob(resolve));
    } finally {
      isPicture = false;
      refresh();
    }
  }

  function refresh() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  }

  function mouse(event) {
    const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) * 800 / box.width, y: (event.clientY - box.top) * 600 / box.height };
  }

  function insidePolygon(points, x, y) {
    let inside = false;
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      if (a.y > y !== b.y > y && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    });
    return inside;
  }

  function hits(x, y) {
    const cam = camera();
    const items = visible();
    return [...items.filter(isBackground), ...items.filter(element => !isBackground(element))].reverse().filter(element => {
      const box = boundsOf(element, cam), spare = flat(element) ? 0 : Math.max(0, 8 - Math.min(box?.w ?? 0, box?.h ?? 0) / 2);
      if (!box || x < box.x - spare || x > box.x + box.w + spare || y < box.y - spare || y > box.y + box.h + spare) return false;
      return !box.faces || spare > 0 || box.faces.some(({ points }) => insidePolygon(points, x, y));
    });
  }

  function shiftArea(element, start, dx, dy) {
    if (!(start.right > start.left && start.bottom > start.top)) return;
    [['left', dx], ['right', dx], ['top', dy], ['bottom', dy]].forEach(([key, by]) => { element[key] = Math.round(start[key] + by); });
  }

  function moveIn3D(target, start, from, to, vertical) {
    const cam = camera(), origin = [start.x, start.y, start.z];
    if (!cam) return false;
    const at = project(cam, origin), across = view !== 'game' && Math.abs(cam.fw[1]) < 0.2;
    if (vertical || across) {
      if (!at) return false;
      const unit = 1 / scaleAt(cam, at.depth), dx = (to.x - from.x) * unit;
      target.y = start.y - (to.y - from.y) * unit;
      if (across && !vertical) Object.assign(target, { x: start.x + cam.r[0] * dx, z: start.z + cam.r[2] * dx });
      return true;
    }
    const a = rayTo(cam, from.x, from.y, start.y), b = rayTo(cam, to.x, to.y, start.y);
    if (!a || !b) return false;
    target.x = start.x + b[0] - a[0];
    target.z = start.z + b[2] - a[2];
    return true;
  }

  function moveOnAxis(target, start, grip, from, to) {
    const sx = (grip.x - grip.foot.x) / grip.length, sy = (grip.y - grip.foot.y) / grip.length;
    target[grip.axis] = start[grip.axis] + ((to.x - from.x) * sx + (to.y - from.y) * sy) / (sx * sx + sy * sy);
  }

  const full = angle => (angle % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);

  function turn(target, start, grip, from, to, snap) {
    const cam = camera(), spot = Math.abs(cam.fw[1]) < 0.12 ? null : rayTo(cam, to.x, to.y, start.y);
    let heading = spot ? Math.atan2(spot[0] - start.x, spot[2] - start.z) : start.heading + (to.x - from.x) / 80;
    if (snap) heading = Math.round(heading / (Math.PI / 12)) * Math.PI / 12;
    target.heading = full(heading);
  }

  function footOf(element) {
    const cam = gameCamera();
    return cam && project(cam, [element.x, element.y, element.z]);
  }

  function lookAround(event) {
    if (!host.scene() || carried()) return;
    const cam = camera();
    if (view === 'game' && cam) {
      const selected = host.selected(), aim = selected && !flat(selected) && SIZES[selected.tag] ? selected : player();
      orbit.size = Math.max(200, aim ? toCamera(cam, [aim.x, aim.y, aim.z])[2] : 1200);
      orbit.target = cam.eye.map((v, i) => v + cam.fw[i] * orbit.size);
      orbit.yaw = Math.atan2(-cam.fw[0], -cam.fw[2]);
      orbit.k = cam.k;
      orbit.pitch = Math.asin(Math.max(-1, Math.min(1, -cam.fw[1])));
      setView('free', true);
    }
    canvas.setPointerCapture(event.pointerId);
    drag = { mode: 'look', at: mouse(event), slide: event.shiftKey || view !== 'free' };
  }

  function look(at) {
    const dx = at.x - drag.at.x, dy = at.y - drag.at.y;
    drag.at = at;
    if (drag.slide) {
      const cam = camera(), unit = 1 / scaleAt(cam, orbit.size);
      orbit.target = orbit.target.map((v, i) => v + (cam.u[i] * dy - cam.r[i] * dx) * unit);
    } else {
      orbit.yaw -= dx / 150;
      orbit.pitch = Math.max(-1.5, Math.min(1.5, orbit.pitch + dy / 150));
    }
    refresh();
  }

  function zoom(event) {
    if (view === 'game' || !host.scene()) return;
    event.preventDefault();
    orbit.size = Math.max(60, Math.min(20000, orbit.size * Math.exp(Math.max(-100, Math.min(100, event.deltaY)) / 400)));
    refresh();
  }

  function center() {
    if (!host.scene()) return;
    const selected = host.selected(), models = host.scene().elements.filter(element => SIZES[element.tag] && element.tag !== 'LITE');
    const chosen = selected && SIZES[selected.tag] && !(selected.tag === 'LITE' && selected.type === 3) ? [selected] : models;
    if (!chosen.length) Object.assign(orbit, { target: [0, 0, 0], size: 1200 });
    else {
      const [low, high] = [Math.min, Math.max].map(pick => ['x', 'y', 'z'].map(key => pick(...chosen.map(element => element[key]))));
      orbit.target = low.map((v, i) => (v + high[i]) / 2 + (i === 1 ? 60 : 0));
      orbit.size = chosen.length === 1 ? 900 : Math.max(900, ...high.map((v, i) => (v - low[i]) * 1.4));
    }
    refresh();
  }

  function setView(next, keep = false) {
    const same = view === next;
    view = host.scene() && carried() ? 'game' : next;
    if (view !== 'game' && !keep && !same) {
      if (view === 'free') Object.assign(orbit, { yaw: 0.5, pitch: 0.45, k: 600 });
      center();
    }
    host.viewed(view);
    host.hover('');
    refresh();
  }

  function face(element, where) {
    const aim = where === 'camera' ? gameCamera()?.eye : player() && [player().x, player().y, player().z];
    if (!aim || aim[0] === element.x && aim[2] === element.z) return false;
    element.heading = full(Math.atan2(aim[0] - element.x, aim[2] - element.z));
    return true;
  }

  function useAsCamera() {
    const c = cameraTag();
    if (view !== 'free' || !c) return false;
    const { eye, fw } = camera(), { right, up } = basis(fw), offset = fw.map(v => -500 * v), rest = eye.map((v, i) => v - offset[i]);
    Object.assign(c, { offsetX: offset[0], offsetY: offset[1], offsetZ: offset[2], heading: Math.atan2(-fw[0], -fw[2]), pitch: Math.asin(Math.max(-1, Math.min(1, fw[1]))), roll: 0, fov: 2 * Math.atan(300 / orbit.k), x: dot(rest, right), y: dot(rest, up), z: -dot(rest, fw) });
    setView('game');
    return true;
  }

  function rotate(element, steps) {
    if (!element || element.heading === undefined || element.locked || flat(element)) return false;
    element.heading = full(element.heading + steps * Math.PI / 36);
    return true;
  }

  function press(event) {
    if (event.button === 1 || event.button === 2) return lookAround(event);
    if (!host.scene() || event.button) return;
    if (picking) {
      const square = squareAt(mouse(event)), action = picking;
      if (!square) return host.status('There is no floor there. Click a place on the floor, or press Esc to stop.');
      pickSquare(null);
      action(square.col, square.row);
      return host.status(square.blocked ? `Added walk ${square.col} ${square.row}. The square is blocked, but the game still lets a script walk to it if there is a way.` : `Added walk ${square.col} ${square.row}`);
    }
    const from = mouse(event), current = host.selected(), near = p => Math.hypot(p.x - from.x, p.y - from.y) < 12;
    canvas.setPointerCapture(event.pointerId);
    const point = pointsOf(current, camera()).find(({ at }) => near(at));
    if (point) {
      drag = { mode: 'model', target: point.point, start: { ...point.point }, from: point.at, offset: { x: point.at.x - from.x, y: point.at.y - from.y } };
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      drag = { mode: 'box', from, now: from, press: from, found: hits(from.x, from.y).find(canJoin) };
      return;
    }
    const grip = gizmo(current, camera()).find(near);
    if (grip) {
      drag = { mode: grip.axis === 'turn' ? 'turn' : 'axis', grip, target: current, start: { ...current }, from, foot: footOf(current), rest: restOf(current) };
      return;
    }
    const handle = handles(current).find(near);
    if (handle) {
      drag = { mode: 'handle', target: current, handle };
      return;
    }
    const found = hits(from.x, from.y), chosen = host.selection(), kept = found.includes(current);
    const target = kept ? current : found.find(element => chosen.includes(element)) ?? found[0];
    if (!target) return;
    if (!chosen.includes(target)) host.select(target);
    const fixed = target.locked || isBackground(target) || carried() && ['INVI', '2DAN'].includes(target.tag);
    const cam = camera(), foot = flat(target) || !cam ? null : project(cam, [target.x, target.y, target.z]);
    drag = { mode: fixed ? 'none' : flat(target) ? 'flat' : 'model', target, start: { ...target }, from: foot ?? from, offset: foot ? { x: foot.x - from.x, y: foot.y - from.y } : { x: 0, y: 0 }, foot: flat(target) ? null : footOf(target), press: from, rest: restOf(target), next: chosen.length > 1 && chosen.includes(target) ? target : kept ? found[(found.indexOf(current) + 1) % found.length] : null };
  }

  function squareAt(at) {
    const cam = camera(), c = cameraTag(), spot = cam && c?.grid && !carried() && rayTo(cam, at.x, at.y, player()?.y ?? 0);
    if (!spot) return null;
    const col = Math.floor(spot[0] / c.cell) + c.gridSize / 2, row = c.gridSize / 2 - 1 - Math.floor(spot[2] / c.cell);
    return col >= 0 && row >= 0 && col < c.gridSize && row < c.gridSize ? { col, row, blocked: c.grid[col * c.gridSize + row] === 1 } : null;
  }

  // What can be selected together with others.
  const canJoin = element => Boolean(layerOf(element)) && !isBackground(element) && !carried();
  const isLoose = element => canJoin(element) && !element.locked;

  // Moves an element by whole steps of its own place, without looking at the view.
  function shift(element, { x = 0, y = 0, z = 0 }) {
    if (!isLoose(element)) return;
    const start = { ...element };
    if (flat(element)) {
      const [dx, dy] = [Math.round(x), Math.round(y)];
      Object.assign(element, { x: start.x + dx, y: start.y + dy });
      return shiftArea(element, start, dx, dy);
    }
    const from = footOf(element);
    Object.assign(element, { x: start.x + x, y: start.y + y, z: start.z + z });
    const to = footOf(element);
    if (from && to) shiftArea(element, start, to.x - from.x, to.y - from.y);
  }

  // The other selected elements while one of them is dragged.
  const restOf = target => host.selection().includes(target) ? host.selection().filter(element => element !== target && isLoose(element) && !hidden.has(element)).map(element => ({ element, start: { ...element }, foot: flat(element) ? null : footOf(element) })) : [];

  // Moves them as far as the dragged one. Something on the screen goes as far as a cube seems to go in the game camera, and the other way around.
  function moveRest({ target, start, foot, rest, mode }) {
    if (!rest?.length) return;
    if (mode === 'turn') return rest.forEach(({ element, start: old }) => { if (old.heading !== undefined && !flat(element)) element.heading = full(old.heading + target.heading - start.heading); });
    const isScreen = flat(target), now = isScreen ? null : footOf(target), dx = isScreen ? target.x - start.x : now && foot ? now.x - foot.x : 0, dy = isScreen ? target.y - start.y : now && foot ? now.y - foot.y : 0;
    for (const { element, start: old, foot: oldFoot } of rest) {
      if (flat(element)) {
        Object.assign(element, { x: old.x + Math.round(dx), y: old.y + Math.round(dy) });
        shiftArea(element, old, dx, dy);
        continue;
      }
      if (isScreen) {
        if (!oldFoot || !moveIn3D(element, old, oldFoot, { x: oldFoot.x + dx, y: oldFoot.y + dy }, false)) continue;
      } else ['x', 'y', 'z'].forEach(key => {
        const by = (target[key] ?? start[key]) - start[key];
        if (by) element[key] = old[key] + by;
        else if (drag.changed) element[key] = old[key];
      });
      const newFoot = oldFoot && footOf(element);
      if (newFoot) shiftArea(element, old, newFoot.x - oldFoot.x, newFoot.y - oldFoot.y);
    }
  }

  const snapTo = value => {
    const step = host.snap();
    return step ? Math.round(value / step) * step : value;
  };

  const snapPlace = (target, start) => { ['x', 'y', 'z'].forEach(key => { if (target[key] !== start[key]) target[key] = snapTo(target[key]); }); };

  function selectBox({ from, now }) {
    const [x1, x2] = [from.x, now.x].sort((a, b) => a - b), [y1, y2] = [from.y, now.y].sort((a, b) => a - b), cam = camera(), found = visible().filter(element => {
      const box = canJoin(element) && boundsOf(element, cam);
      return box && box.x >= x1 && box.y >= y1 && box.x + box.w <= x2 && box.y + box.h <= y2;
    });
    if (!found.length) return host.status('Nothing is completely inside the box.');
    host.select(found[0], found.slice(1));
    host.status(`Selected ${found.length === 1 ? 'one tag' : `${found.length} tags`}`);
  }

  // The selected elements for the row that lines them up: what is on the screen, and the cubes.
  function kindsOf(elements) {
    const loose = elements.filter(isLoose), even = 'The same space between them, ';
    const place = element => {
      const { x, y, w, h } = boundsOf(element);
      return { item: element, places: { x: [x, x + w], y: [y, y + h] } };
    };
    return [
      { items: loose.filter(flat).map(place), axes: [
        { key: 'x', names: { low: 'Left sides', middle: 'Middles, left / right', high: 'Right sides', even: `${even}left / right` } },
        { key: 'y', names: { low: 'Top sides', middle: 'Middles, up / down', high: 'Bottom sides', even: `${even}up / down` } }
      ] },
      { items: loose.filter(element => !flat(element)).map(element => ({ item: element, places: { x: [element.x, element.x], y: [element.y, element.y], z: [element.z, element.z] } })), axes: [
        { key: 'x', names: { first: 'Cubes: same place left / right', even: 'Cubes: same space, left / right' } },
        { key: 'z', names: { first: 'Cubes: same place far / near', even: 'Cubes: same space, far / near' } },
        { key: 'y', names: { first: 'Cubes: same height', even: 'Cubes: same space, up / down' } }
      ] }
    ];
  }

  // What a row of copies can move in. Things on the screen and cubes have different places, so they cannot be in one row.
  function waysOf(elements) {
    if (!elements.length || !elements.every(isLoose)) return null;
    if (elements.every(flat)) return [{ key: 'x', name: 'Right', step: 50 }, { key: 'y', name: 'Down', step: 0 }];
    return elements.some(flat) ? null : [{ key: 'x', name: 'Left / right', step: 100 }, { key: 'y', name: 'Up / down', step: 0 }, { key: 'z', name: 'Far / near', step: 0 }];
  }

  function pickSquare(action) {
    picking = action;
    canvas.style.cursor = action ? 'crosshair' : '';
  }

  function hide(element) {
    if (hidden.has(element)) hidden.delete(element);
    else hidden.add(element);
    refresh();
  }

  function keepHidden(from, to) {
    const same = (a, b) => a && b && a.tag === b.tag && a.file === b.file, shift = to.length - from.length;
    let head = 0, end = 0;
    while (same(from[head], to[head])) head++;
    while (end < Math.min(from.length, to.length) - head && same(from.at(-1 - end), to.at(-1 - end))) end++;
    from.forEach((element, i) => {
      const other = to[shift && i >= from.length - end ? i + shift : i];
      if (hidden.has(element) && other?.tag === element.tag && (!shift || same(element, other))) hidden.add(other);
    });
  }

  function showCell(at) {
    const scene = host.scene();
    if (!scene) return;
    const parts = [], square = squareAt(at), over = hits(at.x, at.y).find(element => !flat(element));
    if (over) parts.push(`${over.file ? baseName(over.file).replace(/_model$/i, '') : over.label || 'No model'} (${Math.round(over.x)}, ${Math.round(over.y)}, ${Math.round(over.z)})`);
    if (square) parts.push(`Floor: walk ${square.col} ${square.row}${square.blocked ? ' (blocked)' : ''}`);
    host.hover(parts.join(' · '));
  }

  function move(event) {
    if (!drag) return showCell(mouse(event));
    const at = mouse(event), { target, start } = drag;
    if (drag.mode === 'look') return look(at);
    if (drag.mode === 'box') {
      drag.now = at;
      drag.moved ||= Math.hypot(at.x - drag.press.x, at.y - drag.press.y) >= 4;
      return refresh();
    }
    if (!drag.moved && drag.press && Math.hypot(at.x - drag.press.x, at.y - drag.press.y) < 4) return;
    drag.moved = true;
    if (drag.mode === 'none') return;
    if (drag.mode === 'handle') {
      const { h, v } = drag.handle;
      target[h] = Math.round(h === 'left' ? Math.min(at.x, target.right - 4) : Math.max(at.x, target.left + 4));
      target[v] = Math.round(v === 'top' ? Math.min(at.y, target.bottom - 4) : Math.max(at.y, target.top + 4));
    } else if (drag.mode === 'flat') {
      const dx = snapTo(start.x + Math.round(at.x - drag.from.x)) - start.x, dy = snapTo(start.y + Math.round(at.y - drag.from.y)) - start.y;
      target.x = start.x + dx;
      target.y = start.y + dy;
      shiftArea(target, start, dx, dy);
    } else if (drag.mode === 'turn') {
      turn(target, start, drag.grip, drag.from, at, event.shiftKey);
    } else if (drag.mode === 'axis') {
      moveOnAxis(target, start, drag.grip, drag.from, at);
      snapPlace(target, start);
      const foot = drag.foot && footOf(target);
      if (foot) shiftArea(target, start, foot.x - drag.foot.x, foot.y - drag.foot.y);
    } else {
      const to = { x: at.x + drag.offset.x, y: at.y + drag.offset.y };
      if (!moveIn3D(target, start, drag.from, to, event.shiftKey)) return;
      snapPlace(target, start);
      const foot = drag.foot && footOf(target);
      if (foot) shiftArea(target, start, foot.x - drag.foot.x, foot.y - drag.foot.y);
    }
    moveRest(drag);
    drag.changed = true;
    host.moved();
  }

  // Lets go of what is dragged. True when that has already changed something.
  function drop() {
    const moved = Boolean(drag?.changed);
    drag = null;
    return moved;
  }

  function release() {
    const last = drag;
    drag = null;
    if (last?.mode === 'box') {
      if (last.moved) selectBox(last);
      else if (last.found) host.select(...(([first, ...more]) => [first, more])(host.toggled(last.found)));
      refresh();
    } else if (last && !last.moved && last.next && (last.next !== last.target || host.selection().length > 1)) host.select(last.next);
  }

  const placedFreely = element => !carried() || !['INVI', '2DAN'].includes(element.tag);

  function nudge(element, dx, dy, up = 0) {
    if (!element || element.x === undefined || element.locked || isBackground(element) || !layerOf(element) || view !== 'game' && flat(element) || !placedFreely(element)) return false;
    const start = { ...element };
    if (flat(element)) {
      Object.assign(element, { x: start.x + dx, y: start.y + dy });
      shiftArea(element, start, dx, dy);
      return true;
    }
    const from = footOf(element);
    Object.assign(element, { x: start.x + dx * 5, y: start.y + up * 5, z: start.z + dy * 5 });
    const to = footOf(element);
    if (from && to) shiftArea(element, start, to.x - from.x, to.y - from.y);
    return true;
  }

  function init(element, options) {
    canvas = element;
    g = canvas.getContext('2d');
    host = options;
    SceneMeshes.bindLightingToggle(refresh);
    SceneAnimation.init({ redraw: refresh });
    canvas.addEventListener('pointerdown', press);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('wheel', zoom, { passive: false });
    canvas.addEventListener('pointercancel', () => { drag = null; });
  }

  return { canJoin, shift, kindsOf, waysOf, isFlat: flat, init, refresh, picture, drop, nudge, setView, pickSquare, picking: () => Boolean(picking), hide, isHidden: element => hidden.has(element), keepHidden, showAll: () => { hidden = new WeakSet(); refresh(); }, useAsCamera, center, face, rotate, viewing: () => view, VIEWS, inventorySlot: SLOT, dragging: () => Boolean(drag), boundsOf, fitOf, baseName, isBackground, LAYERS, shown };
})();
