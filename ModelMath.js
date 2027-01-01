const ModelMath = (() => {
  const NONE = [1, 0, 0, 0, 1, 0, 0, 0, 1], MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

  function multiply(a, b) {
    const out = new Array(16);
    for (let column = 0; column < 4; column++) {
      for (let row = 0; row < 4; row++) {
        out[column * 4 + row] = a[row] * b[column * 4] + a[4 + row] * b[column * 4 + 1] + a[8 + row] * b[column * 4 + 2] + a[12 + row] * b[column * 4 + 3];
      }
    }
    return out;
  }

  function invert(m) {
    const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m, size = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e), k = size ? 1 / size : 0;
    const n = [(e * i - f * h) * k, (c * h - b * i) * k, (b * f - c * e) * k, 0, (f * g - d * i) * k, (a * i - c * g) * k, (c * d - a * f) * k, 0, (d * h - e * g) * k, (b * g - a * h) * k, (a * e - b * d) * k, 0, 0, 0, 0, 1];
    for (let row = 0; row < 3; row++) n[12 + row] = -(n[row] * x + n[4 + row] * y + n[8 + row] * z);
    return n;
  }

  const point = (m, [x, y, z]) => [0, 1, 2].map(row => m[row] * x + m[4 + row] * y + m[8 + row] * z + m[12 + row]);
  const direction = (m, [x, y, z]) => [0, 1, 2].map(row => m[row] * x + m[4 + row] * y + m[8 + row] * z);
  const length = v => Math.hypot(...v);
  const unit = v => {
    const size = length(v);
    return size > 1e-12 ? v.map(x => x / size) : v;
  };
  const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d];
  const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

  function turn([x, y, z, w]) {
    return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)];
  }

  function matrixOf({ position, rotation, scale }) {
    const r = turn(rotation), out = [...MATRIX];
    for (let column = 0; column < 3; column++) {
      for (let row = 0; row < 3; row++) out[column * 4 + row] = r[row] * scale[column] + r[3 + row] * scale[3 + column] + r[6 + row] * scale[6 + column];
      out[12 + column] = position[column];
    }
    return out;
  }

  function rotationOf([a, b, c, d, e, f, g, h, i]) {
    const sum = a + e + i;
    let q;
    if (sum > 0) {
      const s = Math.sqrt(sum + 1) * 2;
      q = [(f - h) / s, (g - c) / s, (b - d) / s, s / 4];
    } else if (a > e && a > i) {
      const s = Math.sqrt(1 + a - e - i) * 2;
      q = [s / 4, (b + d) / s, (g + c) / s, (f - h) / s];
    } else if (e > i) {
      const s = Math.sqrt(1 + e - a - i) * 2;
      q = [(b + d) / s, s / 4, (f + h) / s, (g - c) / s];
    } else {
      const s = Math.sqrt(1 + i - a - e) * 2;
      q = [(g + c) / s, (f + h) / s, s / 4, (b - d) / s];
    }
    return unit(q);
  }

  function split(m) {
    const columns = [0, 1, 2].map(i => m.slice(i * 4, i * 4 + 3)), position = m.slice(12, 15);
    let x = unit(columns[0]);
    if (length(x) < 0.5) x = [1, 0, 0];
    let y = columns[1].map((value, i) => value - x[i] * dot(columns[1], x));
    y = length(y) > 1e-9 ? unit(y) : unit(cross(Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], x));
    const z = cross(x, y), axes = [x, y, z], scale = axes.flatMap(axis => columns.map(column => dot(axis, column)));
    if (columns.every((column, i) => Math.abs(length(column) - 1) < 1e-5 && Math.abs(dot(column, columns[(i + 1) % 3])) < 1e-5) && dot(cross(columns[0], columns[1]), columns[2]) > 0) return { position, rotation: rotationOf([...x, ...y, ...z]), scale: [...NONE] };
    return { position, rotation: rotationOf([...x, ...y, ...z]), scale: scale.map(value => Math.abs(value) < 1e-7 ? 0 : value) };
  }

  const still = scale => scale.every((value, i) => Math.abs(value - NONE[i]) < 1e-5);
  const straight = scale => scale.every((value, i) => i % 4 === 0 || Math.abs(value) < 1e-4);

  function blend(a, b, part) {
    return a.map((value, i) => value + (b[i] - value) * part);
  }

  function sample({ degree, times, values, width }, time) {
    const count = times.length, valueAt = i => {
      const at = Math.min(count - 1, Math.max(0, i)) * width;
      return Array.from(values.subarray ? values.subarray(at, at + width) : values.slice(at, at + width));
    };
    if (count === 1) return valueAt(0);
    let low = 0, high = count;
    while (high - low > 1) {
      const middle = low + high >> 1;
      if (times[middle] <= time) low = middle; else high = middle;
    }
    const k = low + 1, timeAt = i => times[Math.min(count - 1, Math.max(0, i))];
    if (!(degree > 0 && degree < 10)) return valueAt(k - 1);
    let points = Array.from({ length: degree + 1 }, (_, i) => valueAt(k - degree + i));
    if (width === 4) for (let i = 1; i < points.length; i++) if (dot(points[i], points[i - 1]) < 0) points[i] = points[i].map(value => -value);
    for (let level = degree; level > 0; level--) {
      points = points.slice(1).map((next, i) => {
        const at = k - level + i, from = timeAt(at), span = timeAt(at + level) - from;
        return blend(points[i], next, span > 0 ? (time - from) / span : 0);
      });
    }
    return width === 4 ? unit(points[0]) : points[0];
  }

  function poseOf(track, bone, time) {
    if (!track) return bone;
    return {
      position: track.position ? sample(track.position, time) : [0, 0, 0],
      rotation: track.rotation ? sample(track.rotation, time) : [0, 0, 0, 1],
      scale: track.scale ? sample(track.scale, time) : NONE
    };
  }

  function mix(poses) {
    if (poses.length === 1) return poses[0];
    const [first] = poses, average = (part, turned = value => value) => first[part].map((_, k) => poses.reduce((sum, pose) => sum + turned(pose[part], pose)[k], 0) / poses.length);
    return { position: average('position'), rotation: unit(average('rotation', value => dot(value, first.rotation) < 0 ? value.map(part => -part) : value)), scale: average('scale') };
  }

  function layered(bones, layers) {
    const out = [];
    bones.forEach((bone, i) => {
      const poses = layers.flatMap(({ animation, time }) => animation.tracks.has(bone.name) ? [poseOf(animation.tracks.get(bone.name), bone, time)] : []);
      const own = matrixOf(poses.length ? mix(poses) : bone);
      out[i] = bone.parent >= 0 ? multiply(out[bone.parent], own) : own;
    });
    return out;
  }

  const worlds = (bones, animation, time) => layered(bones, animation ? [{ animation, time }] : []);

  return { version: 56, NONE, MATRIX, multiply, invert, point, direction, length, unit, cross, dot, turn, matrixOf, rotationOf, split, still, straight, sample, poseOf, layered, worlds };
})();
