const ModelTexture = (() => {
  const LEVELS = [0x100, 0x200, 0x400, 0x800, 0x1000, 0x2000, 0x4000], LITERALS = [128, 256, 512, 1024], ZEROS = [512, 1024, 2048, 3072];

  function levelOf(size) {
    if (size <= 0x80) return size ? 32 - Math.clz32(size) : 0;
    let level = 8;
    while (level < 15 && size >= LEVELS[level - 8]) level++;
    return level;
  }

  class Bits {
    constructor(data, at) {
      this.data = data;
      this.at = at * 8;
    }

    take(count) {
      let value = 0;
      for (let i = 0; i < count; i++, this.at++) value |= (this.data[this.at >> 3] >> (this.at & 7) & 1) << i;
      return value;
    }
  }

  function fill(out, at, stride, width, height, value) {
    for (let y = 0; y < height; y++) out.fill(value, at + y * stride, at + y * stride + width);
  }

  function readBase(coder, bits, newModel, out, stride, width, height) {
    if (bits.take(1)) return fill(out, 0, stride, width, height, bits.take(16));
    const most = bits.take(16), model = newModel(most);
    const next = () => {
      const value = model.read(coder, most + 1);
      return value && bits.take(1) ? -value : value;
    };
    for (let y = 0; y < height; y++) {
      let left = 0;
      for (let x = 0; x < width; x++) {
        const at = y * stride + x, above = y && out[at - stride];
        if (!x && !y) left = bits.take(16);
        else if (!y) left += next();
        else left = (x ? Math.trunc((above + left) / 2) : above) + next();
        out[at] = left;
      }
    }
    return undefined;
  }

  function readBand(coder, bits, newModel, out, start, stride, width, height) {
    const scale = bits.take(16);
    if (bits.take(1)) return fill(out, start, stride, width, height, bits.take(16) * scale);
    const most = bits.take(16), models = Array.from({ length: levelOf(most * scale) + 1 }, () => newModel(most)), literalModel = newModel(63), zeroModel = newModel(255);
    const signed = value => value && bits.take(1) ? -value * scale : value * scale, first = signed(coder.value(most + 1));
    let at = start, above = start, left = first, up = first, corner = first, rest = width - 1, rows = height, literals = 0, zeros = 0;
    out[at++] = first;
    const nextRow = () => {
      if (!--rows) return false;
      at += stride - width;
      above = at - stride;
      left = corner = up = out[above++];
      rest = width;
      return true;
    };
    if (!rest && !nextRow()) return undefined;
    while (true) {
      literals = literalModel.read(coder, () => bits.take(6));
      if (literals >= 60) literals = LITERALS[literals - 60];
      zeros = zeroModel.read(coder, () => bits.take(8));
      if (zeros) zeros = (zeros >= 252 ? ZEROS[zeros - 252] : zeros) + 2;
      while (literals) {
        const right = rest > 1 ? out[above] : left;
        const value = signed(models[levelOf(Math.abs(right) + Math.abs(corner) + Math.abs(up) + Math.abs(left) >> 2)].read(coder, most + 1));
        out[at++] = value;
        above++;
        left = value;
        corner = up;
        up = right;
        literals--;
        if (!--rest && !nextRow()) return undefined;
      }
      while (zeros) {
        if (zeros >= rest) {
          zeros -= rest;
          out.fill(0, at, at + rest);
          at += rest;
          if (!nextRow()) return undefined;
        } else {
          rest -= zeros;
          above += zeros;
          out.fill(0, at, at + zeros);
          at += zeros;
          zeros = 0;
          corner = out[above - 2];
          up = out[above - 1];
          left = 0;
        }
      }
    }
  }

  const round = value => Math.trunc((value + (value < 0 ? -0x8000 : 0x7fff)) / 0x10000), halve = value => Math.trunc((value + (value < 0 ? -2 : 1)) / 2);

  function joinLine(low, high, out, count, short) {
    if (short) {
      for (let i = 0; i < count; i++) {
        out[i * 2] = high ? halve(low[i] * 2 + high[i]) : low[i];
        out[i * 2 + 1] = high ? halve(low[i] * 2 - high[i]) : low[i];
      }
      return;
    }
    const lowAt = i => low[i < 0 ? -i : i >= count ? 2 * count - 1 - i : i], highAt = i => high[i < 0 ? -1 - i : i >= count ? 2 * count - 2 - i : i];
    for (let i = 0; i < count; i++) {
      let even = low[i] * 0xc9da - (lowAt(i - 1) + lowAt(i + 1)) * 0xa6b, odd = (low[i] + lowAt(i + 1)) * 0x6b08 - (lowAt(i - 1) + lowAt(i + 2)) * 0x1086;
      if (high) {
        even += (highAt(i - 1) + high[i]) * 0x609d - (highAt(i - 2) + highAt(i + 1)) * 0x61b;
        odd += (highAt(i - 1) + highAt(i + 1)) * 0x1c52 - high[i] * 0xda4a - (highAt(i - 2) + highAt(i + 2)) * 0x9af;
      }
      out[i * 2] = round(even);
      out[i * 2 + 1] = round(odd);
    }
  }

  function join(out, stride, width, height, rows) {
    const line = new Int16Array(Math.max(width, height)), side = width >> 1, middle = height >> 1, low = new Int16Array(middle), high = new Int16Array(middle);
    for (let y = 0; y < height; y++) {
      const at = y * stride;
      joinLine(out.slice(at, at + side), !rows || rows[y] ? out.slice(at + side, at + width) : null, line, side, width < 12);
      out.set(line.subarray(0, width), at);
    }
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < middle; y++) {
        low[y] = out[2 * y * stride + x];
        high[y] = out[(2 * y + 1) * stride + x];
      }
      joinLine(low, high, line, middle, height < 10);
      for (let y = 0; y < height; y++) out[y * stride + x] = line[y];
    }
  }

  function readPlane(data, start, width, height, newer) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength), first = view.getUint32(start, true), second = view.getUint32(start + 4, true);
    const coder = newer ? new ModelOodle.RangeCoder(data, start + 8) : new ModelOodle.BitCoder(data, start + 8), bits = new Bits(data, start + 8 + first);
    const newModel = most => newer ? new ModelOodle.RangeModel(most, most + 1) : new ModelOodle.CountModel(most + 1), out = new Int16Array(width * height);
    readBase(coder, bits, newModel, out, width * 16, width >> 4, height >> 4);
    for (let level = 4; level; level--) {
      const side = width >> level, down = width << level - 1;
      for (const at of [side, down, side + down]) readBand(coder, bits, newModel, out, at, width << level, side, height >> level);
    }
    const flat = coder.value(height + 1);
    const rows = Uint8Array.from({ length: height }, () => {
      const full = coder.peek(height) >= flat;
      coder.take(full ? flat : 0, full ? height - flat : flat, height);
      return full;
    });
    for (let level = 3; level >= 0; level--) join(out, width << level, width >> level, height >> level, level ? null : rows);
    return { out, end: start + 8 + first + second };
  }

  function unpackBink(data, width, height, format) {
    const image = new Uint8ClampedArray(width * height * 4), alpha = format & 1, parts = alpha ? 4 : 3;
    if (width * height <= 256) {
      for (let i = 0; i < width * height; i++) image.set([...data.subarray(i * parts, i * parts + 3), alpha ? data[i * 4 + 3] : 255], i * 4);
      return image;
    }
    const wide = width + 15 & ~15, high = height + 15 & ~15, padded = new Uint8Array(data.length + 16), planes = [];
    padded.set(data);
    let at = 4;
    for (let i = 0; i < parts; i++) {
      const { out, end } = readPlane(padded, at, wide, high, format & 4);
      planes.push(out);
      at = end;
    }
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const from = y * wide + x, to = (y * width + x) * 4, a = planes[0][from], b = planes[1][from], c = planes[2][from], d = alpha ? planes[3][from] : 1023;
        const green = a - Math.trunc((b + c) / 4), plain = format & 2;
        image[to] = plain ? a >> 2 : b + green;
        image[to + 1] = plain ? b >> 2 : green;
        image[to + 2] = plain ? c >> 2 : c + green;
        image[to + 3] = plain ? d >> 2 : d;
      }
    }
    return image;
  }

  function unpackBlocks(data, width, height, format) {
    const image = new Uint8ClampedArray(width * height * 4), view = new DataView(data.buffer, data.byteOffset, data.byteLength), size = format < 2 ? 8 : 16;
    const colour = value => [(value >> 11) * 255 / 31, (value >> 5 & 63) * 255 / 63, (value & 31) * 255 / 31];
    let at = 0;
    for (let y = 0; y < height; y += 4) {
      for (let x = 0; x < width; x += 4, at += size) {
        const colours = at + size - 8, a = view.getUint16(colours, true), b = view.getUint16(colours + 2, true), picks = view.getUint32(colours + 4, true), first = colour(a), second = colour(b), four = size === 16 || a > b;
        const mix = (p, q) => first.map((value, i) => (value * p + second[i] * q) / (p + q)), palette = [first, second, four ? mix(2, 1) : mix(1, 1), four ? mix(1, 2) : [0, 0, 0]];
        const from = data[at], to = data[at + 1], steps = from > to ? 7 : 5, alphas = [from, to, ...Array.from({ length: steps - 1 }, (_, i) => ((steps - 1 - i) * from + (i + 1) * to) / steps), 0, 255];
        for (let i = 0; i < 16; i++) {
          const px = x + i % 4, py = y + (i >> 2), pick = picks >>> i * 2 & 3;
          if (px >= width || py >= height) continue;
          let alpha = !four && pick === 3 && format === 1 ? 0 : 255;
          if (format === 2) alpha = (data[at + (i >> 1)] >> i % 2 * 4 & 15) * 17;
          if (format > 2) alpha = alphas[[0, 1, 2].reduce((sum, k) => sum | (data[at + 2 + (i * 3 + k >> 3)] >> (i * 3 + k & 7) & 1) << k, 0)];
          image.set([...palette[pick], alpha], (py * width + px) * 4);
        }
      }
    }
    return image;
  }

  function unpackRaw(data, width, height, stride, { bytes, shifts, bits }) {
    const image = new Uint8ClampedArray(width * height * 4), line = stride || width * bytes;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let value = 0;
        for (let i = 0; i < bytes; i++) value += data[y * line + x * bytes + i] * 256 ** i;
        const part = i => bits[i] ? Math.floor(value / 2 ** shifts[i]) % 2 ** bits[i] * 255 / (2 ** bits[i] - 1) : i === 3 ? 255 : 0;
        image.set([part(0), part(1), part(2), part(3)], (y * width + x) * 4);
      }
    }
    return image;
  }

  return { version: 56, unpackBink, unpackBlocks, unpackRaw };
})();
