const ModelView = (() => {
  const { multiply, invert, point, worlds, cross, unit, dot, MATRIX, layered } = ModelMath;
  const VERTEX = `#version 300 es
  in vec3 place; in vec3 normal; in vec2 uv; uniform mat4 view; out vec3 side; out vec2 spot;
  void main() { gl_Position = view * vec4(place, 1.0); gl_PointSize = 6.0; side = normal; spot = uv; }`;
  const FRAGMENT = `#version 300 es
  precision highp float; in vec3 side; in vec2 spot; uniform sampler2D image; uniform vec4 colour; uniform bool painted; uniform bool lit; uniform int alphaMode; uniform float cutoff; uniform float opacity; uniform vec3 light; out vec4 shown;
  void main() { float facing = abs(dot(normalize(side + vec3(0.00001)), light)); vec4 base = colour * (painted ? texture(image, spot) : vec4(1.0)); float alpha = base.a * opacity; if (alphaMode == 1 && alpha < cutoff) discard; float glow = lit ? 0.68 + 0.32 * facing : 1.0; shown = vec4(base.rgb * glow, alphaMode == 2 ? alpha : 1.0); }`;

  function alphaModeFor(model, mesh, material, kind) {
    if (material?.alphaMode) return material.alphaMode;
    if ((material?.colour?.[3] ?? 1) < 1) return 'BLEND';
    if (kind === 1) return 'MASK';
    if (kind !== 2) return 'OPAQUE';
    // Movie-era GR2 files often share an atlas with translucent pixels across
    // opaque and glass meshes. The atlas alone cannot identify the surface.
    if (model.kind === 'gr2') {
      const name = `${mesh.name ?? ''} ${material?.name ?? ''}`;
      return /glass|window|windshield|visor|waterhelm|bubble|transparent/i.test(name) ? 'BLEND' : 'OPAQUE';
    }
    return 'BLEND';
  }

  function create(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser cannot show 3D models. Turn on hardware acceleration in its settings.');
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    const spot = Object.fromEntries(['view', 'image', 'colour', 'painted', 'lit', 'alphaMode', 'cutoff', 'opacity', 'light'].map(name => [name, gl.getUniformLocation(program, name)])), place = Object.fromEntries(['place', 'normal', 'uv'].map(name => [name, gl.getAttribLocation(program, name)]));
    const lines = gl.createBuffer(), options = { textures: true, wires: false, bones: false, floor: true, helpers: false, backs: false, ground: 'black' }, camera = { yaw: 0.5, pitch: 0.15, distance: 200, target: [0, 0, 60] };
    let swap = null, looks = new Map(), swaps = new Map();
    let model = null, parts = [], pictures = [], alphaKinds = new WeakMap(), rest = [], current = [], size = 100, waiting = false, path = [], own = 100, lens = null, mark = null;

    const buffer = (type, data, use = gl.STATIC_DRAW) => {
      const made = gl.createBuffer();
      gl.bindBuffer(type, made);
      gl.bufferData(type, data, use);
      return made;
    };

    function drop() {
      parts.forEach(part => [part.places, part.normals, part.uvs, part.order, part.edges].forEach(item => gl.deleteBuffer(item)));
      [...pictures, ...swaps.values()].forEach(picture => picture && gl.deleteTexture(picture));
      swaps = new Map();
      swap = null;
      parts = [];
      pictures = [];
    }

    function pictureOf(texture) {
      if (!texture.read) return null;
      const data = texture.read();
      let kind = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] > 0 && data[i] < 255) { kind = 2; break; }
        if (!data[i]) kind = 1;
      }
      alphaKinds.set(texture, kind);
      const made = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, made);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, texture.width, texture.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      return made;
    }

    function wink(texture, only = null, first = Infinity) {
      if (!texture && !swap) return;
      if (texture && !swaps.has(texture)) swaps.set(texture, pictureOf(texture));
      swap = texture ? { picture: swaps.get(texture), kind: alphaKinds.get(texture) ?? 0, only, first } : null;
      draw();
    }

    // Shows where a part ({ part, group }) or a bone ({ bone }) is. Nothing is marked without one.
    function setMark(next) {
      mark = next;
      draw();
    }

    function drawMark() {
      const part = parts[mark?.part], group = part?.mesh.groups[mark.group];
      gl.disable(gl.DEPTH_TEST);
      if (group) {
        gl.bindBuffer(gl.ARRAY_BUFFER, part.places);
        gl.enableVertexAttribArray(place.place);
        gl.vertexAttribPointer(place.place, 3, gl.FLOAT, false, 0, 0);
        gl.uniform1i(spot.painted, 0);
        gl.uniform1i(spot.lit, 0);
        gl.uniform1i(spot.alphaMode, 0);
        gl.uniform1f(spot.opacity, 1);
        gl.uniform4f(spot.colour, 1, 0.85, 0.2, 1);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.edges);
        gl.drawElements(gl.LINES, group.count * 2, gl.UNSIGNED_INT, group.start * 8);
      } else if (current[mark?.bone]) {
        const at = current[mark.bone].slice(12, 15), reach = own * 0.04;
        drawLines([0, 1, 2].flatMap(k => [-reach, reach].flatMap(by => at.map((value, i) => i === k ? value + by : value))), [1, 0.3, 0.3]);
        drawLines(model.bones.flatMap(({ parent }, i) => parent === mark.bone ? [...at, ...current[i].slice(12, 15)] : []), [1, 0.85, 0.2]);
      }
    }

    // The part under a place in the picture, given in CSS pixels from its top left corner.
    function pick(x, y) {
      if (!lens || !model) return null;
      const px = x / canvas.clientWidth * 2 - 1, py = 1 - y / canvas.clientHeight * 2;
      let best = null;
      for (const [index, part] of parts.entries()) {
        if (!part.drawn && !options.helpers) continue;
        const { moved, mesh } = part, spots = new Float32Array(moved.length);
        for (let i = 0; i < moved.length; i += 3) {
          const [a, b, c] = [moved[i], moved[i + 1], moved[i + 2]], w = lens[3] * a + lens[7] * b + lens[11] * c + lens[15];
          spots[i] = (lens[0] * a + lens[4] * b + lens[8] * c + lens[12]) / w;
          spots[i + 1] = (lens[1] * a + lens[5] * b + lens[9] * c + lens[13]) / w;
          spots[i + 2] = w > 0 ? (lens[2] * a + lens[6] * b + lens[10] * c + lens[14]) / w : NaN;
        }
        for (const [k, { start, count }] of mesh.groups.entries()) {
          if (looks.get(`${index} ${k}`)?.mode === 'hidden') continue;
          for (let i = start; i < start + count; i += 3) {
            const [a, b, c] = [mesh.indices[i] * 3, mesh.indices[i + 1] * 3, mesh.indices[i + 2] * 3];
            const area = (spots[b] - spots[a]) * (spots[c + 1] - spots[a + 1]) - (spots[c] - spots[a]) * (spots[b + 1] - spots[a + 1]);
            if (!area || area < 0 && !options.backs && !mesh.both) continue;
            const v = ((px - spots[a]) * (spots[c + 1] - spots[a + 1]) - (spots[c] - spots[a]) * (py - spots[a + 1])) / area;
            const w = ((spots[b] - spots[a]) * (py - spots[a + 1]) - (px - spots[a]) * (spots[b + 1] - spots[a + 1])) / area;
            if (v < 0 || w < 0 || v + w > 1) continue;
            const depth = spots[a + 2] * (1 - v - w) + spots[b + 2] * v + spots[c + 2] * w;
            if (depth >= -1 && (!best || depth < best.depth)) best = { part: index, group: k, depth, name: mesh.name };
          }
        }
      }
      return best;
    }

    function look(yaw, pitch) {
      Object.assign(camera, { yaw, pitch });
      draw();
    }

    function setLooks(next) {
      looks = next;
      draw();
    }

    function show(next, keep = false) {
      drop();
      model = next;
      if (!model) return draw();
      rest = worlds(model.bones).map(invert);
      pictures = model.textures.map(texture => {
        try {
          return pictureOf(texture);
        } catch {
          return null;
        }
      });
      parts = model.meshes.map(mesh => {
        const edges = new Uint32Array(mesh.indices.length * 2);
        for (let i = 0; i < mesh.indices.length; i += 3) edges.set([mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 1], mesh.indices[i + 2], mesh.indices[i + 2], mesh.indices[i]], i * 2);
        return {
          mesh, positions: Float32Array.from(mesh.positions), sides: Float32Array.from(mesh.normals), moved: new Float32Array(mesh.positions.length), turned: new Float32Array(mesh.normals.length), drawn: ModelBuild.isDrawn(mesh),
          places: buffer(gl.ARRAY_BUFFER, mesh.positions.length * 4, gl.DYNAMIC_DRAW), normals: buffer(gl.ARRAY_BUFFER, mesh.normals.length * 4, gl.DYNAMIC_DRAW), uvs: buffer(gl.ARRAY_BUFFER, Float32Array.from(mesh.uvs)),
          order: buffer(gl.ELEMENT_ARRAY_BUFFER, Uint32Array.from(mesh.indices)), edges: buffer(gl.ELEMENT_ARRAY_BUFFER, edges)
        };
      });
      pose([]);
      if (!keep) {
        path = [];
        focus();
      }
      return undefined;
    }

    function face(k, amount) {
      for (const part of parts) {
        if (!part.mesh.shapes && !part.mesh.faces) continue;
        const { positions, normals } = ModelFaces.look(part.mesh, k, amount);
        part.positions.set(positions);
        part.sides.set(normals);
      }
    }

    function pose(layers) {
      if (!model) return;
      current = layered(model.bones, layers);
      const moves = current.map((matrix, i) => multiply(matrix, rest[i]));
      for (const part of parts) {
        const { positions, sides, moved, turned, mesh: { joints, weights } } = part;
        if (!layers.length || !moves.length) {
          moved.set(positions);
          turned.set(sides);
        } else {
          for (let i = 0; i < positions.length; i += 3) {
            const from = i / 3 * 4, [x, y, z] = [positions[i], positions[i + 1], positions[i + 2]], [a, b, c] = [sides[i], sides[i + 1], sides[i + 2]];
            let px = 0, py = 0, pz = 0, nx = 0, ny = 0, nz = 0;
            for (let k = from; k < from + 4; k++) {
              const weight = weights[k];
              if (!weight) continue;
              const m = moves[joints[k]];
              px += weight * (m[0] * x + m[4] * y + m[8] * z + m[12]);
              py += weight * (m[1] * x + m[5] * y + m[9] * z + m[13]);
              pz += weight * (m[2] * x + m[6] * y + m[10] * z + m[14]);
              nx += weight * (m[0] * a + m[4] * b + m[8] * c);
              ny += weight * (m[1] * a + m[5] * b + m[9] * c);
              nz += weight * (m[2] * a + m[6] * b + m[10] * c);
            }
            moved[i] = px;
            moved[i + 1] = py;
            moved[i + 2] = pz;
            turned[i] = nx;
            turned[i + 1] = ny;
            turned[i + 2] = nz;
          }
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, part.places);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, moved);
        gl.bindBuffer(gl.ARRAY_BUFFER, part.normals);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, turned);
      }
      draw();
    }

    function follow(animation) {
      const middle = matrices => [12, 13, 14].map(k => matrices.reduce((sum, matrix) => sum + matrix[k], 0) / (matrices.length || 1)), start = middle(worlds(model?.bones ?? [])), leaves = () => path.some(shift => Math.hypot(...shift) > own * 0.25), had = leaves();
      path = animation && model?.bones.length ? Array.from({ length: 13 }, (_, i) => middle(worlds(model.bones, animation, animation.duration * i / 12)).map((value, k) => value - start[k])) : [];
      if (had || leaves()) focus();
    }

    function focus() {
      const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity], add = (value, k) => {
        low[k] = Math.min(low[k], value);
        high[k] = Math.max(high[k], value);
      }, shown = parts.some(part => part.drawn) ? parts.filter(part => part.drawn) : parts;
      shown.forEach(part => part.positions.forEach((value, i) => add(value, i % 3)));
      if (!shown.length) current.forEach(matrix => matrix.slice(12, 15).forEach(add));
      if (!Number.isFinite(low[0])) return;
      const [from, to] = [[...low], [...high]];
      own = Math.max(1, Math.hypot(...to.map((value, k) => value - from[k])));
      path.filter(shift => Math.hypot(...shift) > own * 0.25).forEach(shift => shift.forEach((value, k) => {
        add(from[k] + value, k);
        add(to[k] + value, k);
      }));
      size = Math.max(1, Math.hypot(...high.map((value, k) => value - low[k])));
      Object.assign(camera, { yaw: 0.5, pitch: 0.15, distance: size * 1.45, target: low.map((value, k) => (value + high[k]) / 2) });
      draw();
    }

    function draw() {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(() => {
        waiting = false;
        paint();
      });
    }

    function eye() {
      const { yaw, pitch, distance, target } = camera, back = [Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)], right = unit(cross([0, 0, 1], back));
      return { back, right, up: cross(back, right), from: target.map((value, k) => value + back[k] * distance) };
    }

    function drawLines(values, colour, mode = gl.LINES) {
      if (!values.length) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, lines);
      gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(values), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(place.place);
      gl.vertexAttribPointer(place.place, 3, gl.FLOAT, false, 0, 0);
      gl.disableVertexAttribArray(place.normal);
      gl.disableVertexAttribArray(place.uv);
      gl.uniform1i(spot.painted, 0);
      gl.uniform1i(spot.lit, 0);
      gl.uniform1i(spot.alphaMode, 0);
      gl.uniform1f(spot.opacity, 1);
      gl.uniform4f(spot.colour, ...colour, 1);
      gl.drawArrays(mode, 0, values.length / 3);
    }

    function snap() {
      const before = { ...options }, marked = mark;
      mark = null;
      Object.assign(options, { floor: false, bones: false });
      paint(0);
      Object.assign(options, before);
      mark = marked;
      return new Promise(resolve => canvas.toBlob(resolve, 'image/png')).finally(draw);
    }

    function paint(ground = 1) {
      const wide = Math.max(1, Math.round(canvas.clientWidth * devicePixelRatio)), high = Math.max(1, Math.round(canvas.clientHeight * devicePixelRatio));
      if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
      gl.viewport(0, 0, wide, high);
      const shade = { black: 0, grey: 0.45, white: 1 }[options.ground] * ground;
      gl.clearColor(shade, shade, shade, ground);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!model) return;
      const { back, right, up, from } = eye(), near = Math.max(0.01, camera.distance / 200), far = camera.distance + size * 20, zoom = 1 / Math.tan(0.35), look = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, from), -dot(up, from), -dot(back, from), 1];
      const glass = [zoom * high / wide, 0, 0, 0, 0, zoom, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0];
      lens = multiply4(glass, look);
      gl.uniformMatrix4fv(spot.view, false, lens);
      gl.uniform3f(spot.light, ...unit(back.map((value, k) => value + up[k] * 0.4 + right[k] * 0.3)));
      gl.enable(gl.DEPTH_TEST);
      if (options.floor) {
        const step = 10 ** Math.max(0, Math.round(Math.log10(size / 8))), reach = step * 10, grid = [];
        for (let i = -10; i <= 10; i++) grid.push(i * step, -reach, 0, i * step, reach, 0, -reach, i * step, 0, reach, i * step, 0);
        drawLines(grid, options.ground === 'black' ? [0.25, 0.25, 0.25] : [0.65, 0.65, 0.65]);
      }
      const any = parts.some(part => part.drawn);
      gl.disable(gl.BLEND);
      gl.depthMask(true);
      const transparent = [], prepare = part => {
        for (const [name, data, width] of [['place', part.places, 3], ['normal', part.normals, 3], ['uv', part.uvs, 2]]) {
          if (place[name] < 0) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, data);
          gl.enableVertexAttribArray(place[name]);
          gl.vertexAttribPointer(place[name], width, gl.FLOAT, false, 0, 0);
        }
      };
      function drawSurface({ part, start, count, picture, colour, mode, cutoff, opacity }) {
        prepare(part);
        if (options.backs || part.mesh.both) gl.disable(gl.CULL_FACE);
        else gl.enable(gl.CULL_FACE);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.order);
        gl.uniform1i(spot.lit, 1);
        gl.uniform1i(spot.painted, picture ? 1 : 0);
        gl.uniform4f(spot.colour, ...colour);
        gl.uniform1i(spot.alphaMode, mode);
        gl.uniform1f(spot.cutoff, cutoff);
        gl.uniform1f(spot.opacity, opacity);
        if (picture) gl.bindTexture(gl.TEXTURE_2D, picture);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, start * 4);
      }
      for (const [index, part] of parts.entries()) {
        if (!part.drawn && !options.helpers && (any || part.mesh.helper)) continue;
        if (options.wires) {
          prepare(part);
          gl.uniform1i(spot.painted, 0);
          gl.uniform1i(spot.lit, 0);
          gl.uniform1i(spot.alphaMode, 0);
          gl.uniform4f(spot.colour, 0.6, 0.8, 1, 1);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, part.edges);
          gl.drawElements(gl.LINES, part.mesh.indices.length * 2, gl.UNSIGNED_INT, 0);
          continue;
        }
        for (const [k, { material, start, count }] of part.mesh.groups.entries()) {
          const look = looks.get(`${index} ${k}`) ?? {};
          if (look.mode === 'hidden' || !count) continue;
          const own = model.materials[material], swapped = swap && index < swap.first && (swap.only === null || own && [swap.only].flat().includes(own.texture));
          const picture = !options.textures ? null : swapped ? swap.picture : own ? pictures[own.texture] : null;
          const kind = picture ? swapped ? swap.kind : alphaKinds.get(model.textures[own?.texture]) ?? 0 : 0;
          const colour = own?.colour ?? [0.7, 0.7, 0.7, 1];
          const automatic = alphaModeFor(model, part.mesh, own, kind);
          const chosen = look.mode || automatic.toLowerCase(), mode = chosen === 'blend' ? 2 : chosen === 'mask' ? 1 : 0;
          const surface = { part, start, count, picture, colour: [colour[0], colour[1], colour[2], colour[3] ?? 1],
            mode, cutoff: look.cutoff ?? own?.alphaCutoff ?? 0.5, opacity: look.opacity ?? 1 };
          if (mode === 2) {
            let depth = 0, samples = 0;
            const stride = Math.max(1, Math.floor(count / 32));
            for (let i = 0; i < count; i += stride) {
              const vertex = part.mesh.indices[start + i] * 3;
              depth += back[0] * part.moved[vertex] + back[1] * part.moved[vertex + 1] + back[2] * part.moved[vertex + 2];
              samples++;
            }
            transparent.push({ ...surface, depth: depth / samples });
          } else drawSurface(surface);
        }
      }
      if (transparent.length) {
        transparent.sort((a, b) => a.depth - b.depth);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        for (const surface of transparent) drawSurface(surface);
        gl.depthMask(true);
      }
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      if (options.bones || !parts.length) {
        const places = current.map(matrix => matrix.slice(12, 15));
        gl.disable(gl.DEPTH_TEST);
        drawLines(model.bones.flatMap(({ parent }, i) => parent >= 0 ? [...places[parent], ...places[i]] : []), [1, 0.78, 0.39]);
        drawLines(places.flat(), [1, 1, 1], gl.POINTS);
      }
      if (mark) drawMark();
    }

    function multiply4(a, b) {
      return MATRIX.map((_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[k * 4 + i % 4] * b[(i >> 2) * 4 + k], 0));
    }

    function slide(x, y) {
      const { right, up } = eye(), scale = camera.distance * 0.73 / Math.max(1, canvas.clientHeight);
      camera.target = camera.target.map((value, k) => value - right[k] * x * scale + up[k] * y * scale);
      draw();
    }

    function zoomBy(amount) {
      camera.distance = Math.min(size * 12, Math.max(size / 50, camera.distance * amount));
      draw();
    }

    function spin(x, y) {
      camera.yaw -= x * 0.008;
      camera.pitch = Math.max(-1.5, Math.min(1.5, camera.pitch + y * 0.008));
      draw();
    }

    canvas.addEventListener('pointerdown', event => {
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      canvas.focus({ preventScroll: true });
    });
    canvas.addEventListener('pointermove', event => {
      if (!event.buttons) return;
      if (event.buttons & 6 || event.shiftKey) slide(event.movementX, event.movementY);
      else spin(event.movementX, event.movementY);
    });
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      zoomBy(Math.exp(event.deltaY * 0.0012));
    }, { passive: false });
    canvas.addEventListener('keydown', event => {
      const move = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[event.key];
      if (move) spin(...move);
      else if (event.key === '+' || event.key === '-') zoomBy(event.key === '+' ? 0.9 : 1.1);
      else return;
      event.preventDefault();
    });
    new ResizeObserver(draw).observe(canvas);
    return { show, follow, wink, setLooks, setMark, pick, look, face, pose, focus, draw, paint, snap, set: (name, value) => { options[name] = value; draw(); }, camera, places: () => current.map(matrix => point(matrix, [0, 0, 0])) };
  }

  return { version: 56, create, alphaModeFor };
})();
