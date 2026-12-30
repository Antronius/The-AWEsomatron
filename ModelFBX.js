const ModelFBX = (() => {
  const { multiply, invert, matrixOf, turn, worlds: worldsOf, MATRIX, NONE } = ModelMath;
  const SECOND = 46186158000, SENTINEL = 13, HEAD = 'Kaydara FBX Binary  ', FILE_ID = [0x28, 0xb3, 0x2a, 0xeb, 0xb6, 0x24, 0xcc, 0xc2, 0xbf, 0xc8, 0xb0, 0x2a, 0xa9, 0x2b, 0xfc, 0xf1], FOOT = [0xfa, 0xbc, 0xab, 0x09, 0xd0, 0xc8, 0xd4, 0x66, 0xb1, 0x76, 0xfb, 0x83, 0x1c, 0xf7, 0x26, 0x7e], TAIL = [0xf8, 0x5a, 0x8c, 0x6a, 0xde, 0xf5, 0xd9, 0x7e, 0xec, 0xe9, 0x0c, 0xe3, 0x75, 0x8f, 0x29, 0x0b];
  const ORDERS = ['XYZ', 'XZY', 'YZX', 'YXZ', 'ZXY', 'ZYX'], DEGREE = Math.PI / 180, clean = name => (name || 'Unnamed').replace(/[\0\x01]/g, '');

  const isFBX = bytes => String.fromCharCode(...bytes.subarray(0, 18)) === HEAD.slice(0, 18) || /^\s*(;|FBXHeaderExtension)/.test(new TextDecoder().decode(bytes.subarray(0, 200)));

  function anglesOf(rotation, near = [0, 0, 0]) {
    const m = turn(rotation), side = Math.atan2(-m[2], Math.hypot(m[0], m[1])), last = Math.atan2(m[1], m[0]), first = [Math.atan2(Math.sin(last) * m[6] - Math.cos(last) * m[7], Math.cos(last) * m[4] - Math.sin(last) * m[3]), side, last], second = [first[0] + Math.PI, Math.PI - first[1], first[2] + Math.PI];
    const closest = angles => angles.map((angle, k) => {
      const degrees = angle / DEGREE;
      return degrees + Math.round((near[k] - degrees) / 360) * 360;
    }), options = [closest(first), closest(second)], far = angles => angles.reduce((sum, angle, k) => sum + Math.abs(angle - near[k]), 0);
    return far(options[1]) < far(options[0]) - 1e-6 ? options[1] : options[0];
  }

  function encode(nodes) {
    const encoder = new TextEncoder(), pieces = [];
    let at = 0;
    const put = bytes => {
      pieces.push(bytes);
      at += bytes.length;
    };
    const small = (size, set) => {
      const out = new Uint8Array(size);
      set(new DataView(out.buffer), out);
      return out;
    };
    const pack = value => {
      if (typeof value === 'string') {
        const letters = encoder.encode(value);
        return ModelGranny1.join([small(5, (view, out) => {
          out[0] = 83;
          view.setUint32(1, letters.length, true);
        }), letters]);
      }
      const [type, content] = value, plain = { I: [4, 'setInt32'], L: [8, 'setBigInt64'], D: [8, 'setFloat64'], F: [4, 'setFloat32'] }[type];
      if (plain) return small(1 + plain[0], (view, out) => {
        out[0] = type.charCodeAt(0);
        view[plain[1]](1, type === 'L' ? BigInt(content) : content, true);
      });
      if (type === 'R') return ModelGranny1.join([small(5, (view, out) => {
        out[0] = 82;
        view.setUint32(1, content.length, true);
      }), Uint8Array.from(content)]);
      const list = type === 'l' ? BigInt64Array.from(content, value => BigInt(value)) : { d: Float64Array, f: Float32Array, i: Int32Array }[type].from(content), bytes = new Uint8Array(list.buffer);
      return ModelGranny1.join([small(13, (view, out) => {
        out[0] = type.charCodeAt(0);
        view.setUint32(1, list.length, true);
        view.setUint32(9, bytes.length, true);
      }), bytes]);
    };
    const add = ([name, values, children], last) => {
      const packed = values.map(pack), size = packed.reduce((sum, item) => sum + item.length, 0), head = new Uint8Array(13), view = new DataView(head.buffer);
      view.setUint32(4, values.length, true);
      view.setUint32(8, size, true);
      head[12] = name.length;
      put(head);
      put(encoder.encode(name));
      packed.forEach(put);
      children?.forEach((child, i) => add(child, i === children.length - 1));
      if (children?.length || !values.length && !last || name === 'AnimationStack' || name === 'AnimationLayer') put(new Uint8Array(SENTINEL));
      view.setUint32(0, at, true);
    };
    put(small(27, (view, out) => {
      out.set(encoder.encode(HEAD));
      out[21] = 0x1a;
      view.setUint32(23, 7400, true);
    }));
    nodes.forEach(node => add(node, false));
    put(new Uint8Array(SENTINEL));
    put(Uint8Array.from(FOOT));
    put(new Uint8Array(4));
    put(new Uint8Array(16 - at % 16));
    put(small(124, view => view.setUint32(0, 7400, true)));
    put(Uint8Array.from(TAIL));
    return ModelGranny1.join(pieces);
  }

  const I = value => ['I', value], D = value => ['D', value], L = value => ['L', value];
  const property = (name, type, extra, flags, ...values) => ['P', [name, type, extra, flags, ...values]];
  const vector = (name, values, flags = 'A') => property(name, name, '', flags, ...values.map(D));

  function axisOf(vector) {
    const at = vector.map(Math.abs).indexOf(Math.max(...vector.map(Math.abs)));
    return [at, vector[at] < 0 ? -1 : 1];
  }

  async function write(model, animations, { helpers = false } = {}) {
    const objects = [], links = [], { bones } = model, { rest, frames } = ModelScene.posesFor(bones, animations), world = worldsOf(bones.map((bone, i) => ({ ...bone, ...rest[i] })));
    let next = 1000000;
    const add = (kind, name, type, children, group = kind) => {
      const id = ++next;
      objects.push([kind, [L(id), `${clean(name)}\0\x01${group}`, type], children]);
      return id;
    };
    const link = (child, parent, slot) => links.push(['C', [slot ? 'OP' : 'OO', L(child), L(parent), ...(slot ? [slot] : [])]]);
    const place = ({ position, rotation, scale }) => [vector('Lcl Translation', position), vector('Lcl Rotation', anglesOf(rotation)), vector('Lcl Scaling', [scale[0], scale[4], scale[8]])];
    const boneIds = bones.map((bone, i) => {
      const parent = bones[bone.parent], id = add('Model', bone.name, 'LimbNode', [['Version', [I(232)]], ['Properties70', [], [property('RotationActive', 'bool', '', '', I(1)), property('InheritType', 'enum', '', '', I(1)), ...place(rest[i])]], ['Shading', [I(1)]], ['Culling', ['CullingOff']]]);
      const attribute = add('NodeAttribute', bone.name, 'LimbNode', [['TypeFlags', ['Skeleton']], ['Properties70', [], [property('Size', 'double', 'Number', '', D(parent ? 3 : 1))]]]);
      link(attribute, id);
      return id;
    });
    bones.forEach((bone, i) => link(boneIds[i], bone.parent < 0 ? 0 : boneIds[bone.parent]));
    const drawn = model.meshes.filter(ModelBuild.isDrawn), meshes = helpers || !drawn.length ? model.meshes : drawn, posed = [...boneIds.map((id, i) => [id, world[i]])], lookIds = new Map(), pictureIds = new Map();
    const lookFor = async at => {
      if (lookIds.has(at)) return lookIds.get(at);
      const { name, colour, texture: number } = model.materials[at], texture = model.textures[number], id = add('Material', name, '', [['Version', [I(102)]], ['ShadingModel', ['Lambert']], ['MultiLayer', [I(0)]], ['Properties70', [], [property('DiffuseColor', 'Color', '', 'A', ...(texture?.read ? [1, 1, 1] : colour.slice(0, 3)).map(D)), property('DiffuseFactor', 'Number', '', 'A', D(1)), property('Opacity', 'double', 'Number', '', D(1))]]]);
      lookIds.set(at, id);
      if (!texture?.read) return id;
      if (!pictureIds.has(texture)) {
        const title = ModelImage.stem(texture.name), file = `${title}.png`, picture = await ModelImage.toPNG({ ...texture, data: texture.read() });
        const video = add('Video', title, 'Clip', [['Type', ['Clip']], ['Properties70', [], [property('Path', 'KString', 'XRefUrl', '', file)]], ['UseMipMap', [I(0)]], ['Filename', [file]], ['RelativeFilename', [file]], ['Content', [['R', picture]]]]);
        const image = add('Texture', title, '', [['Type', ['TextureVideoClip']], ['Version', [I(202)]], ['TextureName', [`${title}\0\x01Texture`]], ['Media', [`${title}\0\x01Video`]], ['FileName', [file]], ['RelativeFilename', [file]], ['Properties70', [], [property('UVSet', 'KString', '', '', 'UVMap'), property('UseMaterial', 'bool', '', '', I(1))]]]);
        link(video, image);
        pictureIds.set(texture, image);
      }
      link(pictureIds.get(texture), id, 'DiffuseColor');
      return id;
    };
    for (const mesh of meshes) {
      const groups = mesh.groups.filter(group => group.count);
      if (!groups.length) continue;
      const used = [...new Set(groups.map(group => group.material))], order = groups.flatMap(group => mesh.indices.slice(group.start, group.start + group.count)), layer = (name, extra) => [name, [I(0)], [['Version', [I(101)]], ['Name', [name.endsWith('UV') ? 'UVMap' : '']], ...extra]];
      const geometry = add('Geometry', mesh.name, 'Mesh', [
        ['GeometryVersion', [I(124)]], ['Vertices', [['d', mesh.positions]]], ['PolygonVertexIndex', [['i', order.map((corner, i) => i % 3 === 2 ? -corner - 1 : corner)]]],
        layer('LayerElementNormal', [['MappingInformationType', ['ByPolygonVertex']], ['ReferenceInformationType', ['Direct']], ['Normals', [['d', order.flatMap(corner => mesh.normals.slice(corner * 3, corner * 3 + 3))]]]]),
        layer('LayerElementUV', [['MappingInformationType', ['ByPolygonVertex']], ['ReferenceInformationType', ['IndexToDirect']], ['UV', [['d', mesh.uvs.map((value, i) => i % 2 ? 1 - value : value)]]], ['UVIndex', [['i', order]]]]),
        layer('LayerElementMaterial', [['MappingInformationType', ['ByPolygon']], ['ReferenceInformationType', ['IndexToDirect']], ['Materials', [['i', groups.flatMap(group => new Array(group.count / 3).fill(used.indexOf(group.material)))]]]]),
        ['Layer', [I(0)], [['Version', [I(100)]], ...['LayerElementNormal', 'LayerElementUV', 'LayerElementMaterial'].map(type => ['LayerElement', [], [['Type', [type]], ['TypedIndex', [I(0)]]]])]]
      ]);
      const faces = ModelFaces.list(mesh);
      if (faces.length) {
        const blend = add('Deformer', mesh.name, 'BlendShape', [['Version', [I(100)]]]);
        link(blend, geometry);
        for (const face of faces) {
          const corners = mesh.positions.flatMap((_, i) => i % 3 || [0, 1, 2].every(k => Math.abs(face.positions[i + k] - mesh.positions[i + k]) < 1e-5) ? [] : [i / 3]), changes = (to, from) => corners.flatMap(corner => [0, 1, 2].map(k => to[corner * 3 + k] - from[corner * 3 + k]));
          const channel = add('Deformer', face.name, 'BlendShapeChannel', [['Version', [I(100)]], ['DeformPercent', [D(0)]], ['FullWeights', [['d', [100]]]]], 'SubDeformer'), target = add('Geometry', face.name, 'Shape', [['Version', [I(100)]], ['Indexes', [['i', corners]]], ['Vertices', [['d', changes(face.positions, mesh.positions)]]], ['Normals', [['d', changes(face.normals, mesh.normals)]]]]);
          link(channel, blend);
          link(target, channel);
        }
      }
      const id = add('Model', mesh.name, 'Mesh', [['Version', [I(232)]], ['Properties70', [], [property('InheritType', 'enum', '', '', I(1)), property('DefaultAttributeIndex', 'int', 'Integer', '', I(0)), ...place({ position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: NONE })]], ['Shading', [I(1)]], ['Culling', ['CullingOff']]]);
      link(id, 0);
      link(geometry, id);
      posed.push([id, MATRIX]);
      for (const material of used) if (material !== null) link(await lookFor(material), id);
      if (!bones.length) continue;
      const skin = add('Deformer', mesh.name, 'Skin', [['Version', [I(101)]], ['Link_DeformAcuracy', [D(50)]]]), pulls = new Map();
      link(skin, geometry);
      mesh.weights.forEach((weight, i) => {
        if (!weight) return;
        const joint = mesh.joints[i];
        if (!pulls.has(joint)) pulls.set(joint, [[], []]);
        pulls.get(joint)[0].push(i >> 2);
        pulls.get(joint)[1].push(weight);
      });
      for (const [joint, [corners, weights]] of pulls) {
        const cluster = add('Deformer', bones[joint].name, 'Cluster', [['Version', [I(100)]], ['UserData', ['', '']], ['Indexes', [['i', corners]]], ['Weights', [['d', weights]]], ['Transform', [['d', invert(world[joint])]]], ['TransformLink', [['d', world[joint]]]]], 'SubDeformer');
        link(cluster, skin);
        link(boneIds[joint], cluster);
      }
    }
    if (posed.length) add('Pose', 'BindPose', 'BindPose', [['Type', ['BindPose']], ['Version', [I(100)]], ['NbPoseNodes', [I(posed.length)]], ...posed.map(([id, matrix]) => ['PoseNode', [], [['Node', [L(id)]], ['Matrix', [['d', matrix]]]]])]);
    const takes = [], end = seconds => Math.round(seconds * SECOND);
    for (const animation of animations) {
      const stop = property('LocalStop', 'KTime', 'Time', '', L(end(animation.duration))), stack = add('AnimationStack', animation.name, '', [['Properties70', [], [stop, property('ReferenceStop', 'KTime', 'Time', '', L(end(animation.duration)))]]], 'AnimStack'), base = add('AnimationLayer', 'BaseLayer', '', [], 'AnimLayer'), { times, poses } = frames(animation);
      link(base, stack);
      poses.forEach((list, i) => {
        if (!list) return;
        let angles = [0, 0, 0];
        const turns = list.map(pose => (angles = anglesOf(pose.rotation, angles))), marks = (list.length > 1 ? times : [0]).map(end);
        for (const [slot, short, values] of [['Lcl Translation', 'T', list.map(pose => pose.position)], ['Lcl Rotation', 'R', turns], ['Lcl Scaling', 'S', list.map(({ scale }) => [scale[0], scale[4], scale[8]])]]) {
          const node = add('AnimationCurveNode', short, '', [['Properties70', [], ['X', 'Y', 'Z'].map((axis, k) => property(`d|${axis}`, 'Number', '', 'A', D(values[0][k])))]], 'AnimCurveNode');
          link(node, base);
          link(node, boneIds[i], slot);
          ['X', 'Y', 'Z'].forEach((axis, k) => {
            const curve = add('AnimationCurve', '', '', [['Default', [D(values[0][k])]], ['KeyVer', [I(4008)]], ['KeyTime', [['l', marks]]], ['KeyValueFloat', [['f', values.map(value => value[k])]]], ['KeyAttrFlags', [['i', [0x4]]]], ['KeyAttrDataFloat', [['f', [0, 0, 0, 0]]]], ['KeyAttrRefCount', [['i', [marks.length]]]]], 'AnimCurve');
            link(curve, node, `d|${axis}`);
          });
        }
      });
      takes.push(['Take', [clean(animation.name)], [['FileName', [`${clean(animation.name)}.tak`]], ['LocalTime', [L(0), L(end(animation.duration))]], ['ReferenceTime', [L(0), L(end(animation.duration))]]]]);
    }
    const [up, upSign] = axisOf(model.axes.up), [front, frontSign] = axisOf(model.axes.back), [coord, coordSign] = axisOf(model.axes.right), counts = new Map(), int = (name, value) => property(name, 'int', 'Integer', '', I(value));
    for (const [kind] of objects) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    const stamp = Object.entries({ Version: 1000, Year: 1970, Month: 1, Day: 1, Hour: 10, Minute: 0, Second: 0, Millisecond: 0 }).map(([name, value]) => [name, [I(value)]]), info = ['Title', 'Subject', 'Author', 'Keywords', 'Revision', 'Comment'].map(name => [name, ['']]), unit = 100 / model.units;
    return encode([
      ['FBXHeaderExtension', [], [['FBXHeaderVersion', [I(1003)]], ['FBXVersion', [I(7400)]], ['EncryptionType', [I(0)]], ['CreationTimeStamp', [], stamp], ['Creator', ['The AWEsomatron']], ['SceneInfo', ['GlobalInfo\0\x01SceneInfo', 'UserData'], [['Type', ['UserData']], ['Version', [I(100)]], ['MetaData', [], [['Version', [I(100)]], ...info]]]]]],
      ['FileId', [['R', FILE_ID]]], ['CreationTime', ['1970-01-01 10:00:00:000']], ['Creator', ['The AWEsomatron']],
      ['GlobalSettings', [], [['Version', [I(1000)]], ['Properties70', [], [int('UpAxis', up), int('UpAxisSign', upSign), int('FrontAxis', front), int('FrontAxisSign', frontSign), int('CoordAxis', coord), int('CoordAxisSign', coordSign), int('OriginalUpAxis', up), int('OriginalUpAxisSign', upSign), property('UnitScaleFactor', 'double', 'Number', '', D(unit)), property('OriginalUnitScaleFactor', 'double', 'Number', '', D(unit)), property('TimeMode', 'enum', '', '', I(6)), property('TimeSpanStart', 'KTime', 'Time', '', L(0)), property('TimeSpanStop', 'KTime', 'Time', '', L(end(animations[0]?.duration ?? 1))), property('CustomFrameRate', 'double', 'Number', '', D(30))]]]],
      ['Documents', [], [['Count', [I(1)]], ['Document', [L(999), 'Scene', 'Scene'], [['Properties70', [], [property('ActiveAnimStackName', 'KString', '', '', clean(animations[0]?.name ?? ''))]], ['RootNode', [L(0)]]]]]],
      ['References', []],
      ['Definitions', [], [['Version', [I(100)]], ['Count', [I(objects.length + 1)]], ['ObjectType', ['GlobalSettings'], [['Count', [I(1)]]]], ...[...counts].map(([kind, count]) => ['ObjectType', [kind], [['Count', [I(count)]]]])]],
      ['Objects', [], objects], ['Connections', [], links], ['Takes', [], [['Current', [clean(animations[0]?.name ?? '')]], ...takes]]
    ]);
  }

  async function decodeBinary(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), version = view.getUint32(23, true), wide = version >= 7500, waiting = [], decoder = new TextDecoder(), size = wide ? 25 : 13;
    const whole = at => wide ? Number(view.getBigUint64(at, true)) : view.getUint32(at, true), kinds = { f: Float32Array, d: Float64Array, l: BigInt64Array, i: Int32Array, b: Uint8Array, c: Uint8Array };
    const node = start => {
      const step = wide ? 8 : 4, end = whole(start), count = whole(start + step), length = whole(start + step * 2), named = bytes[start + step * 3], name = decoder.decode(bytes.subarray(start + size, start + size + named)), values = [], items = [];
      if (!end) return null;
      let at = start + size + named;
      for (let i = 0, stop = at + length; i < count && at < stop; i++) {
        const type = String.fromCharCode(bytes[at++]);
        if (type === 'S' || type === 'R') {
          const long = view.getUint32(at, true), data = bytes.slice(at + 4, at + 4 + long);
          values.push(type === 'S' ? decoder.decode(data) : data);
          at += 4 + long;
        } else if (kinds[type]) {
          const count = view.getUint32(at, true), packed = view.getUint32(at + 4, true), long = view.getUint32(at + 8, true), data = bytes.slice(at + 12, at + 12 + long), place = values.push(null) - 1, fill = raw => { values[place] = new kinds[type](raw.slice().buffer, 0, count); };
          if (packed) {
            const job = new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then(raw => fill(new Uint8Array(raw)));
            job.catch(() => null);
            waiting.push(job);
          }
          else fill(data);
          at += 12 + long;
        } else {
          const [long, method] = { Y: [2, 'getInt16'], C: [1, 'getInt8'], B: [1, 'getInt8'], I: [4, 'getInt32'], F: [4, 'getFloat32'], D: [8, 'getFloat64'], L: [8, 'getBigInt64'] }[type] ?? [];
          if (!long) throw new Error('This FBX file is damaged.');
          const value = view[method](at, true);
          values.push(type === 'L' ? String(value) : value);
          at += long;
        }
      }
      while (at < end - size) {
        const item = node(at);
        if (!item) break;
        items.push(item);
        at = item.end;
      }
      return { name, values, items, end };
    };
    const list = [];
    for (let at = 27; at + size < bytes.length;) {
      const item = node(at);
      if (!item) break;
      list.push(item);
      at = item.end;
    }
    await Promise.all(waiting);
    return { version, list };
  }

  function decodeText(text) {
    const pattern = /;[^\n]*|"((?:[^"])*)"|([A-Za-z_][\w|]*)\s*:|([{},])|(\*?[^\s{},:;"]+)/g, tokens = [];
    for (let match; (match = pattern.exec(text));) {
      if (match[0][0] === ';') continue;
      if (match[1] !== undefined) tokens.push(['text', match[1].replace(/&quot;/g, '"')]);
      else if (match[2]) tokens.push(['name', match[2]]);
      else tokens.push([match[3] ? 'mark' : 'word', match[3] ?? match[4]]);
    }
    let at = 0;
    const block = () => {
      const items = [];
      while (at < tokens.length && tokens[at][1] !== '}') {
        const [kind, name] = tokens[at++];
        if (kind !== 'name') continue;
        const item = { name, values: [], items: [] };
        while (at < tokens.length && tokens[at][0] !== 'name' && tokens[at][1] !== '}') {
          const [type, value] = tokens[at++];
          if (type === 'mark' && value === '{') {
            item.items = block();
            at++;
            break;
          }
          if (type === 'text') item.values.push(value);
          if (type === 'word' && value[0] !== '*') item.values.push(/^-?\d{10,}$/.test(value) ? value : Number.isNaN(Number(value)) ? value : Number(value));
        }
        if (item.items.length === 1 && item.items[0].name === 'a') item.values = [item.items[0].values];
        items.push(item);
      }
      return items;
    };
    const list = block(), version = list.find(item => item.name === 'FBXHeaderExtension')?.items.find(item => item.name === 'FBXVersion')?.values[0] ?? 0;
    return { version, list };
  }

  function eulerMatrix(angles, order) {
    const [x, y, z] = angles.map(angle => angle * DEGREE / 2), turns = { X: [Math.sin(x), 0, 0, Math.cos(x)], Y: [0, Math.sin(y), 0, Math.cos(y)], Z: [0, 0, Math.sin(z), Math.cos(z)] };
    return [...ORDERS[order] ?? 'XYZ'].reduce((matrix, axis) => multiply(matrixOf({ position: [0, 0, 0], rotation: turns[axis], scale: NONE }), matrix), MATRIX);
  }

  const shift = ([x, y, z]) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], stretch = ([x, y, z]) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1], chain = matrices => matrices.reduce(multiply);

  function curveOf(node) {
    const item = name => node.items.find(entry => entry.name === name)?.values[0], times = Array.from(item('KeyTime') ?? [], time => Number(time) / SECOND), values = Array.from(item('KeyValueFloat') ?? []), flags = Array.from(item('KeyAttrFlags') ?? []), extra = item('KeyAttrDataFloat') ?? [], counts = Array.from(item('KeyAttrRefCount') ?? []), kinds = counts.flatMap((count, i) => new Array(count).fill(i));
    return { times, at: time => {
      const last = times.length - 1;
      if (last < 0) return null;
      if (time <= times[0]) return values[0];
      if (time >= times[last]) return values[last];
      let i = 0;
      while (times[i + 1] <= time) i++;
      const flag = flags[kinds[i]] ?? 4, span = times[i + 1] - times[i], t = (time - times[i]) / span, rise = values[i + 1] - values[i];
      if (flag & 2) return flag & 0x100 ? values[i + 1] : values[i];
      if (!(flag & 8)) return values[i] + rise * t;
      const from = extra[kinds[i] * 4] * span, to = extra[kinds[i] * 4 + 1] * span;
      return (2 * t ** 3 - 3 * t * t + 1) * values[i] + (t ** 3 - 2 * t * t + t) * from + (3 * t * t - 2 * t ** 3) * values[i + 1] + (t ** 3 - t * t) * to;
    } };
  }

  async function read(bytes, load = async () => null) {
    const binary = String.fromCharCode(...bytes.subarray(0, 18)) === HEAD.slice(0, 18), { version, list } = binary ? await decodeBinary(bytes) : decodeText(new TextDecoder().decode(bytes));
    if (version < 7000) throw new Error('This FBX file is too old. Save it as FBX 2011 or newer.');
    const part = name => list.find(item => item.name === name)?.items ?? [], child = (node, name) => node.items.find(item => item.name === name), first = (node, name) => child(node, name)?.values[0];
    const settingsOf = node => new Map((child(node, 'Properties70')?.items ?? []).map(({ values }) => [values[0], values.slice(4)])), settings = settingsOf({ items: part('GlobalSettings') }), number = (map, name, other) => Number(map.get(name)?.[0] ?? other), three = (map, name, other) => map.get(name)?.slice(0, 3).map(Number) ?? other;
    const line = (name, axis, sign) => [0, 1, 2].map(i => i === number(settings, `${name}Axis`, axis) ? number(settings, `${name}AxisSign`, sign) : 0), right = line('Coord', 0, 1), up = line('Up', 1, 1), front = line('Front', 2, 1);
    const [imageX, imageY, imageZ] = [0, 1, 2].map(i => [right[i], -front[i], up[i]]), notes = [];
    const scene = { rest: new Map(), axes: { right: imageX, up: imageY, back: imageZ }, scale: number(settings, 'UnitScaleFactor', 1) / 100 * ModelFiles.UNITS, nodes: [], shapes: [], materials: [], textures: [], animations: [], notes };
    const objects = new Map(), above = new Map(), below = new Map();
    for (const node of part('Objects')) objects.set(String(node.values[0]), { kind: node.name, id: String(node.values[0]), name: String(node.values[1] ?? '').split('\0')[0].split('::').pop(), type: node.values[2], node, settings: settingsOf(node) });
    for (const { values: [, from, to, slot = ''] } of part('Connections')) {
      const child = objects.get(String(from)), parent = objects.get(String(to));
      if (!child) continue;
      if (parent) below.set(parent.id, [...below.get(parent.id) ?? [], { item: child, slot }]);
      above.set(child.id, [...above.get(child.id) ?? [], { item: parent, slot }]);
    }
    const under = (item, kind, type) => (below.get(item.id) ?? []).filter(({ item: other }) => other.kind === kind && (!type || other.type === type)).map(({ item: other }) => other);
    const models = [...objects.values()].filter(item => item.kind === 'Model'), at = new Map(models.map((item, i) => [item.id, i]));
    const poseOf = (item, moves, time) => {
      const { settings: own } = item, order = number(own, 'RotationOrder', 0), pick = (name, slot, other) => {
        const start = three(own, name, other);
        return moves?.[slot] ? start.map((value, k) => moves[slot][k]?.at(time) ?? value) : start;
      }, zero = [0, 0, 0], pivot = three(own, 'RotationPivot', zero), scalePivot = three(own, 'ScalingPivot', zero), minus = values => values.map(value => -value);
      return chain([shift(pick('Lcl Translation', 'T', zero)), shift(three(own, 'RotationOffset', zero)), shift(pivot), eulerMatrix(three(own, 'PreRotation', zero), 0), eulerMatrix(pick('Lcl Rotation', 'R', zero), order), invert(eulerMatrix(three(own, 'PostRotation', zero), 0)), shift(minus(pivot)), shift(three(own, 'ScalingOffset', zero)), shift(scalePivot), stretch(pick('Lcl Scaling', 'S', [1, 1, 1])), shift(minus(scalePivot))]);
    };
    scene.nodes = models.map(item => {
      const parent = (above.get(item.id) ?? []).find(({ item: other }) => other?.kind === 'Model')?.item;
      return { name: item.name, parent: parent ? at.get(parent.id) : -1, matrix: poseOf(item), bone: item.type === 'LimbNode' || item.type === 'Limb' };
    });
    for (const pose of [...objects.values()].filter(item => item.kind === 'Pose' && item.type === 'BindPose')) {
      for (const entry of pose.node.items.filter(item => item.name === 'PoseNode')) {
        const place = at.get(String(first(entry, 'Node')));
        if (scene.nodes[place]?.bone) scene.rest.set(place, Array.from(first(entry, 'Matrix'), Number));
      }
    }
    const looks = new Map(), pictures = new Map();
    const pictureOf = async texture => {
      if (pictures.has(texture.id)) return pictures.get(texture.id);
      const video = under(texture, 'Video')[0], paths = [texture, video].filter(Boolean).flatMap(({ node }) => ['RelativeFilename', 'FileName', 'Filename'].map(name => first(node, name))).filter(Boolean), name = paths[0]?.split(/[\\/]/).pop() || texture.name || 'texture', content = video && first(video.node, 'Content');
      let data = content instanceof Uint8Array && content.length ? content : typeof content === 'string' && content.length > 40 ? Uint8Array.from(atob(content), letter => letter.charCodeAt(0)) : null, place = null;
      data ??= await load(name);
      try {
        if (data) {
          const { width, height, data: pixels } = await ModelImage.decode(data);
          place = scene.textures.push({ name, width, height, read: () => pixels }) - 1;
        } else notes.push(`The texture "${name}" is not inside the FBX file, and it is not in the mod folder.`);
      } catch {
        notes.push(`The texture "${name}" cannot be read.`);
      }
      pictures.set(texture.id, place);
      return place;
    };
    const lookOf = async material => {
      if (!looks.has(material.id)) {
        const linked = (below.get(material.id) ?? []).filter(({ item }) => item.kind === 'Texture' || item.kind === 'LayeredTexture'), picked = (linked.find(({ slot }) => /^diffuse|basecolor|base_color/i.test(slot)) ?? linked.find(({ slot }) => /emissive|ambient/i.test(slot)))?.item, texture = picked?.kind === 'LayeredTexture' ? under(picked, 'Texture')[0] : picked;
        looks.set(material.id, scene.materials.push({ name: material.name || 'Material', texture: texture ? await pictureOf(texture) : null, colour: [...three(material.settings, 'DiffuseColor', three(material.settings, 'Diffuse', [0.8, 0.8, 0.8])), 1] }) - 1);
      }
      return looks.get(material.id);
    };
    let plain = null;
    for (const [node, item] of models.entries()) {
      for (const geometry of under(item, 'Geometry').filter(({ type }) => type === 'Mesh')) {
        const { node: body } = geometry, places = first(body, 'Vertices'), corners = Array.from(first(body, 'PolygonVertexIndex') ?? []);
        if (!places?.length || !corners.length) continue;
        const own = await Promise.all(under(item, 'Material').map(async material => await lookOf(material))), offset = chain([shift(three(item.settings, 'GeometricTranslation', [0, 0, 0])), eulerMatrix(three(item.settings, 'GeometricRotation', [0, 0, 0]), 0), stretch(three(item.settings, 'GeometricScaling', [1, 1, 1]))]), spin = invert(offset);
        const layer = (name, values, width, indexName) => {
          const element = child(body, name), data = element && first(element, values);
          if (!data) return null;
          const mapping = first(element, 'MappingInformationType'), indexed = first(element, 'ReferenceInformationType') !== 'Direct' ? first(element, indexName) : null;
          return (corner, point, polygon) => {
            let place = /^ByVert/.test(mapping) ? point : mapping === 'ByPolygon' ? polygon : mapping === 'AllSame' ? 0 : corner;
            if (indexed) place = indexed[place];
            return Array.from({ length: width }, (_, k) => Number(data[place * width + k] ?? 0));
          };
        };
        const normalAt = layer('LayerElementNormal', 'Normals', 3, 'NormalsIndex'), uvAt = layer('LayerElementUV', 'UV', 2, 'UVIndex'), lookLayer = child(body, 'LayerElementMaterial'), lookList = lookLayer && first(lookLayer, 'Materials'), single = !lookLayer || first(lookLayer, 'MappingInformationType') === 'AllSame';
        const skinItem = under(geometry, 'Deformer', 'Skin')[0], skin = skinItem ? { joints: [], binds: [] } : null, pulls = [];
        const keys = under(geometry, 'Deformer', 'BlendShape').flatMap(blend => under(blend, 'Deformer', 'BlendShapeChannel')).flatMap(channel => under(channel, 'Geometry', 'Shape').slice(-1).map(target => ({ name: channel.name.split(/[|.]/).pop() || target.name, at: new Map(Array.from(first(target.node, 'Indexes') ?? [], (point, i) => [Number(point), i])), values: first(target.node, 'Vertices') ?? [] })));
        for (const cluster of skinItem ? under(skinItem, 'Deformer', 'Cluster') : []) {
          const bone = under(cluster, 'Model')[0], indexes = first(cluster.node, 'Indexes'), weights = first(cluster.node, 'Weights');
          if (!bone || !indexes) continue;
          const joint = skin.joints.push(at.get(bone.id)) - 1, stored = first(cluster.node, 'Transform'), linked = first(cluster.node, 'TransformLink');
          if (linked) scene.rest.set(at.get(bone.id), Array.from(linked, Number));
          skin.binds.push(multiply(stored ? Array.from(stored) : invert(Array.from(linked)), offset));
          Array.from(indexes).forEach((point, i) => (pulls[point] ??= []).push([joint, Number(weights[i])]));
        }
        const shape = { name: item.name || geometry.name, node, skin: skin?.joints.length ? skin : null, positions: [], normals: [], uvs: [], indices: [], groups: [], influences: [], targets: keys.length ? keys.map(({ name }) => ({ name, moves: [] })) : undefined }, seen = new Map(), groups = new Map();
        const fixed = values => shape.skin ? values : ModelMath.point(offset, values), leaned = ([x, y, z]) => shape.skin ? [x, y, z] : ModelMath.unit([0, 1, 2].map(row => spin[row * 4] * x + spin[row * 4 + 1] * y + spin[row * 4 + 2] * z));
        const cornerAt = (corner, point, polygon) => {
          const normal = normalAt?.(corner, point, polygon) ?? [], uv = uvAt?.(corner, point, polygon) ?? [0, 1], key = `${point} ${normal} ${uv}`;
          if (!seen.has(key)) {
            seen.set(key, shape.positions.length / 3);
            shape.positions.push(...fixed([0, 1, 2].map(k => Number(places[point * 3 + k]))));
            if (normalAt) shape.normals.push(...leaned(normal));
            shape.uvs.push(uv[0], 1 - uv[1]);
            shape.influences.push(pulls[point] ?? []);
            keys.forEach((key, i) => {
              const place = key.at.get(point), change = place === undefined ? [0, 0, 0] : [0, 1, 2].map(k => Number(key.values[place * 3 + k]));
              shape.targets[i].moves.push(...(shape.skin ? change : ModelMath.direction(offset, change)));
            });
          }
          return seen.get(key);
        };
        for (let start = 0, polygon = 0, i = 0; i < corners.length; i++) {
          if (corners[i] >= 0) continue;
          const face = Array.from({ length: i - start + 1 }, (_, k) => cornerAt(start + k, corners[start + k] < 0 ? -corners[start + k] - 1 : corners[start + k], polygon)), material = own[lookList ? Number(lookList[single ? 0 : polygon] ?? 0) : 0] ?? (plain ??= scene.materials.push({ name: 'Material', texture: null, colour: [0.8, 0.8, 0.8, 1] }) - 1);
          if (!groups.has(material)) groups.set(material, []);
          for (let k = 2; k < face.length; k++) groups.get(material).push(face[0], face[k - 1], face[k]);
          start = i + 1;
          polygon++;
        }
        for (const [material, indices] of groups) {
          shape.groups.push({ material, start: shape.indices.length, count: indices.length });
          for (const index of indices) shape.indices.push(index);
        }
        if (shape.indices.length) scene.shapes.push(shape);
      }
    }
    for (const stack of [...objects.values()].filter(item => item.kind === 'AnimationStack')) {
      const moves = new Map(), times = [];
      for (const curveNode of under(stack, 'AnimationLayer').slice(0, 1).flatMap(layer => under(layer, 'AnimationCurveNode'))) {
        const target = (above.get(curveNode.id) ?? []).find(({ item, slot }) => item?.kind === 'Model' && /^Lcl /.test(slot));
        if (!target) continue;
        const node = at.get(target.item.id), parts = [];
        for (const { item, slot } of below.get(curveNode.id) ?? []) {
          if (item.kind !== 'AnimationCurve') continue;
          const curve = curveOf(item.node);
          if (!curve.times.length) continue;
          parts[{ X: 0, Y: 1, Z: 2 }[slot.slice(-1)] ?? 0] = curve;
          times.push(curve.times[0], curve.times[curve.times.length - 1]);
        }
        if (!parts.length) continue;
        if (!moves.has(node)) moves.set(node, {});
        moves.get(node)[target.slot.slice(4, 5)] = parts;
      }
      if (!moves.size) continue;
      const stop = number(stack.settings, 'LocalStop', 0) / SECOND, begin = stop ? number(stack.settings, 'LocalStart', 0) / SECOND : Math.min(...times), finish = stop || Math.max(...times);
      scene.animations.push({ name: ModelScene.titleOf(stack.name), duration: Math.max(0, finish - begin), channels: new Map([...moves].map(([node, own]) => [node, time => poseOf(models[node], own, time + begin)])) });
    }
    return scene;
  }

  return { version: 50, isFBX, write, read };
})();
