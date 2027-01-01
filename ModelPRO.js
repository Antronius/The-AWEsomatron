// Models of Operation Krabby Patty (PRO, made for the engine Power Render). A file has parts that hang on each other, and each part
// has its own keys for one long row of frames. Which frames are which animation is in SpongeBob.exe.
// The addresses are the functions in that program.
const ModelPRO = (() => {
  const { NONE, dot, turn, unit } = ModelMath, WHOLE = 'All frames', RATE = 30;
  const TURN = 122, MOVE = 102, FACE = 61, POINT = 18, STRAIGHT = 0x80, latin = new TextDecoder('windows-1252');

  const isPRO = bytes => bytes.length > 16 && bytes[0] === 3 && bytes[1] === 3 && new DataView(bytes.buffer, bytes.byteOffset).getUint32(2, true) === bytes.length;

  // A chunk is a number of two bytes and its whole length, and then its data.
  function read(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), file = { textures: [], materials: [], parts: [] };
    const damaged = () => new Error('This PRO file is damaged.');
    const text = (from, to) => {
      const end = bytes.indexOf(0, from);
      return latin.decode(bytes.subarray(from, end < 0 || end > to ? to : end));
    };
    const rows = (at, to, size) => {
      const count = view.getUint32(at, true);
      if (count * size > to - at - 4) throw damaged();
      return Array.from({ length: count }, (_, i) => at + 4 + i * size);
    };
    const floats = (at, count) => Array.from({ length: count }, (_, i) => view.getFloat32(at + i * 4, true));
    const keys = (at, to, size, width) => rows(at, to, size).map(from => ({ frame: view.getInt32(from, true), flags: view.getUint16(from + 4, true), tension: view.getFloat32(from + 6, true), continuity: view.getFloat32(from + 10, true), bias: view.getFloat32(from + 14, true), value: floats(from + 26, width) }));
    const walk = (from, to) => {
      for (let at = from; at + 6 <= to;) {
        const id = view.getUint16(at, true), end = at + view.getUint32(at + 2, true), data = at + 6, part = file.parts.at(-1), material = file.materials.at(-1);
        if (end < data || end > to) throw damaged();
        if (id === 0x303 || id === 0x2100) walk(data, end);
        else if (id === 0x1000) walk(data + 4, end);
        else if (id === 0x2010) file.textures = latin.decode(bytes.subarray(data + 2, end)).split('\0').slice(0, view.getUint16(data, true));
        else if (id === 0x2101) file.materials.push({ name: text(data, end), texture: 0 });
        else if (id === 0x2103) material.texture = view.getUint32(data, true);
        else if (id === 0x1010) file.parts.push({ name: text(data, end), flags: 0, points: [], faces: [], pivot: [0, 0, 0], turns: [], places: [], sizes: [], parent: -1 });
        else if (id === 0x1020) part.flags = view.getUint32(data, true);
        else if (id === 0x1030) part.points = rows(data, end, POINT).map(row => ({ place: floats(row, 3), normal: [12, 14, 16].map(i => view.getInt16(row + i, true) / 1024) }));
        else if (id === 0x1040) part.faces = rows(data, end, FACE).map(row => ({ material: view.getUint16(row, true), corners: [4, 8, 12].map(i => view.getUint32(row + i, true)), across: floats(row + 16, 3), down: floats(row + 28, 3) }));
        else if (id === 0x1f00) part.pivot = floats(data, 3);
        else if (id === 0x1f20) part.turns = keys(data, end, TURN, 4);
        else if (id === 0x1f30) part.places = keys(data, end, MOVE, 3);
        else if (id === 0x1f40) part.sizes = keys(data, end, MOVE, 3);
        else if (id === 0x1f50) part.parent = view.getInt32(data + 8, true);
        at = end;
      }
    };
    walk(0, bytes.length);
    if (file.parts.some(({ points, faces, parent }) => parent >= file.parts.length || faces.some(({ corners }) => corners.some(corner => corner >= points.length)))) throw damaged();
    return file;
  }

  const multiplied = ([ax, ay, az, aw], [bx, by, bz, bw]) => [aw * bx + ax * bw + ay * bz - az * by, aw * by + ay * bw + az * bx - ax * bz, aw * bz + az * bw + ax * by - ay * bx, aw * bw - ax * bx - ay * by - az * bz];
  const opposite = ([x, y, z, w]) => [-x, -y, -z, w];

  // The game does not hold the last key but goes on past it, when another list of the same part is longer (47AF50 and 47B3F0).
  function around(keys, frame) {
    let i = 0;
    while (i < keys.length - 1 && keys[i].frame <= frame) i++;
    const from = Math.max(0, i - 1);
    return { from, to: Math.min(from + 1, keys.length - 1) };
  }

  function mixed(a, b, part) {
    let near = dot(a, b);
    const flip = near < 0 ? -1 : 1;
    near = Math.abs(near);
    const angle = Math.acos(Math.min(1, near)), [k, m] = 1 - near < 1e-6 ? [1 - part, part] : [Math.sin((1 - part) * angle) / Math.sin(angle), Math.sin(part * angle) / Math.sin(angle)];
    return a.map((value, i) => value * k + b[i] * m * flip);
  }

  // A curve with tension, continuity and bias, as in 3D Studio (47B030).
  function curved(keys, frame, none) {
    if (!keys.length) return none;
    const { from, to } = around(keys, frame), a = keys[from], b = keys[to];
    if (from === to) return a.value;
    const long = b.frame - a.frame, t = long ? (frame - a.frame) / long : 0;
    if (b.flags & STRAIGHT) return a.value.map((value, i) => value + (b.value[i] - value) * t);
    const before = keys[from - 1], after = keys[to + 1], t2 = t * t, t3 = t2 * t;
    const out1 = (1 - a.tension) * (1 + a.bias) * (1 + a.continuity), out2 = (1 - a.tension) * (1 - a.bias) * (1 - a.continuity), in1 = (1 - b.tension) * (1 + b.bias) * (1 - b.continuity), in2 = (1 - b.tension) * (1 - b.bias) * (1 + b.continuity);
    return a.value.map((value, i) => {
      const step = b.value[i] - value;
      const leave = before ? ((value - before.value[i]) * out1 + step * out2) * long / (b.frame - before.frame) : step * (out1 + out2) / 2, arrive = after ? ((after.value[i] - b.value[i]) * in2 + step * in1) * long / (after.frame - a.frame) : step * (in1 + in2) / 2;
      return value * (2 * t3 - 3 * t2 + 1) + b.value[i] * (3 * t2 - 2 * t3) + leave * (t3 - 2 * t2 + t) + arrive * (t3 - t2);
    });
  }

  const lastOf = part => Math.max(0, ...[part.turns, part.places, part.sizes].map(keys => keys.at(-1)?.frame ?? 0));

  // Where a part is in a frame. Every turn is given from the one before it (47ACB0), and the game turns the other way than usual.
  function posesOf(file) {
    const totals = file.parts.map(({ turns }) => {
      let sum = [0, 0, 0, 1];
      return turns.map(key => ({ frame: key.frame, value: sum = multiplied(sum, key.value) }));
    });
    return (index, whole) => {
      const part = file.parts[index], last = lastOf(part), frame = whole <= last || !last ? Math.min(whole, last) : part.flags & 2 ? whole % last : last, keys = totals[index];
      let rotation = [0, 0, 0, 1];
      if (keys.length) {
        const { from, to } = around(keys, frame), long = keys[to].frame - keys[from].frame;
        rotation = unit(opposite(long ? mixed(keys[from].value, keys[to].value, (frame - keys[from].frame) / long) : keys[from].value));
      }
      const [x, y, z] = curved(part.sizes, frame, [1, 1, 1]), above = file.parts[part.parent]?.pivot ?? [0, 0, 0];
      return { position: curved(part.places, frame, [0, 0, 0]).map((value, i) => value - above[i]), rotation, scale: [x, 0, 0, 0, y, 0, 0, 0, z] };
    };
  }

  // Some parts are the mirror image of another one, by a scale below zero. Their triangles are seen from the other side.
  const isMirrored = m => dot(ModelMath.cross(m.slice(0, 3), m.slice(4, 7)), m.slice(8, 11)) < 0;

  // Parents first, as the rest of the editor needs them.
  function ordered(parts) {
    const order = [], visit = (i, depth = 0) => {
      if (order.includes(i)) return;
      if (depth > parts.length) throw new Error('This PRO file is damaged.');
      if (parts[i].parent >= 0) visit(parts[i].parent, depth + 1);
      order.push(i);
    };
    parts.forEach((_, i) => visit(i));
    return order;
  }

  // The files are from 3D Studio with y and z swapped, so they are a mirror image of what the editor needs. The names of the arms show it.
  const swap = ([x, y, z]) => [x, z, y];

  // Changes a model from the axes of the files to those of the editor, or back, and makes it "size" times as large.
  function swapped(model, size = 1) {
    const each = (values, by, scale = 1) => {
      const out = new Array(values.length);
      for (let i = 0; i < values.length; i += by) {
        swap([values[i], values[i + 1], values[i + 2]]).forEach((value, k) => { out[i + k] = value * scale; });
        if (by === 4) out[i + 3] = values[i + 3];
      }
      return out;
    };
    // A scale is a square of nine numbers, so its columns and its rows are swapped.
    const square = m => [0, 1, 2].flatMap(k => swap([0, 3, 6].map(i => each(m, 3)[i + k]))).map((_, i, all) => all[i % 3 * 3 + Math.floor(i / 3)]);
    // In a mirror image everything turns the other way, also the corners of the triangles.
    const spins = values => each(values, 4).map((value, i) => i % 4 === 3 ? value : -value), flip = indices => indices.map((_, i) => indices[i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i]);
    const scales = values => Array.from({ length: values.length / 9 }, (_, i) => square(Array.from(values.slice(i * 9, i * 9 + 9)))).flat();
    const curve = (old, change) => old && { ...old, values: change(old.values) };
    return {
      ...model, bones: model.bones.map(bone => ({ ...bone, position: each(bone.position, 3, size), rotation: spins(bone.rotation), scale: scales(bone.scale) })),
      meshes: model.meshes.map(mesh => ({ ...mesh, positions: each(mesh.positions, 3, size), normals: each(mesh.normals, 3), indices: flip(mesh.indices) })),
      animations: model.animations.map(animation => ({ ...animation, tracks: new Map([...animation.tracks].map(([name, track]) => [name, track && { ...track, position: curve(track.position, values => each(values, 3, size)), rotation: curve(track.rotation, spins), scale: curve(track.scale, scales) }])) }))
    };
  }

  // "moves" are the animations in the EXE, as { name, first, last, step }, with the seconds that one frame takes.
  function toModel(file, name, moves = []) {
    const model = { ...ModelFiles.empty(name), kind: 'pro' }, order = ordered(file.parts), at = new Map(order.map((part, i) => [part, i])), poseAt = posesOf(file), last = Math.max(0, ...file.parts.map(lastOf)), names = new Map();
    model.textures = file.textures.map(path => ({ name: ModelFiles.nameOf(path), path, width: 0, height: 0, read: null }));
    model.materials = file.materials.map(({ name: title, texture }) => ({ name: title, texture: texture < file.textures.length ? texture : null, colour: [1, 1, 1, 1] }));
    model.bones = order.map(i => {
      const { name: title, parent } = file.parts[i], count = names.get(title) ?? 0;
      names.set(title, count + 1);
      return { name: count ? `${title} ${count + 1}` : title, parent: parent < 0 ? -1 : at.get(parent), ...poseAt(i, 0) };
    });
    const worlds = ModelMath.worlds(model.bones);
    order.forEach((number, bone) => {
      const part = file.parts[number], mesh = ModelFiles.plainMesh(model.bones[bone].name), known = new Map(), world = worlds[bone], flat = ModelMath.invert(world), order = isMirrored(world) ? [0, 2, 1] : [0, 1, 2];
      // A face without a size only keeps a part that has no shape of its own in the file.
      const faces = part.faces.filter(({ corners: [a, b, c] }) => a !== b && b !== c && a !== c);
      for (const material of [...new Set(faces.map(face => face.material))]) {
        const start = mesh.indices.length;
        for (const face of faces) {
          if (face.material !== material) continue;
          for (const k of order) {
            const corner = face.corners[k], key = `${corner} ${face.across[k]} ${face.down[k]}`;
            if (!known.has(key)) {
              const { place, normal: [x, y, z] } = part.points[corner];
              known.set(key, mesh.positions.length / 3);
              mesh.positions.push(...ModelMath.point(world, place.map((value, i) => value - part.pivot[i])));
              mesh.normals.push(...unit([0, 1, 2].map(i => flat[i * 4] * x + flat[i * 4 + 1] * y + flat[i * 4 + 2] * z)));
              mesh.uvs.push(face.across[k], face.down[k]);
              mesh.joints.push(bone, 0, 0, 0);
              mesh.weights.push(1, 0, 0, 0);
            }
            mesh.indices.push(known.get(key));
          }
        }
        mesh.groups.push({ material: material < model.materials.length ? material : null, start, count: mesh.indices.length - start });
      }
      if (mesh.indices.length) model.meshes.push(ModelFiles.checked(mesh));
    });
    const poses = Array.from({ length: last + 1 }, (_, frame) => order.map(i => poseAt(i, frame)));
    const cut = (title, first, end, step) => {
      const times = Array.from({ length: end - first + 1 }, (_, i) => i * step);
      return { name: title, duration: times.at(-1), tracks: new Map(model.bones.map((bone, i) => [bone.name, ModelScene.trackOf(times, times.map((_, frame) => poses[first + frame][i]))])) };
    };
    for (const { name: title, first, last: end, step } of moves) if (first < end && first >= 0 && end <= last && step > 0) model.animations.push(cut(title, first, end, step));
    if (last) model.animations.push(cut(WHOLE, 0, last, 1 / RATE));
    return { ...swapped(model), frames: last };
  }

  function writer() {
    let bytes = new Uint8Array(1 << 16), size = 0;
    const view = () => new DataView(bytes.buffer), room = more => {
      while (size + more > bytes.length) {
        const next = new Uint8Array(bytes.length * 2);
        next.set(bytes);
        bytes = next;
      }
    };
    const put = (width, set) => value => {
      room(width);
      view()[set](size, value, true);
      size += width;
    };
    const out = { u8: put(1, 'setUint8'), u16: put(2, 'setUint16'), i16: put(2, 'setInt16'), u32: put(4, 'setUint32'), i32: put(4, 'setInt32'), float: put(4, 'setFloat32') };
    out.floats = values => values.forEach(out.float);
    out.zeros = count => { for (let i = 0; i < count; i++) out.u8(0); };
    out.text = text => {
      for (const letter of text) out.u8(letter.charCodeAt(0));
      out.u8(0);
    };
    out.chunk = (id, fill) => {
      const start = size;
      out.u16(id);
      out.u32(0);
      fill?.();
      view().setUint32(start + 2, size - start, true);
    };
    out.done = () => bytes.slice(0, size);
    return out;
  }

  // Names in the files have at most ten letters.
  function shortNames(names, length = 10) {
    const taken = new Set();
    return names.map(name => {
      const base = name.normalize('NFD').replace(/[^\x20-\x7e]/g, '').trim().slice(0, length) || 'Part';
      let title = base, number = 1;
      while (taken.has(title.toLowerCase())) title = `${base.slice(0, length - String(number).length)}${number++}`;
      taken.add(title.toLowerCase());
      return title;
    });
  }

  // Puts every animation in one row of frames. An animation that the EXE knows goes to the frames it has there, and others come after the last one.
  function timeline(model, animations, moves) {
    const rest = model.bones.map(({ position, rotation, scale }) => ({ position, rotation, scale })), frames = [], notes = [], used = new Set();
    const fill = (animation, first, end) => {
      for (let frame = first; frame <= end; frame++) {
        const time = end > first ? (frame - first) / (end - first) * animation.duration : 0;
        frames[frame] = model.bones.map(bone => ModelMath.poseOf(animation.tracks.get(bone.name), bone, time));
      }
    };
    // An animation that was not changed is taken from the whole row, which has every frame of it. Files such as GLB have only 30 a second.
    const isIn = (animation, { first, last }) => {
      if (!whole || whole.duration * RATE < last - 0.01) return false;
      const pace = (last - first) / (animation.duration || 1);
      return ModelScene.timesOf(animation.duration).every(time => model.bones.every(bone => {
        const [a, b] = [[animation, time], [whole, (first + time * pace) / RATE]].map(([from, at]) => ModelMath.poseOf(from.tracks.get(bone.name), bone, at));
        return a.position.every((value, i) => Math.abs(value - b.position[i]) < 0.1) && Math.abs(dot(a.rotation, b.rotation)) > 0.99998 && a.scale.every((value, i) => Math.abs(value - b.scale[i]) < 0.002);
      }));
    };
    const plain = name => name.toUpperCase().replace(/^.*\|/, ''), whole = animations.find(({ name }) => plain(name) === WHOLE.toUpperCase());
    if (whole) fill(whole, 0, Math.round(whole.duration * RATE));
    for (const animation of animations) {
      const move = animation !== whole && moves.find(({ name, first }) => name.toUpperCase() === plain(animation.name) && !used.has(first));
      if (!move) continue;
      used.add(move.first);
      if (isIn(animation, move)) continue;
      if (whole) notes.push(`${animation.name} is not the same in "${WHOLE}", so ${animation.name} itself was used.`);
      fill(animation, move.first, move.last);
    }
    let next = Math.max(frames.length, ...moves.map(({ last }) => last + 1), 1);
    for (const animation of animations) {
      if (animation === whole || moves.some(({ name }) => name.toUpperCase() === plain(animation.name))) continue;
      const end = next + Math.max(1, Math.round(animation.duration * RATE));
      fill(animation, next, end);
      notes.push(`${animation.name} is frame ${next} to ${end}.`);
      next = end + 1;
    }
    const length = animations.length ? next : 1;
    for (let i = 0; i < length; i++) frames[i] ??= rest;
    return { frames, notes };
  }

  function write(upright, chosen = [], moves = [], size = 1) {
    const model = swapped({ ...upright, animations: chosen }, size), { animations } = model;
    const out = writer(), worlds = ModelMath.worlds(model.bones), notes = [], { frames, notes: placed } = timeline(model, animations, moves), names = shortNames(model.bones.map(({ name }) => name)), parts = model.bones.map(() => ({ points: [], faces: [] })), flat = worlds.map(ModelMath.invert);
    const materials = model.materials.length ? model.materials : [{ name: 'Material', texture: 0 }], known = model.bones.map(() => new Map());
    let shared = 0;
    for (const mesh of model.meshes.filter(ModelBuild.isDrawn)) for (const group of mesh.groups) for (let i = group.start; i < group.start + group.count; i += 3) {
      const corners = mesh.indices.slice(i, i + 3), pulls = new Map();
      for (const corner of corners) for (let k = 0; k < 4; k++) if (mesh.weights[corner * 4 + k] > 0) pulls.set(mesh.joints[corner * 4 + k], (pulls.get(mesh.joints[corner * 4 + k]) ?? 0) + mesh.weights[corner * 4 + k]);
      const [bone, weight] = [...pulls].sort((a, b) => b[1] - a[1])[0] ?? [0, 3], part = parts[bone];
      if (weight < 2.9) shared++;
      if (isMirrored(worlds[bone])) corners.push(corners.splice(1, 1)[0]);
      part.faces.push({ material: group.material ?? 0, uvs: corners.map(corner => mesh.uvs.slice(corner * 2, corner * 2 + 2)), corners: corners.map(corner => {
        const place = ModelMath.point(flat[bone], mesh.positions.slice(corner * 3, corner * 3 + 3)), [x, y, z] = mesh.normals.slice(corner * 3, corner * 3 + 3), m = worlds[bone];
        const normal = unit([0, 1, 2].map(k => m[k * 4] * x + m[k * 4 + 1] * y + m[k * 4 + 2] * z)).map(value => Math.round(value * 1024)), key = `${place.map(Math.fround)} ${normal}`;
        if (!known[bone].has(key)) known[bone].set(key, part.points.push({ place, normal }) - 1);
        return known[bone].get(key);
      }) });
    }
    if (shared) notes.push(`${shared} triangles were pulled by more than one bone. This game cannot bend parts, so they follow the strongest one.`);
    for (const part of parts) if (!part.points.length) {
      part.points.push({ place: [0, 0, 0], normal: [0, -1024, 0] });
      part.faces.push({ material: 0, corners: [0, 0, 0], uvs: [[0, 0], [0, 0], [0, 0]] });
    }
    // The game keeps one column of a scale, so a part cannot be slanted.
    if (frames.some(poses => poses.some(({ scale }) => scale.some((value, i) => i % 4 && Math.abs(value) > 0.01)))) notes.push('Some bones are slanted, which this game cannot show.');
    const keyed = (curve, make) => {
      if (!curve?.degree) return [make(curve?.values, 0)];
      return curve.times.map((time, i) => make(curve.values.slice(i * curve.width, (i + 1) * curve.width), Math.round(time)));
    };
    const children = parent => model.bones.flatMap((bone, i) => bone.parent === parent ? [i] : []), key = (size, frame, value, flags = 0) => {
      out.u32(frame);
      out.u16(flags);
      out.zeros(20);
      out.floats(value);
      out.zeros(size - 26 - value.length * 4);
    };
    out.chunk(0x303, () => {
      out.chunk(0, () => out.float(2.5));
      out.chunk(0x2000, () => out.u16(0));
      out.chunk(0x2010, () => {
        out.u16(model.textures.length);
        model.textures.forEach(({ name }) => out.text(name.toUpperCase()));
      });
      out.chunk(0x2100, () => shortNames(materials.map(({ name }) => name)).forEach((name, i) => {
        const wide = Math.floor(255 / materials.length);
        out.chunk(0x2101, () => out.text(name));
        out.chunk(0x2102, () => out.u32(8));
        out.chunk(0x2103, () => out.u32(materials[i].texture ?? 0));
        out.chunk(0x2104, () => out.u8(i * wide));
        out.chunk(0x2105, () => out.u32(Math.max(1, wide - 2)));
        out.chunk(0x2106, () => out.u8(0));
        out.chunk(0x2107, () => out.u16(0));
        out.chunk(0x2108, () => {
          out.u8(0);
          for (let k = 0; k < 4; k++) out.u16(i);
          out.u32(0);
        });
        out.chunk(0x2109, () => out.floats([136, 48, 48, 0]));
        out.chunk(0x2199);
      }));
      out.chunk(0x100, () => out.u8(0));
      out.chunk(0x101, () => out.u32(0));
      out.chunk(0x1000, () => {
        out.u32(parts.length);
        const times = frames.map((_, i) => i);
        parts.forEach((part, i) => {
          const { parent } = model.bones[i], beside = children(parent), track = ModelScene.trackOf(times, frames.map(poses => poses[i]));
          out.chunk(0x1010, () => out.text(names[i]));
          out.chunk(0x1020, () => out.u32(parent < 0 ? 0 : 2));
          out.chunk(0x1030, () => {
            out.u32(part.points.length);
            for (const { place, normal } of part.points) {
              out.floats(place);
              normal.forEach(out.i16);
            }
          });
          out.chunk(0x1040, () => {
            out.u32(part.faces.length);
            for (const { material, corners, uvs } of part.faces) {
              const [a, b, c] = corners.map(corner => part.points[corner].place), side = to => to.map((value, k) => value - a[k]);
              out.u16(material);
              out.u16(material);
              corners.forEach(out.u32);
              uvs.forEach(([across]) => out.float(across));
              uvs.forEach(([, down]) => out.float(down));
              out.zeros(12);
              unit(ModelMath.cross(side(b), side(c))).forEach(value => out.i16(Math.round(value * 1024)));
              out.u8(2);
              out.u16(0);
            }
          });
          out.chunk(0x1f00, () => out.floats([0, 0, 0]));
          out.chunk(0x1f10, () => out.floats(ModelMath.MATRIX));
          let before = [0, 0, 0, 1];
          const turns = keyed(track.rotation, (value, frame) => ({ frame, value: opposite(unit(value)) }));
          out.chunk(0x1f20, () => {
            out.u32(turns.length);
            for (const { frame, value } of turns) {
              key(TURN, frame, multiplied(opposite(before), value));
              before = value;
            }
          });
          for (const [id, curve, pick] of [[0x1f30, track.position, value => value], [0x1f40, track.scale, value => value ? [value[0], value[4], value[8]] : [1, 1, 1]]]) out.chunk(id, () => {
            const list = keyed(curve, (value, frame) => ({ frame, value: pick(value) }));
            out.u32(list.length);
            list.forEach(({ frame, value }) => key(MOVE, frame, value, list.length > 1 ? STRAIGHT : 0));
          });
          out.chunk(0x1f50, () => {
            out.i32(children(i)[0] ?? -1);
            // The game goes on to the next part with the same parent. Parts without a parent are drawn one by one.
            out.i32(parent < 0 ? -1 : beside[beside.indexOf(i) + 1] ?? -1);
            out.i32(parent);
          });
        });
      });
    });
    return { bytes: out.done(), notes: [...notes, ...placed] };
  }

  // The textures of the game are BMP files with 256 colours.
  function toBMP({ width, height, data }) {
    const { pixels, palette } = OPKPictures.fromPixels({ width, height, data: data.map((value, i) => i % 4 === 3 ? 255 : value) }, { palette: new Uint8Array(768) }, false), line = width + 3 & ~3, bytes = new Uint8Array(1078 + line * height), view = new DataView(bytes.buffer);
    bytes.set([0x42, 0x4d]);
    view.setUint32(2, bytes.length, true);
    view.setUint32(10, 1078, true);
    view.setUint32(14, 40, true);
    view.setInt32(18, width, true);
    view.setInt32(22, height, true);
    view.setUint16(26, 1, true);
    view.setUint16(28, 8, true);
    view.setUint32(34, line * height, true);
    view.setUint32(46, 256, true);
    for (let i = 0; i < 256; i++) bytes.set([palette[i * 3 + 2], palette[i * 3 + 1], palette[i * 3]], 54 + i * 4);
    for (let y = 0; y < height; y++) bytes.set(pixels.subarray(y * width, (y + 1) * width), 1078 + (height - 1 - y) * line);
    return bytes;
  }

  return { version: 56, WHOLE, isPRO, read, toModel, write, toBMP, shortNames };
})();
