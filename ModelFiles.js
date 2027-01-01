const ModelFiles = (() => {
  const UNITS = 39.37008, AXES = { right: [1, 0, 0], up: [0, 0, 1], back: [0, -1, 0] };
  const nameOf = path => path.split(/[\\/]/).pop();

  const empty = name => ({ name, units: UNITS, axes: AXES, bones: [], meshes: [], materials: [], textures: [], animations: [], notes: [] });

  function plainMesh(name) {
    return { name, positions: [], normals: [], uvs: [], joints: [], weights: [], indices: [], groups: [] };
  }

  function checked(mesh) {
    const count = mesh.positions.length / 3;
    if (mesh.indices.some(index => !(index >= 0 && index < count)) || !mesh.positions.every(Number.isFinite)) throw new Error('This file is damaged.');
    return mesh;
  }

  function strongest(list) {
    const best = list.filter(([, weight]) => weight > 0).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = best.reduce((total, [, weight]) => total + weight, 0) || 1;
    while (best.length < 4) best.push([0, 0]);
    return best.map(([joint, weight]) => [joint, weight / sum]);
  }

  function pixelsOf(data, width, height) {
    const format = ModelGranny1.numbers(data.slice(8, 12))[0], pixels = data.subarray(12), size = format === 6 ? 3 : 4;
    if ([0, 1, 6].includes(format)) return () => ModelTexture.unpackRaw(pixels, width, height, width * size, { bytes: size, shifts: [0, 8, 16, 24], bits: [8, 8, 8, format === 1 ? 8 : 0] });
    if (format > 7 && format < 11) return () => ModelTexture.unpackBlocks(pixels, width, height, format - 7);
    return null;
  }

  function oldCurve(degree, times, width, values) {
    if (!times.length || !(degree >= 0 && degree <= 3)) return null;
    return { degree, width, values, times: degree ? times : times.map((time, i) => i ? times[i - 1] + 1e-5 : time) };
  }

  function fromGranny1(file, name) {
    const { all, one, numbers, floats } = ModelGranny1, { main, texts } = file, model = empty(name);
    model.kind = 'grn';
    model.sourceFiles = [...new Set(texts.filter(text => /\.(max|ma|mb|xsi|blend|fbx)$/i.test(text)))];
    const objects = all(main, 0xf00).map(object => Object.fromEntries(all(object.items, 0xf01).map(entry => [texts[numbers(entry.data)[0]], texts[numbers(one(entry.items, 0xf02).data)[1]]])));
    const own = node => node.items.find(item => item.type === 0xf04), objectAt = number => objects[number - 1] ?? {}, slots = all(main, 0xb00).map(slot => objectAt(numbers(own(slot).data)[0]));
    const axes = one(file.about, 0x1002);
    if (axes) model.units = Math.max(...floats(axes.data).map(Math.abs)) || UNITS;
    const binding = one(main, 0xc00), order = binding ? numbers(one([binding], 0xc02).data) : [];
    model.bones = all(main, 0x506).map(({ data }, i) => {
      const parent = numbers(data.slice(0, 4))[0], values = [...floats(data.slice(4))];
      return { name: slots[order[i] - 1]?.__ObjectName ?? `Bone ${i + 1}`, parent: i ? parent : -1, position: values.slice(0, 3), rotation: values.slice(3, 7), scale: values.slice(7, 16) };
    });
    const about = object => ({ name: object.__ObjectName ?? '', file: object.__FileName ?? '' });
    model.textures = all(main, 0x301).map(node => {
      const picture = one([node], 0x303), [width, height] = numbers(picture.data.slice(0, 8)), { file: path, name: title } = about(objectAt(numbers(own(node)?.data ?? new Uint8Array(4))[0]));
      return { name: `${title || ModelImage.stem(path)}.bmp`, path, width, height, read: pixelsOf(picture.data, width, height) };
    });
    model.materials = all(main, 0xd00).map(node => {
      const [, texture] = numbers(one([node], 0xd03)?.data ?? new Uint8Array(12));
      return { name: about(objectAt(numbers(own(node)?.data ?? new Uint8Array(4))[0])).name || 'Material', texture: texture ? texture - 1 : null, colour: [1, 1, 1, 1] };
    });
    const links = binding ? all([binding], 0xc03) : [], looks = all(main, 0xe02);
    const meshOrder = links.map(entry => numbers(entry.data)[0] - 1);
    all(main, 0x601).forEach((node, index) => {
      const mesh = plainMesh(about(objectAt(numbers(own(node).data)[0])).name || `Mesh ${index + 1}`), points = floats(one([node], 0x801).data), normals = floats(one([node], 0x802)?.data ?? new Uint8Array()), places = one([node], 0x803);
      const across = places ? numbers(places.data.slice(0, 4))[0] : 3, uvs = places ? floats(places.data.slice(4)) : [], corners = numbers(one([node], 0x901).data);
      const link = links.find(entry => numbers(entry.data)[0] === index + 1), joints = link ? all([link], 0xc0a).map(entry => numbers(entry.data.slice(0, 4))[0]) : [], weights = [];
      const packed = one([node], 0x702)?.data;
      if (packed) {
        const view = new DataView(packed.buffer, packed.byteOffset, packed.byteLength);
        for (let at = 12, i = 0; i < view.getInt32(0, true); i++) {
          const count = view.getInt32(at, true), list = [];
          at += 4;
          for (let k = 0; k < count; k++, at += 8) list.push([joints[view.getInt32(at, true)] ?? 0, view.getFloat32(at + 4, true)]);
          weights.push(strongest(list));
        }
      }
      const known = new Map();
      const add = (point, normal, uv) => {
        const key = `${point} ${normal} ${uv}`;
        if (known.has(key)) return known.get(key);
        const at = mesh.positions.length / 3;
        known.set(key, at);
        mesh.positions.push(...points.slice(point * 3, point * 3 + 3));
        mesh.normals.push(...(normals.length ? normals.slice(normal * 3, normal * 3 + 3) : [0, 0, 1]));
        mesh.uvs.push(...(uv >= 0 && uvs.length ? uvs.slice(uv * across, uv * across + 2) : [0, 0]));
        for (const [joint, weight] of weights[point] ?? [[0, 1], [0, 0], [0, 0], [0, 0]]) {
          mesh.joints.push(joint);
          mesh.weights.push(weight);
        }
        return at;
      };
      const used = new Set(), face = (number, uv) => [0, 1, 2].map(i => add(corners[number * 6 + i], corners[number * 6 + 3 + i], uv?.[i] ?? -1));
      for (const part of looks) {
        const [target, material] = numbers(part.data);
        if ((meshOrder[target] ?? target) !== index) continue;
        const start = mesh.indices.length, list = numbers(one([part], 0xe06)?.data ?? new Uint8Array());
        for (let i = 1; i + 3 < list.length; i += 4) {
          used.add(list[i]);
          mesh.indices.push(...face(list[i], list.slice(i + 1, i + 4)));
        }
        mesh.groups.push({ material: material ? material - 1 : null, start, count: mesh.indices.length - start });
      }
      const start = mesh.indices.length;
      for (let i = 0; i < corners.length / 6; i++) if (!used.has(i)) mesh.indices.push(...face(i));
      if (mesh.indices.length > start) mesh.groups.push({ material: null, start, count: mesh.indices.length - start });
      const groups = mesh.groups.filter(group => group.count);
      const generic = group => {
        const material = model.materials[group.material];
        return group.material === null || material && material.texture === null && /^material$/i.test(material.name);
      };
      mesh.helper = groups.length > 1 && groups.some(group => group.material === null) && groups.every(generic);
      model.meshes.push(checked(mesh));
    });
    const tracks = new Map(), moves = all(main, 0x1204);
    let duration = 0, placed = false;
    for (const { data } of moves) {
      const head = numbers(data.slice(0, 52)), values = floats(data.slice(52)), counts = head.slice(6, 9);
      let at = 0;
      const times = counts.map(count => values.slice(at, at += count));
      const track = Object.fromEntries(['position', 'rotation', 'scale'].map((part, i) => [part, oldCurve(head[3 + i], times[i], [3, 4, 9][i], values.slice(at, at += counts[i] * [3, 4, 9][i]))]));
      duration = Math.max(duration, ...times.map(list => list[list.length - 1]).filter(Number.isFinite));
      placed ||= counts[0] > 0;
      if (counts.some(count => count > 0)) tracks.set(slots[head[0] - 1]?.__ObjectName ?? `Bone ${head[0]}`, track);
    }
    if (!placed) tracks.clear();
    if (moves.length) model.animations.push({ name, duration, tracks });
    return model;
  }

  const SCALES = [1.4142135, 0.70710677, 0.35355338, 0.35355338, 0.35355338, 0.17677669, 0.17677669, 0.17677669], OFFSETS = [-0.70710677, -0.35355338, -0.53033006, -0.17677669, 0.17677669, -0.17677669, -0.088388346, 0];

  function smallRotations(packed, count, table, most) {
    const pick = (list, i) => list[table >> i * 4 & 7] * (table >> i * 4 & 8 ? -1 : 1), top = most + 1;
    return Array.from({ length: count }, (_, i) => {
      const [a, b, c] = packed.slice(count + i * 3, count + i * 3 + 3), missing = (b & top ? 2 : 0) | (c & top ? 1 : 0), out = [0, 0, 0, 0];
      [a, b, c].forEach((value, k) => {
        const at = missing + 1 + k & 3;
        out[at] = (value & most) * pick(SCALES, at) / most + pick(OFFSETS, at);
      });
      out[missing] = Math.sqrt(Math.max(0, 1 - out[0] ** 2 - out[1] ** 2 - out[2] ** 2 - out[3] ** 2)) * (a & top ? -1 : 1);
      return out;
    }).flat();
  }

  function curveOf(curve, width) {
    const listOf = rows => rows?.count ? Array.from(Object.values(ModelGranny2.columns(rows))[0].values) : [];
    if (!curve) return null;
    if (curve.Knots && !curve.CurveData) {
      const times = listOf(curve.Knots), values = listOf(curve.Controls);
      return times.length ? { degree: curve.Degree, times, values, width } : null;
    }
    const data = curve.CurveData?.value;
    if (!data) return null;
    const { Format: format, Degree: degree } = Object.values(data)[0], constant = values => ({ degree: 0, times: [0], values, width }), list = values => Array.isArray(values) ? values : listOf(values);
    if (format === 2) return null;
    if (format === 0) {
      const values = listOf(data.Controls);
      return { degree, times: Array.from({ length: values.length / width }, (_, i) => i / 30), values, width };
    }
    if (format === 1) return { degree, times: listOf(data.Knots), values: listOf(data.Controls), width };
    if (format < 6) return constant(list(data.Controls));
    const packed = listOf(data.KnotsControls);
    if (format === 8 || format === 9) {
      const count = packed.length / 4;
      return { degree, times: packed.slice(0, count).map(value => value / data.OneOverKnotScale), values: smallRotations(packed, count, data.ScaleOffsetTableEntries, format === 8 ? 0x7fff : 0x7f), width };
    }
    const view = new DataView(new ArrayBuffer(4));
    view.setUint32(0, (data.OneOverKnotScaleTrunc ?? 0) * 65536);
    const speed = format === 16 ? 1 : view.getFloat32(0) || 1, pairs = list(data.ControlScaleOffsets), scales = list(data.ControlScales ?? (pairs.length ? pairs.slice(0, width) : [data.ControlScale])), offsets = list(data.ControlOffsets ?? (pairs.length ? pairs.slice(width) : [data.ControlOffset]));
    const across = format > 15 || format === 12 || format === 14 ? 1 : scales.length, count = packed.length / (across + 1), values = [];
    for (let i = 0; i < count; i++) {
      const parts = scales.map((scale, k) => packed[count + i * across + (across === 1 ? 0 : k)] * scale + offsets[k]);
      if (width === 9 && parts.length < 9) values.push(parts[0], 0, 0, 0, parts[1] ?? parts[0], 0, 0, 0, parts[2] ?? parts[0]);
      else values.push(...parts);
    }
    return { degree, times: packed.slice(0, count).map(value => value / speed), values, width };
  }

  function pictureOf(texture) {
    const level = texture.Images?.[0]?.MIPLevels?.[0], data = level?.Pixels?.bytes ?? level?.PixelBytes?.bytes, { Width: width, Height: height, Encoding: encoding, SubFormat: format, Layout: layout } = texture;
    if (!data?.length) return null;
    return () => {
      if (encoding === 1) return ModelTexture.unpackRaw(data, width, height, level.Stride, { bytes: layout.BytesPerPixel, shifts: layout.ShiftForComponent, bits: layout.BitsForComponent });
      if (encoding === 2) return ModelTexture.unpackBlocks(data, width, height, format);
      if (encoding === 3) return ModelTexture.unpackBink(data, width, height, format);
      throw new Error('This texture is stored in a way that cannot be read.');
    };
  }

  function textureOf(material, seen = new Set()) {
    if (!material || seen.has(material)) return null;
    seen.add(material);
    if (material.Texture) return material.Texture;
    const maps = [...material.Maps ?? []].sort((a, b) => /diffuse/i.test(b.Usage ?? '') - /diffuse/i.test(a.Usage ?? ''));
    return maps.map(map => textureOf(map.Map, seen)).find(Boolean) ?? null;
  }

  // Files can also have models that only hold the helpers of 3ds Max, such as "IK Chain04" in Cars.
  function mainModel(sources) {
    const sizes = sources.map(source => source.MeshBindings?.length ?? 0);
    return Math.max(0, sizes.indexOf(Math.max(0, ...sizes)));
  }

  function fromGranny2(file, name, modelIndex = null) {
    const { root } = file, model = empty(name), used = [];
    model.kind = 'gr2';
    model.sourceFiles = root.FromFileName ? [root.FromFileName] : [];
    model.sourceTool = root.ArtToolInfo?.FromArtToolName || '';
    model.exporter = root.ExporterInfo?.ExporterName || '';
    if (root.ArtToolInfo?.UpVector) model.axes = { right: [...root.ArtToolInfo.RightVector], up: [...root.ArtToolInfo.UpVector], back: [...root.ArtToolInfo.BackVector] };
    const sources = (root.Models ?? []).filter(Boolean);
    const source = sources[modelIndex ?? mainModel(sources)], skeleton = source?.Skeleton ?? root.Skeletons?.find(Boolean);
    model.placement = source?.InitialPlacement;
    model.group = source?.Name ?? root.TrackGroups?.[0]?.Name;
    model.bones = (skeleton?.Bones ?? []).map(({ Name: title, ParentIndex: parent, Transform: { position, rotation, scale }, LocalTransform }) => ({ name: title, parent, position: [...(LocalTransform?.position ?? position)], rotation: [...rotation], scale: [...scale] }));
    model.bones.forEach((bone, i) => {
      const stored = skeleton.Bones[i].InverseWorldTransform, start = bone.parent < 0 && stored ? ModelMath.invert(Array.from(stored)) : null;
      if (start?.every(Number.isFinite) && ModelMath.length(start.slice(0, 11)) > 0 && start.some((value, k) => Math.abs(value - ModelMath.matrixOf(bone)[k]) > 0.01)) Object.assign(bone, ModelMath.split(start));
    });
    const at = new Map(model.bones.map((bone, i) => [bone.name, i]));
    model.textures = (root.Textures ?? []).map(texture => ({ name: nameOf(texture.FromFileName ?? '') || 'Texture', path: texture.FromFileName, width: texture.Width, height: texture.Height, read: pictureOf(texture) }));
    const materialAt = material => {
      if (!material) return null;
      const known = used.indexOf(material);
      if (known >= 0) return known;
      const texture = root.Textures.indexOf(textureOf(material));
      model.materials.push({ name: material.Name ?? 'Material', texture: texture < 0 ? null : texture, colour: [1, 1, 1, 1] });
      return used.push(material) - 1;
    };
    const meshes = source ? source.MeshBindings.map(binding => binding.Mesh) : skeleton ? root.Meshes : [];
    for (const item of meshes.filter(Boolean)) {
      const rows = item.PrimaryVertexData?.Vertices?.rows, shape = item.PrimaryTopology;
      if (!rows?.count || !shape) continue;
      const mesh = plainMesh(item.Name ?? 'Mesh'), columns = ModelGranny2.columns(rows), bound = item.BoneBindings.map(binding => at.get(binding.BoneName) ?? 0), { count } = rows;
      const uv = columns.TextureCoordinates0 ?? Object.entries(columns).find(([title]) => title.startsWith('TextureCoordinates'))?.[1];
      mesh.positions = Array.from(columns.Position.values);
      mesh.normals = columns.Normal ? Array.from(columns.Normal.values) : [];
      for (let i = 0; i < count; i++) {
        mesh.uvs.push(...(uv ? uv.values.subarray(i * uv.width, i * uv.width + 2) : [0, 0]));
        const weights = columns.BoneWeights, list = weights ? Array.from({ length: weights.width }, (_, k) => [bound[columns.BoneIndices.values[i * weights.width + k]] ?? 0, weights.values[i * weights.width + k]]) : [[bound[0] ?? 0, 1]];
        for (const [joint, weight] of strongest(list)) {
          mesh.joints.push(joint);
          mesh.weights.push(weight);
        }
      }
      mesh.indices = Array.from(Object.values(ModelGranny2.columns(shape.Indices?.count ? shape.Indices : shape.Indices16))[0].values, value => value < 0 ? value + 65536 : value);
      const groups = shape.Groups?.count ? ModelGranny2.columns(shape.Groups) : null;
      for (let i = 0; i < (groups ? shape.Groups.count : 1); i++) {
        const material = item.MaterialBindings[groups ? groups.MaterialIndex.values[i] : 0]?.Material;
        mesh.groups.push({ material: materialAt(material), start: groups ? groups.TriFirst.values[i] * 3 : 0, count: groups ? groups.TriCount.values[i] * 3 : mesh.indices.length });
      }
      if (!mesh.normals.length) mesh.normals = makeNormals(checked(mesh));
      const frames = (item.MorphTargets ?? []).map(target => target?.VertexData?.Vertices?.rows);
      if (frames.length && frames.every(frame => frame?.count === count)) {
        const known = new Map();
        mesh.shapes = { count: frames.length, at: i => {
          if (!known.has(i)) {
            const { Position: place, Normal: normal } = ModelGranny2.columns(frames[i]);
            known.set(i, { positions: Array.from(place.values), normals: normal ? Array.from(normal.values) : mesh.normals });
          }
          return known.get(i);
        } };
      }
      model.meshes.push(checked(mesh));
    }
    model.animations = (root.Animations ?? []).filter(Boolean).map((animation, i) => {
      const tracks = new Map(), groups = animation.TrackGroups?.filter(Boolean) ?? [], group = groups.find(item => item.Name === model.group) ?? groups[0];
      for (const track of group?.TransformTracks ?? []) tracks.set(track.Name, { position: curveOf(track.PositionCurve, 3), rotation: curveOf(track.OrientationCurve, 4), scale: curveOf(track.ScaleShearCurve, 9) });
      const texts = (group?.TextTracks ?? []).flatMap(track => (track.Entries?.rows ?? track.Entries ?? []).map(entry => ({ time: entry.TimeStamp, text: entry.Text })));
      return { name: i ? `${name} ${i + 1}` : name, duration: animation.Duration, tracks, texts };
    });
    return model;
  }

  function makeNormals({ positions, indices, raw = false }) {
    const { cross, unit } = ModelMath, normals = new Array(positions.length).fill(0), pointAt = i => positions.slice(i * 3, i * 3 + 3);
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = indices.slice(i, i + 3), p = pointAt(a), side = q => q.map((value, k) => value - p[k]), normal = cross(side(pointAt(b)), side(pointAt(c)));
      for (const corner of [a, b, c]) normal.forEach((value, k) => { normals[corner * 3 + k] += value; });
    }
    if (raw) return normals;
    for (let i = 0; i < normals.length; i += 3) unit(normals.slice(i, i + 3)).forEach((value, k) => { normals[i + k] = value; });
    return normals;
  }

  return { version: 56, checked, UNITS, AXES, empty, plainMesh, strongest, nameOf, makeNormals, mainModel, fromGranny1, fromGranny2 };
})();
