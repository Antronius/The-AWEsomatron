const ModelOodle = (() => {
  const LONG = [128, 192, 256, 512];
  const lengthOf = code => code < 61 ? code + 1 : LONG[code - 61];

  function headersOf(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return [0, 1, 2].map(i => {
      const [a, b, c] = [0, 4, 8].map(at => view.getUint32(i * 12 + at, true));
      return { literals: a & 511, range: a >>> 9, usedLiterals: b & 511, usedFar: b >>> 9, usedFarthest: b >>> 19, usedLengths: [24, 16, 8, 0].map(shift => c >>> shift & 255) };
    });
  }

  function copyBack(out, at, distance, length) {
    if (distance > at || at + length > out.length) throw new Error('The compressed data in this file is damaged.');
    for (let i = 0; i < length; i++) out[at + i] = out[at + i - distance];
  }

  class BitCoder {
    constructor(data, at) {
      this.data = data;
      this.at = at * 8;
      this.low = 0;
      this.high = 0x7fffffff;
      this.code = 0;
      for (let i = 0; i < 31; i++) this.code = this.code * 2 + this.bit();
    }

    bit() {
      const at = this.at++;
      return this.data[at >> 3] >> (at & 7) & 1;
    }

    peek(total) {
      return Math.floor(((this.code - this.low + 1) * total - 1) / (this.high - this.low + 1));
    }

    take(start, size, total) {
      const range = this.high - this.low + 1;
      let high = this.low + Math.floor(range * (start + size) / total) - 1, low = this.low + Math.floor(range * start / total), code = this.code;
      while (!((high ^ low) & 0x40000000)) {
        high = high << 1 & 0x7fffffff | 1;
        low = low << 1 & 0x7fffffff;
        code = code << 1 & 0x7fffffff | this.bit();
      }
      while (low & 0x20000000 && !(high & 0x20000000)) {
        low = (low & 0x1fffffff) << 1;
        high = (high << 1 | 0x40000001) & 0x7fffffff;
        code = (code ^ 0x20000000) << 1 & 0x7fffffff | this.bit();
      }
      this.low = low;
      this.high = high;
      this.code = code;
    }

    value(total) {
      const found = this.peek(total);
      this.take(found, 1, total);
      return found;
    }
  }

  function groupStart(before, count) {
    const size = before + 1;
    if (size < 6) return 1;
    let best = 0, cost = Infinity;
    for (let shift = 0; shift < 16; shift++) {
      const step = 1 << shift, parts = Math.min(16, Math.ceil(size / step)), next = Math.max(step, size - (parts - 1) * step);
      if (next < cost) {
        best = shift;
        cost = next;
      }
      if (step > size) break;
    }
    const limit = 15 << best;
    return (count < limit ? count >> best << best : limit) || 1;
  }

  function halve(model) {
    const { counts, values } = model;
    let most = 0, where = 0;
    counts[0] >>= 1;
    model.total = counts[0];
    for (let i = 1; i <= model.used; i++) {
      while (counts[i] <= 1 && i < model.used) {
        counts[i] = counts[model.used];
        values[i] = values[model.used];
        counts[model.used--] = 0;
      }
      if (counts[i] <= 1) {
        counts[i] = 0;
        model.used--;
        break;
      }
      counts[i] >>= 1;
      model.total += counts[i];
      if (counts[i] > most) {
        most = counts[i];
        where = i;
      }
    }
    return where;
  }

  function swap({ counts, values }, a, b) {
    [counts[a], counts[b]] = [counts[b], counts[a]];
    [values[a], values[b]] = [values[b], values[a]];
  }

  class CountModel {
    constructor(unique) {
      this.unique = unique;
      this.counts = new Uint16Array(unique + 2);
      this.values = new Uint16Array(unique + 2);
      this.counts[0] = this.total = 3;
      this.used = 0;
      // The sum of every 16 counts, so that finding a value does not have to pass them all.
      this.sums = new Uint32Array((unique + 17) >> 4);
      this.sum();
    }

    sum() {
      this.sums.fill(0);
      for (let i = 0; i <= this.used; i++) this.sums[i >> 4] += this.counts[i];
    }

    read(coder, range) {
      if (this.total >= 0x4000) {
        const before = this.used, where = halve(this);
        if (where) swap(this, where, groupStart(before, this.used));
        if (this.used !== this.unique && !this.counts[0]) {
          this.counts[0] = 2;
          this.total += 2;
        }
        this.sum();
      }
      const target = coder.peek(this.total), { counts, sums } = this, last = this.used >> 4;
      let index = 0, start = 0, group = 0;
      while (group < last && target >= start + sums[group]) start += sums[group++];
      index = group << 4;
      while (index < this.used && target >= start + counts[index]) start += counts[index++];
      coder.take(start, counts[index], this.total);
      counts[index]++;
      sums[index >> 4]++;
      this.total++;
      if (index) return this.values[index];
      this.used++;
      if (this.used > this.unique) throw new Error('The compressed data in this file is damaged.');
      counts[this.used] += 2;
      sums[this.used >> 4] += 2;
      this.total += 2;
      if (this.used === this.unique) {
        this.total -= counts[0];
        sums[0] -= counts[0];
        counts[0] = 0;
      }
      return this.values[this.used] = typeof range === 'function' ? range() : coder.value(range);
    }
  }

  function unpackFirst(data, stops, out) {
    const coder = new BitCoder(data, 36);
    let at = 0;
    headersOf(data).forEach((header, part) => {
      if (at >= stops[part]) return;
      const near = Math.min(4, header.range), literals = new CountModel(header.usedLiterals), lengths = Array.from({ length: 65 }, (_, i) => new CountModel(header.usedLengths[Math.min(3, i >> 4)]));
      const low = new CountModel(near), high = new CountModel(header.usedFar);
      let last = 0, done = 0;
      while (at < stops[part]) {
        last = lengths[last].read(coder, 65);
        if (!last) {
          out[at++] = literals.read(coder, header.literals);
          done++;
          continue;
        }
        const length = lengthOf(last), back = low.read(coder, near) + 1, far = high.read(coder, (Math.min(header.range, done) >> 2) + 1);
        copyBack(out, at, far * 4 + back, length);
        at += length;
        done += length;
      }
    });
  }

  class RangeCoder {
    constructor(data, at) {
      this.data = data;
      this.at = at + 1;
      this.last = data[at];
      this.code = data[at] >> 1;
      this.range = 0x80;
    }

    fill() {
      while (this.range <= 0x800000) {
        const next = this.data[this.at++] ?? 0;
        this.code = (this.code * 2 + (this.last & 1)) * 128 + (next >> 1);
        this.last = next;
        this.range *= 256;
      }
    }

    peek(total) {
      this.fill();
      this.unit = Math.floor(this.range / total);
      return Math.min(total - 1, Math.floor(this.code / this.unit));
    }

    take(start, size, total) {
      this.code -= start * this.unit;
      this.range = start + size < total ? size * this.unit : this.range - start * this.unit;
    }

    value(total) {
      const found = this.peek(total);
      this.take(found, 1, total);
      return found;
    }
  }

  class RangeModel {
    constructor(most, unique) {
      this.unique = unique;
      this.counts = new Uint16Array(unique + 2);
      this.values = new Uint16Array(unique + 2);
      this.ranges = new Uint16Array(unique + 3).fill(0x4000);
      this.ranges[0] = 0;
      this.counts[0] = this.total = 4;
      this.used = this.known = 0;
      this.next = 8;
      this.step = 4;
      this.limit = Math.min(0x3b38, Math.max(256, most * 32));
      this.most = most * 2 < 128 ? 128 : Math.min(most * 2, (this.limit >> 1) - 32);
    }

    rebuild() {
      if (this.next >= this.limit) {
        const where = halve(this);
        if (where && this.used) swap(this, where, this.used);
        if (this.used !== this.unique && !this.counts[0]) {
          this.counts[0] = 1;
          this.total++;
        }
      }
      const scale = Math.floor(0x20000 / this.total);
      let sum = 0;
      for (let i = 0; i < this.used; i++) this.ranges[i + 1] = sum += this.counts[i] * scale >> 3;
      this.ranges[this.used + 1] = 0x4000;
      this.known = this.used;
      if (this.step * 2 <= this.most) {
        this.step *= 2;
        this.next = this.total + this.step;
      } else this.next = this.total + this.most;
    }

    read(coder, range) {
      if (this.total >= this.next) this.rebuild();
      const target = coder.peek(0x4000), { ranges, counts } = this;
      let low = 0, high = this.known;
      while (low < high) {
        const middle = low + high + 1 >> 1;
        if (ranges[middle] <= target) low = middle; else high = middle - 1;
      }
      coder.take(ranges[low], ranges[low + 1] - ranges[low], 0x4000);
      counts[low]++;
      this.total++;
      if (low) return this.values[low];
      if (this.used !== this.known && coder.value(2)) {
        const index = this.known + 1 + coder.value(this.used - this.known);
        counts[index] += 2;
        this.total += 2;
        return this.values[index];
      }
      this.used++;
      if (this.used > this.unique) throw new Error('The compressed data in this file is damaged.');
      counts[this.used] += 2;
      this.total += 2;
      if (this.used === this.unique) {
        this.total -= counts[0];
        counts[0] = 0;
      }
      return this.values[this.used] = typeof range === 'function' ? range() : coder.value(range);
    }
  }

  function unpackSecond(data, stops, out) {
    const coder = new RangeCoder(data, 36);
    let at = 0;
    headersOf(data).forEach((header, part) => {
      if (at >= stops[part]) return;
      const near = header.range < 4 ? header.range + 1 : 4, middle = Math.min(256, (header.range >> 2) + 1), far = (header.range >> 10) + 1;
      const literals = Array.from({ length: 4 }, () => new RangeModel(header.literals - 1, header.usedLiterals)), lengths = Array.from({ length: 65 }, (_, i) => new RangeModel(64, header.usedLengths[Math.min(3, i >> 4)]));
      const lows = new RangeModel(near - 1, near), highs = new RangeModel(far - 1, header.usedFarthest + 1), middles = Array.from({ length: far }, () => new RangeModel(middle - 1, middle));
      let last = 0, done = 0;
      while (at < stops[part]) {
        last = lengths[last].read(coder, 65);
        if (!last) {
          out[at] = literals[at & 3].read(coder, header.literals);
          at++;
          done++;
          continue;
        }
        const length = lengthOf(last), reach = Math.min(header.range, done), back = lows.read(coder, near) + 1, high = highs.read(coder, (reach >> 10) + 1);
        const between = middles[high].read(coder, reach < 1024 ? (reach >> 2) + 1 : 256);
        copyBack(out, at, (high * 256 + between) * 4 + back, length);
        at += length;
        done += length;
      }
    });
  }

  function unpack(type, data, stops, size) {
    const out = new Uint8Array(size), padded = new Uint8Array(data.length + 16);
    padded.set(data);
    const ends = [stops[0], stops[1], size];
    if (type === 1) unpackFirst(padded, ends, out);
    else if (type === 2) unpackSecond(padded, ends, out);
    else throw new Error('This file uses a newer kind of compression that cannot be read.');
    return out;
  }

  return { version: 56, unpack, BitCoder, CountModel, RangeCoder, RangeModel };
})();
