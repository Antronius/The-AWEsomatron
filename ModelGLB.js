const ModelGLB = (() => {
  const { multiply, invert, point, direction, unit, rotationOf, matrixOf, MATRIX } = ModelMath;
  const READERS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }, AXES = { right: [1, 0, 0], up: [0, 0, 1], back: [0, -1, 0] };

  const isGLB = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, true) === 0x46546c67;
  const times = ([x, y, z, w], [a, b, c, d]) => [w * a + x * d + y * c - z * b, w * b - x * c + y * d + z * a, w * c + x * b - y * a + z * d, w * d - x * a - y * b - z * c];

  async function write(model, animations, { helpers = false } = {}) {
    const pieces = [], json = { asset: { version: '2.0', generator: 'The AWEsomatron' }, scene: 0, scenes: [{ name: model.name, nodes: [] }], nodes: [], bufferViews: [], accessors: [] };
    let size = 0;
    const addBytes = (bytes, target) => {
      const room = (4 - bytes.length % 4) % 4;
      json.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, ...(target ? { target } : {}) });
      pieces.push(bytes, new Uint8Array(room));
      size += bytes.length + room;
      return json.bufferViews.length - 1;
    };
    const addList = (values, Kind, type, target, limits) => {
      const list = Kind.from(values), width = SIZES[type], accessor = { bufferView: addBytes(new Uint8Array(list.buffer), target), componentType: +Object.keys(READERS).find(key => READERS[key] === Kind), count: list.length / width, type };
      if (limits) for (const [key, pick] of [['min', Math.min], ['max', Math.max]]) accessor[key] = Array.from({ length: width }, (_, k) => list.reduce((best, value, i) => i % width === k ? pick(best, value) : best, key === 'min' ? Infinity : -Infinity));
      return json.accessors.push(accessor) - 1;
    };
    const { right, up, back } = model.axes, k = 1 / model.units, turnBy = [right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, 0, 0, 0, 1], spin = rotationOf([...turnBy.slice(0, 3), ...turnBy.slice(4, 7), ...turnBy.slice(8, 11)]), whole = turnBy.map((value, i) => i < 15 ? value * k : 1);
    const placed = (bone, pose) => {
      const root = bone.parent < 0, scale = [pose.scale[0], pose.scale[4], pose.scale[8]];
      return { translation: (root ? point(turnBy, pose.position) : pose.position).map(value => value * k), rotation: unit(root ? times(spin, pose.rotation) : pose.rotation), scale };
    };
    const { bones } = model, { rest, frames: framesOf } = ModelScene.posesFor(bones, animations), local = bones.map((bone, i) => placed(bone, rest[i])), worlds = [];
    bones.forEach((bone, i) => {
      const { translation, rotation, scale } = local[i], own = matrixOf({ position: translation, rotation, scale: [scale[0], 0, 0, 0, scale[1], 0, 0, 0, scale[2]] }), children = bones.flatMap((item, at) => item.parent === i ? [at] : []);
      worlds.push(bone.parent < 0 ? own : multiply(worlds[bone.parent], own));
      json.nodes.push({ name: bone.name, ...local[i], ...(children.length ? { children } : {}) });
      if (bone.parent < 0) json.scenes[0].nodes.push(i);
    });
    const drawn = model.meshes.filter(ModelBuild.isDrawn), meshes = helpers || !drawn.length ? model.meshes : drawn;
    if (meshes.length) {
      json.meshes = [];
      if (bones.length) json.skins = [{ joints: bones.map((_, i) => i), inverseBindMatrices: addList(worlds.flatMap(invert), Float32Array, 'MAT4') }];
      if (model.materials.length) {
        const pictures = new Map();
        json.materials = [];
        for (const material of model.materials) {
          const texture = model.textures[material.texture], look = { name: material.name, pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 1, baseColorFactor: material.colour } };
          if (material.alphaMode) look.alphaMode = material.alphaMode;
          if (material.alphaMode === 'MASK' && Number.isFinite(material.alphaCutoff)) look.alphaCutoff = material.alphaCutoff;
          if (texture?.read) {
            if (!pictures.has(texture)) {
              const data = texture.read();
              json.images ??= [];
              json.textures ??= [];
              json.images.push({ name: ModelImage.stem(texture.name), mimeType: 'image/png', bufferView: addBytes(await ModelImage.toPNG({ ...texture, data })) });
              let alpha = 'OPAQUE';
              for (let i = 3; i < data.length; i += 4) {
                if (data[i] > 0 && data[i] < 255) { alpha = 'BLEND'; break; }
                if (data[i] === 0) alpha = 'MASK';
              }
              pictures.set(texture, { index: json.textures.push({ source: json.images.length - 1 }) - 1, alpha });
            }
            const { index, alpha } = pictures.get(texture);
            look.pbrMetallicRoughness.baseColorTexture = { index };
            if (alpha !== 'OPAQUE' && !material.alphaMode) look.alphaMode = alpha;
          }
          json.materials.push(look);
        }
      }
      for (const mesh of meshes) {
        const positions = [], normals = [], count = mesh.positions.length / 3;
        for (let i = 0; i < count; i++) {
          positions.push(...point(whole, mesh.positions.slice(i * 3, i * 3 + 3)));
          normals.push(...unit(direction(turnBy, mesh.normals.slice(i * 3, i * 3 + 3))));
        }
        const attributes = { POSITION: addList(positions, Float32Array, 'VEC3', 34962, true), NORMAL: addList(normals, Float32Array, 'VEC3', 34962), TEXCOORD_0: addList(mesh.uvs, Float32Array, 'VEC2', 34962) };
        if (bones.length) Object.assign(attributes, { JOINTS_0: addList(mesh.joints, Uint16Array, 'VEC4', 34962), WEIGHTS_0: addList(mesh.weights, Float32Array, 'VEC4', 34962) });
        const faces = ModelFaces.list(mesh), targets = faces.map(face => ({
          POSITION: addList(positions.map((value, i) => i % 3 ? null : point(whole, face.positions.slice(i, i + 3)).map((moved, j) => moved - positions[i + j])).filter(Boolean).flat(), Float32Array, 'VEC3', 34962, true),
          NORMAL: addList(normals.map((value, i) => i % 3 ? null : unit(direction(turnBy, face.normals.slice(i, i + 3))).map((moved, j) => moved - normals[i + j])).filter(Boolean).flat(), Float32Array, 'VEC3', 34962)
        }));
        const primitives = mesh.groups.filter(group => group.count).map(group => ({ attributes, ...(targets.length ? { targets } : {}), indices: addList(mesh.indices.slice(group.start, group.start + group.count), Uint32Array, 'SCALAR', 34963), ...(group.material === null ? {} : { material: group.material }) }));
        if (!primitives.length) continue;
        json.meshes.push({ name: mesh.name, primitives, ...(faces.length ? { weights: faces.map(() => 0), extras: { targetNames: faces.map(face => face.name) } } : {}) });
        json.scenes[0].nodes.push(json.nodes.push({ name: mesh.name, mesh: json.meshes.length - 1, ...(bones.length ? { skin: 0 } : {}) }) - 1);
      }
    }
    for (const animation of animations) {
      const { times: steps, poses } = framesOf(animation), all = addList(steps, Float32Array, 'SCALAR', 0, true), one = addList([0], Float32Array, 'SCALAR', 0, true), item = { name: animation.name, channels: [], samplers: [] };
      poses.forEach((list, i) => {
        if (!list) return;
        const frames = list.map(pose => placed(bones[i], pose));
        for (const [path, type] of [['translation', 'VEC3'], ['rotation', 'VEC4'], ['scale', 'VEC3']]) {
          item.samplers.push({ input: list.length > 1 ? all : one, interpolation: 'LINEAR', output: addList(frames.flatMap(frame => frame[path]), Float32Array, type) });
          item.channels.push({ sampler: item.samplers.length - 1, target: { node: i, path } });
        }
      });
      if (item.channels.length) (json.animations ??= []).push(item);
    }
    json.buffers = [{ byteLength: size }];
    const text = new TextEncoder().encode(JSON.stringify(json)), filled = ModelGranny1.join([text, new Uint8Array((4 - text.length % 4) % 4).fill(32)]), numbers = values => new Uint8Array(Uint32Array.from(values).buffer);
    return ModelGranny1.join([numbers([0x46546c67, 2, 28 + filled.length + size, filled.length, 0x4e4f534a]), filled, numbers([size, 0x4e4942]), ...pieces]);
  }

  function mixed(a, b, part) {
    const near = a.reduce((sum, value, i) => sum + value * b[i], 0), sign = near < 0 ? -1 : 1, angle = Math.acos(Math.min(1, Math.abs(near))), size = Math.sin(angle);
    return unit(size < 1e-5 ? a.map((value, i) => value + (b[i] * sign - value) * part) : a.map((value, i) => (value * Math.sin((1 - part) * angle) + b[i] * sign * Math.sin(part * angle)) / size));
  }

  function valueAt({ input, output, interpolation, width }, time) {
    const pick = i => Array.from(output.slice(i * width, i * width + width)), cubic = interpolation === 'CUBICSPLINE', key = i => pick(cubic ? i * 3 + 1 : i), last = input.length - 1;
    if (time <= input[0]) return key(0);
    if (time >= input[last]) return key(last);
    let at = 0;
    while (input[at + 1] <= time) at++;
    const span = input[at + 1] - input[at], t = (time - input[at]) / span;
    if (interpolation === 'STEP') return key(at);
    if (!cubic) return width === 4 ? mixed(key(at), key(at + 1), t) : key(at).map((value, i) => value + (key(at + 1)[i] - value) * t);
    const from = pick(at * 3 + 2), to = pick(at * 3 + 3), end = key(at + 1), out = key(at).map((value, i) => (2 * t ** 3 - 3 * t * t + 1) * value + (t ** 3 - 2 * t * t + t) * span * from[i] + (3 * t * t - 2 * t ** 3) * end[i] + (t ** 3 - t * t) * span * to[i]);
    return width === 4 ? unit(out) : out;
  }

  async function read(bytes) {
    if (!isGLB(bytes)) throw new Error('This is not a GLB file.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), notes = [];
    let json = null, data = null;
    for (let at = 12; at + 8 <= bytes.length;) {
      const size = view.getUint32(at, true), type = view.getUint32(at + 4, true), part = bytes.slice(at + 8, at + 8 + size);
      if (type === 0x4e4f534a) json ??= JSON.parse(new TextDecoder().decode(part));
      if (type === 0x4e4942) data ??= part;
      at += 8 + size;
    }
    if (!json || view.getUint32(4, true) !== 2) throw new Error('This GLB file is damaged or too old.');
    const packed = (json.extensionsRequired ?? []).find(name => /draco|meshopt/i.test(name));
    if (packed) throw new Error('The shapes in this GLB file are compressed, which cannot be read. Export it again with compression turned off (in Blender: Data, Compression).');
    const inline = uri => Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), letter => letter.charCodeAt(0));
    const buffers = (json.buffers ?? []).map(({ uri }) => uri?.startsWith('data:') ? inline(uri) : data);
    const viewBytes = index => {
      const { buffer, byteOffset = 0, byteLength } = json.bufferViews[index];
      return buffers[buffer].subarray(byteOffset, byteOffset + byteLength);
    };
    const pull = (index, offset, count, width, Kind, stride) => {
      const source = viewBytes(index), each = Kind.BYTES_PER_ELEMENT, step = stride || each * width;
      if (count && offset + (count - 1) * step + each * width > source.length) throw new Error('This GLB file is damaged.');
      const out = new Kind(count * width), target = new Uint8Array(out.buffer);
      for (let i = 0; i < count; i++) target.set(source.subarray(offset + i * step, offset + i * step + each * width), i * each * width);
      return out;
    };
    const listOf = index => {
      const { bufferView, byteOffset = 0, componentType, count, type, normalized, sparse } = json.accessors[index], Kind = READERS[componentType], width = SIZES[type];
      if (!Kind || !width || count > 1e7) throw new Error('This GLB file is damaged.');
      const list = bufferView === undefined ? new Kind(count * width) : pull(bufferView, byteOffset, count, width, Kind, json.bufferViews[bufferView].byteStride);
      if (sparse) {
        const places = pull(sparse.indices.bufferView, sparse.indices.byteOffset ?? 0, sparse.count, 1, READERS[sparse.indices.componentType]), values = pull(sparse.values.bufferView, sparse.values.byteOffset ?? 0, sparse.count, width, Kind);
        places.forEach((place, i) => list.set(values.subarray(i * width, i * width + width), place * width));
      }
      const top = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[componentType];
      return normalized && top ? Array.from(list, value => Math.max(-1, value / top)) : list;
    };
    const scene = { axes: AXES, scale: ModelFiles.UNITS, nodes: [], shapes: [], materials: [], textures: [], animations: [], notes }, own = json.nodes ?? [], poses = own.map(node => node.matrix ? null : { position: node.translation ?? [0, 0, 0], rotation: node.rotation ?? [0, 0, 0, 1], scale: node.scale ?? [1, 1, 1] });
    const build = ({ position, rotation, scale }) => matrixOf({ position, rotation: unit(rotation), scale: [scale[0], 0, 0, 0, scale[1], 0, 0, 0, scale[2]] });
    scene.nodes = own.map((node, i) => ({ name: node.name ?? '', parent: -1, matrix: node.matrix ?? build(poses[i]), bone: false }));
    own.forEach((node, i) => node.children?.forEach(child => { scene.nodes[child].parent = i; }));
    const pictures = new Map();
    const textureAt = async index => {
      const own = json.textures?.[index], source = own?.source ?? own?.extensions?.EXT_texture_webp?.source;
      if (source === undefined) {
        if (own?.extensions?.KHR_texture_basisu) notes.push('A texture is stored as KTX2, which cannot be read. Export it again with PNG or JPEG pictures.');
        return null;
      }
      if (!pictures.has(source)) {
        const image = json.images[source], content = image.bufferView === undefined ? image.uri?.startsWith('data:') ? inline(image.uri) : null : viewBytes(image.bufferView).slice(), name = image.name || image.uri?.slice(0, 60).split('/').pop() || `texture_${source + 1}`;
        if (content) {
          pictures.set(source, null);
          try {
            const { width, height, data: pixels } = await ModelImage.decode(content);
            pictures.set(source, scene.textures.push({ name, width, height, read: () => pixels }) - 1);
          } catch {
            notes.push(`The texture "${name}" cannot be read.`);
          }
        } else {
          notes.push(`The texture "${name}" is not inside the GLB file.`);
          pictures.set(source, null);
        }
      }
      return pictures.get(source);
    };
    const sets = [], slides = [];
    for (const [i, material] of (json.materials ?? []).entries()) {
      const { baseColorTexture: base, baseColorFactor: colour = [1, 1, 1, 1] } = material.pbrMetallicRoughness ?? {}, old = material.extensions?.KHR_materials_pbrSpecularGlossiness, picked = base ?? old?.diffuseTexture ?? material.emissiveTexture;
      const slide = picked?.extensions?.KHR_texture_transform;
      sets.push(slide?.texCoord ?? picked?.texCoord ?? 0);
      slides.push(slide ?? null);
      scene.materials.push({ name: material.name || `Material ${i + 1}`, texture: picked ? await textureAt(picked.index) : null, colour,
        alphaMode: material.alphaMode ?? 'OPAQUE', alphaCutoff: material.alphaCutoff ?? 0.5 });
    }
    const skins = (json.skins ?? []).map(skin => {
      const binds = skin.inverseBindMatrices === undefined ? null : Array.from(listOf(skin.inverseBindMatrices));
      return { joints: skin.joints, binds: skin.joints.map((_, i) => binds ? binds.slice(i * 16, i * 16 + 16) : [...MATRIX]) };
    });
    let plain = null;
    own.forEach((node, at) => {
      if (node.mesh === undefined) return;
      const mesh = json.meshes[node.mesh], skin = skins[node.skin] ?? null, shape = { name: node.name || mesh.name || 'Mesh', node: at, skin, positions: [], normals: [], uvs: [], indices: [], groups: [], influences: [] };
      const titles = mesh.extras?.targetNames ?? [], total = Math.max(0, ...mesh.primitives.map(part => part.targets?.length ?? 0));
      if (total) shape.targets = Array.from({ length: total }, (_, i) => ({ name: titles[i] ?? `Shape ${i + 1}`, moves: [] }));
      const smooth = mesh.primitives.every(part => part.attributes.NORMAL !== undefined);
      for (const { attributes, indices, material, mode = 4, targets = [] } of mesh.primitives) {
        if (mode < 4 || attributes.POSITION === undefined) continue;
        const first = shape.positions.length / 3, places = listOf(attributes.POSITION), count = places.length / 3, uvs = attributes[`TEXCOORD_${sets[material] ?? 0}`] ?? attributes.TEXCOORD_0, start = shape.indices.length;
        for (const value of places) shape.positions.push(value);
        if (smooth) for (const value of listOf(attributes.NORMAL)) shape.normals.push(value);
        shape.targets?.forEach((target, i) => { for (const value of targets[i]?.POSITION === undefined ? new Array(count * 3).fill(0) : listOf(targets[i].POSITION)) target.moves.push(value); });
        if (uvs === undefined) for (let i = 0; i < count * 2; i++) shape.uvs.push(0);
        else {
          const spots = listOf(uvs), { offset: [left, down] = [0, 0], scale: [wide, high] = [1, 1], rotation: angle = 0 } = slides[material] ?? {}, cos = Math.cos(angle), sin = Math.sin(angle);
          for (let i = 0; i < count * 2; i += 2) {
            const u = spots[i] * wide, v = spots[i + 1] * high;
            shape.uvs.push(...(slides[material] ? [cos * u + sin * v + left, cos * v - sin * u + down] : [spots[i], spots[i + 1]]));
          }
        }
        if (skin) {
          const parts = ['0', '1'].filter(set => attributes[`JOINTS_${set}`] !== undefined).map(set => [listOf(attributes[`JOINTS_${set}`]), listOf(attributes[`WEIGHTS_${set}`])]);
          for (let i = 0; i < count; i++) shape.influences.push(parts.flatMap(([joints, weights]) => [0, 1, 2, 3].map(k => [joints[i * 4 + k], weights[i * 4 + k]])));
        }
        const order = indices === undefined ? Array.from({ length: count }, (_, i) => i) : Array.from(listOf(indices));
        const corners = mode === 4 ? order : order.slice(2).flatMap((_, i) => mode === 6 ? [order[0], order[i + 1], order[i + 2]] : i % 2 ? [order[i + 1], order[i], order[i + 2]] : [order[i], order[i + 1], order[i + 2]]);
        for (const corner of corners) shape.indices.push(corner + first);
        plain ??= material === undefined ? scene.materials.push({ name: 'Material', texture: null, colour: [0.8, 0.8, 0.8, 1] }) - 1 : null;
        shape.groups.push({ material: material ?? plain, start, count: corners.length });
      }
      if (shape.indices.length) scene.shapes.push(shape);
    });
    for (const [i, animation] of (json.animations ?? []).entries()) {
      const moves = new Map();
      let finish = 0, begin = Infinity;
      for (const { sampler, target: { node, path } } of animation.channels) {
        const width = { translation: 3, rotation: 4, scale: 3 }[path];
        if (!width || node === undefined || !poses[node]) continue;
        const { input, output, interpolation = 'LINEAR' } = animation.samplers[sampler], keys = listOf(input);
        finish = Math.max(finish, keys[keys.length - 1]);
        begin = Math.min(begin, keys[0]);
        if (!moves.has(node)) moves.set(node, {});
        moves.get(node)[{ translation: 'position' }[path] ?? path] = { input: keys, output: listOf(output), interpolation, width };
      }
      const channels = new Map([...moves].map(([node, parts]) => [node, time => build({ ...poses[node], ...Object.fromEntries(Object.entries(parts).map(([part, curve]) => [part, valueAt(curve, time + begin)])) })]));
      if (moves.size) scene.animations.push({ name: ModelScene.titleOf(animation.name || `Animation ${i + 1}`), duration: finish - begin, channels });
    }
    return scene;
  }

  return { version: 50, isGLB, write, read, mixed, AXES };
})();
