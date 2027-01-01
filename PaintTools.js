// Changes the pixels of a picture for the paint window. A picture is { width, height, data } with four bytes for each pixel, as ImageData.
// A mask has one byte for each pixel, from 0 to 255 for how much of it is painted. A box is { x, y, width, height }.
const PaintTools = (() => {
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const copy = ({ width, height, data }) => ({ width, height, data: data.slice() });
  const whole = ({ width, height }) => ({ x: 0, y: 0, width, height });
  const isEmpty = box => !box || box.width < 1 || box.height < 1;

  function meet(a, b) {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    return { x, y, width: Math.max(0, Math.min(a.x + a.width, b.x + b.width) - x), height: Math.max(0, Math.min(a.y + a.height, b.y + b.height) - y) };
  }

  function join(a, b) {
    if (isEmpty(a)) return b;
    if (isEmpty(b)) return a;
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
    return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
  }

  // The part of a picture in a box. What is outside of the picture gets the colour "fill".
  function cut(picture, box, fill = [0, 0, 0, 0]) {
    const { width, height } = box, data = new Uint8ClampedArray(width * height * 4), inside = meet(whole(picture), box);
    if (inside.width < width || inside.height < height) if (fill.some(Boolean)) for (let i = 0; i < data.length; i++) data[i] = fill[i & 3];
    for (let y = inside.y; y < inside.y + inside.height; y++) {
      const from = (y * picture.width + inside.x) * 4;
      data.set(picture.data.subarray(from, from + inside.width * 4), ((y - box.y) * width + inside.x - box.x) * 4);
    }
    return { width, height, data };
  }

  // Puts the pixels of a part back as they are, also the see-through ones.
  function put(picture, part, x, y) {
    const inside = meet(whole(picture), { x, y, width: part.width, height: part.height });
    for (let row = inside.y; row < inside.y + inside.height; row++) {
      const from = ((row - y) * part.width + inside.x - x) * 4;
      picture.data.set(part.data.subarray(from, from + inside.width * 4), (row * picture.width + inside.x) * 4);
    }
    return inside;
  }

  // Draws a colour over a pixel.
  function over(data, i, red, green, blue, alpha) {
    if (alpha >= 1 || !data[i + 3]) {
      data[i] = red;
      data[i + 1] = green;
      data[i + 2] = blue;
      data[i + 3] = alpha >= 1 ? 255 : alpha * 255;
      return;
    }
    const below = data[i + 3] / 255 * (1 - alpha), sum = alpha + below;
    data[i] = (red * alpha + data[i] * below) / sum;
    data[i + 1] = (green * alpha + data[i + 1] * below) / sum;
    data[i + 2] = (blue * alpha + data[i + 2] * below) / sum;
    data[i + 3] = sum * 255;
  }

  // Draws a part over a picture. See-through pixels leave what is there.
  function lay(picture, part, x, y) {
    const inside = meet(whole(picture), { x, y, width: part.width, height: part.height });
    for (let row = inside.y; row < inside.y + inside.height; row++) {
      let from = ((row - y) * part.width + inside.x - x) * 4, to = (row * picture.width + inside.x) * 4;
      for (let k = 0; k < inside.width; k++, from += 4, to += 4) if (part.data[from + 3]) over(picture.data, to, part.data[from], part.data[from + 1], part.data[from + 2], part.data[from + 3] / 255);
    }
    return inside;
  }

  // A selection is a box, and with a mask only some of the pixels in it.
  const isIn = (area, x, y) => !area || x >= area.x && y >= area.y && x < area.x + area.width && y < area.y + area.height && (!area.mask || area.mask[(y - area.y) * area.width + x - area.x] > 0);

  // Paints the mask on the pixels that were in "before", so a stroke that crosses itself is not darker there. Without a colour it erases.
  // "ground" is what is under an erased pixel in files that cannot be see-through.
  function paint(picture, before, mask, box, { colour, strength = 1, area = null, ground = null }) {
    const inside = meet(whole(picture), box), { width, data } = picture;
    for (let y = inside.y; y < inside.y + inside.height; y++) for (let x = inside.x; x < inside.x + inside.width; x++) {
      const at = y * width + x, i = at * 4;
      for (let k = 0; k < 4; k++) data[i + k] = before.data[i + k];
      if (!mask[at] || !isIn(area, x, y)) continue;
      const much = mask[at] / 255 * strength;
      if (colour) over(data, i, colour[0], colour[1], colour[2], much);
      else if (ground) over(data, i, ground[0], ground[1], ground[2], much);
      else data[i + 3] = before.data[i + 3] * (1 - much);
    }
    return inside;
  }

  // How much of a pixel is painted at a distance from the edge. Inside of the edge the distance is below 0.
  const EDGES = {
    sharp: distance => distance <= 0 ? 255 : 0,
    smooth: distance => clamp(0.5 - distance, 0, 1) * 255,
    soft: (distance, radius) => {
      const part = clamp(-distance / Math.max(1, radius), 0, 1);
      return part * part * (3 - 2 * part) * 255;
    }
  };

  function cover({ width, height, mask }, box, amount) {
    const x = Math.floor(box.x), y = Math.floor(box.y), inside = meet({ x: 0, y: 0, width, height }, { x, y, width: Math.ceil(box.x + box.width) - x, height: Math.ceil(box.y + box.height) - y });
    for (let y = inside.y; y < inside.y + inside.height; y++) for (let x = inside.x; x < inside.x + inside.width; x++) {
      const value = amount(x + 0.5, y + 0.5), at = y * width + x;
      if (value > mask[at]) mask[at] = value;
    }
    return inside;
  }

  // The middle of a brush. A brush with an even size is centred between two pixels.
  const centre = ([x, y], size) => size % 2 ? [Math.floor(x) + 0.5, Math.floor(y) + 0.5] : [Math.round(x), Math.round(y)];

  function line(layer, from, to, size, edge) {
    const [ax, ay] = centre(from, size), [bx, by] = centre(to, size), dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy, radius = size / 2, reach = radius + 1;
    return cover(layer, { x: Math.min(ax, bx) - reach, y: Math.min(ay, by) - reach, width: Math.abs(dx) + reach * 2, height: Math.abs(dy) + reach * 2 }, (x, y) => {
      const part = long ? clamp(((x - ax) * dx + (y - ay) * dy) / long, 0, 1) : 0;
      return EDGES[edge](Math.hypot(x - ax - part * dx, y - ay - part * dy) - radius, radius);
    });
  }

  // The box between two pixels, with both of them in it.
  function boxBetween([ax, ay], [bx, by]) {
    const x = Math.floor(Math.min(ax, bx)), y = Math.floor(Math.min(ay, by));
    return { x, y, width: Math.floor(Math.max(ax, bx)) - x + 1, height: Math.floor(Math.max(ay, by)) - y + 1 };
  }

  // A rectangle or an ellipse. Without "size" it is filled, and else that is how thick its line is.
  function shape(layer, kind, box, size, edge) {
    const a = box.width / 2, b = box.height / 2, mx = box.x + a, my = box.y + b;
    const distance = kind === 'ellipse' ? (x, y) => {
      const u = (x - mx) / a, v = (y - my) / b, far = Math.hypot(u, v), slope = Math.hypot(u / a, v / b);
      return slope ? far * (far - 1) / slope : -Math.min(a, b);
    } : (x, y) => Math.max(Math.abs(x - mx) - a, Math.abs(y - my) - b);
    const round = edge === 'soft' ? 'smooth' : edge;
    return cover(layer, { x: box.x - 1, y: box.y - 1, width: box.width + 2, height: box.height + 2 }, (x, y) => {
      const outside = distance(x, y);
      return EDGES[round](size ? Math.max(outside, -outside - size + (round === 'sharp' ? 0.001 : 0)) : outside);
    });
  }

  // The pixels with nearly the same colour as the one at x, y: { mask, box }. Two see-through pixels are always the same.
  function similar(picture, x, y, tolerance, everywhere, area = null) {
    const { width, height, data } = picture, mask = new Uint8Array(width * height), start = y * width + x, own = data.slice(start * 4, start * 4 + 4), most = tolerance * 2.55;
    const fits = at => {
      const i = at * 4;
      if (!own[3] && !data[i + 3]) return true;
      return Math.abs(data[i] - own[0]) <= most && Math.abs(data[i + 1] - own[1]) <= most && Math.abs(data[i + 2] - own[2]) <= most && Math.abs(data[i + 3] - own[3]) <= most;
    };
    let low = [x, y], high = [x, y];
    const add = (px, py) => {
      mask[py * width + px] = 255;
      low = [Math.min(low[0], px), Math.min(low[1], py)];
      high = [Math.max(high[0], px), Math.max(high[1], py)];
    };
    const can = (px, py) => !mask[py * width + px] && isIn(area, px, py) && fits(py * width + px);
    if (everywhere) for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) if (can(px, py)) add(px, py);
    if (!everywhere && can(x, y)) {
      const open = [[x, y]];
      while (open.length) {
        const [px, py] = open.pop();
        if (!can(px, py)) continue;
        let from = px, to = px;
        while (from > 0 && can(from - 1, py)) from--;
        while (to < width - 1 && can(to + 1, py)) to++;
        for (let k = from; k <= to; k++) add(k, py);
        for (const next of [py - 1, py + 1]) if (next >= 0 && next < height) for (let k = from; k <= to; k++) if (can(k, next) && (k === from || !can(k - 1, next))) open.push([k, next]);
      }
    }
    return { mask, box: { x: low[0], y: low[1], width: high[0] - low[0] + 1, height: high[1] - low[1] + 1 } };
  }

  // Makes a new picture where every pixel comes from another place.
  function moved({ width: old, data }, width, height, from) {
    const source = new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)), out = new Uint32Array(width * height);
    for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
      const [px, py] = from(x, y);
      out[i] = source[py * old + px];
    }
    return { width, height, data: new Uint8ClampedArray(out.buffer) };
  }

  const flip = (picture, upDown) => moved(picture, picture.width, picture.height, (x, y) => upDown ? [x, picture.height - 1 - y] : [picture.width - 1 - x, y]);
  const turn = (picture, left) => moved(picture, picture.height, picture.width, (x, y) => left ? [picture.width - 1 - y, x] : [y, picture.height - 1 - x]);

  // Every value goes from -100 to 100, and the hue from -180 to 180 degrees.
  function adjust({ width, height, data }, { brightness = 0, contrast = 0, saturation = 0, hue = 0 }) {
    const out = data.slice(), light = brightness * 1.28, times = contrast < 0 ? 1 + contrast / 100 : 1 + contrast / 33, much = 1 + saturation / (saturation > 0 ? 50 : 100);
    // Turns the colours around the line from black to white.
    const angle = hue * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), third = (1 - cos) / 3, side = Math.sqrt(1 / 3) * sin;
    const same = cos + third, next = third - side, last = third + side;
    for (let i = 0; i < out.length; i += 4) {
      let [red, green, blue] = [data[i], data[i + 1], data[i + 2]];
      if (hue) [red, green, blue] = [red * same + green * next + blue * last, red * last + green * same + blue * next, red * next + green * last + blue * same];
      const grey = red * 0.299 + green * 0.587 + blue * 0.114, change = value => ((grey + (value - grey) * much) - 128) * times + 128 + light;
      out[i] = change(red);
      out[i + 1] = change(green);
      out[i + 2] = change(blue);
    }
    return { width, height, data: out };
  }

  // The mean of the pixels around each one. See-through pixels do not give their colour to the others.
  function blur({ width, height, data }) {
    const pass = (from, across) => {
      const out = new Float32Array(from.length), step = across ? 4 : width * 4;
      for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i += 4) {
        const at = across ? x : y, end = (across ? width : height) - 1;
        for (let k = 0; k < 4; k++) out[i + k] = (from[at ? i - step + k : i + k] + from[i + k] * 2 + from[at < end ? i + step + k : i + k]) / 4;
      }
      return out;
    };
    const start = new Float32Array(data.length), out = new Uint8ClampedArray(data.length);
    for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 4; k++) start[i + k] = k < 3 ? data[i + k] * data[i + 3] / 255 : data[i + 3];
    const mixed = pass(pass(start, true), false);
    for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 4; k++) out[i + k] = k === 3 ? mixed[i + 3] : mixed[i + 3] > 0.5 ? mixed[i + k] * 255 / mixed[i + 3] : data[i + k];
    return { width, height, data: out };
  }

  function sharpen(picture) {
    const soft = blur(picture), out = picture.data.slice();
    for (let i = 0; i < out.length; i++) if (i % 4 < 3) out[i] = picture.data[i] * 2 - soft.data[i];
    return { ...picture, data: out };
  }

  const grey = picture => adjust(picture, { saturation: -100 });

  function invert({ width, height, data }) {
    const out = data.slice();
    for (let i = 0; i < out.length; i++) if (i % 4 < 3) out[i] = 255 - data[i];
    return { width, height, data: out };
  }

  // The colours that a picture has the most of, as [red, green, blue].
  function common({ data }, most) {
    const counts = new Map(), step = 4 * Math.max(1, Math.floor(data.length / 4 / 200000));
    for (let i = 0; i < data.length; i += step) if (data[i + 3] > 127) {
      const colour = data[i] << 16 | data[i + 1] << 8 | data[i + 2];
      counts.set(colour, (counts.get(colour) ?? 0) + 1);
    }
    const chosen = [];
    // Shades that look the same are only there once.
    for (const [colour] of [...counts].sort((a, b) => b[1] - a[1])) {
      const next = [colour >> 16, colour >> 8 & 255, colour & 255];
      if (chosen.every(other => other.reduce((sum, value, k) => sum + Math.abs(value - next[k]), 0) > 36)) chosen.push(next);
      if (chosen.length >= most) break;
    }
    return chosen;
  }

  // Palettes. A palette is a list of [red, green, blue]. Entries before "first" are for see-through pixels.
  const keyOf = colour => colour[0] << 16 | colour[1] << 8 | colour[2];

  // How many pixels have each colour.
  function tally({ data }) {
    const counts = new Map();
    let last = -1, count = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      const colour = data[i] << 16 | data[i + 1] << 8 | data[i + 2];
      if (colour !== last) {
        if (count) counts.set(last, (counts.get(last) ?? 0) + count);
        last = colour;
        count = 0;
      }
      count++;
    }
    if (count) counts.set(last, (counts.get(last) ?? 0) + count);
    return counts;
  }

  // The number of every colour. When it is there more than once, the pixels belong to the first one.
  function owners(list, first = 0) {
    const numbers = new Map();
    for (let i = list.length - 1; i >= first; i--) numbers.set(keyOf(list[i]), i);
    return numbers;
  }

  // Which colours are other ones in the second palette, as [old, new].
  const changesOf = (from, to, first = 0) => [...owners(from, first).values()].filter(i => to[i] && keyOf(from[i]) !== keyOf(to[i])).map(i => [from[i], to[i]]);

  // Changes the pixels with these colours, and gives how many there were.
  function recolour({ data }, changes) {
    const next = new Map(changes.map(([from, to]) => [keyOf(from), to]));
    let count = 0;
    if (next.size) for (let i = 0; i < data.length; i += 4) {
      const to = data[i + 3] ? next.get(data[i] << 16 | data[i + 1] << 8 | data[i + 2]) : null;
      if (!to) continue;
      data[i] = to[0];
      data[i + 1] = to[1];
      data[i + 2] = to[2];
      count++;
    }
    return count;
  }

  // Gives the colour of the palette that is most like another one.
  function nearestIn(list, first = 0) {
    const known = new Map([...owners(list, first)].map(([key, i]) => [key, list[i]]));
    return (red, green, blue) => {
      const key = red << 16 | green << 8 | blue;
      if (!known.has(key)) {
        let best = list[first], least = Infinity;
        for (let i = first; i < list.length; i++) {
          const distance = (list[i][0] - red) ** 2 * 3 + (list[i][1] - green) ** 2 * 6 + (list[i][2] - blue) ** 2;
          if (distance < least) [best, least] = [list[i], distance];
        }
        known.set(key, best);
      }
      return known.get(key);
    };
  }

  // Gives every pixel in the box a colour of the palette. With "mix" the pixels around it make up for the difference.
  function snap(picture, list, first = 0, box = whole(picture), mix = false) {
    const nearest = nearestIn(list, first), inside = meet(whole(picture), box), { width, data } = picture;
    let now = new Float32Array((inside.width + 2) * 3), below = now.slice();
    for (let y = inside.y; y < inside.y + inside.height; y++) {
      for (let x = inside.x, e = 3; x < inside.x + inside.width; x++, e += 3) {
        const i = (y * width + x) * 4;
        if (!data[i + 3]) continue;
        const want = [0, 1, 2].map(k => mix ? clamp(Math.round(data[i + k] + now[e + k]), 0, 255) : data[i + k]), colour = nearest(...want);
        for (let k = 0; k < 3; k++) {
          data[i + k] = colour[k];
          if (!mix) continue;
          const left = (want[k] - colour[k]) / 16;
          now[e + 3 + k] += left * 7;
          below[e - 3 + k] += left * 3;
          below[e + k] += left * 5;
          below[e + 3 + k] += left;
        }
      }
      [now, below] = [below, now.fill(0)];
    }
  }

  // Selects every pixel with one of these colours.
  function withColours({ width, height, data }, colours) {
    const keys = new Set(colours.map(keyOf)), mask = new Uint8Array(width * height);
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0, at = 0; y < height; y++) for (let x = 0; x < width; x++, at++) {
      const i = at * 4;
      if (!data[i + 3] || !keys.has(data[i] << 16 | data[i + 1] << 8 | data[i + 2])) continue;
      mask[at] = 255;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
    if (right < 0) return null;
    const area = { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }, part = new Uint8Array(area.width * area.height);
    for (let y = 0; y < area.height; y++) part.set(mask.subarray((y + top) * width + left, (y + top) * width + right + 1), y * area.width);
    return { ...area, mask: part };
  }

  // Puts greys first and then one kind of colour after the other, each from dark to light.
  function inOrder(list) {
    const place = ([red, green, blue]) => {
      const most = Math.max(red, green, blue), wide = most - Math.min(red, green, blue), light = red * 0.299 + green * 0.587 + blue * 0.114;
      if (wide < 20 || wide < most * 0.12) return light;
      const hue = most === red ? (green - blue) / wide + 6 : most === green ? (blue - red) / wide + 2 : (red - green) / wide + 4;
      return 1000 * (1 + Math.round(hue % 6 * 2) % 12) + light;
    };
    return list.map(colour => [place(colour), colour]).sort((a, b) => a[0] - b[0]).map(([, colour]) => colour);
  }

  return { keyOf, tally, owners, changesOf, recolour, nearestIn, snap, withColours, inOrder, copy, whole, isEmpty, meet, join, cut, put, lay, isIn, paint, line, boxBetween, shape, similar, flip, turn, adjust, blur, sharpen, grey, invert, common };
})();
