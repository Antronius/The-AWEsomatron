const ModelScene = (() => {
  const { multiply, invert, point, unit, split, NONE } = ModelMath, RATE = 30;

  function conversion({ right, up, back }, scale) {
    return [right[0] * scale, right[1] * scale, right[2] * scale, 0, up[0] * scale, up[1] * scale, up[2] * scale, 0, back[0] * scale, back[1] * scale, back[2] * scale, 0, 0, 0, 0, 1];
  }

  function titleOf(name) {
    const parts = name.split('|').filter(Boolean);
    return parts.filter(part => !/^(armature[\d.]*|baselayer|base layer|scene|take 001)$/i.test(part)).pop() ?? parts.pop() ?? 'Animation';
  }

  function firm(matrix, least) {
    const sides = [0, 4, 8].map(at => matrix.slice(at, at + 3)), size = Math.max(...sides.map(side => Math.hypot(...side))), flat = sides.map(side => Math.hypot(...side) <= size * 1e-6);
    if (!flat.includes(true)) return matrix;
    const kept = [0, 1, 2].filter(i => !flat[i]), axes = [];
    kept.forEach(i => { axes[i] = unit(sides[i]); });
    if (kept.length === 1) {
      const next = (kept[0] + 1) % 3, [, , z] = axes[kept[0]];
      axes[next] = unit(ModelMath.cross(Math.abs(z) < 0.9 ? [0, 0, 1] : [1, 0, 0], axes[kept[0]]));
    } else if (!kept.length) [[1, 0, 0], [0, 1, 0]].forEach((axis, i) => { axes[i] = axis; });
    const last = [0, 1, 2].find(i => !axes[i]);
    axes[last] = unit(ModelMath.cross(axes[(last + 1) % 3], axes[(last + 2) % 3]));
    return matrix.map((value, k) => k < 12 && k % 4 < 3 && flat[k >> 2] ? axes[k >> 2][k % 4] * (size || 1) * least : value);
  }

  function sizeOf(matrix) {
    const { scale } = split(matrix);
    return Math.cbrt(Math.abs(scale[0] * scale[4] * scale[8])) || 1;
  }

  function timesOf(duration) {
    const count = Math.min(18000, Math.max(1, Math.round(duration * RATE) || 1));
    return Array.from({ length: count + 1 }, (_, i) => i * duration / count);
  }

  function straightKeys(times, values, width, error) {
    const count = times.length, keep = new Uint8Array(count), valueAt = (i, k) => values[i * width + k], stack = [[0, count - 1]];
    keep[0] = keep[count - 1] = 1;
    while (stack.length) {
      const [from, to] = stack.pop();
      let worst = error, where = -1;
      for (let i = from + 1; i < to; i++) {
        const part = (times[i] - times[from]) / (times[to] - times[from]);
        let off = 0;
        for (let k = 0; k < width; k++) off = Math.max(off, Math.abs(valueAt(from, k) + (valueAt(to, k) - valueAt(from, k)) * part - valueAt(i, k)));
        if (off > worst) {
          worst = off;
          where = i;
        }
      }
      if (where > 0) {
        keep[where] = 1;
        stack.push([from, where], [where, to]);
      }
    }
    const kept = times.map((_, i) => i).filter(i => keep[i]), same = kept.every(i => values.slice(i * width, i * width + width).every((value, k) => Math.abs(value - valueAt(0, k)) <= error));
    if (same) return { degree: 0, times: [0], values: values.slice(0, width), width };
    return { degree: 1, times: kept.map(i => times[i]), values: kept.flatMap(i => values.slice(i * width, i * width + width)), width };
  }

  function trackOf(times, poses) {
    const rotations = [];
    poses.forEach(({ rotation }, i) => rotations.push(i && rotation.reduce((sum, value, k) => sum + value * rotations[i - 1][k], 0) < 0 ? rotation.map(value => -value) : rotation));
    const scale = straightKeys(times, poses.flatMap(pose => pose.scale), 9, 2e-4);
    return { position: straightKeys(times, poses.flatMap(pose => pose.position), 3, 2e-3), rotation: straightKeys(times, rotations.flat(), 4, 5e-5), scale: scale.degree || scale.values.some((value, i) => Math.abs(value - NONE[i]) > 1e-3) ? scale : null };
  }

  function toModel(scene, name) {
    scene.shapes.forEach(ModelFiles.checked);
    const { nodes, shapes } = scene, turnTo = conversion(scene.axes, scene.scale), model = ModelFiles.empty(name);
    const convert = matrix => multiply(turnTo, matrix), order = [], seen = new Set();
    const visit = i => {
      if (seen.has(i)) return;
      seen.add(i);
      if (nodes[i].parent >= 0) visit(nodes[i].parent);
      order.push(i);
    };
    nodes.forEach((_, i) => visit(i));
    const turnOf = new Map(order.map((i, at) => [i, at]));
    if (nodes.some(({ parent }, i) => parent >= 0 && turnOf.get(parent) > turnOf.get(i))) throw new Error('This file is damaged.');
    const worldsAt = local => {
      const out = [];
      for (const i of order) out[i] = nodes[i].parent >= 0 ? multiply(out[nodes[i].parent], local(i)) : local(i);
      return out;
    };
    const rest = [], joints = new Set(shapes.flatMap(shape => shape.skin?.joints ?? []));
    for (const i of order) rest[i] = scene.rest?.get(i) ?? (nodes[i].parent >= 0 ? multiply(rest[nodes[i].parent], nodes[i].matrix) : nodes[i].matrix);
    nodes.forEach((node, i) => { if (node.bone) joints.add(i); });
    for (const i of [...joints]) if (nodes[i].parent >= 0 && nodes[i].name === `${nodes[nodes[i].parent].name}_end` && !nodes.some(node => node.parent === i) && !shapes.some(shape => shape.skin?.joints.includes(i))) joints.delete(i);
    const skinned = joints.size > 0;
    if (!skinned) {
      for (const { node } of shapes) for (let i = node; i >= 0; i = nodes[i].parent) joints.add(i);
      for (const { channels } of scene.animations) for (const i of channels.keys()) for (let k = i; k >= 0; k = nodes[k].parent) joints.add(k);
    }
    const above = i => {
      let at = nodes[i].parent;
      while (at >= 0 && !joints.has(at)) at = nodes[at].parent;
      return at;
    };
    if (skinned) {
      for (const i of [...joints]) {
        const top = above(i);
        if (top >= 0) for (let at = nodes[i].parent; at !== top; at = nodes[at].parent) joints.add(at);
      }
    }
    const chosen = order.filter(i => joints.has(i)), index = new Map(chosen.map((node, i) => [node, i])), names = new Map(), size = new Map();
    const parentOf = i => {
      const parent = above(i);
      return parent >= 0 ? index.get(parent) : -1;
    };
    const posesOf = (worlds, first) => {
      const steady = chosen.map(i => {
        const matrix = firm(convert(worlds[i]), first ? 1 : 1e-4);
        if (first) size.set(i, above(i) >= 0 ? size.get(above(i)) : sizeOf(matrix));
        return matrix.map((value, k) => k < 12 && k % 4 < 3 ? value / size.get(i) : value);
      });
      return chosen.map((i, k) => split(parentOf(i) >= 0 ? multiply(invert(steady[parentOf(i)]), steady[k]) : steady[k]));
    };
    posesOf(rest, true).forEach((pose, k) => {
      const title = nodes[chosen[k]].name || `Bone ${k + 1}`, count = names.get(title) ?? 0;
      names.set(title, count + 1);
      model.bones.push({ name: count ? `${title} ${count + 1}` : title, parent: parentOf(chosen[k]), ...pose });
    });
    model.notes = [...scene.notes ?? []];
    model.materials = scene.materials;
    model.textures = scene.textures;
    if (!model.bones.length && shapes.length) model.bones.push({ name: 'Root', parent: -1, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [...NONE] });
    for (const shape of shapes) {
      const mesh = ModelFiles.plainMesh(shape.name || 'Mesh'), { skin, node } = shape, count = shape.positions.length / 3, whole = node >= 0 ? rest[node] : ModelMath.MATRIX;
      let holder = node;
      while (holder >= 0 && !index.has(holder)) holder = nodes[holder].parent;
      const pulls = skin?.joints.map((joint, i) => convert(multiply(rest[joint], skin.binds[i]))), plain = convert(whole), mirrored = matrix => {
        const [a, b, c, , d, e, f, , g, h, i] = matrix;
        return a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e) < 0;
      };
      const targets = (shape.targets ?? []).map(() => []);
      for (let i = 0; i < count; i++) {
        const list = ModelFiles.strongest(skin ? shape.influences[i] ?? [] : [[0, 1]]), loose = !skin || !list[0][1];
        const matrix = loose ? plain : list.reduce((sum, [joint, weight]) => weight ? sum.map((value, k) => value + pulls[joint][k] * weight) : sum, new Array(16).fill(0));
        const place = shape.positions.slice(i * 3, i * 3 + 3), normal = shape.normals.slice(i * 3, i * 3 + 3);
        mesh.positions.push(...point(matrix, place));
        const inverse = invert(matrix);
        mesh.normals.push(...(normal.length ? unit([0, 1, 2].map(row => inverse[row * 4] * normal[0] + inverse[row * 4 + 1] * normal[1] + inverse[row * 4 + 2] * normal[2])) : [0, 0, 1]));
        for (const [joint, weight] of list) {
          mesh.joints.push(loose ? index.get(holder) ?? 0 : weight ? index.get(skin.joints[joint]) : 0);
          mesh.weights.push(weight);
        }
        if (loose) mesh.weights.splice(-4, 4, 1, 0, 0, 0);
        targets.forEach((target, k) => target.push(...point(matrix, place.map((value, j) => value + shape.targets[k].moves[i * 3 + j]))));
      }
      mesh.uvs = shape.uvs.length ? [...shape.uvs] : new Array(count * 2).fill(0);
      mesh.indices = [...shape.indices];
      mesh.groups = shape.groups.map(group => ({ ...group }));
      if (mirrored(skin ? pulls[0] : plain)) for (let i = 0; i < mesh.indices.length; i += 3) [mesh.indices[i + 1], mesh.indices[i + 2]] = [mesh.indices[i + 2], mesh.indices[i + 1]];
      if (!shape.normals.length) mesh.normals = ModelFiles.makeNormals(mesh);
      if (targets.length) mesh.faces = targets.map((positions, k) => ({ name: shape.targets[k].name, positions, normals: ModelFaces.bend(mesh, positions) }));
      model.meshes.push(mesh);
    }
    model.group = model.bones[0]?.name ?? name;
    for (const { name: title, duration, channels } of scene.animations) {
      if (!channels.size || !chosen.length) continue;
      const times = timesOf(duration), frames = times.map(time => posesOf(worldsAt(i => channels.has(i) ? channels.get(i)(time) : nodes[i].matrix)));
      model.animations.push({ name: title || name, duration, texts: [], tracks: new Map(model.bones.map((bone, i) => [bone.name, trackOf(times, frames.map(frame => frame[i]))])) });
    }
    return model;
  }

  function smooth(list) {
    list.forEach((pose, i) => { if (i && pose.rotation.reduce((sum, value, k) => sum + value * list[i - 1].rotation[k], 0) < 0) pose.rotation = pose.rotation.map(value => -value); });
    return list;
  }

  function localOf(bones, worlds) {
    return bones.map((bone, i) => split(bone.parent >= 0 ? multiply(invert(worlds[bone.parent]), worlds[i]) : worlds[i]));
  }

  function posesFor(bones, animations) {
    const { straight, poseOf, matrixOf } = ModelMath, skewed = bones.some(bone => !straight(bone.scale)) || animations.some(animation => bones.some(bone => {
      const scale = animation.tracks.get(bone.name)?.scale;
      return scale && scale.times.some((_, i) => !straight(Array.from(scale.values.slice(i * 9, i * 9 + 9))));
    }));
    const steady = matrix => {
      const { position, rotation } = split(matrix);
      return matrixOf({ position, rotation, scale: NONE });
    };
    const frame = (animation, time) => localOf(bones, ModelMath.worlds(bones, animation, time).map(steady));
    return {
      rest: skewed ? frame() : bones, frames: animation => {
        const times = timesOf(animation.duration), all = skewed ? times.map(time => frame(animation, time)) : null;
        return { times, poses: bones.map((bone, i) => {
          const track = animation.tracks.get(bone.name), moves = track && [track.position, track.rotation, track.scale].some(curve => curve && curve.times.length > 1);
          if (skewed) return smooth(all.map(poses => poses[i]));
          return track ? smooth((moves ? times : [0]).map(time => poseOf(track, bone, time))) : null;
        }) };
      }
    };
  }

  function compare(model, old) {
    const at = new Map(old.bones.map((bone, i) => [bone.name, i])), shared = model.bones.filter(bone => at.has(bone.name)).length, own = ModelMath.worlds(model.bones), theirs = ModelMath.worlds(old.bones);
    const missing = model.bones.filter(bone => !at.has(bone.name)).map(bone => bone.name), moved = model.bones.filter((bone, i) => at.has(bone.name) && [12, 13, 14].some(k => Math.abs(own[i][k] - theirs[at.get(bone.name)][k]) > 0.25)).map(bone => bone.name);
    return { shared, missing, moved, fits: shared > 0 && !missing.length && !moved.length };
  }

  function refit(model, old) {
    const at = new Map(old.bones.map((bone, i) => [bone.name, i])), from = new Map(model.bones.map((bone, i) => [bone.name, i])), rest = ModelMath.worlds(model.bones).map(invert), base = ModelMath.worlds(old.bones), links = old.bones.map(bone => from.get(bone.name));
    const changes = old.bones.map((_, i) => links[i] === undefined ? null : multiply(rest[links[i]], base[i]));
    return {
      ...model, group: old.group, bones: old.bones, meshes: model.meshes.map(mesh => ({ ...mesh, joints: mesh.joints.map((joint, i) => mesh.weights[i] ? at.get(model.bones[joint].name) : 0) })),
      animations: model.animations.map(animation => {
        const times = timesOf(animation.duration), frames = times.map(time => {
          const own = ModelMath.worlds(model.bones, animation, time), worlds = [];
          old.bones.forEach((bone, i) => { worlds[i] = links[i] === undefined ? bone.parent >= 0 ? multiply(worlds[bone.parent], ModelMath.matrixOf(bone)) : base[i] : multiply(own[links[i]], changes[i]); });
          return localOf(old.bones, worlds);
        });
        return { ...animation, tracks: new Map(old.bones.map((bone, i) => [bone.name, trackOf(times, frames.map(frame => frame[i]))])) };
      })
    };
  }

  function guess(name, animations) {
    const tracks = new Map(animations.flatMap(animation => [...animation.tracks]).reverse()), start = [...tracks.keys()].find(title => /^[ _]/.test([...tracks.keys()].find(other => /^[ _](Pelvis|Spine)$/.test(other.slice(title.length)) && other.startsWith(title))?.slice(title.length) ?? '')) ?? null, line = start !== null && (tracks.has(`${start}_Pelvis`) || tracks.has(`${start}_Spine`)) ? '_' : ' ', model = ModelFiles.empty(name);
    const root = tracks.has('__Root') ? '__Root' : null, has = title => tracks.has(title), last = (title, from = 1) => {
      let found = has(title) ? title : null;
      for (let i = from; has(`${title}${i}`); i++) found = `${title}${i}`;
      return found;
    };
    const parentOf = title => {
      if (title === root) return null;
      if (!start || title === start) return root;
      const own = text => `${start} ${text}`.replaceAll(' ', line), short = title.startsWith(`${start}${line}`) ? title.slice(start.length + 1).replaceAll('_', ' ') : null, [, side, part] = short?.match(/^([LR]) (.+)$/) ?? [], limb = text => own(`${side} ${text}`), first = (...list) => list.find(item => item && has(item)) ?? start;
      if (part) {
        if (part === 'Thigh') return first(own('Spine'), own('Pelvis'));
        if (part === 'Clavicle') return first(own('Neck'), last(own('Spine')));
        const before = { Calf: 'Thigh', HorseLink: 'Calf', Foot: has(limb('HorseLink')) ? 'HorseLink' : 'Calf', UpperArm: 'Clavicle', Forearm: 'UpperArm', Hand: 'Forearm' }[part];
        if (before) return first(limb(before));
        const [, kind, digit, joint] = part.match(/^(Finger|Toe)(\d)(Nub|\d)?$/) ?? [];
        if (kind) return !joint ? first(limb(kind === 'Toe' ? 'Foot' : 'Hand')) : joint === 'Nub' ? first(last(limb(`${kind}${digit}`))) : first(limb(`${kind}${digit}${joint > 1 ? joint - 1 : ''}`));
      }
      if (short) {
        const [, kind, number] = short.match(/^(Spine|Neck|Tail|Ponytail\d)(\d*)$/) ?? [];
        if (number) return first(own(`${kind}${number > 1 ? number - 1 : ''}`));
        if (kind === 'Spine' || kind === 'Tail') return first(own('Pelvis'));
        if (kind === 'Neck') return first(last(own('Spine')));
        if (short === 'Head') return first(last(own('Neck')), last(own('Spine')));
        if (short === 'Pelvis' || short === 'Footsteps') return start;
      }
      return first(own('Head'));
    };
    const at = new Map(), add = title => {
      if (at.has(title)) return at.get(title);
      const above = parentOf(title), parent = above === null ? -1 : add(above);
      at.set(title, model.bones.length);
      model.bones.push({ name: title, parent, ...ModelMath.poseOf(tracks.get(title), null, 0) });
      return at.get(title);
    };
    [...tracks.keys()].forEach(add);
    model.group = start ?? model.bones[0]?.name ?? name;
    model.notes.push(start ? 'There is no model for this animation in the mod folder. It is shown on a skeleton guessed from the names of the bones, so parts such as the eyes and the mouth can be in the wrong place.' : `This animation only moves ${model.bones.length === 1 ? 'one part' : `${model.bones.length} parts`} of a model: ${model.bones.map(bone => bone.name).join(', ')}. The games play it on top of another animation.`);
    return model;
  }

  function move(mesh, matrixFor) {
    const place = values => values.flatMap((_, i) => i % 3 ? [] : point(matrixFor(i / 3), values.slice(i, i + 3))), lean = values => values.flatMap((_, i) => i % 3 ? [] : unit(ModelMath.direction(matrixFor(i / 3), values.slice(i, i + 3)))), both = ({ positions, normals }) => ({ positions: place(positions), normals: lean(normals) });
    const { shapes, faces } = mesh;
    return { ...mesh, ...both(mesh), shapes: shapes && { count: shapes.count, at: i => both(shapes.at(i)) }, faces: faces?.map(face => ({ name: face.name, ...both(face) })) };
  }

  const blended = (mesh, matrices) => i => [0, 1, 2, 3].reduce((sum, k) => mesh.weights[i * 4 + k] ? sum.map((value, j) => value + matrices[mesh.joints[i * 4 + k]][j] * mesh.weights[i * 4 + k]) : sum, new Array(16).fill(0));

  function fitted(mesh, matrices) {
    return mesh.joints.every((joint, i) => !mesh.weights[i] || matrices[joint].every((value, k) => Math.abs(value - ModelMath.MATRIX[k]) < (k > 11 ? 0.01 : 1e-4))) ? mesh : move(mesh, blended(mesh, matrices));
  }

  function belongs(model, extra) {
    const names = new Set(model.bones.map(bone => bone.name)), shared = extra.bones.filter(bone => names.has(bone.name)).length;
    return shared > 3 && shared >= extra.bones.length * 0.8;
  }

  function attach(model, extras) {
    const out = { ...model, bones: [...model.bones], meshes: [...model.meshes], materials: [...model.materials], textures: [...model.textures] }, places = ModelMath.worlds(model.bones);
    for (const { model: extra, holder } of extras) {
      const material = out.materials.length, texture = out.textures.length, own = ModelMath.worlds(extra.bones), held = holder === null ? -1 : model.bones.findIndex(bone => bone.name === holder), joints = [], changes = [];
      extra.bones.forEach((bone, i) => {
        const known = holder === null ? model.bones.findIndex(item => item.name === bone.name) : -1;
        joints[i] = known >= 0 ? known : out.bones.push({ ...bone, name: holder === null ? bone.name : `${extra.name}: ${bone.name}`, parent: bone.parent < 0 ? held : joints[bone.parent] }) - 1;
        changes[i] = known >= 0 ? multiply(places[known], invert(own[i])) : held >= 0 ? places[held] : bone.parent >= 0 ? changes[bone.parent] : ModelMath.MATRIX;
      });
      out.textures.push(...extra.textures);
      out.materials.push(...extra.materials.map(item => ({ ...item, texture: item.texture === null ? null : item.texture + texture })));
      out.meshes.push(...extra.meshes.map(mesh => ({ ...fitted(mesh, changes), joints: mesh.joints.map(joint => joints[joint]), groups: mesh.groups.map(group => ({ ...group, material: group.material === null ? null : group.material + material })) })));
    }
    return out;
  }

  function only(model, meshes) {
    const materials = [...new Set(meshes.flatMap(mesh => mesh.groups.map(group => group.material)).filter(material => material !== null))], textures = [...new Set(materials.map(material => model.materials[material].texture).filter(texture => texture !== null))];
    return {
      ...model, textures: textures.map(i => model.textures[i]), materials: materials.map(i => ({ ...model.materials[i], texture: model.materials[i].texture === null ? null : textures.indexOf(model.materials[i].texture) })),
      meshes: meshes.map(mesh => ({ ...mesh, shapes: null, faces: null, groups: mesh.groups.map(group => ({ ...group, material: group.material === null ? null : materials.indexOf(group.material) })) }))
    };
  }

  function dress(model, old, holder) {
    const at = new Map(old.bones.map((bone, i) => [bone.name, i])), own = ModelMath.worlds(model.bones), places = ModelMath.worlds(old.bones), joints = [], changes = [], used = new Set(model.meshes.flatMap(mesh => mesh.joints.filter((_, i) => mesh.weights[i])));
    model.bones.forEach((bone, i) => {
      const known = at.get(bone.name);
      joints[i] = known ?? (bone.parent >= 0 ? joints[bone.parent] : at.get(holder) ?? 0);
      changes[i] = known === undefined ? bone.parent >= 0 ? changes[bone.parent] : ModelMath.MATRIX : multiply(places[known], invert(own[i]));
    });
    return { ...model, group: old.group, bones: old.bones, animations: [], lost: model.bones.filter((bone, i) => used.has(i) && !at.has(bone.name)).map(bone => bone.name), meshes: model.meshes.map(mesh => ({ ...fitted(mesh, changes), joints: mesh.joints.map(joint => joints[joint]) })) };
  }

  function carry(model, old, holder) {
    const change = invert(ModelMath.worlds(old.bones)[old.bones.findIndex(bone => bone.name === holder)]), meshes = model.meshes.map(mesh => move(mesh, () => change));
    if (!belongs(model, old)) return { ...model, meshes, bones: model.bones.map(bone => bone.parent < 0 ? { ...bone, ...split(multiply(change, ModelMath.matrixOf(bone))) } : bone) };
    return { ...model, group: model.name, bones: [{ name: model.name, parent: -1, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [...NONE] }], meshes: meshes.map(mesh => ({ ...mesh, joints: mesh.joints.map(() => 0), weights: mesh.weights.map((_, i) => i % 4 ? 0 : 1) })) };
  }

  return { version: 56, trackOf, guess, attach, belongs, only, dress, carry, RATE, conversion, toModel, posesFor, timesOf, titleOf, compare, refit };
})();
