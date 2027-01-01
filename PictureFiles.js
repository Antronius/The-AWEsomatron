// The picture files of the games: TGA, BMP, PNG, JPG and PCX, and the OMT containers with the canvases in them. Used by the Graphic Editor and the Font Editor.
const PictureFiles = (() => {
  const TARGA = ['tga', 'raa', 'sba', 'caa'];
  const JPEG = ['jpg', 'rag', 'sbg', 'cag'];
  const family = ext => TARGA.includes(ext) ? 'tga' : JPEG.includes(ext) || ext === 'jpeg' ? 'jpg' : ext;
  const text = bytes => Array.from(bytes, b => String.fromCharCode(b)).join('');
  const viewOf = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
  const be = (value, size) => Array.from({ length: size }, (_, i) => (value >>> 8 * (size - 1 - i)) & 255);
  const codes = string => Array.from(string, c => c.charCodeAt(0) & 255);

  function decodeTGA(b) {
    const v = viewOf(b), type = b[2], bits = b[16], desc = b[17];
    const w = v.getUint16(12, true), h = v.getUint16(14, true);
    const mapStart = 18 + b[0], mapBytes = b[1] ? v.getUint16(5, true) * Math.ceil(b[7] / 8) : 0;
    if (![1, 2, 3, 9, 10, 11].includes(type) || !w || !h) throw new Error('Unsupported TGA file.');
    const size = Math.ceil(bits / 8);
    const color = (at, depth) => {
      if (depth === 8) return [b[at], b[at], b[at], 255];
      if (depth < 24) {
        const p = v.getUint16(at, true);
        return [p >> 10, p >> 5, p, 255].map((c, i) => i < 3 ? ((c & 31) << 3) | ((c & 31) >> 2) : c);
      }
      return [b[at + 2], b[at + 1], b[at], depth === 32 ? b[at + 3] : 255];
    };
    const pixel = at => (type & 7) !== 1 ? color(at, bits) :
      color(mapStart + ((size === 2 ? v.getUint16(at, true) : b[at]) - v.getUint16(3, true)) * Math.ceil(b[7] / 8), b[7]);
    const image = new ImageData(w, h);
    let at = mapStart + mapBytes, run = 0, raw = 0, value;
    for (let i = 0; i < w * h; i++) {
      if (type > 8 && !run && !raw) {
        const head = b[at++];
        if (head & 128) { run = (head & 127) + 1; value = pixel(at); at += size; }
        else raw = head + 1;
      }
      let p;
      if (run) { p = value; run--; }
      else { p = pixel(at); at += size; if (raw) raw--; }
      const x = i % w, y = Math.floor(i / w);
      image.data.set(p, 4 * ((desc & 32 ? y : h - 1 - y) * w + (desc & 16 ? w - 1 - x : x)));
    }
    if (bits === 32 && image.data.every((c, i) => i % 4 !== 3 || !c)) {
      for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    }
    return image;
  }

  const toImage = ({ width, height, data }) => new ImageData(data, width, height);

  async function decodeImage(bytes, ext) {
    if (family(ext) === 'tga') return decodeTGA(bytes);
    if (ext === 'pcx') return toImage(ImageTools.readPCX(bytes));
    const bitmap = await createImageBitmap(new Blob([bytes]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height);
  }

  // "old" are the bytes of the file that the picture is for, if there is one.
  async function encodeImage(image, ext, old, path = '') {
    const { width: w, height: h, data } = image;
    const kind = family(ext);
    if (kind === 'pcx') return ImageTools.writePCX(image, old, ImageTools.isGroundMap(path));
    if (kind === 'png' || kind === 'jpg') {
      const canvas = new OffscreenCanvas(w, h);
      canvas.getContext('2d').putImageData(image, 0, 0);
      const blob = await canvas.convertToBlob({ type: kind === 'png' ? 'image/png' : 'image/jpeg', quality: 0.95 });
      return new Uint8Array(await blob.arrayBuffer());
    }
    const tga = kind === 'tga';
    const size = tga && (old?.[16] === 32 || data.some((c, i) => i % 4 === 3 && c < 255)) ? 4 : 3;
    const stride = tga ? w * size : Math.ceil(w * 3 / 4) * 4;
    const start = tga ? 18 : 54;
    const out = new Uint8Array(start + stride * h);
    const v = viewOf(out);
    if (tga) {
      out[2] = 2;
      v.setUint16(12, w, true);
      v.setUint16(14, h, true);
      out[16] = size * 8;
      out[17] = size === 4 ? 8 : 0;
    } else {
      out.set([66, 77]);
      [[2, out.length], [10, 54], [14, 40], [18, w], [22, h], [34, stride * h]].forEach(([at, n]) => v.setUint32(at, n, true));
      v.setUint16(26, 1, true);
      v.setUint16(28, 24, true);
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = 4 * ((h - 1 - y) * w + x);
        out.set([data[i + 2], data[i + 1], data[i], data[i + 3]].slice(0, size), start + y * stride + x * size);
      }
    }
    return out;
  }

  function canvasHeader(b) {
    const v = viewOf(b);
    if (!['OmCv', 'OmMC'].includes(text(b.subarray(0, 4))) || text(b.subarray(8, 12)) !== 'OmGW') throw new Error('Unsupported canvas.');
    const head = { w: v.getUint16(12), h: v.getUint16(14), depth: v.getUint16(16), mode: b[18], nbytes: v.getUint16(20), key: null, palette: null };
    let at = 24;
    if (v.getInt16(22)) {
      if (b[19]) { head.key = v.getUint32(at); at += 4; }
      else at += 6;
    }
    const paletted = v.getInt16(at);
    at += 2;
    if (paletted) {
      const opa = text(b.subarray(at, at + 4)) === 'OPa2';
      at += 4;
      if (opa && b[at] === 0) at++;
      const count = v.getUint32(at);
      at += 4;
      head.palette = Array.from({ length: count }, (_, i) => [b[at + i * 6], b[at + i * 6 + 2], b[at + i * 6 + 4]]);
      at += count * 6 + (opa ? 4096 : 0);
    }
    head.start = at + 4;
    return head;
  }

  function decodeCanvas(b) {
    const head = canvasHeader(b), v = viewOf(b);
    const { w, h, depth, nbytes, key, palette } = head;
    const unit = [1, 2, 4][head.mode];
    const image = new ImageData(w, h);
    let at = head.start;
    for (let y = 0; y < h; y++) {
      const end = at + 2 + v.getUint16(at);
      const row = new Uint8Array(nbytes);
      let p = at + 2, o = 0;
      while (p < end && o < nbytes) {
        const control = b[p] << 24 >> 24;
        p += unit;
        if (control === -128 && unit === 1) continue;
        for (let i = 0; i <= Math.abs(control) && o < nbytes; i++) {
          const from = control >= 0 ? p + i * unit : p;
          row.set(b.subarray(from, from + unit), o);
          o += unit;
        }
        p += control >= 0 ? (control + 1) * unit : unit;
      }
      at = end;
      const r = viewOf(row);
      for (let x = 0; x < w; x++) {
        let value, rgb;
        if (depth === 16) {
          value = r.getUint16(x * 2);
          rgb = [10, 5, 0].map(s => (((value >> s) & 31) << 3) | (((value >> s) & 31) >> 2));
        } else if (depth === 32) {
          value = r.getUint32(x * 4);
          rgb = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
        } else {
          value = depth === 8 ? row[x] : (row[x >> 1] >> (x % 2 ? 0 : 4)) & 15;
          const gray = depth === 8 ? value : value * 17;
          rgb = palette?.[value] ?? [gray, gray, gray];
        }
        image.data.set([...rgb, value === key ? 0 : 255], 4 * (y * w + x));
      }
    }
    return image;
  }

  function encodeCanvas(image, old, attr) {
    const { width: w, height: h, data } = image;
    const head = old ? canvasHeader(old) : null;
    const depth = head?.depth === 32 ? 32 : 16;
    const size = depth / 8;
    if (w * size > 65000) throw new Error('This image is too wide for an OMT canvas.');
    let key = head && head.depth === depth ? head.key : null;
    if (key === null && data.some((c, i) => i % 4 === 3 && c < 128)) key = depth === 16 ? 0x781f : 0xff00ff;
    // In a picture with transparency, a solid pixel in the see-through colour is moved one shade so it stays solid.
    const seeThrough = key !== null && data.some((c, i) => i % 4 === 3 && c < 128);
    const out = [...codes('OmCv'), ...(old ? old.subarray(4, 8) : attr), ...codes('OmGW'), ...be(w, 2), ...be(h, 2), ...be(depth, 2),
      depth === 16 ? 1 : 2, 1, ...be(w * size, 2), ...(key === null ? [0, 0] : [0, 1, ...be(key, 4)]), 0, 0];
    const rows = [];
    for (let y = 0; y < h; y++) {
      const units = Array.from({ length: w }, (_, x) => {
        const i = 4 * (y * w + x), r = data[i], g = data[i + 1], b = data[i + 2];
        if (key !== null && data[i + 3] < 128) return key;
        const value = depth === 16 ? ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3) : ((r << 16) | (g << 8) | b) >>> 0;
        return seeThrough && value === key ? (value ^ 1) >>> 0 : value;
      });
      const row = [];
      const control = c => { for (let i = 0; i < size; i++) row.push((c >> 8 * i) & 255); };
      let x = 0;
      while (x < w) {
        let n = 1;
        while (n < 128 && x + n < w && units[x + n] === units[x]) n++;
        if (n > 2) {
          control(1 - n);
          row.push(...be(units[x], size));
        } else {
          n = 1;
          while (n < 128 && x + n < w && !(units[x + n] === units[x + n + 1] && units[x + n] === units[x + n + 2])) n++;
          control(n - 1);
          for (let i = 0; i < n; i++) row.push(...be(units[x + i], size));
        }
        x += n;
      }
      rows.push(row.length >> 8, row.length & 255);
      for (const byte of row) rows.push(byte);
    }
    const header = out.concat(be(rows.length, 4));
    const result = new Uint8Array(header.length + rows.length);
    result.set(header);
    result.set(rows, header.length);
    return result;
  }

  function parseOMT(b) {
    const v = viewOf(b);
    if (text(b.subarray(0, 4)) !== '0MF2') throw new Error('This is not an OMT file.');
    let at = v.getUint32(4);
    const next = () => { at += 4; return v.getUint32(at - 4); };
    const groups = Array.from({ length: next() }, () => {
      const type = text(b.subarray(at, at += 4));
      const entries = Array.from({ length: next() }, () => {
        const id = next(), offset = next(), length = next(), n = b[at++];
        const name = text(b.subarray(at, at += n));
        return { id, offset, name, data: b.slice(offset, offset + length) };
      });
      return { type, entries };
    });
    return { groups, tail: b.slice(at) };
  }

  function buildOMT({ groups, tail }) {
    const kept = groups.filter(g => g.type === '0HDR' || g.entries.length);
    const stored = kept.filter(g => g.type !== '0HDR').flatMap(g => g.entries).sort((a, b) => a.offset - b.offset);
    let offset = 8;
    const places = new Map(stored.map(e => {
      const place = offset;
      offset += e.data.length;
      return [e, place];
    }));
    const length = 8 + kept.reduce((sum, g) => sum + 8 + g.entries.reduce((s, e) => s + 13 + e.name.length, 0), 0);
    const directory = be(kept.length, 4);
    for (const g of kept) {
      directory.push(...codes(g.type), ...be(g.entries.length, 4));
      for (const e of g.entries) {
        const self = g.type === '0HDR';
        directory.push(...be(e.id, 4), ...be(self ? offset : places.get(e), 4), ...be(self ? length : e.data.length, 4), e.name.length, ...codes(e.name));
      }
    }
    directory.push(0, 0, 0, 0);
    const out = new Uint8Array(offset + directory.length);
    out.set([...codes('0MF2'), ...be(offset, 4)]);
    stored.forEach(e => out.set(e.data, places.get(e)));
    out.set(directory, offset);
    return out;
  }

  function register(omt, type, ids, id) {
    let group = omt.groups.find(g => g.type === 'mCTy');
    if (!group) omt.groups.unshift(group = { type: 'mCTy', entries: [] });
    if (!group.entries.length) group.entries.push({ id: 0xfffff752, name: '', offset: Number.MAX_SAFE_INTEGER, data: Uint8Array.from([0, 5, 0, 0, 0, 0]) });
    const entry = group.entries[0];
    const data = Array.from(entry.data);
    let at = text(entry.data).indexOf(type);
    if (at < 0) {
      if (ids.length) return false;
      at = data.length;
      data.splice(2, 4, ...be(viewOf(entry.data).getUint32(2) + 1, 4));
      data.push(...codes(type), 0, 1, 0, 0, 0, 0, 0, 0);
    }
    const v = viewOf(Uint8Array.from(data));
    const count = v.getUint32(at + 8);
    const end = at + 12 + count * 9;
    if (count !== ids.length || end > data.length) return false;
    for (let p = at + 12; p < end; p += 9) {
      if (!ids.includes(v.getUint32(p))) return false;
    }
    const flags = count ? data.slice(end - 5, end) : [0, 0, 1, 0, 0];
    data.splice(end, 0, ...be(id, 4), ...flags);
    data.splice(at + 8, 4, ...be(count + 1, 4));
    entry.data = Uint8Array.from(data);
    return true;
  }

  return { TARGA, JPEG, family, text, be, toImage, decodeImage, encodeImage, decodeCanvas, encodeCanvas, parseOMT, buildOMT, register };
})();
