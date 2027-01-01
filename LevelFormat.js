// Reads and writes the level files of SpongeBob SquarePants: Nighty Nightmare (SB6.exe) and Avatar: The Last Airbender (AVATAR.exe).
// A level is a 40-byte header, the objects, one byte, and a grid of 512 x 512 cells that tells where things cannot go.
// An object keeps its original bytes. Changing it gives a new object with only the changed parts written over.
const LevelFormat = (() => {
  const VERSION = 0x104, HEADER = 40, HEAD = 174, PROPERTY = 129, KEY = 32, VALUE = 96, NAME = 132, FLAT = 240, SOLID = 756, CLIP = 68;
  const CELLS = 512, CELL = 32, EDGE = 2048;

  // The bits of the two flag words behind the name.
  const FLAGS = {
    CAN_COLLIDE: 0x1, CAN_CULL: 0x2, CAN_DELETE: 0x4, CAN_FOG: 0x8, CAN_PASSTHRU: 0x10, CAN_TICK: 0x20, CAN_SAVE: 0x40, IS_ACTIVE: 0x100, IS_2SIDED: 0x1000,
    IS_HUD: 0x4000, IS_ORTHO: 0x20000, IS_STATIC: 0x40000, IS_TRANSPARENT: 0x80000, IS_UNLIT: 0x100000, IS_VISIBLE: 0x200000, IS_WORLD: 0x400000, IS_BEHIND: 0x800000
  };
  const FLAT_ONLY = ['IS_HUD', 'IS_WORLD', 'IS_BEHIND'];

  // The game reads these from the binary part, which repeats what the text properties say: [type, size, ...places after the properties].
  const FLAT_PLACES = {
    FILE: ['text', 128, 0], POSITION: ['float', 3, 128], ROTATION: ['float', 3, 140], SCALE: ['float', 3, 152], TRANSLUCENCY: ['float', 1, 164], LAYER: ['int', 1, 168], COLOR_RGBA: ['float', 4, 188]
  };
  const SOLID_PLACES = {
    TEXTURE: ['text', 128, 0], TEXTURE_DETAIL: ['text', 128, 128], TEXTURE_REFLECTION: ['text', 128, 256], COLLISION_OFFSET: ['float', 3, 384], RADIUS: ['float', 1, 412, 516], TRANSLUCENCY: ['float', 1, 416, 520],
    BBOXMAX: ['float', 3, 420], BBOXMIN: ['float', 3, 432], POSITION: ['float', 3, 444, 524], ROTATION: ['float', 3, 456, 536], ROTATION_RATE: ['float', 3, 468, 548], SCALE: ['float', 3, 480, 560], SCALE_RATE: ['float', 3, 492, 572],
    FILE: ['text', 128, 584]
  };

  const decoder = new TextDecoder('windows-1252');
  const letters = new Map(Array.from({ length: 256 }, (_, i) => [decoder.decode(Uint8Array.of(i)), i]));
  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let serial = 0;

  function readText(bytes, at, size) {
    let text = '';
    for (let i = at; i < at + size && bytes[i]; i++) {
      if (bytes[i] > 127) return decoder.decode(bytes.subarray(at, at + size)).split('\0')[0];
      text += String.fromCharCode(bytes[i]);
    }
    return text;
  }

  function encode(text, size, what) {
    const codes = Array.from(String(text), letter => {
      if (!letters.has(letter)) throw new Error(`The letter ${letter} cannot be used in ${what}.`);
      return letters.get(letter);
    });
    if (codes.length >= size) throw new Error(`${what} can be at most ${size - 1} letters long.`);
    return codes;
  }

  function writeText(bytes, at, size, text, what) {
    const codes = encode(text, size, what);
    bytes.fill(0, at, at + size);
    bytes.set(codes, at);
  }

  const isFlat = cls => cls.includes('_C2D'), isSolid = cls => cls.includes('_C3DOBJECT');

  function tailSize(bytes, cls, at) {
    if (isFlat(cls)) return FLAT;
    if (!isSolid(cls)) return 0;
    return SOLID + CLIP * viewOf(bytes).getUint32(at + 712, true);
  }

  // Makes an object from its bytes. "key" stays the same through changes, so the editor can follow the object.
  // The properties are only read when something asks for them, because reading every level is slow otherwise.
  function wrap(bytes, key = ++serial) {
    const count = viewOf(bytes).getUint16(172, true), index = new Map(), cls = readText(bytes, 4, 128);
    let props = null;
    const read = () => {
      if (props) return props;
      props = [];
      for (let i = 0, at = HEAD; i < count; i++, at += PROPERTY) {
        const name = readText(bytes, at, KEY);
        if (!index.has(name.toUpperCase())) index.set(name.toUpperCase(), i);
        props.push([name, readText(bytes, at + KEY, VALUE)]);
      }
      return props;
    };
    return {
      key, bytes, cls, get props() { return read(); }, type: String.fromCharCode(...bytes.subarray(0, 4)).split('').reverse().join('').toUpperCase(), name: readText(bytes, NAME, 32),
      solid: isSolid(cls), flat: isFlat(cls), tail: HEAD + count * PROPERTY,
      has: name => Boolean(read()) && index.has(name), get: name => read()[index.get(name)]?.[1]
    };
  }

  function parse(bytes) {
    const wrong = () => new Error('This is not a level of a game the Level Editor knows.');
    if (bytes.length < HEADER + 1 + CELLS * CELLS) throw wrong();
    const view = viewOf(bytes), count = view.getUint32(36, true), objects = [];
    if (view.getUint32(0, true) !== VERSION) throw wrong();
    let at = HEADER;
    for (let i = 0; i < count; i++) {
      if (at + HEAD > bytes.length) throw new Error('This level is damaged or cut off.');
      const cls = readText(bytes, at + 4, 128), tail = at + HEAD + view.getUint16(at + 172, true) * PROPERTY;
      if (!cls.startsWith('CGAMEOBJECT') || tail + (isSolid(cls) ? SOLID : 0) > bytes.length) throw new Error('This level is damaged or cut off.');
      const end = tail + tailSize(bytes, cls, tail);
      objects.push(wrap(bytes.slice(at, end)));
      at = end;
    }
    if (bytes.length - at !== 1 + CELLS * CELLS) throw new Error('This level is damaged or cut off.');
    return { header: bytes.slice(0, HEADER), objects, flag: bytes[at], grid: bytes.slice(at + 1) };
  }

  function build({ header, objects, flag, grid }) {
    const size = objects.reduce((sum, object) => sum + object.bytes.length, 0), out = new Uint8Array(HEADER + size + 1 + grid.length);
    out.set(header);
    viewOf(out).setUint32(36, objects.length, true);
    let at = HEADER;
    for (const { bytes } of objects) {
      out.set(bytes, at);
      at += bytes.length;
    }
    out[at] = flag;
    out.set(grid, at + 1);
    return out;
  }

  const isOn = value => /^(true|1)$/i.test((value ?? '').trim());
  const numbers = (value, size) => {
    const list = (value ?? '').split(',').map(part => parseFloat(part));
    return Array.from({ length: size }, (_, i) => Number.isFinite(list[i]) ? list[i] : 0);
  };
  const number = value => (Math.abs(value) < 5e-7 ? 0 : value).toFixed(6);
  const vector = values => values.map(number).join(',');
  const garbage = word => (word & 0xffff) === 0xcdcd || (word & 0xffff) === 0xcccc || word === 0;

  function sync(bytes, { solid, flat, cls }, name, value) {
    const view = viewOf(bytes), tail = HEAD + view.getUint16(172, true) * PROPERTY;
    if (name === 'TAG') writeText(bytes, NAME, 32, value, 'A tag');
    if (FLAGS[name] && !(FLAT_ONLY.includes(name) && !flat)) {
      for (const at of [164, 168]) {
        const word = view.getUint32(at, true);
        if (at === 168 && garbage(word)) continue;
        view.setUint32(at, (isOn(value) ? word | FLAGS[name] : word & ~FLAGS[name]) >>> 0, true);
      }
    }
    const group = solid && /^POLY_GROUP(\d+)$/.exec(name);
    if (group && group[1] >= 1 && group[1] <= 10) view.setInt32(tail + tailSize(bytes, cls, tail) - 44 + 4 * group[1], parseInt(value) || 0, true);
    const place = (solid ? SOLID_PLACES : flat ? FLAT_PLACES : {})[name];
    if (!place) return;
    const [type, size, ...places] = place;
    for (const at of places) {
      if (type === 'text') writeText(bytes, tail + at, size, value, name);
      else if (type === 'int') view.setInt32(tail + at, parseInt(value) || 0, true);
      else numbers(value, size).forEach((part, i) => view.setFloat32(tail + at + 4 * i, part, true));
    }
  }

  // Gives a copy of an object with other properties. null removes a property, and names the object does not have are added.
  function change(object, changes) {
    let { bytes } = object, props = object.props;
    const entries = Object.entries(changes).map(([name, value]) => [name.toUpperCase(), value]).filter(([name, value]) => value === null ? object.has(name) : object.get(name) !== String(value));
    if (!entries.length) return object;
    const placeOf = name => props.findIndex(([other]) => other.toUpperCase() === name);
    const resize = (at, remove, added) => {
      const out = new Uint8Array(bytes.length - remove + added.length);
      out.set(bytes.subarray(0, at));
      out.set(added, at);
      out.set(bytes.subarray(at + remove), at + added.length);
      bytes = out;
      viewOf(bytes).setUint16(172, viewOf(bytes).getUint16(172, true) + (remove ? -1 : 1), true);
    };
    bytes = bytes.slice();
    for (const [name, value] of entries) {
      let at = placeOf(name);
      if (value === null) {
        resize(HEAD + at * PROPERTY, PROPERTY, []);
        props = props.filter((_, i) => i !== at);
        continue;
      }
      if (at < 0) {
        const entry = new Uint8Array(PROPERTY);
        writeText(entry, 0, KEY, name, 'The name of a property');
        at = props.length;
        resize(HEAD + at * PROPERTY, 0, entry);
        props = [...props, [name, '']];
      }
      writeText(bytes, HEAD + at * PROPERTY + KEY, VALUE, value, name);
      sync(bytes, object, name, String(value));
    }
    return wrap(bytes, object.key);
  }

  const copy = object => wrap(object.bytes.slice());

  // Gives a copy whose binary part says the same as its properties. They differ in some of the game's own objects.
  function matched(object) {
    const bytes = object.bytes.slice();
    for (const [name, value] of object.props) if (name.toUpperCase() !== 'TAG') sync(bytes, object, name.toUpperCase(), value);
    return wrap(bytes, object.key);
  }

  // Where a cell of the grid is in the level, and the other way around. The grid is stored column by column.
  const cellAt = (x, y) => [Math.floor((x + EDGE) / CELL), Math.floor((EDGE - y) / CELL)];
  const cellIndex = (column, row) => column < 0 || row < 0 || column >= CELLS || row >= CELLS ? -1 : column * CELLS + row;

  // A level path is a file without an extension in a folder called Levelfile.
  const isLevel = path => /(^|\/)levelfile\/[^/.]+$/i.test(path);

  return { CELLS, CELL, EDGE, FLAGS, VALUE, parse, build, change, copy, matched, isLevel, isOn, numbers, number, vector, cellAt, cellIndex };
})();
