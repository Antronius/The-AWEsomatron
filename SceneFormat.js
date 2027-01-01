const SceneFormat = (() => {
  const chars = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 256 }, (_, i) => i));
  const f = (...keys) => keys.map(key => [key, 'f32']);
  const i = (...keys) => keys.map(key => [key, 'i32']);
  const w = (...keys) => keys.map(key => [key, 'u16']);

  const GROUPS = {
    rotation: f('pitch', 'heading', 'roll'),
    material: f('diffuseR', 'diffuseG', 'diffuseB', 'ambientR', 'ambientG', 'ambientB', 'specularR', 'specularG', 'specularB', 'emissiveR', 'emissiveG', 'emissiveB', 'shine')
  };

  const FLAT = ['2DOB', '2DAN', 'SPOT', 'BINK', 'MOVI'];
  const CAST = ['NPCX', 'ITEM', 'INVI'];
  const OBJECTS = [...FLAT, 'PCXX', 'NPCX', 'DOOR', 'ITEM', 'INVI', 'PART'];
  const TOP = ['SCEN', 'CAMR', 'MUSC', 'EVNT', 'SHOW', 'LITE', ...OBJECTS];
  const MODEL = ['MODL', 'ANIM'];
  const SUBS = {
    '2DOB': ['SPRT'], '2DAN': ['SPRT', '2DSP'], SPOT: ['SPRT', 'HOTS'], BINK: ['SPRT', 'BINK'], MOVI: ['SPRT', 'MOVI'],
    PCXX: [...MODEL, 'WALK'], NPCX: [...MODEL, 'WALK', 'IDLE'], DOOR: MODEL, ITEM: MODEL, INVI: MODEL, PART: ['SYST']
  };
  const GAMES = {
    sb4: { name: 'The SpongeBob SquarePants Movie', extension: 'sb4', tags: ['PCXX', 'NPCX', 'DOOR', 'ITEM', '2DOB', '2DAN', 'SPOT', 'LITE', 'PART', 'BINK'] },
    sb5: { name: 'Lights, Camera, Pants!', extension: 'sb5', tags: ['PCXX', 'NPCX', 'DOOR', 'ITEM', '2DOB', '2DAN', 'SPOT', 'LITE', 'PART', 'BINK', 'MOVI'] },
    car: { name: 'Cars', extension: 'car', tags: ['PCXX', 'NPCX', '2DOB', '2DAN', 'SPOT', 'LITE', 'PART', 'BINK'] },
    brt: { name: 'Bratz: Rock Angelz', extension: 'brt', tags: ['PCXX', 'NPCX', 'DOOR', 'ITEM', '2DOB', '2DAN', 'SPOT', 'LITE', 'PART', 'BINK'] }
  };

  function baseFields(tag, game) {
    const cars = game === 'car';
    return [
      ['file', 256], ['label', 256], ...i('transparent', 'lit'), ...f('x', 'y', 'z'),
      ...(cars || !FLAT.includes(tag) ? GROUPS.rotation : []),
      ...(tag !== 'PART' ? GROUPS.material : []),
      ...i('player', 'left', 'top', 'right', 'bottom'),
      ['script', 256], ['labels', 'pairs'], ['scripts', 'pairs'],
      ...f('scaleX', 'speed'), ['condition', 256], ...f('scaleY', 'scaleZ'), ...i('reserved', 'locked', 'detail'),
      ['sound', 256], ...i('soundLoop'), ...w('soundFrame'), ...f('order'), ...(cars ? w('preload') : game === 'brt' ? w('pointer') : [])
    ];
  }

  function fieldsOf(tag, game) {
    switch (tag) {
      case 'CAMR': return [...f('ambientR', 'ambientG', 'ambientB', 'offsetX', 'offsetY', 'offsetZ', 'pitch', 'heading', 'roll', 'x', 'y', 'z', 'fov', 'near', 'far'), ...w('gridWidth', 'gridOffset', 'cell'), ['grid', 'grid']];
      case 'LITE': return [
        ...w('type'), ...f('x', 'y', 'z', 'dirX', 'dirY', 'dirZ', 'diffuseR', 'diffuseG', 'diffuseB', 'ambientR', 'ambientG', 'ambientB', 'specularR', 'specularG', 'specularB', 'range', 'fade0', 'fade1', 'fade2', 'inner', 'outer'),
        ...i('on'), ...f('blink'),
        ...(['sb4', 'brt'].includes(game) ? [] : [['label', 256]]),
        ...(game === 'sb5' ? [...f('flickerSpeed', 'flickerMin', 'flickerMax'), ...i('flickerAmbient', 'flickerDiffuse', 'flickerSpecular'), ...f('flickerCutoff'), ['condition', 256]] : [])
      ];
      case 'SPRT': return [...w('scroll'), ...f('scrollSpeed'), ...w('filter'), ...(game === 'sb5' ? [['scrollStop', 'u8']] : [])];
      case '2DSP': return [['flags', 'u32'], ...f('fps', 'delay'), ...w('loops', 'pauseFrames', 'startFrame', 'soundDirection')];
      case 'HOTS': return [['hoverObject', 256], ['hoverSound', 256], ['clickSound', 256], ...i('hoverLoop'), ...(game === 'car' ? [...w('shortcut'), ['cursor', 32]] : game === 'brt' ? [['key', 32]] : [])];
      case 'MODL': return [...i('shadow'), ['outfits', 'pairs'], ...(game === 'sb5' ? f('animationSpeed') : game === 'car' ? i('ownCopy', 'unused') : [])];
      case 'ANIM': return [...f('blend', 'blinkMin', 'blinkMax', 'idleMin', 'idleMax'), ...w('chance1', 'chance2', 'chance3')];
      case 'SYST': return [
        ...f('colorR', 'colorG', 'colorB', 'speedX', 'speedY', 'speedZ'), ...w('amount'), ...f('interval'), ...w('copies', 'radius'), ...f('bounce'), ...w('bounces'),
        ...f('size', 'life'), ...w('box'), ...i('pulse'), ...f('onTime', 'offTime'), ...i('noFloor'), ...(game === 'sb5' ? f('gravity') : [])
      ];
      case 'BINK': return [['endScript', 80]];
      case 'MOVI': return [['castName', 256], ...i('castType')];
      default: throw new Error(`Unknown tag ${tag}.`);
    }
  }

  const VERSIONS = {
    sb4: { MODL: 2, SPRT: 3, HOTS: 4, SYST: 19, LITE: 24 },
    sb5: { MODL: 3, SPRT: 4, HOTS: 4, SYST: 20, LITE: 33 },
    car: { MODL: 4, SPRT: 3, HOTS: 6, SYST: 19, LITE: 25 },
    brt: { MODL: 2, SPRT: 3, HOTS: 5, SYST: 19, LITE: 24 }
  };

  const decodeText = bytes => {
    const end = bytes.indexOf(0);
    return Array.from(end < 0 ? bytes : bytes.subarray(0, end), b => chars[b]).join('');
  };

  function encodeText(text, size, raw) {
    if (raw && decodeText(raw) === text) return raw;
    const out = new Uint8Array(size);
    const codes = Array.from(text, c => chars.indexOf(c));
    if (codes.includes(-1)) throw new Error(`"${text}" contains a character the game can't show.`);
    if (codes.length > size - 1) throw new Error(`"${text.slice(0, 40)}..." is too long. The limit is ${size - 1} characters.`);
    out.set(codes);
    return out;
  }

  class Reader {
    constructor(bytes) {
      this.bytes = bytes;
      this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      this.at = 0;
    }
    take(size) {
      if (this.at + size > this.bytes.length) throw new Error('The scene ends unexpectedly.');
      this.at += size;
      return this.at - size;
    }
    u8() { return this.bytes[this.take(1)]; }
    u16() { return this.view.getUint16(this.take(2), true); }
    u32() { return this.view.getUint32(this.take(4), true); }
    i32() { return this.view.getInt32(this.take(4), true); }
    f32() { return this.view.getFloat32(this.take(4), true); }
    raw(size) { const at = this.take(size); return this.bytes.slice(at, at + size); }
    text(target, key, size) {
      target['$' + key] = this.raw(size);
      target[key] = decodeText(target['$' + key]);
    }
    peek() {
      const b = this.bytes, at = this.at;
      return at + 4 > b.length ? '' : String.fromCharCode(b[at + 3], b[at + 2], b[at + 1], b[at]);
    }
    list(sizes) {
      return Array.from({ length: this.u16() }, () => this.entry(sizes));
    }
    entry(sizes) {
      const entry = {};
      Object.entries(sizes).forEach(([key, size]) => this.text(entry, key, size));
      return entry;
    }
  }

  class Writer {
    constructor() { this.parts = []; }
    number(size, method, value) {
      const bytes = new Uint8Array(size);
      new DataView(bytes.buffer)[method](0, value, true);
      this.parts.push(bytes);
    }
    u8(value) { this.number(1, 'setUint8', value); }
    u16(value) { this.number(2, 'setUint16', value); }
    u32(value) { this.number(4, 'setUint32', value); }
    i32(value) { this.number(4, 'setInt32', value); }
    f32(value) { this.number(4, 'setFloat32', value); }
    raw(bytes) { this.parts.push(bytes); }
    text(source, key, size) { this.raw(encodeText(source[key], size, source['$' + key])); }
    tag(tag) { this.raw(Uint8Array.from(Array.from(tag, c => c.charCodeAt(0)).reverse())); }
    entry(entry, sizes) { Object.entries(sizes).forEach(([key, size]) => this.text(entry, key, size)); }
    list(entries, sizes) {
      this.u16(entries.length);
      entries.forEach(entry => this.entry(entry, sizes));
    }
    done() {
      const out = new Uint8Array(this.parts.reduce((sum, part) => sum + part.length, 0));
      let at = 0;
      for (const part of this.parts) { out.set(part, at); at += part.length; }
      return out;
    }
  }

  const PAIR = { when: 256, then: 256 };
  const SWAP = { when: 256, animation: 64, replacement: 64 };

  function readFields(r, fields, version, target) {
    fields.slice(0, version).forEach(([key, type]) => {
      if (typeof type === 'number') r.text(target, key, type);
      else if (type === 'pairs') target[key] = r.list(PAIR);
      else if (type === 'grid') {
        target.gridSize = r.u16();
        target.grid = r.raw(target.gridSize ** 2);
      } else target[key] = r[type]();
    });
    return target;
  }

  function writeFields(out, fields, version, source) {
    fields.slice(0, version).forEach(([key, type]) => {
      if (typeof type === 'number') out.text(source, key, type);
      else if (type === 'pairs') out.list(source[key], PAIR);
      else if (type === 'grid') {
        out.u16(source.gridSize);
        out.raw(source.grid);
      } else out[type](source[key]);
    });
  }

  function readVersioned(r, fields, extra = 0) {
    const version = r.u16();
    if (version > 255 && version > fields.length + extra) throw new Error(`Unsupported tag version ${version}.`);
    return readFields(r, fields, version, { version });
  }

  function readSub(r, tag, game) {
    if (tag === 'WALK') {
      return { points: Array.from({ length: r.u16() }, () => ({ id: r.u16(), x: r.f32(), y: r.f32(), z: r.f32(), pitch: r.f32(), heading: r.f32(), roll: r.f32() })) };
    }
    if (tag === 'IDLE') return { walking: r.i32(), routines: r.list(PAIR) };
    if (tag !== 'ANIM') return readVersioned(r, fieldsOf(tag, game));
    const animation = readVersioned(r, fieldsOf(tag, game), 0xffff);
    animation.swaps = Array.from({ length: Math.max(0, animation.version - 8) }, () => r.entry(SWAP));
    return animation;
  }

  function writeSub(out, tag, sub, game) {
    out.tag(tag);
    if (tag === 'WALK') {
      out.u16(sub.points.length);
      sub.points.forEach(p => {
        out.u16(p.id);
        [p.x, p.y, p.z, p.pitch, p.heading, p.roll].forEach(value => out.f32(value));
      });
    } else if (tag === 'IDLE') {
      out.i32(sub.walking);
      out.list(sub.routines, PAIR);
    } else {
      const version = tag === 'ANIM' && sub.version >= 8 ? 8 + sub.swaps.length : sub.version;
      out.u16(version);
      writeFields(out, fieldsOf(tag, game), version, sub);
      if (tag === 'ANIM') sub.swaps.forEach(entry => out.entry(entry, SWAP));
    }
  }

  function readElement(r, tag, game) {
    if (tag === 'SCEN') {
      const scene = { tag };
      r.text(scene, 'path', 256);
      return scene;
    }
    if (tag === 'SHOW') {
      if (game !== 'brt') throw new Error('Unknown tag.');
      return { tag, on: r.i32() };
    }
    if (tag === 'MUSC' || tag === 'EVNT') return { tag, entries: r.list(PAIR) };
    if (tag === 'CAMR' || tag === 'LITE') return { tag, ...readVersioned(r, fieldsOf(tag, game), tag === 'CAMR' ? 1 : 0) };
    const element = { tag, ...readVersioned(r, baseFields(tag, game)), sub: {} };
    for (const name of SUBS[tag]) {
      if (r.peek() !== name) continue;
      if (['BINK', 'MOVI'].includes(name) && game !== 'sb5') continue;
      r.take(4);
      element.sub[name] = readSub(r, name, game);
    }
    if (game === 'sb5' && CAST.includes(tag)) {
      const next = r.peek();
      if (next !== 'DONE' && !TOP.includes(next) && r.at + 24 <= r.bytes.length) {
        element.cast = { role: r.i32() };
        r.text(element.cast, 'name', 20);
      }
    }
    return element;
  }

  function writeElement(out, element, game) {
    const { tag } = element;
    if (tag === 'RAW') return out.raw(element.bytes);
    out.tag(tag);
    if (tag === 'SCEN') return out.text(element, 'path', 256);
    if (tag === 'SHOW') return out.i32(element.on);
    if (tag === 'MUSC' || tag === 'EVNT') return out.list(element.entries, PAIR);
    out.u16(element.version);
    if (tag === 'CAMR' || tag === 'LITE') return writeFields(out, fieldsOf(tag, game), element.version, element);
    writeFields(out, baseFields(tag, game), element.version, element);
    SUBS[tag].forEach(name => { if (element.sub[name]) writeSub(out, name, element.sub[name], game); });
    if (element.cast) {
      out.i32(element.cast.role);
      out.text(element.cast, 'name', 20);
    }
  }

  function readAs(bytes, game) {
    const r = new Reader(bytes);
    const elements = [];
    let unknown = 0, tail = new Uint8Array();
    while (r.at < bytes.length) {
      const start = r.at, tag = r.peek();
      if (tag === 'DONE') {
        tail = r.raw(bytes.length - start);
        break;
      }
      try {
        if (!TOP.includes(tag)) throw new Error('Unknown tag.');
        r.take(4);
        elements.push(readElement(r, tag, game));
      } catch {
        r.at = start + 1;
        while (r.at < bytes.length && r.peek() !== 'DONE' && !TOP.includes(r.peek())) r.at++;
        elements.push({ tag: 'RAW', bytes: bytes.slice(start, r.at) });
        unknown += r.at - start;
      }
    }
    return { game, elements, tail, unknown };
  }

  const isScene = bytes => bytes.length >= 260 && String.fromCharCode(...bytes.subarray(0, 4)) === 'NECS';

  function parse(bytes, name = '') {
    if (String.fromCharCode(...bytes.subarray(0, 4)) === 'CSED') throw new Error('This is a saved game, not a scene.');
    if (!isScene(bytes)) throw new Error('This is not a scene from The SpongeBob SquarePants Movie, Lights, Camera, Pants!, Cars or Bratz: Rock Angelz.');
    const extension = name.split('.').pop().toLowerCase();
    const order = Object.keys(GAMES).sort((a, b) => (b === extension) - (a === extension));
    let best = null;
    for (const game of order) {
      const scene = readAs(bytes, game);
      if (!best || scene.unknown < best.unknown) best = scene;
      if (!best.unknown) break;
    }
    best.source = name;
    return best;
  }

  function build(scene) {
    const out = new Writer();
    scene.elements.forEach(element => writeElement(out, element, scene.game));
    out.raw(scene.tail);
    return out.done();
  }

  function blank(fields) {
    const target = { version: fields.length };
    fields.forEach(([key, type]) => { target[key] = typeof type === 'number' ? '' : type === 'pairs' ? [] : 0; });
    return target;
  }

  function newSub(tag, game, owner) {
    if (tag === 'WALK') return { points: owner === 'PCXX' ? [{ id: 1, x: 0, y: 0, z: 0, pitch: 0, heading: 0, roll: 0 }] : [] };
    if (tag === 'IDLE') return { walking: 0, routines: [] };
    const sub = blank(fieldsOf(tag, game));
    sub.version = VERSIONS[game][tag] ?? sub.version;
    if (tag === 'SPRT') Object.assign(sub, { scrollSpeed: 1000, filter: 1 });
    if (tag === '2DSP') Object.assign(sub, { flags: 2, fps: 10, delay: 5, loops: 1, pauseFrames: 1 });
    if (tag === 'MODL') {
      sub.shadow = owner === 'DOOR' ? 0 : 1;
      if (game === 'sb5') sub.animationSpeed = 1;
    }
    if (tag === 'ANIM') {
      Object.assign(sub, { blend: owner === 'DOOR' ? 0.01 : 0.15, blinkMin: 5, blinkMax: 8, idleMin: 8, idleMax: 12, chance1: 50, chance2: 30, chance3: 20, swaps: [] });
      if (game === 'car') Object.assign(sub, { blinkMin: 3, blinkMax: 6, idleMin: 4, idleMax: 8 });
    }
    if (tag === 'SYST') Object.assign(sub, { colorR: 1, colorG: 1, colorB: 1, speedX: 10, speedY: 50, speedZ: 10, amount: 5, interval: 0.1, copies: 1, radius: 1, bounce: 0.25, bounces: 3, size: 4, life: 5, onTime: 3, offTime: 5 }, game === 'sb5' ? { gravity: 9.8 } : {});
    return sub;
  }

  function create(tag, game) {
    if (tag === 'SHOW') return { tag, on: 1 };
    if (tag === 'MUSC' || tag === 'EVNT') return { tag, entries: [{ when: '', then: '' }] };
    if (tag === 'LITE') {
      const light = { tag, ...blank(fieldsOf(tag, game)), type: 3, y: 400, dirX: -1, dirY: -100, dirZ: -100, range: 1000, inner: 0.5, outer: 1, on: 1 };
      return Object.assign(light, { diffuseR: 1, diffuseG: 1, diffuseB: 1 }, game === 'sb5' ? { flickerMax: 255, flickerCutoff: 1000 } : {});
    }
    const element = { tag, ...blank(baseFields(tag, game)), sub: {} };
    const flat = FLAT.includes(tag);
    Object.assign(element, { lit: 1, scaleX: 1, scaleY: 1, scaleZ: 1, speed: ['car', 'brt'].includes(game) ? 2000 : 1000, reserved: 1 });
    if (tag === 'PCXX') element.player = 1;
    if (flat) {
      if (tag !== 'SPOT') element.transparent = 1;
      const tint = game === 'car' ? ['diffuse', 'ambient'] : ['emissive'];
      tint.forEach(name => ['R', 'G', 'B'].forEach(channel => { element[name + channel] = 1; }));
      if (tag === 'SPOT') Object.assign(element, { x: 400, y: 300, z: 5000, left: 300, top: 225, right: 500, bottom: 375 });
      if (['2DOB', '2DAN', 'MOVI'].includes(tag)) Object.assign(element, { x: 350, y: 250 });
    } else if (tag !== 'PART') {
      ['R', 'G', 'B'].forEach(channel => Object.assign(element, { ['diffuse' + channel]: 1, ['ambient' + channel]: 0.5, ['specular' + channel]: 1 }));
      element.shine = 5;
    }
    SUBS[tag].forEach(name => {
      if (!['BINK', 'MOVI'].includes(name) || game === 'sb5') element.sub[name] = newSub(name, game, tag);
    });
    if (game === 'sb5' && CAST.includes(tag)) element.cast = { role: 0, name: '' };
    return element;
  }

  function insert(scene, element) {
    const last = scene.elements.findLastIndex(({ tag }) => !['MUSC', 'EVNT', 'SHOW', 'RAW'].includes(tag));
    if (['EVNT', 'MUSC', 'SHOW'].includes(element.tag)) scene.elements.push(element);
    else scene.elements.splice(last + 1, 0, element);
    return element;
  }

  return { parse, build, create, insert, isScene, GAMES, FLAT, OBJECTS };
})();
