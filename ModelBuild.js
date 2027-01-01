const ModelBuild = (() => {
  const { invert, point, worlds, NONE } = ModelMath;
  const member = (name, type, of = null, width = 0) => ({ name, type, of, width, extra: [0, 0, 0] });
  const list = (name, kind) => [member(name, kind)];

  const REAL = list('Real32', 'float'), INT = list('Int32', 'i32'), SHORT = list('Int16', 'i16'), BYTE = list('UInt8', 'u8'), ANY = member('ExtendedData', 'variant');
  const CURVE = [member('Degree', 'i32'), member('Knots', 'array', REAL), member('Controls', 'array', REAL)];
  const TOOL = [member('FromArtToolName', 'string'), member('ArtToolMajorRevision', 'i32'), member('ArtToolMinorRevision', 'i32'), member('UnitsPerMeter', 'float'), ...['Origin', 'RightVector', 'UpVector', 'BackVector'].map(name => member(name, 'float', null, 3))];
  const EXPORTER = [member('ExporterName', 'string'), ...['ExporterMajorRevision', 'ExporterMinorRevision', 'ExporterCustomization', 'ExporterBuildNumber'].map(name => member(name, 'i32'))];
  const LAYOUT = [member('BytesPerPixel', 'i32'), member('ShiftForComponent', 'i32', null, 4), member('BitsForComponent', 'i32', null, 4)];
  const TEXTURE = [member('FromFileName', 'string'), ...['TextureType', 'Width', 'Height', 'Encoding', 'SubFormat'].map(name => member(name, 'i32')), member('Layout', 'inline', LAYOUT), member('Images', 'array', [member('MIPLevels', 'array', [member('Stride', 'i32'), member('Pixels', 'array', BYTE)])]), ANY];
  const MATERIAL = [member('Name', 'string')];
  MATERIAL.push(member('Maps', 'array', [member('Usage', 'string'), member('Map', 'reference', MATERIAL)]), member('Texture', 'reference', TEXTURE), ANY);
  const BONE = [member('Name', 'string'), member('ParentIndex', 'i32'), member('Transform', 'transform'), member('InverseWorldTransform', 'float', null, 16), member('LightInfo', 'reference', [ANY]), member('CameraInfo', 'reference', [ANY]), ANY];
  const SKELETON = [member('Name', 'string'), member('Bones', 'array', BONE)];
  const VERTICES = [member('Vertices', 'variantArray'), member('VertexAnnotationSets', 'array', [member('Name', 'string'), member('VertexAnnotations', 'variantArray'), member('VertexAnnotationIndices', 'array', INT)])];
  const GROUP = ['MaterialIndex', 'TriFirst', 'TriCount'].map(name => member(name, 'i32'));
  const TOPOLOGY = [member('Groups', 'array', GROUP), member('Indices', 'array', INT), member('Indices16', 'array', SHORT), ...['VertexToVertexMap', 'VertexToTriangleMap', 'SideToNeighborMap', 'BonesForTriangle', 'TriangleToBoneIndices'].map(name => member(name, 'array', INT)), member('TriAnnotationSets', 'array', [member('Name', 'string'), member('TriAnnotations', 'variantArray'), member('TriAnnotationIndices', 'array', INT)])];
  const MESH = [member('Name', 'string'), member('PrimaryVertexData', 'reference', VERTICES), member('MorphTargets', 'array', [member('ScalarName', 'string'), member('VertexData', 'reference', VERTICES)]), member('PrimaryTopology', 'reference', TOPOLOGY), member('MaterialBindings', 'array', [member('Material', 'reference', MATERIAL)]), member('BoneBindings', 'array', [member('BoneName', 'string'), member('OBBMin', 'float', null, 3), member('OBBMax', 'float', null, 3), member('TriangleIndices', 'array', INT)]), ANY];
  const MODEL = [member('Name', 'string'), member('Skeleton', 'reference', SKELETON), member('InitialPlacement', 'transform'), member('MeshBindings', 'array', [member('Mesh', 'reference', MESH)])];
  const TRACK = [member('Name', 'string'), member('PositionCurve', 'inline', CURVE), member('OrientationCurve', 'inline', CURVE), member('ScaleShearCurve', 'inline', CURVE)];
  const TRACKS = [member('Name', 'string'), member('ScalarTracks', 'array', [member('Name', 'string'), member('ValueCurve', 'inline', CURVE)]), member('TransformTracks', 'array', TRACK), member('TextTracks', 'array', [member('Name', 'string'), member('Entries', 'array', [member('TimeStamp', 'float'), member('Text', 'string')])]), member('InitialPlacement', 'transform'), member('AccumulationFlags', 'i32'), member('LoopTranslation', 'float', null, 3), member('PeriodicLoop', 'reference', [member('Radius', 'float'), member('dAngle', 'float'), member('dZ', 'float'), member('BasisX', 'float', null, 3), member('BasisY', 'float', null, 3), member('Axis', 'float', null, 3)]), member('RootMotion', 'reference', TRACK), ANY];
  const ANIMATION = [member('Name', 'string'), member('Duration', 'float'), member('TimeStep', 'float'), member('TrackGroups', 'pointers', TRACKS)];
  const ROOT = [member('ArtToolInfo', 'reference', TOOL), member('ExporterInfo', 'reference', EXPORTER), member('FromFileName', 'string'), ...[['Textures', TEXTURE], ['Materials', MATERIAL], ['Skeletons', SKELETON], ['VertexDatas', VERTICES], ['TriTopologies', TOPOLOGY], ['Meshes', MESH], ['Models', MODEL], ['TrackGroups', TRACKS], ['Animations', ANIMATION]].map(([name, type]) => member(name, 'pointers', type)), ANY];
  const SKINNED = [member('Position', 'float', null, 3), member('BoneWeights', 'nu8', null, 4), member('BoneIndices', 'u8', null, 4), member('Normal', 'float', null, 3), member('TextureCoordinates0', 'float', null, 2)], SOLID = SKINNED.filter(({ name }) => !name.startsWith('Bone'));

  const transform = ({ position, rotation, scale }) => ({ flags: (position.some(Boolean) ? 1 : 0) | (rotation.some((value, i) => value !== (i === 3 ? 1 : 0)) ? 2 : 0) | (scale.some((value, i) => value !== NONE[i]) ? 4 : 0), position: [...position], rotation: [...rotation], scale: [...scale] });
  const nowhere = () => transform({ position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: NONE });
  const numbers = (type, values) => ModelGranny2.block(type, values.length, { [type[0].name]: values });

  function curve(source) {
    if (!source) return { Degree: 0, Knots: numbers(REAL, []), Controls: numbers(REAL, []) };
    return { Degree: source.degree, Knots: numbers(REAL, source.times), Controls: numbers(REAL, source.values) };
  }

  function boneBoxes(model, mesh) {
    const matrices = worlds(model.bones).map(invert), boxes = new Map();
    for (let i = 0; i < mesh.positions.length / 3; i++) {
      for (let k = 0; k < 4; k++) {
        const joint = mesh.joints[i * 4 + k];
        if (!mesh.weights[i * 4 + k]) continue;
        const place = point(matrices[joint], mesh.positions.slice(i * 3, i * 3 + 3)), box = boxes.get(joint) ?? { low: [...place], high: [...place], reach: 0 };
        boxes.set(joint, { low: box.low.map((value, j) => Math.min(value, place[j])), high: box.high.map((value, j) => Math.max(value, place[j])), reach: Math.max(box.reach, Math.hypot(...place)) });
      }
    }
    return boxes;
  }

  function wholeWeights(weights) {
    const values = weights.map(weight => Math.round(weight * 255)), most = values.indexOf(Math.max(...values));
    values[most] += 255 - values.reduce((sum, value) => sum + value, 0);
    return values.map(value => value / 255);
  }

  function withPixels(texture) {
    const pixels = texture.read(), alpha = pixels.some((value, i) => i % 4 === 3 && value < 255), size = alpha ? 4 : 3, count = texture.width * texture.height, bytes = new Uint8Array(count * size);
    for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) bytes[i * size + k] = pixels[i * 4 + k];
    return { FromFileName: texture.path ?? `Models\\${texture.name}`, TextureType: 0, Width: texture.width, Height: texture.height, Encoding: 1, SubFormat: 0, Layout: { BytesPerPixel: size, ShiftForComponent: [0, 8, 16, alpha ? 24 : 0], BitsForComponent: [8, 8, 8, alpha ? 8 : 0] }, Images: [{ MIPLevels: [{ Stride: texture.width * size, Pixels: { type: BYTE, count: bytes.length, bytes } }] }], ExtendedData: null };
  }

  function toGranny2(model, animations, { shape = true } = {}) {
    const root = {
      ArtToolInfo: { FromArtToolName: '3D Studio MAX', ArtToolMajorRevision: 5, ArtToolMinorRevision: 0, UnitsPerMeter: model.units, Origin: [0, 0, 0], RightVector: [...model.axes.right], UpVector: [...model.axes.up], BackVector: [...model.axes.back] },
      ExporterInfo: { ExporterName: 'The AWEsomatron', ExporterMajorRevision: 2, ExporterMinorRevision: 4, ExporterCustomization: 0, ExporterBuildNumber: 10 },
      FromFileName: model.name, Textures: [], Materials: [], Skeletons: [], VertexDatas: [], TriTopologies: [], Meshes: [], Models: [], TrackGroups: [], Animations: [], ExtendedData: null
    };
    const title = model.group || model.bones[0]?.name || model.name;
    if (shape && model.bones.length) {
      const matrices = worlds(model.bones);
      root.Textures = model.textures.map(texture => texture.read ? withPixels(texture) : null);
      const looks = model.materials.map(material => {
        const texture = root.Textures[material.texture] ?? null, map = texture && { Name: `${material.name} map`, Maps: [], Texture: texture, ExtendedData: null };
        if (map) root.Materials.push(map);
        const look = { Name: material.name, Maps: map ? [{ Usage: 'Diffuse Color', Map: map }] : [], Texture: null, ExtendedData: null };
        root.Materials.push(look);
        return look;
      });
      model.textures.forEach((texture, i) => {
        if (!root.Textures[i] || model.materials.some(material => material.texture === i)) return;
        const map = { Name: `${texture.name} map`, Maps: [], Texture: root.Textures[i], ExtendedData: null };
        root.Materials.push(map, { Name: ModelImage.stem(texture.name), Maps: [{ Usage: 'Diffuse Color', Map: map }], Texture: null, ExtendedData: null });
      });
      root.Textures = root.Textures.filter(Boolean);
      const skeleton = { Name: title, Bones: model.bones.map((bone, i) => ({ Name: bone.name, ParentIndex: bone.parent, Transform: transform(bone), InverseWorldTransform: invert(matrices[i]), LightInfo: null, CameraInfo: null, ExtendedData: null })) };
      root.Skeletons.push(skeleton);
      for (const mesh of model.meshes) {
        const boxes = boneBoxes(model, mesh), bound = [...boxes.keys()].sort((a, b) => a - b), count = mesh.positions.length / 3, solid = bound.length === 1;
        if (bound.length > 256) throw new Error(`"${mesh.name}" uses more than 256 bones. The games cannot show that.`);
        const at = new Map(bound.map((joint, i) => [joint, i])), columns = { Position: mesh.positions, Normal: mesh.normals, TextureCoordinates0: mesh.uvs };
        if (!solid) {
          columns.BoneWeights = Array.from({ length: count }, (_, i) => wholeWeights(mesh.weights.slice(i * 4, i * 4 + 4))).flat();
          columns.BoneIndices = mesh.joints.map(joint => at.get(joint) ?? 0);
        }
        const type = solid ? SOLID : SKINNED, vertices = { Vertices: { type, rows: ModelGranny2.block(type, count, columns) }, VertexAnnotationSets: [] };
        const known = new Map(), morphs = Array.from({ length: mesh.shapes?.count ?? 0 }, (_, i) => {
          const face = mesh.shapes.at(i), key = face.positions === mesh.positions ? 'still' : i;
          if (!known.has(key)) {
            known.set(key, { Vertices: { type, rows: ModelGranny2.block(type, count, { ...columns, Position: face.positions, Normal: face.normals }) }, VertexAnnotationSets: [] });
            root.VertexDatas.push(known.get(key));
          }
          return { ScalarName: '', VertexData: known.get(key) };
        });
        const groups = mesh.groups.filter(group => group.count), used = [...new Set(groups.map(group => group.material).filter(material => material !== null && looks[material]))];
        const empty = () => numbers(INT, []), indices = groups.flatMap(group => mesh.indices.slice(group.start, group.start + group.count));
        let first = 0;
        const topology = {
          Groups: ModelGranny2.block(GROUP, groups.length, { MaterialIndex: groups.map(group => Math.max(0, used.indexOf(group.material))), TriFirst: groups.map(group => (first += group.count / 3) - group.count / 3), TriCount: groups.map(group => group.count / 3) }),
          Indices: numbers(INT, indices), Indices16: numbers(SHORT, []), VertexToVertexMap: empty(), VertexToTriangleMap: empty(), SideToNeighborMap: empty(), BonesForTriangle: empty(), TriangleToBoneIndices: empty(), TriAnnotationSets: []
        };
        root.VertexDatas.push(vertices);
        root.TriTopologies.push(topology);
        root.Meshes.push({ Name: mesh.name, PrimaryVertexData: vertices, MorphTargets: morphs, PrimaryTopology: topology, MaterialBindings: used.map(material => ({ Material: looks[material] })), BoneBindings: bound.map(joint => ({ BoneName: model.bones[joint].name, OBBMin: boxes.get(joint).low, OBBMax: boxes.get(joint).high, TriangleIndices: empty() })), ExtendedData: null });
      }
      root.Models.push({ Name: title, Skeleton: skeleton, InitialPlacement: nowhere(), MeshBindings: root.Meshes.map(mesh => ({ Mesh: mesh })) });
    }
    for (const animation of animations) {
      const group = {
        Name: title, ScalarTracks: [], TransformTracks: [...animation.tracks].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([name, track]) => ({ Name: name, PositionCurve: curve(track.position), OrientationCurve: curve(track.rotation), ScaleShearCurve: curve(track.scale) })),
        TextTracks: animation.texts?.length ? [{ Name: 'Texts', Entries: animation.texts.map(({ time, text }) => ({ TimeStamp: time, Text: text })) }] : [], InitialPlacement: nowhere(), AccumulationFlags: 3, LoopTranslation: [0, 0, 0], PeriodicLoop: null, RootMotion: null, ExtendedData: null
      };
      root.TrackGroups.push(group);
      root.Animations.push({ Name: animation.name, Duration: animation.duration, TimeStep: 1 / ModelScene.RATE, TrackGroups: [group] });
    }
    return ModelGranny2.write({ type: ROOT, root, tag: 0x80000010 });
  }

  function onlyMoving(animation) {
    const moves = (curve, limit) => curve && curve.times.some((_, i) => curve.values.slice(i * curve.width, (i + 1) * curve.width).some((value, k) => Math.abs(value - curve.values[k]) > limit));
    const tracks = new Map([...animation.tracks].filter(([, track]) => moves(track.position, 0.02) || moves(track.rotation, 0.002) || moves(track.scale, 0.002)));
    return tracks.size ? { ...animation, tracks } : animation;
  }

  function withoutStill(animation, bones) {
    const main = bones[0]?.name === '__Root' ? bones[1] : bones[0], body = /^Bip\d+/i.exec(main?.name ?? '')?.[0] ?? null;
    const rests = (curve, rest, width, limit) => {
      const none = width === 3 ? [0, 0, 0] : width === 4 ? [0, 0, 0, 1] : NONE, values = curve?.values ?? none;
      for (let i = 0; i < values.length; i += width) {
        const turned = width === 4 && rest.reduce((sum, value, k) => sum + value * values[i + k], 0) < 0 ? -1 : 1;
        if (rest.some((value, k) => Math.abs(value - values[i + k] * turned) > limit)) return false;
      }
      return true;
    };
    const known = new Map(bones.map(bone => [bone.name, bone])), tracks = new Map([...animation.tracks].filter(([name, track]) => {
      const bone = known.get(name);
      return !bone || !body || name.startsWith(body) || !(rests(track.position, bone.position, 3, 0.05) && rests(track.rotation, bone.rotation, 4, 0.005) && rests(track.scale, bone.scale, 9, 0.005));
    }));
    return tracks.size ? { ...animation, tracks } : animation;
  }

  const powerOf = size => 2 ** Math.min(10, Math.max(3, Math.round(Math.log2(size)))), isDrawn = mesh => !mesh.helper && mesh.groups.some(group => group.count && group.material !== null);

  function plainTexture(name, colour) {
    const pixel = colour.slice(0, 3).map(value => Math.round(value * 255));
    return { name: `${name}.bmp`, width: 8, height: 8, read: () => Uint8ClampedArray.from({ length: 256 }, (_, i) => i % 4 === 3 ? 255 : pixel[i % 4]) };
  }

  function plainNames({ bones, animations }) {
    const letters = new TextDecoder('windows-1252'), names = new Map(), kept = new Set(bones.map(({ name }) => name).filter(name => letters.decode(ModelGranny2.encodeText(name)) === name));
    for (const { name } of bones) {
      if (kept.has(name)) continue;
      const base = letters.decode(ModelGranny2.encodeText(name)).replace(/_+/g, '_');
      let title = base, number = 2;
      while (kept.has(title)) title = `${base}${number++}`;
      kept.add(title);
      names.set(name, title);
    }
    if (!names.size) return { bones, animations, changed: false };
    const rename = name => names.get(name) ?? name;
    return { bones: bones.map(bone => ({ ...bone, name: rename(bone.name) })), animations: animations.map(animation => ({ ...animation, tracks: new Map([...animation.tracks].map(([name, track]) => [rename(name), track])) })), changed: true };
  }

  function prepare(model, old = null) {
    const { stem, resize } = ModelImage, same = (a, b) => stem(a.name).toLowerCase() === stem(b.name).toLowerCase(), taken = new Set(), notes = [], large = model.meshes.find(mesh => mesh.positions.length / 3 > 65535);
    if (large) throw new Error(`The part "${large.name}" has ${(large.positions.length / 3).toLocaleString('en-GB')} points. The games can use at most 65,535 in one part, so split it or make it simpler first.`);
    const unique = name => {
      const base = stem(name).replace(/[^\w #()+-]/g, '_') || 'texture';
      let title = base, number = 2;
      while (taken.has(title.toLowerCase())) title = `${base}_${number++}`;
      taken.add(title.toLowerCase());
      return `${title}.bmp`;
    };
    const textures = model.textures.map(texture => {
      const { width, height, read } = texture, wide = powerOf(width), high = powerOf(height), name = unique(texture.name);
      if (!read) return { ...plainTexture(stem(name), [1, 1, 1]), name };
      if (wide === width && high === height) return { ...texture, name };
      notes.push(`${name} was resized from ${width} × ${height} to ${wide} × ${high}, because the games need sizes such as 256 × 256.`);
      return { ...texture, name, width: wide, height: high, read: () => resize({ width, height, data: read() }, wide, high).data };
    });
    const materials = model.materials.map(material => {
      if (material.texture !== null) return material;
      const texture = plainTexture(material.name, material.colour);
      return { ...material, texture: textures.push({ ...texture, name: unique(texture.name) }) - 1 };
    });
    for (const texture of old?.textures ?? []) {
      const match = textures.find(item => same(item, texture));
      if (match) Object.assign(match, { name: texture.name, path: texture.path });
      else if (texture.read && /blink/i.test(texture.name)) textures.push(texture);
    }
    const faces = ModelFaces.build(model, old), { bones, animations, changed } = plainNames(model);
    if (changed) notes.push('Some bones were given new names, because the games cannot store the letters in the old ones.');
    notes.push(...faces.notes);
    return { model: { ...model, bones, animations, meshes: faces.meshes, textures, materials, group: old?.group ?? model.group }, notes };
  }

  const MAGIC = '2a30390418466c668d6d26239a52c17a7010e04484232632253c0a64f726611f253c0a64f726611f44682a3ba878e4615858715f0839ac1d7a3d217f604af637', EXPORTED = ['', 'RAD 3D Studio MAX 4.x', '1.2b', '10-4-2000', 'win32', ''];

  function toGranny1(model, animations, { shape = true } = {}) {
    const { bytesOf, join, textTable } = ModelGranny1, texts = ['', '__Standard'], objects = [], source = `${model.name}.max`;
    const node = (type, data, items = []) => ({ type, data: data instanceof Uint8Array ? data : data ? bytesOf(data) : new Uint8Array(), items });
    const real = values => bytesOf(Float32Array.from(values));
    const textAt = text => {
      const known = texts.indexOf(text);
      return known < 0 ? texts.push(text) - 1 : known;
    };
    const addObject = (name, file = source) => objects.push(node(0xf00, [1, 1], [node(0xf05, null, Object.entries({ __ObjectName: name, __FileName: file, __Description: '' }).map(([key, value]) => node(0xf01, [textAt(key)], [node(0xf06, null, [node(0xf02, [0, textAt(value)])])])))]));
    const bones = model.bones[0]?.name === '__Root' && model.bones.filter(bone => bone.parent < 0).length === 1 ? model.bones : [{ name: '__Root', parent: 0, position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: NONE }, ...model.bones.map(bone => ({ ...bone, parent: bone.parent + 1 }))], shift = bones.length - model.bones.length;
    const slotOf = new Map(), slots = [];
    const slotFor = name => {
      if (!slotOf.has(name)) {
        addObject(name);
        slots.push(node(0xb00, null, [node(0xf04, [objects.length])]));
        slotOf.set(name, slots.length);
      }
      return slotOf.get(name);
    };
    const order = bones.map(bone => slotFor(bone.name)), animation = animations[0];
    const moves = animation ? new Map([[bones[0].name, animation.tracks.get(bones[0].name) ?? Object.fromEntries([['position', 3], ['rotation', 4], ['scale', 9]].map(([part, width]) => [part, { degree: 0, times: [0], values: bones[0][part], width }]))], ...animation.tracks]) : new Map();
    const tracks = [...moves].map(([name, track]) => {
      const parts = [['position', 3, [0, 0, 0]], ['rotation', 4, [0, 0, 0, 1]], ['scale', 9, NONE]].map(([part, width, none]) => {
        const curve = track[part], list = curve?.times.length > 1 ? curve : { degree: 2, times: [0, animation.duration / 2, animation.duration], values: Array.from({ length: 3 }, () => curve ? [...curve.values].slice(0, width) : none).flat() };
        return { degree: Math.max(1, list.degree), times: [...list.times], values: [...list.values] };
      });
      const head = [slotFor(name), 0, 1, ...parts.map(part => part.degree), ...parts.map(part => part.times.length), 0, 1, 2, 0];
      return node(0x1204, join([bytesOf(head), real(parts.flatMap(part => part.times)), real(parts.flatMap(part => part.values))]));
    });
    const meshes = [], links = [], looks = [], textures = [], materials = [], drawn = shape ? model.meshes.filter(isDrawn) : [];
    if (drawn.length) {
      for (const texture of model.textures) {
        const pixels = texture.read();
        addObject(texture.name.replace(/\.[^.]+$/, ''), texture.path ?? `Models\\${texture.name}`);
        textures.push(node(0x301, null, [node(0x305, null, [node(0x303, join([bytesOf([texture.width, texture.height, 1]), Uint8Array.from(pixels)]))]), node(0xf04, [objects.length])]));
      }
      for (const material of model.materials) {
        addObject(material.name);
        materials.push(node(0xd00, null, [node(0xd03, [0, material.texture === null ? 0 : material.texture + 1, 1]), node(0xf04, [objects.length])]));
      }
    }
    drawn.forEach((mesh, index) => {
      const bound = [...boneBoxes(model, mesh)].sort(([a], [b]) => a - b), at = new Map(bound.map(([joint], i) => [joint, i])), count = mesh.positions.length / 3;
      const points = [], weights = [], normals = [], uvs = [], pointKeys = new Map(), normalKeys = new Map(), pointAt = [], normalAt = [];
      let most = 0;
      for (let i = 0; i < count; i++) {
        const place = mesh.positions.slice(i * 3, i * 3 + 3), normal = mesh.normals.slice(i * 3, i * 3 + 3), pulls = [0, 1, 2, 3].map(k => [at.get(mesh.joints[i * 4 + k]), mesh.weights[i * 4 + k]]).filter(([, weight]) => weight > 0), key = `${place} ${pulls}`, own = `${normal}`;
        if (!pointKeys.has(key)) {
          pointKeys.set(key, points.length / 3);
          points.push(...place);
          weights.push(pulls);
          most = Math.max(most, pulls.length);
        }
        if (!normalKeys.has(own)) {
          normalKeys.set(own, normals.length / 3);
          normals.push(...normal);
        }
        pointAt.push(pointKeys.get(key));
        normalAt.push(normalKeys.get(own));
        uvs.push(mesh.uvs[i * 2], mesh.uvs[i * 2 + 1], 0);
      }
      const pulls = weights.map(list => join([bytesOf([list.length]), ...list.map(([joint, weight]) => join([bytesOf([joint]), real([weight])]))])), corners = [], parts = [];
      for (const group of mesh.groups) {
        const list = [];
        for (let i = group.start; i < group.start + group.count; i += 3) {
          const three = mesh.indices.slice(i, i + 3);
          list.push(corners.length / 6, ...three);
          corners.push(...three.map(corner => pointAt[corner]), ...three.map(corner => normalAt[corner]));
        }
        if (group.material !== null) parts.push(node(0xe02, [index, group.material + 1], [node(0xe03, null, [node(0xe05, real([1, 1, 1])), node(0xe04, [0])]), node(0xe06, [list.length / 4, ...list])]));
      }
      addObject(mesh.name);
      meshes.push(node(0x601, null, [node(0x604, null, [node(0x603, null, [node(0x801, real(points)), node(0x802, real(normals)), node(0x804, null, [node(0x803, join([bytesOf([3]), real(uvs)]))])])]), node(0x702, join([bytesOf([weights.length, bound.length - 1, most]), ...pulls])), node(0x901, corners), node(0xf04, [objects.length])]));
      links.push(node(0xc03, [index + 1], [node(0xc04), node(0xc09, null, bound.map(([joint, box]) => node(0xc0a, join([bytesOf([joint + shift]), real([box.reach, ...box.low, ...box.high])]))))]));
      looks.push(...parts);
    });
    const main = [
      node(0xf03, null, objects), node(0xa01), node(0xb01, null, slots), node(0x602, null, meshes),
      node(0x507, null, [node(0x505, null, [node(0x508, null, bones.map(bone => node(0x506, join([bytesOf([Math.max(0, bone.parent)]), real([...bone.position, ...bone.rotation, ...bone.scale])]))))])]),
      node(0x304, null, textures), node(0xd01, null, materials),
      node(0xc01, null, [node(0xc00, null, [node(0xc07, null, [node(0xc08, [1], [node(0xc02, order), node(0xc05)])]), node(0xc06, null, links)])]),
      node(0xe01, null, [node(0xe00, [1], looks.length ? [node(0xe07, null, looks)] : [])]),
      node(0x1205, null, [node(0x1200, null, [node(0x1201), node(0x1203, null, tracks)])])
    ];
    const { right, up, back } = model.axes, axes = [right, up, back].flat().map(value => value * model.units);
    return ModelGranny1.write({ magic: Uint8Array.from(MAGIC.match(/../g), pair => parseInt(pair, 16)), about: [textTable(EXPORTED), node(0x1003, null, [node(0x1001, [1, 2, 3], [node(0x1002, real([0, 0, 0, ...axes]))]), node(0x1000, [2, 4, 3, 5])])], main, texts });
  }

  return { version: 56, powerOf, prepare, onlyMoving, withoutStill, isDrawn, toGranny2, toGranny1, boneBoxes };
})();
