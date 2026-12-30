const ModelFaces = (() => {
  const TITLES = ['Pirate', 'Angry', 'Pondering', 'Gasp', 'Happy', 'Concerned', 'Worried', 'Not funny', 'Scared smile', 'Stinky', 'Old'], NAMES = ['pirate', 'angry', 'ponder', 'gasp', 'happy', 'concerned', 'worried', 'notfunny', 'scaredsmile', 'stinky', 'old'], STARTS = [1, 11, 21, 31, 41, 51, 61, 71, 81, 91, 101], ENDS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 99, 109], COUNT = 110, SECONDS = 0.01;
  const LONG = [0.028, 0.104, 0.216, 0.352, 0.5, 0.648, 0.784, 0.896, 0.972, 1], SHORT = [0.029, 0.107, 0.222, 0.362, 0.514, 0.667, 0.807, 0.922, 1];
  const rampOf = k => ENDS[k] - STARTS[k] === 9 ? LONG : SHORT;

  function gap(a, b) {
    let most = 0;
    for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i] - b[i]));
    return most;
  }

  function faceOf(mesh, k) {
    if (mesh.shapes) return ENDS[k] < mesh.shapes.count ? mesh.shapes.at(ENDS[k]) : null;
    return mesh.faces?.find(face => face.name.toLowerCase() === NAMES[k]) ?? null;
  }

  const list = mesh => NAMES.flatMap((name, k) => {
    const face = faceOf(mesh, k);
    return face && gap(face.positions, mesh.positions) > 0.01 ? [{ name, k, positions: face.positions, normals: face.normals }] : [];
  });

  const namesOf = model => NAMES.map((name, k) => ({ name, k })).filter(({ k }) => model.meshes.some(mesh => list(mesh).some(face => face.k === k)));

  function blend(mesh, face, amount) {
    const { unit } = ModelMath, normals = mesh.normals.map((value, i) => value + (face.normals[i] - value) * amount);
    for (let i = 0; i < normals.length; i += 3) unit(normals.slice(i, i + 3)).forEach((value, k) => { normals[i + k] = value; });
    return { positions: mesh.positions.map((value, i) => value + (face.positions[i] - value) * amount), normals };
  }

  function look(mesh, k, amount) {
    if (k === null || amount <= 0) return mesh;
    if (mesh.shapes) return STARTS[k] < mesh.shapes.count ? mesh.shapes.at(Math.min(mesh.shapes.count - 1, STARTS[k] + Math.round(amount * (ENDS[k] - STARTS[k])))) : mesh;
    const face = faceOf(mesh, k), ramp = rampOf(k);
    return face ? blend(mesh, face, ramp[Math.round(amount * (ramp.length - 1))]) : mesh;
  }

  function bend(mesh, positions) {
    const { unit } = ModelMath, keys = new Map(), sums = [], places = [], welded = values => {
      const normals = ModelFiles.makeNormals({ positions: values, indices: mesh.indices, raw: true }), totals = sums.map(() => [0, 0, 0]);
      places.forEach((place, i) => totals[place].forEach((_, k) => { totals[place][k] += normals[i * 3 + k]; }));
      return totals.map(unit);
    };
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const key = [...mesh.positions.slice(i, i + 3), ...mesh.normals.slice(i, i + 3)].map(value => value.toFixed(3)).join();
      if (!keys.has(key)) keys.set(key, sums.push(0) - 1);
      places.push(keys.get(key));
    }
    const before = welded(mesh.positions), after = welded(positions);
    return places.flatMap((place, i) => unit([0, 1, 2].map(k => mesh.normals[i * 3 + k] + after[place][k] - before[place][k])));
  }

  function pairs(mesh, old) {
    const size = 1, cells = new Map(), key = (x, y, z) => `${x} ${y} ${z}`, cellOf = (values, i) => [0, 1, 2].map(k => Math.floor(values[i * 3 + k] / size)), out = [];
    for (let i = 0; i < old.positions.length / 3; i++) {
      const cell = key(...cellOf(old.positions, i));
      if (cells.has(cell)) cells.get(cell).push(i);
      else cells.set(cell, [i]);
    }
    for (let i = 0; i < mesh.positions.length / 3; i++) {
      const [x, y, z] = cellOf(mesh.positions, i);
      let best = -1, least = Infinity;
      for (let a = x - 1; a <= x + 1; a++) for (let b = y - 1; b <= y + 1; b++) for (let c = z - 1; c <= z + 1; c++) for (const j of cells.get(key(a, b, c)) ?? []) {
        const far = Math.hypot(...[0, 1, 2].map(k => mesh.positions[i * 3 + k] - old.positions[j * 3 + k]));
        if (far > 0.3) continue;
        const cost = far + 4 * Math.hypot(...[0, 1].map(k => mesh.uvs[i * 2 + k] - old.uvs[j * 2 + k])) + 0.2 * (1 - [0, 1, 2].reduce((sum, k) => sum + mesh.normals[i * 3 + k] * old.normals[j * 3 + k], 0));
        if (cost < least) {
          least = cost;
          best = j;
        }
      }
      if (best < 0) return null;
      out.push(best);
    }
    return out;
  }

  function moved(mesh, old, map, frame) {
    const { unit } = ModelMath, positions = new Array(mesh.positions.length), normals = [];
    map.forEach((from, i) => {
      for (let k = 0; k < 3; k++) positions[i * 3 + k] = mesh.positions[i * 3 + k] + frame.positions[from * 3 + k] - old.positions[from * 3 + k];
      normals.push(...unit([0, 1, 2].map(k => mesh.normals[i * 3 + k] + frame.normals[from * 3 + k] - old.normals[from * 3 + k])));
    });
    return { positions, normals };
  }

  function finish(mesh, olds) {
    if (mesh.shapes) return mesh.shapes.count && list(mesh).length ? mesh.shapes : null;
    const faces = list(mesh), usable = olds.filter(old => old.shapes).sort((a, b) => (b.name === mesh.name) - (a.name === mesh.name));
    let source = null, map = null;
    for (const old of usable) {
      map = pairs(mesh, old);
      if (map) {
        source = list(old).length ? old : null;
        break;
      }
    }
    if (!faces.length && !source) return null;
    const count = source && faces.every(({ k }) => ENDS[k] < source.shapes.count) ? source.shapes.count : COUNT, frames = Array.from({ length: count }, () => ({ positions: mesh.positions, normals: mesh.normals }));
    if (source) for (let i = 0; i < Math.min(count, source.shapes.count); i++) if (!STARTS.some((start, k) => i >= start && i <= ENDS[k])) frames[i] = moved(mesh, source, map, source.shapes.at(i));
    NAMES.forEach((_, k) => {
      if (ENDS[k] >= count) return;
      const own = faces.find(face => face.k === k), known = source && ENDS[k] < source.shapes.count ? moved(mesh, source, map, source.shapes.at(ENDS[k])) : null, same = known && (faces.length ? own && gap(own.positions, known.positions) < 0.3 : true), ramp = rampOf(k);
      if (!own && !same) return;
      for (let i = STARTS[k]; i <= ENDS[k]; i++) frames[i] = same ? moved(mesh, source, map, source.shapes.at(i)) : blend(mesh, own, ramp[i - STARTS[k]]);
    });
    if (!source && count > 100) frames[100] = frames[99];
    return { count, at: i => frames[i] };
  }

  function build(model, old) {
    const meshes = model.meshes.map(mesh => ({ ...mesh, shapes: finish(mesh, old?.meshes ?? []), faces: null })), count = Math.max(0, ...meshes.map(mesh => mesh.shapes?.count ?? 0)), notes = [];
    for (const mesh of meshes) {
      if (!count || mesh.shapes?.count === count) continue;
      const { at, count: own } = mesh.shapes ?? { count: 0 };
      mesh.shapes = { count, at: i => i < own ? at(i) : { positions: mesh.positions, normals: mesh.normals } };
    }
    const strange = [...new Set(model.meshes.flatMap(mesh => mesh.faces ?? []).map(face => face.name).filter(name => !NAMES.includes(name.toLowerCase()) && !/^basis$/i.test(name)))];
    if (strange.length) notes.push(`The shape keys ${strange.slice(0, 6).join(', ')}${strange.length > 6 ? ' and more' : ''} were left out, because the games only know these expressions: ${NAMES.join(', ')}.`);
    if (old && namesOf(old).length && !count) notes.push('The expressions of the game model were left out, because this model has another face and no shape keys for them.');
    return { meshes, notes };
  }

  return { version: 50, NAMES, TITLES, SECONDS, ENDS, STARTS, list, namesOf, look, bend, build };
})();
