const OMTSceneView = (() => {
  const WIDTH = 640, HEIGHT = 480;
  const LAYERS = [['background', 'Background'], ['objects', '2D objects'], ['animations', '2D animations'], ['hotspots', 'Hotspots'], ['models', '3D elements'], ['previews', 'Model previews'], ['bones', 'Selected model bones'], ['points', 'Start points'], ['floor', 'Walkable floor'], ['names', '3D names']];
  const VIEWS = [['game', 'Game camera'], ['free', 'Free view'], ['top', 'From above'], ['front', 'From the front'], ['side', 'From the side']];
  const SIZES = { CHAR: [90, 200, 90], ITEM: [50, 50, 50], TRIG: [70, 70, 70], LITE: [40, 40, 40] };
  const COLORS = { CHAR: '255 190 90', PLAYER: '120 220 120', ITEM: '255 130 180', TRIG: '190 140 255', LITE: '255 240 120', SPOT: '255 80 80', SQRX: '255 80 80', NPCX: '255 190 90', PCXX: '120 220 120', PIEC: '255 130 180', SNAK: '130 220 255', SUBX: '130 220 255' };
  const shown = { background: true, objects: true, animations: true, hotspots: true, models: true, previews: true, bones: false, points: false, floor: false, names: true };
  const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
  const AXIS_COLORS = { x: 'rgb(255 90 90)', y: 'rgb(110 230 110)', z: 'rgb(100 160 255)', turn: 'rgb(255 220 90)' };
  const TURN = 16384;
  const orbit = { target: [0, 0, 0], yaw: 0, pitch: 0.45, size: 1200, k: 600 };
  let view = 'game', canvas, g, host, queued = false, drag = null, picking = null, hidden = new WeakSet(), meshBounds = new WeakMap();

  const colorKey = element => element.tag === 'CHAR' && element.player ? 'PLAYER' : element.tag;
  const rgb = (key, alpha) => `rgb(${COLORS[key] ?? '150 200 255'} / ${alpha})`;
  const radians = units => units / TURN * Math.PI * 2;
  const whole = value => ((Math.round(value) % TURN) + TURN) % TURN;
  const flat = element => OMTSceneFormat.FLAT.includes(element.tag);
  const boxed = element => OMTSceneFormat.BOXED.includes(element.tag);
  const area = element => OMTSceneFormat.AREAS.includes(element.tag);
  const solid = element => Boolean(SIZES[element.tag]);
  const onScreen = element => flat(element) || boxed(element) || area(element);
  const hasArea = element => element.right > element.left && element.bottom > element.top;

  function layerOf(element) {
    if (area(element)) return 'hotspots';
    if (element.tag === 'ANIM' || element.tag === 'BINK') return 'animations';
    if (flat(element)) return /^background$/i.test(element.name ?? '') ? 'background' : 'objects';
    return boxed(element) || solid(element) ? 'models' : null;
  }

  const cameraTag = () => host.scene().elements[0];
  const grids = () => host.scene().elements.filter(({ tag }) => tag === 'GRID');
  const floorTag = () => host.selected()?.tag === 'GRID' ? host.selected() : grids()[0];
  const startTag = () => host.scene().elements.find(({ tag }) => tag === 'STPT');
  const players = () => host.scene().elements.filter(({ tag, player }) => tag === 'CHAR' && player);

  function basis([x, y, z]) {
    const length = Math.hypot(x, z), right = length < 0.0001 ? [1, 0, 0] : [z / length, 0, -x / length];
    return { r: right, u: [y * right[2] - z * right[1], z * right[0] - x * right[2], x * right[1] - y * right[0]] };
  }

  const ahead = (heading, length) => [-Math.cos(radians(heading)) * length, 0, -Math.sin(radians(heading)) * length];
  const headingTo = (x, z) => Math.atan2(-z, -x) / Math.PI / 2 * TURN;

  function gameCamera() {
    const c = cameraTag(), pitch = c.angleX * Math.PI / 180, yaw = c.angleY * Math.PI / 180, roll = c.angleZ * Math.PI / 180;
    const fw = [-Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)], { r, u } = basis(fw);
    const [cos, sin] = [Math.cos(roll), Math.sin(roll)];
    return { fw, r: r.map((v, i) => v * cos - u[i] * sin), u: u.map((v, i) => v * cos + r[i] * sin), k: Math.max(1, c.pov), near: 5, eye: [c.x, c.y, c.z] };
  }

  function camera() {
    if (view === 'game') return gameCamera();
    const { target, yaw, pitch, size } = orbit;
    const fw = { top: [0, -1, 0], front: [0, 0, 1], side: [-1, 0, 0] }[view] ?? [Math.cos(pitch) * Math.sin(yaw), -Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)];
    const { r, u } = view === 'top' ? { r: [1, 0, 0], u: [0, 0, 1] } : basis(fw);
    if (view !== 'free') return { fw, r, u, ortho: HEIGHT / size, near: -1e9, eye: target };
    return { fw, r, u, k: orbit.k, near: Math.max(1, size / 50), eye: target.map((v, i) => v - fw[i] * size) };
  }

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const toCamera = (cam, point) => {
    const d = point.map((v, i) => v - cam.eye[i]);
    return [dot(d, cam.r), dot(d, cam.u), dot(d, cam.fw)];
  };
  const scaleAt = (cam, depth) => cam.ortho ?? cam.k / depth;
  const toScreen = (cam, [x, y, depth]) => ({ x: WIDTH / 2 + x * scaleAt(cam, depth), y: HEIGHT / 2 - y * scaleAt(cam, depth), depth });
  const at3D = ({ x, y, z }) => [x, y ?? 0, z];

  function project(cam, point) {
    const seen = toCamera(cam, point);
    return seen[2] < cam.near ? null : toScreen(cam, seen);
  }

  function clip(cam, points) {
    const seen = points.map(point => toCamera(cam, point));
    return seen.flatMap((a, i) => {
      const b = seen[(i + 1) % seen.length], out = a[2] >= cam.near ? [a] : [];
      if (a[2] >= cam.near !== b[2] >= cam.near) {
        const t = (cam.near - a[2]) / (b[2] - a[2]);
        out.push(a.map((v, n) => v + (b[n] - v) * t));
      }
      return out;
    }).map(point => toScreen(cam, point));
  }

  function rayTo(cam, x, y, height) {
    const unit = cam.ortho ?? cam.k, across = (x - WIDTH / 2) / unit, rise = (HEIGHT / 2 - y) / unit, bend = cam.fw.map((v, i) => cam.r[i] * across + cam.u[i] * rise);
    const from = cam.ortho ? cam.eye.map((v, i) => v + bend[i]) : cam.eye, d = cam.ortho ? cam.fw : cam.fw.map((v, i) => v + bend[i]);
    const t = (height - from[1]) / d[1];
    return Math.abs(d[1]) > 0.01 && (cam.ortho || t > 0 && t < 20000) ? from.map((v, i) => v + d[i] * t) : null;
  }

  function cube([w, h, d], origin, { heading = 0, pitch = 0, roll = 0 }) {
    const [sy, cy] = [Math.sin(radians(heading)), Math.cos(radians(heading))], [sx, cx] = [Math.sin(radians(pitch)), Math.cos(radians(pitch))], [sz, cz] = [Math.sin(radians(roll)), Math.cos(radians(roll))];
    const place = (px, py, pz) => {
      const x0 = px * w / 2, y0 = py * h, z0 = pz * d / 2, x1 = x0 * cz + y0 * sz, y1 = y0 * cz - x0 * sz, y2 = y1 * cx + z0 * sx, z2 = z0 * cx - y1 * sx;
      return [origin[0] + x1 * cy - z2 * sy, origin[1] + y2, origin[2] + z2 * cy + x1 * sy];
    };
    return { points: [0, 1].flatMap(y => [place(-1, y, -1), place(1, y, -1), place(1, y, 1), place(-1, y, 1)]), front: [place(-1, 0, -1), place(-1, 0, 1), place(-3, 0, 0)] };
  }

  const FACES = [[[0, 1, 2, 3], 0.3], [[4, 5, 6, 7], 1], [[0, 1, 5, 4], 0.75], [[2, 3, 7, 6], 0.55], [[1, 2, 6, 5], 0.6], [[3, 0, 4, 7], 0.6]];

  function shapeOf(cam, { points, front }) {
    const faces = FACES.map(([face, light]) => ({ points: clip(cam, face.map(i => points[i])), light, depth: face.reduce((sum, i) => sum + toCamera(cam, points[i])[2], 0) })).filter(face => face.points.length > 2);
    if (!faces.length) return null;
    const all = faces.flatMap(face => face.points), xs = all.map(p => p.x), ys = all.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
    return { faces, front: clip(cam, front), x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  const sizeOf = element => SIZES[element.tag].map(v => v * Math.max(0.05, Math.abs(element.scale ?? 1)));
  function modelShape(element, cam) {
    const size = sizeOf(element), depth = toCamera(cam, at3D(element))[2];
    if (element.tag === 'LITE' && depth < cam.near) return null;
    const limit = element.tag === 'LITE' ? Math.min(1, 30 / scaleAt(cam, depth) / size[0]) : 1;
    return shapeOf(cam, cube(size.map(v => v * limit), at3D(element), element.tag === 'ITEM' ? element : { heading: element.heading }));
  }

  function boxedShape(element) {
    const w = Math.max(8, element.viewW), h = Math.max(8, element.viewH), size = Math.min(w, h) * 0.5 * Math.min(1.6, Math.max(0.2, Math.abs(element.scale || 1)));
    const cam = { fw: [0, -0.2, 0.98], r: [1, 0, 0], u: [0, 0.98, 0.2], ortho: 1, near: -1e9, eye: [WIDTH / 2 - element.x - w / 2, HEIGHT / -2 + element.y + h / 2, 0] };
    return shapeOf(cam, cube([size, size, size], [0, -size / 2, 0], element));
  }

  function boundsOf(element, cam = camera()) {
    if (area(element)) return { x: element.left, y: element.top, w: element.right - element.left, h: element.bottom - element.top };
    if (boxed(element)) return { x: element.x, y: element.y, w: Math.max(8, element.viewW), h: Math.max(8, element.viewH) };
    if (solid(element)) return meshBounds.get(element) ?? modelShape(element, cam);
    if (!flat(element)) return null;
    const image = pictureOf(element);
    return { x: element.x, y: element.y, w: image?.width ?? (element.tag === 'BINK' ? WIDTH : 100), h: image?.height ?? (element.tag === 'BINK' ? HEIGHT : 100) };
  }

  function titleOf(element) {
    const name = OMTSceneFields.nameOf(element), type = OMTSceneFields.TYPES[element.tag][0];
    return !name ? type : ['LITE', 'SNAK', 'SUBX'].includes(element.tag) ? `${type} ${name}` : name;
  }

  const pictureOf = ({ tag, name }) => !name || tag === 'BINK' ? null : OMTSceneImages.get(tag === 'ANIM' ? OMTSceneImages.frameName(name) : name);
  const fitOf = element => solid(element) ? modelShape(element, gameCamera()) : boundsOf(element);

  function order(element) {
    if (area(element)) return 1e12;
    if (flat(element) && element.post) return element.post > 0 ? 1e11 : -1e11;
    return -(Number.isFinite(element.z) ? element.z : 0);
  }

  function covering(element) {
    const box = fitOf(element), all = host.scene().elements;
    if (!box) return [];
    return all.filter((other, i) => flat(other) && (order(other) - order(element) || i - all.indexOf(element)) > 0).filter(other => {
      const b = boundsOf(other);
      return b.x < box.x + box.w && b.x + b.w > box.x && b.y < box.y + box.h && b.y + b.h > box.y;
    });
  }

  function visible() {
    return host.scene().elements.map((element, i) => ({ element, i, layer: layerOf(element) }))
      .filter(({ element, layer }) => layer && !hidden.has(element) && shown[layer])
      .filter(({ element }) => view === 'game' || solid(element))
      .filter(({ element }) => element.tag !== 'LITE' || element.on || element === marked())
      .map(item => ({ ...item, at: view === 'game' ? order(item.element) : -toCamera(camera(), at3D(item.element))[2] }))
      .sort((a, b) => a.at - b.at || a.i - b.i)
      .map(({ element }) => element);
  }

  function label(text, x, y, color = 'white') {
    g.font = '13px "Trebuchet MS", sans-serif';
    g.textAlign = 'center';
    g.lineWidth = 3;
    g.strokeStyle = 'black';
    const half = Math.min(WIDTH / 2, g.measureText(text).width / 2), left = Math.max(half + 2, Math.min(WIDTH - half - 2, x));
    g.strokeText(text, left, y);
    g.fillStyle = color;
    g.fillText(text, left, y);
  }

  function polygon(points) {
    g.beginPath();
    points.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y));
    g.closePath();
  }

  function drawBackground() {
    const c = cameraTag(), sky = OMTSceneImages.skyOf(host.scene(), host.sceneName()), skyPicture = sky && OMTSceneImages.get(sky.name), picture = OMTSceneImages.get('background');
    if (skyPicture) g.drawImage(skyPicture, 0, c.skyOffset);
    if (!picture) return;
    const spareX = Math.min(0, WIDTH - picture.width), spareY = Math.min(0, HEIGHT - picture.height), part = { 1: 1, 2: 0.5 }[c.scrollStart] ?? 0;
    g.drawImage(picture, Math.round(spareX * part), Math.round(spareY * part));
  }

  function drawFlat(element) {
    const box = boundsOf(element), image = SceneAnimation.omtSprite(element, host.sceneName()) ?? pictureOf(element);
    if (image) return g.drawImage(image, box.x, box.y);
    g.setLineDash([6, 4]);
    g.lineWidth = 1;
    g.strokeStyle = 'rgb(150 150 150)';
    g.fillStyle = 'rgb(120 160 200 / 0.2)';
    g.fillRect(box.x, box.y, box.w, box.h);
    g.strokeRect(box.x, box.y, box.w, box.h);
    g.setLineDash([]);
    label(element.name || (element.tag === 'BINK' ? 'No movie' : 'No image'), box.x + box.w / 2, box.y + box.h / 2);
  }

  function drawArea(element) {
    const { x, y, w, h } = boundsOf(element);
    g.lineWidth = 2;
    g.fillStyle = rgb('SPOT', 0.2);
    g.strokeStyle = rgb('SPOT', 1);
    g.fillRect(x, y, w, h);
    g.strokeRect(x, y, w, h);
    label(element.description || OMTSceneFields.TYPES[element.tag][0], x + w / 2, y + h / 2 + 4);
  }

  function drawShape(shape, color, turned) {
    g.lineWidth = 1.5;
    g.strokeStyle = rgb(color, 1);
    [...shape.faces].sort((a, b) => b.depth - a.depth).forEach(({ points, light }) => {
      polygon(points);
      g.fillStyle = `rgb(${(COLORS[color] ?? '150 200 255').split(' ').map(c => Math.round(c * light)).join(' ')} / 0.85)`;
      g.fill();
      g.stroke();
    });
    if (!turned || shape.front.length < 3) return;
    polygon(shape.front);
    g.fillStyle = rgb(color, 0.8);
    g.fill();
  }

  function drawBoxed(element) {
    const { x, y, w, h } = boundsOf(element), shape = boxedShape(element);
    g.setLineDash([4, 4]);
    g.lineWidth = 1;
    g.strokeStyle = rgb(element.tag, 0.9);
    g.strokeRect(x, y, w, h);
    g.setLineDash([]);
    const extent = shown.previews && element.name && SceneMeshes.extent(element.name);
    let rendered = false;
    if (extent) {
      const { heading = 0, pitch = 0, roll = 0, scale = 1 } = element;
      const [sy, cy, sx, cx, sz, cz] = [Math.sin(radians(heading)), Math.cos(radians(heading)), Math.sin(radians(pitch)), Math.cos(radians(pitch)), Math.sin(radians(roll)), Math.cos(radians(roll))];
      const factor = Math.min(w, h) * 0.72 * Math.abs(scale || 1) / Math.max(1, ...extent.size);
      const orient = SceneMeshes.orient(host.scene().game, point => point);
      const transform = ([right, up, forward]) => {
        const [r, u, f] = orient([right, up, forward].map((v, i) => v - extent.center[i]));
        const a = -f * cz + u * sz, b = u * cz + f * sz, v = b * cx + r * sx, d = r * cx - b * sx;
        return [a * cy - d * sy, v, d * cy + a * sy];
      };
      const projectBox = ([a, b, c]) => ({ x: x + w / 2 + c * factor, y: y + h / 2 - b * factor + a * factor * 0.15, depth: a });
      g.save();
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      rendered = Boolean(SceneMeshes.draw(element.name, transform, projectBox, points => points.map(projectBox), g, false, false));
      g.restore();
    }
    if (!rendered && shape) drawShape(shape, element.tag, true);
    if (shown.names) label(titleOf(element), x + w / 2, Math.max(13, y - 5), rgb(element.tag, 1));
  }

  function modelTransform(element) {
    const { heading = 0, pitch = 0, roll = 0, scale = 1 } = element;
    const [sy, cy, sx, cx, sz, cz] = [Math.sin(radians(heading)), Math.cos(radians(heading)), Math.sin(radians(pitch)), Math.cos(radians(pitch)), Math.sin(radians(roll)), Math.cos(radians(roll))];
    return ([right, up, forward]) => {
      const x = -forward * scale, y = up * scale, z = right * scale;
      const x1 = x * cz + y * sz, y1 = y * cz - x * sz, y2 = y1 * cx + z * sx, z2 = z * cx - y1 * sx;
      return [element.x + x1 * cy - z2 * sy, element.y + y2, element.z + z2 * cy + x1 * sy];
    };
  }
  function drawModel(element, cam) {
    if (shown.previews && cam && element.name && element.tag !== 'LITE') {
      const transform = SceneMeshes.orient(host.scene().game, modelTransform(element));
      const box = element.tag === 'CHAR'
        ? SceneMeshes.drawCharacter(element, element.name, element.clothing, transform, point => project(cam, point), points => clip(cam, points), g, !cam.ortho)
        : SceneMeshes.draw(SceneAnimation.posed(SceneMeshes.model(element.name), element), transform, point => project(cam, point), points => clip(cam, points), g, !cam.ortho);
      if (box) {
        meshBounds.set(element, box);
        if (shown.bones && element === marked()) SceneMeshes.drawSkeleton(element.name, transform, point => project(cam, point), g, element);
        if (element.tag === 'CHAR' && element.attached) {
          const attach = SceneMeshes.attachment(element.name, element.toBone, element.attached, element.fromBone);
          if (attach) {
            const attachedTransform = point => transform(attach(point));
            SceneMeshes.draw(element.attached, attachedTransform, point => project(cam, point), points => clip(cam, points), g, !cam.ortho);
            if (shown.bones && element === marked()) SceneMeshes.drawSkeleton(element.attached, attachedTransform, point => project(cam, point), g);
          }
        }
        if (shown.names) label(titleOf(element), box.x + box.w / 2, Math.max(13, box.y - 5), rgb(colorKey(element), 1));
        return;
      }
    }
    const shape = modelShape(element, cam);
    if (!shape) return;
    drawShape(shape, colorKey(element), element.heading !== undefined);
    if (shown.names) label(titleOf(element), shape.x + shape.w / 2, shape.y + shape.h > 0 ? Math.max(13, shape.y - 5) : shape.y - 5, rgb(colorKey(element), 1));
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

  const floorHeight = () => floorTag()?.y ?? players()[0]?.y ?? 0;

  function drawRoom(cam) {
    const y = floorHeight(), step = 100, reach = 3200, [cx, , cz] = orbit.target.map(v => Math.round(v / step) * step);
    if (view === 'top' || view === 'free') {
      for (let v = -reach; v <= reach; v += step) {
        const color = v % 500 ? 'rgb(255 255 255 / 0.06)' : 'rgb(255 255 255 / 0.14)';
        line(cam, [cx + v, y, cz - reach], [cx + v, y, cz + reach], color);
        line(cam, [cx - reach, y, cz + v], [cx + reach, y, cz + v], color);
      }
    } else line(cam, orbit.target.map((v, i) => i === 1 ? y : v - cam.r[i] * 1e4), orbit.target.map((v, i) => i === 1 ? y : v + cam.r[i] * 1e4), 'rgb(255 255 255 / 0.3)');
    const eye = gameCamera(), tips = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, up]) => eye.eye.map((v, i) => v + 250 * (eye.fw[i] + eye.r[i] * x * WIDTH / 2 / eye.k + eye.u[i] * up * HEIGHT / 2 / eye.k)));
    tips.forEach((tip, i) => {
      line(cam, eye.eye, tip, 'rgb(255 255 255 / 0.6)');
      line(cam, tip, tips[(i + 1) % 4], 'rgb(255 255 255 / 0.6)');
    });
    const at = project(cam, eye.eye);
    if (at) label('Game camera', at.x, at.y - 8);
  }

  const sideOf = floor => Math.trunc(floor.half * 2);

  function quadOf(cam, floor, col, row) {
    const x = floor.x + (col - floor.half) * floor.cell, z = floor.z + (row - floor.half) * floor.cell;
    return clip(cam, [[x, floor.y, z], [x + floor.cell, floor.y, z], [x + floor.cell, floor.y, z + floor.cell], [x, floor.y, z + floor.cell]]);
  }

  function drawFloors(cam) {
    const chosen = floorTag(), used = OMTSceneFormat.floorsOf(host.scene());
    (picking || !chosen || host.selected() === chosen || !used.length ? [chosen] : used).filter(Boolean).forEach(floor => drawFloor(cam, floor));
  }

  function drawFloor(cam, floor) {
    const n = sideOf(floor);
    g.lineWidth = 1;
    for (let col = 0; col < n; col++) {
      for (let row = 0; row < n; row++) {
        if (floor.cells[col * n + row]) continue;
        const quad = quadOf(cam, floor, col, row);
        if (quad.length < 3) continue;
        polygon(quad);
        g.fillStyle = 'rgb(80 200 255 / 0.25)';
        g.strokeStyle = 'rgb(80 200 255 / 0.5)';
        g.fill();
        g.stroke();
      }
    }
  }

  function drawTarget(element, cam) {
    if (!element || element.gridX === undefined) return;
    const floor = grids()[0], n = floor ? sideOf(floor) : 0, color = 'rgb(255 230 90)';
    if (element.gridX < 1 || element.gridY < 1 || element.gridX > n || element.gridY > n) return;
    const quad = quadOf(cam, floor, element.gridX - 1, element.gridY - 1);
    if (quad.length < 3) return;
    polygon(quad);
    g.fillStyle = 'rgb(255 230 90 / 0.35)';
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.fill();
    g.stroke();
    label('walks here', quad.reduce((sum, p) => sum + p.x, 0) / quad.length, Math.min(...quad.map(p => p.y)) - 5, color);
  }

  function gizmo(element, cam) {
    if (!element || !solid(element)) return [];
    const origin = at3D(element), foot = project(cam, origin), shape = modelShape(element, cam);
    if (!foot || !shape) return [];
    const unit = scaleAt(cam, foot.depth), grips = [];
    for (const [axis, way] of Object.entries(AXES)) {
      const length = (axis === 'y' ? Math.max(60, foot.y - shape.y + 32) : 75) / unit, tip = project(cam, origin.map((v, i) => v + way[i] * length));
      if (tip && Math.hypot(tip.x - foot.x, tip.y - foot.y) > 18) grips.push({ axis, x: tip.x, y: tip.y, foot, length });
    }
    if (element.heading !== undefined) {
      const length = 105 / unit, way = ahead(element.heading, length), tip = project(cam, origin.map((v, i) => v + way[i]));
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
      g.arc(x, y, 7, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'black';
      g.lineWidth = 1.5;
      g.stroke();
    });
  }

  const pointName = (i, game = host.scene().game) => game === 'stoo' && i > 4 ? `B${i - 4}` : String(i + 1);
  const pointsShown = () => shown.points;
  const pointsIn = cam => pointsShown() ? (startTag()?.points ?? []).map((point, i) => ({ point, i, at: OMTSceneWorld.used(point) ? project(cam, at3D(point)) : null })).filter(({ at }) => at) : [];

  function drawPoints(cam) {
    pointsIn(cam).forEach(({ point, i, at }) => {
      const way = ahead(point.heading, 28 / scaleAt(cam, at.depth));
      line(cam, at3D(point), at3D(point).map((v, n) => v + way[n]), 'white', 3);
      g.beginPath();
      g.arc(at.x, at.y, 10, 0, Math.PI * 2);
      g.fillStyle = 'rgb(40 110 200)';
      g.fill();
      g.strokeStyle = 'white';
      g.stroke();
      label(pointName(i), at.x, at.y + 5);
    });
  }

  function drawReach(element, cam) {
    if (!element.radius || element.radius < 2 || !solid(element)) return;
    const ring = i => [element.x + element.radius * Math.cos(i * Math.PI / 24), element.y, element.z + element.radius * Math.sin(i * Math.PI / 24)];
    for (let i = 0; i < 48; i++) line(cam, ring(i), ring(i + 1), rgb(colorKey(element), 0.6), 1.5);
  }

  function handles(element) {
    if (!element || view !== 'game' || element.left === undefined || !hasArea(element)) return [];
    return ['left', 'right'].flatMap(h => ['top', 'bottom'].map(v => ({ h, v, x: element[h], y: element[v] })));
  }

  function drawSelection(element, cam) {
    if (!element || view !== 'game' && onScreen(element)) return;
    const box = layerOf(element) && boundsOf(element, cam);
    g.lineWidth = 2;
    g.strokeStyle = 'white';
    if (box && !area(element)) g.strokeRect(box.x, box.y, box.w, box.h);
    if (view === 'game' && !area(element) && element.left !== undefined && hasArea(element)) {
      g.setLineDash([8, 5]);
      g.strokeStyle = rgb('SPOT', 1);
      g.strokeRect(element.left, element.top, element.right - element.left, element.bottom - element.top);
      g.setLineDash([]);
    }
    g.fillStyle = 'white';
    handles(element).forEach(({ x, y }) => g.fillRect(x - 4, y - 4, 8, 8));
    drawReach(element, cam);
    drawTarget(element, cam);
    drawGizmo(element, cam);
  }

  // The selected element, except in a picture that is saved.
  let isPicture = false;
  const marked = () => isPicture ? null : host.selected();
  const alsoMarked = () => isPicture ? [] : host.selection().slice(1);

  function draw() {
    queued = false;
    meshBounds = new WeakMap();
    SceneMeshes.beginFrame(canvas.width, canvas.height, host.scene());
    g.clearRect(0, 0, WIDTH, HEIGHT);
    if (!host.scene()) return;
    const cam = camera(), selected = marked();
    if (view === 'game' && shown.background) drawBackground();
    if (view !== 'game') drawRoom(cam);
    if (shown.floor || picking) drawFloors(cam);
    visible().forEach(element => {
      if (area(element)) drawArea(element);
      else if (flat(element)) {
        drawFlat(element);
        SceneMeshes.clearDepth();
      }
      else if (boxed(element)) drawBoxed(element);
      else drawModel(element, cam);
    });
    drawPoints(cam);
    const selectedLayer = selected?.tag === 'GRID' ? 'floor' : selected?.tag === 'STPT' ? 'points' : layerOf(selected ?? {});
    drawOthers(cam);
    if (!hidden.has(selected) && selectedLayer && shown[selectedLayer]) drawSelection(selected, cam);
  }

  // The box around the other selected elements, and the one that is dragged to select more.
  function drawOthers(cam) {
    g.lineWidth = 2;
    g.strokeStyle = 'rgb(120 200 255)';
    for (const element of alsoMarked()) {
      const box = !hidden.has(element) && (view === 'game' || !onScreen(element)) && boundsOf(element, cam);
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
    return { x: (event.clientX - box.left) * WIDTH / box.width, y: (event.clientY - box.top) * HEIGHT / box.height };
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
    return visible().reverse().filter(element => {
      const box = boundsOf(element, cam), spare = onScreen(element) ? 0 : Math.max(0, 8 - Math.min(box?.w ?? 0, box?.h ?? 0) / 2);
      if (!box || x < box.x - spare || x > box.x + box.w + spare || y < box.y - spare || y > box.y + box.h + spare) return false;
      return !box.faces || spare > 0 || box.faces.some(({ points }) => insidePolygon(points, x, y));
    });
  }

  function shiftArea(element, start, dx, dy) {
    if (start.left === undefined || !hasArea(start)) return;
    [['left', dx], ['right', dx], ['top', dy], ['bottom', dy]].forEach(([key, by]) => { element[key] = Math.round(start[key] + by); });
  }

  function moveIn3D(target, start, from, to, vertical) {
    const cam = camera(), at = project(cam, at3D(start)), across = view !== 'game' && Math.abs(cam.fw[1]) < 0.2;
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

  function turnTo(target, start, from, to, snap) {
    const cam = camera(), spot = Math.abs(cam.fw[1]) < 0.12 ? null : rayTo(cam, to.x, to.y, start.y);
    let angle = spot ? headingTo(spot[0] - start.x, spot[2] - start.z) : start.heading + (to.x - from.x) * 30;
    if (snap) angle = Math.round(angle / (TURN / 24)) * TURN / 24;
    target.heading = whole(angle);
  }

  const footOf = element => solid(element) ? project(gameCamera(), at3D(element)) : null;

  function lookAround(event) {
    if (!host.scene()) return;
    const cam = camera();
    if (view === 'game') {
      const selected = host.selected(), aim = selected && solid(selected) ? selected : players()[0], floor = grids()[0];
      orbit.size = Math.max(200, toCamera(cam, aim ? at3D(aim) : floor ? at3D(floor) : [0, 0, 0])[2]);
      orbit.target = cam.eye.map((v, i) => v + cam.fw[i] * orbit.size);
      orbit.yaw = Math.atan2(cam.fw[0], cam.fw[2]);
      orbit.pitch = Math.asin(Math.max(-1, Math.min(1, -cam.fw[1])));
      orbit.k = cam.k;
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
      orbit.yaw += dx / 150;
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
    const selected = host.selected(), models = host.scene().elements.filter(element => solid(element) && element.tag !== 'LITE');
    const points = (startTag()?.points ?? []).filter(OMTSceneWorld.used), floor = selected?.tag === 'GRID' ? selected : null;
    const chosen = selected && solid(selected) ? [selected] : floor ? [] : selected?.tag === 'STPT' && points.length ? points : models.length ? models : points;
    if (floor || !chosen.length) {
      const at = floor ?? grids()[0] ?? { x: 0, y: 0, z: 0, half: 10, cell: 60 };
      Object.assign(orbit, { target: at3D(at), size: Math.max(600, at.half * at.cell * 2.4) });
    } else {
      const [low, high] = [Math.min, Math.max].map(pick => ['x', 'y', 'z'].map(key => pick(...chosen.map(element => element[key]))));
      orbit.target = low.map((v, i) => (v + high[i]) / 2 + (i === 1 ? 60 : 0));
      orbit.size = chosen.length === 1 ? 900 : Math.max(900, ...high.map((v, i) => (v - low[i]) * 1.4));
    }
    refresh();
  }

  function setView(next, keep = false) {
    const same = view === next;
    view = next;
    if (view !== 'game' && !keep && !same) {
      if (view === 'free') Object.assign(orbit, { yaw: 0.5, pitch: 0.45, k: 600 });
      center();
    }
    host.viewed(view);
    host.hover('');
    refresh();
  }

  function face(element, where) {
    const player = players().find(other => other !== element), aim = where === 'camera' ? gameCamera().eye : player && at3D(player);
    if (!aim || aim[0] === element.x && aim[2] === element.z) return false;
    element.heading = whole(headingTo(aim[0] - element.x, aim[2] - element.z));
    return true;
  }

  function useAsCamera() {
    if (view !== 'free' || !host.scene()) return false;
    const { eye, fw } = camera(), degrees = value => Math.round(value * 180 / Math.PI);
    Object.assign(cameraTag(), { x: eye[0], y: eye[1], z: eye[2], angleX: degrees(Math.asin(Math.max(-1, Math.min(1, fw[1])))), angleY: degrees(Math.atan2(-fw[0], fw[2])), angleZ: 0, pov: orbit.k });
    setView('game');
    return true;
  }

  function rotate(element, steps) {
    if (!element || element.heading === undefined) return false;
    element.heading = whole(element.heading + steps * TURN / 72);
    return true;
  }

  function squareAt(at) {
    const floor = picking ? OMTSceneFormat.floorsOf(host.scene())[0] ?? grids()[0] : floorTag(), spot = floor && rayTo(camera(), at.x, at.y, floor.y);
    if (!spot || !floor.cell) return null;
    const n = sideOf(floor), col = Math.floor((spot[0] - floor.x) / floor.cell + floor.half), row = Math.floor((spot[2] - floor.z) / floor.cell + floor.half);
    return col >= 0 && row >= 0 && col < n && row < n ? { col, row, blocked: floor.cells[col * n + row] !== 0 } : null;
  }

  function press(event) {
    if (event.button === 1 || event.button === 2) return lookAround(event);
    if (!host.scene() || event.button) return;
    const from = mouse(event), current = host.selected(), near = p => Math.hypot(p.x - from.x, p.y - from.y) < 11;
    if (picking) {
      const square = squareAt(from), action = picking;
      if (!square) return host.status('There is no floor there. Click a square on the floor, or press Esc to stop.');
      pickSquare(null);
      action(square.col + 1, square.row + 1);
      return host.status(`The player walks to square ${square.col + 1}, ${square.row + 1}.${square.blocked ? ' This square is blocked, so choose another one if the player does not get there.' : ''}`);
    }
    const cam = camera();
    canvas.setPointerCapture(event.pointerId);
    const point = pointsIn(cam).reverse().find(({ at }) => near(at));
    if (point) {
      if (current?.tag !== 'STPT') host.select(startTag());
      drag = { mode: 'model', target: point.point, start: { ...point.point }, from: point.at, offset: { x: point.at.x - from.x, y: point.at.y - from.y }, press: from };
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      drag = { mode: 'box', from, now: from, press: from, found: hits(from.x, from.y).find(canJoin) };
      return;
    }
    const grip = gizmo(current, cam).find(near);
    if (grip) {
      drag = { mode: grip.axis === 'turn' ? 'turn' : 'axis', grip, target: current, start: { ...current }, from, foot: footOf(current), rest: restOf(current) };
      return;
    }
    const handle = handles(current).find(near);
    if (handle) {
      drag = { mode: 'handle', target: current, handle };
      return;
    }
    const found = hits(from.x, from.y), chosen = host.selection(), kept = found.includes(current), target = kept ? current : found.find(element => chosen.includes(element)) ?? found[0];
    if (!target) return;
    if (!chosen.includes(target)) host.select(target);
    const foot = onScreen(target) ? null : project(cam, at3D(target));
    drag = { mode: onScreen(target) ? 'flat' : 'model', target, start: { ...target, y: target.y ?? floorHeight() }, from: foot ?? from, offset: foot ? { x: foot.x - from.x, y: foot.y - from.y } : { x: 0, y: 0 }, foot: footOf(target), press: from, rest: restOf(target), next: chosen.length > 1 && chosen.includes(target) ? target : kept ? found[(found.indexOf(current) + 1) % found.length] : null };
  }

  // What can be selected together with others.
  const canJoin = element => Boolean(layerOf(element)) && layerOf(element) !== 'background';
  const isLoose = element => canJoin(element);

  // Moves an element by whole steps of its own place, without looking at the view.
  function shift(element, { x = 0, y = 0, z = 0 }) {
    if (!isLoose(element)) return;
    const start = { ...element, y: element.y ?? floorHeight() };
    if (onScreen(element)) {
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
  const restOf = target => host.selection().includes(target) ? host.selection().filter(element => element !== target && isLoose(element) && !hidden.has(element)).map(element => ({ element, start: { ...element, y: element.y ?? floorHeight() }, foot: onScreen(element) ? null : footOf(element) })) : [];

  // Moves them as far as the dragged one. Something on the screen goes as far as a cube seems to go in the game camera, and the other way around.
  function moveRest({ target, start, foot, rest, mode }) {
    if (!rest?.length) return;
    if (mode === 'turn') return rest.forEach(({ element, start: old }) => { if (old.heading !== undefined && !onScreen(element)) element.heading = whole(old.heading + target.heading - start.heading); });
    const isScreen = onScreen(target), now = isScreen ? null : footOf(target), dx = isScreen ? target.x - start.x : now && foot ? now.x - foot.x : 0, dy = isScreen ? target.y - start.y : now && foot ? now.y - foot.y : 0;
    for (const { element, start: old, foot: oldFoot } of rest) {
      if (onScreen(element)) {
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
      { items: loose.filter(onScreen).map(place), axes: [
        { key: 'x', names: { low: 'Left sides', middle: 'Middles, left / right', high: 'Right sides', even: `${even}left / right` } },
        { key: 'y', names: { low: 'Top sides', middle: 'Middles, up / down', high: 'Bottom sides', even: `${even}up / down` } }
      ] },
      { items: loose.filter(element => !onScreen(element)).map(element => ({ item: element, places: { x: [element.x, element.x], y: [element.y ?? floorHeight(), element.y ?? floorHeight()], z: [element.z, element.z] } })), axes: [
        { key: 'x', names: { first: 'Cubes: same place left / right', even: 'Cubes: same space, left / right' } },
        { key: 'z', names: { first: 'Cubes: same place far / near', even: 'Cubes: same space, far / near' } },
        { key: 'y', names: { first: 'Cubes: same height', even: 'Cubes: same space, up / down' } }
      ] }
    ];
  }

  // What a row of copies can move in. Things on the screen and cubes have different places, so they cannot be in one row.
  function waysOf(elements) {
    if (!elements.length || !elements.every(isLoose)) return null;
    if (elements.every(onScreen)) return [{ key: 'x', name: 'Right', step: 50 }, { key: 'y', name: 'Down', step: 0 }];
    return elements.some(onScreen) ? null : [{ key: 'x', name: 'Left / right', step: 100 }, { key: 'y', name: 'Up / down', step: 0 }, { key: 'z', name: 'Far / near', step: 0 }];
  }

  function pickSquare(action) {
    picking = action;
    canvas.style.cursor = action ? 'crosshair' : '';
    refresh();
  }

  function hide(element) {
    if (hidden.has(element)) hidden.delete(element);
    else hidden.add(element);
    refresh();
  }

  function keepHidden(from, to) {
    const same = (a, b) => a && b && a.tag === b.tag && a.name === b.name, shift = to.length - from.length;
    let head = 0, end = 0;
    while (same(from[head], to[head])) head++;
    while (end < Math.min(from.length, to.length) - head && same(from.at(-1 - end), to.at(-1 - end))) end++;
    from.forEach((element, i) => {
      const other = to[shift && i >= from.length - end ? i + shift : i];
      if (hidden.has(element) && other?.tag === element.tag && (!shift || same(element, other))) hidden.add(other);
    });
  }

  function showCell(at) {
    if (!host.scene()) return;
    const parts = [], square = squareAt(at), over = hits(at.x, at.y).find(solid);
    if (view === 'game') parts.push(`Screen: ${Math.round(at.x)}, ${Math.round(at.y)}`);
    if (over) parts.push(`${titleOf(over)} (${Math.round(over.x)}, ${Math.round(over.y)}, ${Math.round(over.z)})`);
    if (square) parts.push(`Floor square: ${square.col + 1}, ${square.row + 1}${square.blocked ? ' (blocked)' : ''}`);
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
      turnTo(target, start, drag.from, at, event.shiftKey);
    } else {
      const to = drag.offset && { x: at.x + drag.offset.x, y: at.y + drag.offset.y };
      if (drag.mode === 'axis') moveOnAxis(target, start, drag.grip, drag.from, at);
      else if (!moveIn3D(target, start, drag.from, to, event.shiftKey)) return;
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

  function nudge(element, dx, dy, up = 0) {
    if (!element || !layerOf(element) || view !== 'game' && onScreen(element)) return false;
    const start = { ...element, y: element.y ?? floorHeight() };
    if (onScreen(element)) {
      Object.assign(element, { x: start.x + dx, y: start.y + dy });
      shiftArea(element, start, dx, dy);
      return true;
    }
    const from = footOf(element);
    Object.assign(element, { x: start.x + dx * 5, y: start.y + up * 5, z: start.z - dy * 5 });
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

  return {
    covering,
    canJoin, shift, kindsOf, waysOf, isFlat: onScreen,
    init, refresh, picture, drop, nudge, setView, pickSquare, picking: () => Boolean(picking), hide, isHidden: element => hidden.has(element), keepHidden, showAll: () => { hidden = new WeakSet(); refresh(); },
    useAsCamera, center, face, rotate, dragging: () => Boolean(drag), fitOf, canHide: element => Boolean(layerOf(element)), pointName, LAYERS, VIEWS, shown
  };
})();
