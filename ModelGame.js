const ModelGame = (() => {
  const ROLES = [
    ['idle1', 'standing still'],
    ['idle2', 'now and then while standing'],
    ['idle3', 'now and then while standing'],
    ['idle4', 'now and then while standing', 'the SpongeBob games from 2004 on, Cars and Bratz'],
    ['idlet1', 'standing during a conversation', 'the SpongeBob games and Scooby-Doo'],
    ['idlet2', 'now and then during a conversation', 'the SpongeBob games and Scooby-Doo'],
    ['idlet3', 'now and then during a conversation', 'the SpongeBob games and Scooby-Doo'],
    ['idlet4', 'now and then during a conversation', 'the SpongeBob games from 2004 on'],
    ['talkidle1', 'standing during a conversation', 'Cars and Bratz'],
    ['talkidle2', 'now and then during a conversation', 'Cars and Bratz'],
    ['talkidle3', 'now and then during a conversation', 'Cars and Bratz'],
    ['talkidle4', 'now and then during a conversation', 'Cars and Bratz'],
    ['talk', 'talking'],
    ['walk', 'walking'],
    ['run', 'running'],
    ['rotate', 'turning on the spot'],
    ['LeftRotate', 'turning left', 'Cars'],
    ['RightRotate', 'turning right', 'Cars'],
    ['blink1', 'blinking, every few seconds', 'the GR2 games except Scooby-Doo'],
    ['blink2', 'another blink, now and then', 'the GR2 games except Scooby-Doo'],
    ['blink3', 'another blink, now and then', 'Cars'],
    ['pickuplow2', 'after pickuplow1', 'the SpongeBob games from 2004 on and Bratz'],
    ['pickupmed2', 'after pickupmed1', 'the SpongeBob games from 2004 on and Bratz'],
    ['pickuphigh2', 'after pickuphigh1', 'the SpongeBob games from 2004 on and Bratz']
  ];
  const GRN = new Set(['idle1', 'idle2', 'idle3', 'idlet1', 'idlet2', 'idlet3', 'talk', 'walk', 'run', 'rotate']);
  const BLINKS_WITH = /(^|_)(idle1|idlet1|talkidle1|walk|run)$/i, BLINK = /_blink[123]$/i;

  const rolesFor = type => ROLES.filter(([name]) => type !== 'grn' || GRN.has(name)).map(([name, use, games]) => ({ name, use, games: type === 'grn' ? '' : games ?? '' }));
  const blinksWith = name => BLINKS_WITH.test(name);
  const isBlink = name => BLINK.test(name);

  const isWink = name => /^blink2?$/.test(name);

  function winkAt(time, twice, second) {
    const at = twice && time >= 0.3 ? time - 0.3 : time;
    if (at >= 0.15) return time < (twice ? 0.45 : 0.15) ? 'open' : 'over';
    return second && at >= 0.025 && at < 0.125 ? 'blink2' : 'blink';
  }

  // Scooby-Doo 2 and Battle for Bikini Bottom look for the name of a picture with a letter after it: B for look 1, C for look 2 and so on (433F20 in Scooby.exe, 45FB80 in sb3.exe).
  const letterOf = number => String.fromCharCode(65 + number);
  function lettersFor(textures, looks) {
    const sets = new Map();
    for (let number = 1; number < 26; number++) {
      const found = new Map();
      textures.forEach((texture, i) => {
        const look = looks.find(({ name }) => name === ModelImage.stem(texture.name) + letterOf(number));
        if (look) found.set(i, look);
      });
      if (found.size) sets.set(letterOf(number), found);
    }
    return sets;
  }

  // Pictures that the script command animtex shows after each other: smoke01, smoke02 and so on.
  function reelsFor(looks) {
    const reels = new Map();
    for (const { name } of looks) {
      const title = name.match(/^(.*\D)01$/)?.[1], pictures = [];
      if (!title) continue;
      for (let look, i = 1; (look = looks.find(other => other.name === title + String(i).padStart(2, '0'))); i++) pictures.push(look);
      if (pictures.length > 1) reels.set(title, pictures);
    }
    return reels;
  }

  // Pictures that seem to be made for blinking, but have a name that the game does not ask for.
  const missedBlinks = looks => looks.some(({ name }) => name === 'blink') ? [] : looks.filter(({ name }) => /blin?k$/i.test(name)).map(({ name }) => name);

  function readFlips(text) {
    const flips = { name: '', replace: '', frames: 0, speed: 0 };
    const lines = text.split(/\r?\n/);
    for (const [i, line] of lines.entries()) {
      // The game stops at a line of 5 letters or less, and it counts the line ending too.
      if (line.length + (i < lines.length - 1) <= 5) break;
      const [key, value = ''] = line.split(/[ \t]+/).filter(Boolean), title = key?.toLowerCase();
      if (title === 'name' || title === 'replace') flips[title] = value;
      else if (title === 'frames') flips.frames = parseInt(value, 10) || 0;
      else if (title === 'speed') flips.speed = parseFloat(value) || 0;
    }
    return flips;
  }

  function flipsOf({ name, replace, frames, speed }, textures) {
    const find = part => textures.findIndex(texture => texture.name.toLowerCase().includes(part.toLowerCase())), only = textures.flatMap((texture, i) => replace && texture.name.toLowerCase().includes(replace.toLowerCase()) ? [i] : []);
    const pictures = Array.from({ length: Math.min(frames, 99) }, (_, i) => find(`${name}${String(i + 1).padStart(2, '0')}`)).map(i => textures[i]?.read ? textures[i] : null);
    return name && only.length && speed > 0 && pictures.some(Boolean) ? { pictures, only, speed, duration: speed * pictures.length } : null;
  }

  function guessFlips(textures) {
    const words = texture => ModelImage.stem(texture.name).toLowerCase(), first = textures.find(texture => /blink01$/.test(words(texture)));
    if (!first) return null;
    const name = words(first).slice(0, -2), owner = name.replace(/_?blink$/, ''), usual = textures.find(texture => words(texture) === owner) ?? textures.find(texture => !/blink\d*$/.test(words(texture)));
    let frames = 1;
    while (textures.some(texture => words(texture) === `${name}${String(frames + 1).padStart(2, '0')}`)) frames++;
    return usual && flipsOf({ name, replace: ModelImage.stem(usual.name), frames, speed: 0.15 / frames }, textures);
  }

  function looksFor({ meshes, materials }) {
    const total = meshes.filter(ModelBuild.isDrawn).reduce((sum, mesh) => sum + mesh.indices.length, 0), looks = new Map();
    meshes.forEach((mesh, i) => mesh.groups.forEach(({ material, count }, k) => {
      const names = [mesh.name, materials[material]?.name ?? ''];
      if (ModelBuild.isDrawn(mesh) && count * 2 < total && names.some(name => /helm|glass|visor|fish ?bowl/i.test(name))) looks.set(`${i} ${k}`, 'glass');
    }));
    return looks;
  }

  function paintsFor(textures, pictures) {
    const paints = new Map();
    textures.forEach((texture, i) => {
      const words = ModelImage.stem(texture.name).toLowerCase().split('_');
      if (words.length < 2) return;
      for (const picture of pictures) {
        const parts = ModelImage.stem(picture.name).split('_'), at = parts.findIndex((part, k) => part.toLowerCase() !== words[k]);
        if (parts.length !== words.length + 1 || !words.every((word, k) => parts[k < at ? k : k + 1].toLowerCase() === word)) continue;
        const name = parts[at].toLowerCase();
        if (!paints.has(name)) paints.set(name, new Map());
        paints.get(name).set(i, picture);
      }
    });
    return new Map([...paints].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })));
  }

  function fitted({ width, height, data }) {
    const wide = ModelBuild.powerOf(width), high = ModelBuild.powerOf(height);
    return wide === width && high === height ? { width, height, data } : ModelImage.resize({ width, height, data }, wide, high);
  }

  function withPicture(bytes, index, { width, height, data }) {
    const file = ModelGranny2.read(bytes), texture = file.root.Textures?.[index], image = texture?.Images?.[0], level = image?.MIPLevels?.[0];
    if (!level?.Pixels?.type) throw new Error('This file keeps its pictures in a way that cannot be changed.');
    const clear = data.some((value, i) => i % 4 === 3 && value < 255), size = clear ? 4 : 3, pixels = new Uint8Array(width * height * size);
    for (let i = 0; i < width * height; i++) pixels.set(data.subarray(i * 4, i * 4 + size), i * size);
    Object.assign(texture, { Width: width, Height: height, Encoding: 1, SubFormat: 0 });
    Object.assign(texture.Layout, { BytesPerPixel: size, ShiftForComponent: [0, 8, 16, clear ? 24 : 0], BitsForComponent: [8, 8, 8, clear ? 8 : 0] });
    texture.Images = [{ ...image, MIPLevels: [{ ...level, Stride: width * size, Pixels: { type: level.Pixels.type, count: pixels.length, bytes: pixels } }] }];
    return ModelGranny2.write(file);
  }

  const mended = new WeakMap();

  function findParents({ bones }, { tracks, duration }) {
    const { invert, multiply, worlds, split, poseOf, dot, length } = ModelMath, rest = worlds(bones), back = rest.map(invert), parents = new Map(), index = new Map(bones.map(({ name }, i) => [name, i]));
    const reach = Math.max(...rest.map(matrix => length(matrix.slice(12, 15).map((value, k) => value - rest[0][12 + k]))));
    const above = i => parents.get(i) ?? bones[i].parent;
    const under = (i, top) => {
      for (let at = i, steps = 0; at >= 0 && steps <= bones.length; at = above(at), steps++) if (at === top) return true;
      return false;
    };
    bones.forEach((bone, i) => {
      const track = tracks.get(bone.name);
      if (bone.parent < 0 || !track?.position) return;
      const poses = Array.from({ length: 9 }, (_, k) => poseOf(track, bone, duration * k / 8));
      const gap = parent => {
        const local = split(multiply(back[parent], rest[i])), far = length(local.position);
        return { far, away: Math.min(...poses.map(({ position }) => length(position.map((value, k) => value - local.position[k])))), turned: Math.min(...poses.map(({ rotation }) => 2 * Math.acos(Math.min(1, Math.abs(dot(rotation, local.rotation)))) * 180 / Math.PI)) };
      }, now = gap(bone.parent);
      if (now.away < Math.max(now.far * 0.3, reach * 0.02) || now.turned < 30) return;
      const [best] = [...tracks.keys()].map(name => index.get(name)).filter(parent => parent !== undefined && parent !== bone.parent && !under(parent, i)).map(parent => ({ parent, ...gap(parent) })).filter(({ far, away, turned }) => far > reach * 0.005 && away < far * 0.12 && turned < 10).sort((a, b) => a.away - b.away);
      if (best) parents.set(i, best.parent);
    });
    return parents;
  }

  function lengthsOf({ bones }, animation, parents) {
    const { invert, multiply, worlds, split, poseOf, length } = ModelMath, rest = worlds(bones), back = rest.map(invert), reach = Math.max(...rest.map(matrix => length(matrix.slice(12, 15).map((value, k) => value - rest[0][12 + k]))));
    return bones.map((bone, i) => {
      const track = animation.tracks.get(bone.name), parent = parents.get(i) ?? bone.parent;
      if (!track || parent < 0) return null;
      const poses = Array.from({ length: 33 }, (_, k) => poseOf(track, bone, animation.duration * k / 32).position), usual = [0, 1, 2].map(k => poses.reduce((sum, position) => sum + position[k], 0) / poses.length);
      const own = split(multiply(back[parent], rest[i])).position, shift = own.map((value, k) => value - usual[k]);
      return Number.isFinite(length(shift)) ? { shift, differs: length(shift) > Math.max(length(own) * 0.1, reach * 0.015) } : null;
    });
  }

  function lowest(bones, tracks, duration) {
    const heights = animation => Array.from({ length: animation ? 17 : 1 }, (_, k) => Math.min(...ModelMath.worlds(bones, animation, duration * k / 16).map(matrix => matrix[14])));
    const [own] = heights(null), now = heights({ tracks, duration }).sort((a, b) => a - b);
    return own - now[now.length >> 1];
  }

  function mend(model, animation, choice) {
    if (!mended.has(model)) mended.set(model, new WeakMap());
    if (!mended.get(model).has(animation)) mended.get(model).set(animation, { ready: new Map() });
    const known = mended.get(model).get(animation), { bones } = model;
    if (!known.parents) {
      known.parents = bones.length ? findParents(model, animation) : new Map();
      known.lengths = bones.length ? lengthsOf(model, animation, known.parents) : [];
      known.other = known.parents.size > 0;
      known.differs = known.other || known.lengths.filter(item => item?.differs).length > 2;
    }
    const fit = choice ?? known.other;
    if (!known.ready.has(fit)) known.ready.set(fit, fit && known.differs ? fitTo(bones, animation, known) : { animation, bones: [] });
    return { ...known.ready.get(fit), fit, differs: known.differs, other: known.other };
  }

  function fitTo(bones, animation, { parents, lengths }) {
    const { invert, multiply, matrixOf, poseOf, split, still, dot } = ModelMath, { duration } = animation, tracks = new Map(animation.tracks), changed = new Set();
    const moved = (position, shift) => position ? { ...position, values: Array.from(position.values, (value, k) => value + shift[k % 3]) } : { degree: 0, times: [0], width: 3, values: [...shift] };
    const change = (i, part) => {
      tracks.set(bones[i].name, { ...tracks.get(bones[i].name), ...part });
      changed.add(bones[i].name);
    };
    lengths.forEach((item, i) => { if (item) change(i, { position: moved(tracks.get(bones[i].name).position, item.shift) }); });
    if (parents.size) {
      const times = ModelScene.timesOf(duration), poses = new Map([...parents.keys()].map(i => [i, []]));
      for (const time of times) {
        const worlds = [], worldOf = i => {
          if (worlds[i]) return worlds[i];
          const own = matrixOf(poseOf(tracks.get(bones[i].name), bones[i], time)), parent = parents.get(i) ?? bones[i].parent;
          return worlds[i] = parent >= 0 ? multiply(worldOf(parent), own) : own;
        };
        for (const [i, list] of poses) list.push(split(multiply(invert(worldOf(bones[i].parent)), worldOf(i))));
      }
      for (const [i, list] of poses) {
        list.forEach((pose, k) => { if (k && dot(pose.rotation, list[k - 1].rotation) < 0) pose.rotation = pose.rotation.map(value => -value); });
        const curve = (part, width) => ({ degree: 1, times, width, values: list.flatMap(pose => pose[part]) });
        change(i, { position: curve('position', 3), rotation: curve('rotation', 4), scale: list.every(({ scale }) => still(scale)) ? null : curve('scale', 9) });
      }
    }
    const lift = lowest(bones, tracks, duration);
    if (Number.isFinite(lift)) bones.forEach((bone, i) => { if (bone.parent < 0 && tracks.has(bone.name)) change(i, { position: moved(tracks.get(bone.name).position, [0, 0, lift]) }); });
    return { animation: { ...animation, tracks }, bones: [...changed] };
  }

  function withTracks(bytes, { tracks }, names) {
    const file = ModelGranny2.read(bytes), all = (file.root.TrackGroups ?? []).filter(Boolean).flatMap(group => group.TransformTracks ?? []), parts = { PositionCurve: 'position', OrientationCurve: 'rotation', ScaleShearCurve: 'scale' };
    const kind = all.flatMap(track => Object.keys(parts).map(part => track[part]?.Knots)).find(knots => knots?.count && knots.type.length === 1 && knots.type[0].type === 'float')?.type;
    if (!kind) throw new Error('This animation is stored in a way that cannot be changed.');
    const rows = values => ({ type: kind, count: values.length, bytes: new Uint8Array(Float32Array.from(values).buffer) });
    for (const track of all.filter(({ Name }) => names.includes(Name))) {
      for (const [part, key] of Object.entries(parts)) {
        const curve = tracks.get(track.Name)[key];
        track[part] = { ...track[part], Degree: curve?.degree ?? 0, Knots: rows(curve?.times ?? []), Controls: rows(curve?.values ?? []) };
      }
    }
    return ModelGranny2.write(file);
  }

  return { version: 56, readFlips, flipsOf, guessFlips, isWink, winkAt, looksFor, mend, withTracks, rolesFor, blinksWith, isBlink, paintsFor, letterOf, lettersFor, reelsFor, missedBlinks, fitted, withPicture };
})();
