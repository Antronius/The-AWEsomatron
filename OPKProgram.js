// What SpongeBob.exe of Operation Krabby Patty says about the objects: pictures, animations and speeds.
// The constructors of its 178 classes all have the same few calls, so they can be read without a real disassembler.
// What does not fit in the EXE goes to a section of its own at the end (".awe"): longer names, animations with other frames, and values
// that the program pushes in too few bytes. Only the calls that need it are led there.
const OPKProgram = (() => {
  const BASE = 0x400000, MAKER = 0x41097c, CODE = [0x401000, 0x4ab000], DATA = [0x4bf000, 0x4dc700], GRAPHICS = 0x4e228c;
  const CALLS = { create: 0x4012bf, addFrame: 0x4015aa, play: 0x401acf, animationSpeed: 0x401b8a, load: 0x42026c, className: 0x427600, speed: 0x429965, move: 0x4025f6, model: 0x41da58, modelScale: 0x47aac0 };
  const FIELDS = { 0x10c: 'radius', 0x3a8: 'layer', 0x3ac: 'step', 0x3cc: 'lower' }, AREA = { 0x98: 'left', 0x9c: 'right', 0xa0: 'bottom', 0xa4: 'top' };
  const FOLDERS = { 1: 'anims/', 2: 'people/', 3: 'powerups/' }, FILES = /\.(wav|smk|bmp|pcx|pro|sav|dat)$/i;
  // The game keeps the names of pictures in 32 bytes (42026C). Other names are only put behind a folder.
  const LONGEST = { pcx: 31, pro: 31 }, LONG = 40;
  const SECTION = '.awe', MARK = 0x31455741, STEP = 0x10000, START = 16, KINDS = { text: 1, code: 2, table: 3, copy: 4, type: 5, sound: 6, data: 7 };
  // The two places that ask for a new object, the functions that new types and sounds need, and the call in 401ACF that finds an animation by name.
  const MAKES = [0x40fa9a, 0x4106f4], HELP = { same: 0x4a3990, length: 0x49c240, memory: 0x49c2bb, sound: 0x4276a2, find: 0x401526 }, START_CALL = 0x401add;
  // Functions that the constructors call and that do not start with "push ebp".
  const PLAIN = [0x49bca0, 0x49c541, 0x47aac0, 0x49c2bb, 0x47a040], TYPE_ROOM = 24;
  // What the game asks objects for, besides the names of the types.
  const ASKED = ['CCHARACTER', 'CHARACTER', 'CHUMANOID', 'SQUIDWARD', 'CLURE', 'CZANT', 'CZ2CHECK1', 'CZ2CHECK2', 'CZ2CHECK3', 'CZ4JF', 'CZ4BALL', 'CZ4BOLT', 'CZ5BALL', 'CZ5BOLT', 'CZ5BUBBLES', 'CZ5PIRATE1', 'CZ5PIRATE2', 'CZ5PIRATE3', 'CZ5PIRATE4'];
  let host = null, open = null, programs = [];

  // Everything of the original is at the same place in the file and in memory. The added section is not.
  const at = address => address - BASE;
  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  function isKnown(bytes) {
    return bytes.length >= at(DATA[1]) && bytes[0] === 0x4d && Object.values(CALLS).slice(0, 7).every(address => bytes[at(address)] === 0x55 && bytes[at(address) + 1] === 0x8b) && textAt(bytes, 0x4bf074, null)?.startsWith('CAnim2D::');
  }

  function headers(bytes) {
    const view = viewOf(bytes), pe = view.getUint32(0x3c, true), count = view.getUint16(pe + 6, true), first = pe + 24 + view.getUint16(pe + 20, true);
    const sections = Array.from({ length: count }, (_, i) => {
      const place = first + i * 40, [size, address, raw, start] = [8, 12, 16, 20].map(offset => view.getUint32(place + offset, true));
      return { place, name: new TextDecoder('latin1').decode(bytes.subarray(place, place + 8)).replace(/\0+$/, ''), size, address, raw, start };
    });
    return { pe, sections, next: first + count * 40 };
  }

  function addedIn(bytes) {
    const found = headers(bytes).sections.find(({ name }) => name === SECTION);
    return found && viewOf(bytes).getUint32(found.start, true) === MARK ? found : null;
  }

  const inside = (added, address) => Boolean(added) && address >= BASE + added.address && address < BASE + added.address + added.raw;
  const placeIn = (added, address) => inside(added, address) ? address - BASE - added.address + added.start : at(address);
  const addressIn = (added, place) => added && place >= added.start ? place - added.start + added.address + BASE : place + BASE;

  const decoder = new TextDecoder('windows-1252');
  function textAt(bytes, address, added) {
    const start = placeIn(added, address), end = bytes.indexOf(0, start);
    return !inside(added, address) && (address < DATA[0] || address >= DATA[1]) || end < 0 || end - start > 200 ? null : decoder.decode(bytes.subarray(start, end));
  }

  // How many letters fit in the place of a text without touching what comes after it. A text in the added section has its room in front of it.
  function roomAt(bytes, address, added) {
    if (inside(added, address)) return viewOf(bytes).getUint32(placeIn(added, address) - 4, true) - 1;
    let end = bytes.indexOf(0, at(address));
    while (bytes[end] === 0 && (end & 3) !== 3) end++;
    return end - at(address);
  }

  const longest = text => LONGEST[text.toLowerCase().split('.').pop()] ?? LONG;

  // The blocks of the added section, as { kind, place, size }.
  function blocksOf(bytes, added) {
    const view = viewOf(bytes), blocks = [];
    if (!added) return blocks;
    for (let place = added.start + START, end = added.start + view.getUint32(added.start + 4, true); place < end;) {
      const size = view.getUint32(place + 4, true);
      blocks.push({ kind: view.getUint32(place, true), place: place + 8, size });
      place += 8 + size;
    }
    return blocks;
  }

  // Follows a call to where it ends. Calls of the added section first change what was pushed, or bring their own list of frames.
  function follow(bytes, view, added, p) {
    let address = view.getInt32(p + 1, true) + 5 + addressIn(added, p);
    const values = new Map();
    if (!inside(added, address)) return { address, values };
    let place = placeIn(added, address);
    if (bytes[place] === 0xba) return { address: CALLS.className, values };
    if (bytes[place] === 0x90) return { address: view.getInt32(place + 14, true) + address + 18, values, list: placeIn(added, view.getUint32(place + 2, true)) };
    if (bytes[place] === 0xb8) return { address: CALLS.create, values, table: placeIn(added, view.getUint32(place + 1, true)) };
    // Every changed number can have code of its own, one after the other.
    while (inside(added, address)) {
      place = placeIn(added, address);
      while (bytes[place] === 0xc7) {
        values.set((bytes[place + 3] - 4) / 4, place + 4);
        place += 8;
      }
      address = view.getInt32(place + 1, true) + 5 + addressIn(added, place);
    }
    return { address, values };
  }

  // The calls in a constructor, as places in the file.
  function callsIn(bytes, view, added, from, to) {
    const calls = [];
    for (let p = from; p < to - 4; p++) {
      if (bytes[p] !== 0xe8) continue;
      const target = view.getInt32(p + 1, true) + 5 + addressIn(added, p), isCode = target >= CODE[0] && target < CODE[1] && bytes[at(target)] === 0x55 && bytes[at(target) + 1] === 0x8b && bytes[at(target) + 2] === 0xec;
      if (!isCode && !PLAIN.includes(target) && !inside(added, target)) continue;
      calls.push({ place: p, target });
      p += 4;
    }
    return calls;
  }

  function readClass(bytes, view, added, from, to) {
    const animations = new Map(), result = { animations: [], fields: {}, places: {}, area: null, first: '', moves: [], model: null };
    // The number of a short push can look like the end of a long one. Then it is a very small float, which the game never has.
    const short = p => bytes[p - 2] === 0x6a && (bytes[p - 5] !== 0x68 || bytes[p - 1] < 0x38);
    const pushed = p => bytes[p - 5] === 0x68 && !short(p) ? { value: view.getUint32(p - 4, true), place: p - 4, next: p - 5 } : bytes[p - 2] === 0x6a ? { value: view.getInt8(p - 1), place: null, next: p - 2 } : null;
    // Some constructors store the object somewhere else than the others, but always load it with these three bytes before a call.
    const start = p => bytes[p - 3] === 0x8b && bytes[p - 2] === 0x4d ? p - 3 : p;
    // A number of a call: its value and how it can be changed.
    const numberOf = (call, values, argument, push, whole = false) => {
      const place = values.get(argument) ?? push.place;
      return { value: place === null ? push.value : whole ? view.getInt32(place, true) : view.getFloat32(place, true), place, call, argument, whole };
    };
    const fileOf = (address, place) => {
      const text = textAt(bytes, address, added);
      return { file: text, place, room: Math.max(roomAt(bytes, address, added), longest(text)) };
    };
    const framesOf = table => Array.from({ length: view.getUint32(table, true) }, (_, i) => {
      const place = table + 12 + i * 12, address = view.getUint32(place, true);
      return address ? { ...fileOf(address, place), folder: view.getUint32(place + 4, true), mirror: Boolean(view.getUint32(place + 8, true)) } : { file: null };
    });
    let frame = null;
    for (let p = from; p < to; p++) {
      if (bytes[p] === 0xc7 && bytes[p + 1] >= 0x80 && bytes[p + 1] <= 0x87) {
        const field = view.getUint32(p + 2, true);
        if (FIELDS[field]) {
          result.fields[FIELDS[field]] = field === 0x10c ? view.getFloat32(p + 6, true) : view.getInt32(p + 6, true);
          result.places[FIELDS[field]] = p + 6;
        }
        if (AREA[field] && view.getFloat32(p + 6, true) > 1) (result.area ??= {})[AREA[field]] = { value: view.getFloat32(p + 6, true), place: p + 6 };
      }
      if (bytes[p] !== 0xe8) continue;
      const { address: called, values, table, list } = follow(bytes, view, added, p), top = pushed(start(p));
      if (list !== undefined) {
        for (let i = 0; i < view.getUint32(list, true); i++) {
          const link = list + 8 + i * 8, name = textAt(bytes, view.getUint32(link - 4, true), added).toUpperCase(), spot = placeIn(added, view.getUint32(link, true)), frames = framesOf(spot);
          animations.set(name, { name, count: frames.length, speed: { value: view.getFloat32(spot + 4, true) || 10, place: spot + 4 }, frames, table: spot, link, sites: [], isAdded: true });
        }
        continue;
      }
      if (called === CALLS.load) {
        // The pictures are loaded with "mov ecx,[4E228Ch]" before the call.
        const file = pushed(p - 6), folder = pushed(file.next), mirror = pushed(folder.next);
        frame = { ...fileOf(file.value, file.place), folder: folder.value, mirror: Boolean(mirror.value), load: p };
      } else if (called === CALLS.create) {
        const count = pushed(top.next), name = textAt(bytes, top.value, added).toUpperCase(), push = pushed(count.next);
        const speed = table === undefined ? numberOf(p, values, 2, push) : { value: view.getFloat32(table + 4, true), place: table + 4 };
        const frames = table === undefined ? [] : framesOf(table);
        animations.set(name, { name, count: table === undefined ? count.value : frames.length, speed: { ...speed, value: speed.value || 10 }, started: speed, frames, call: p, table, sites: [] });
      } else if (called === CALLS.addFrame) {
        const animation = animations.get(textAt(bytes, top.value, added).toUpperCase()), hasPicture = bytes[top.next - 1] === 0x50;
        if (animation?.table !== undefined) continue;
        animation?.frames.push(hasPicture ? frame : { file: null });
        animation?.sites.push({ add: p, load: hasPicture ? frame.load : null });
      } else if (called === CALLS.play) result.first = textAt(bytes, top.value, added).toUpperCase();
      else if (called === CALLS.animationSpeed) result.firstSpeed = numberOf(p, values, 0, top);
      else if (called === CALLS.speed) result.speed = numberOf(p, values, 0, top);
      else if (called === CALLS.className && top) result.isClass = true;
      else if (called === CALLS.move) {
        // First and last frame, seconds for each frame, and the name.
        const list = [top];
        while (list.length < 5) list.push(pushed(list.at(-1).next));
        result.moves.push({ name: textAt(bytes, list[4].value, added), first: numberOf(p, values, 0, list[0], true), last: numberOf(p, values, 1, list[1], true), step: numberOf(p, values, 2, list[2]) });
      } else if (called === CALLS.model) {
        let push = p;
        while (push > p - 24 && !(bytes[push] === 0x68 && textAt(bytes, view.getUint32(push + 1, true), added))) push--;
        if (push > p - 24) result.model = fileOf(view.getUint32(push + 1, true), push + 1);
      } else if (called === CALLS.modelScale && result.model) {
        let push = p;
        while (push > p - 40 && !(bytes[push] === 0x68 && bytes[push + 5] === 0x68 && bytes[push + 10] === 0x68)) push--;
        if (push > p - 40) result.model.scale = { value: view.getFloat32(push + 1, true), places: [push + 1, push + 6, push + 11] };
      }
    }
    result.animations = [...animations.values()];
    const first = animations.get(result.first);
    if (first && result.firstSpeed) first.speed = result.firstSpeed;
    // The size of every picture of an object is taken from the first one of the animation that is made last (4015AA).
    result.sizeFrame = result.animations.filter(({ frames }) => frames[0]?.file).at(-1)?.frames[0] ?? null;
    return result;
  }

  // New types and sounds are lists where every item starts with the address of the next one. The header leads to where the lists start.
  const HEADS = { types: 0, sounds: 4 };
  const headsIn = (view, added) => added && view.getUint32(added.start + 12, true) ? placeIn(added, view.getUint32(added.start + 12, true)) : null;

  // Gives the items, each with the place that leads to it.
  function chain(view, added, head) {
    const items = [], heads = headsIn(view, added);
    if (heads === null) return items;
    for (let link = heads + head; view.getUint32(link, true);) {
      const place = placeIn(added, view.getUint32(link, true));
      items.push({ link, place });
      link = place;
    }
    return items;
  }

  // The function that makes the objects of a level (41097C) compares with each name and then calls the constructor of the class.
  function readTypes(bytes) {
    if (!isKnown(bytes)) throw new Error('This is not a version of SpongeBob.exe that the editor knows.');
    const view = viewOf(bytes), added = addedIn(bytes), types = new Map(), isStart = p => bytes[p] === 0x55 && bytes[p + 1] === 0x8b && bytes[p + 2] === 0xec && (bytes[p - 1] === 0xc3 || bytes[p - 1] === 0xcc || bytes[p - 3] === 0xc2);
    let name = '', size = 0;
    for (let p = at(MAKER) + 1; !isStart(p); p++) {
      const text = bytes[p] === 0x68 ? textAt(bytes, view.getUint32(p + 1, true), null) : null;
      if (text) name = text.toUpperCase();
      // "push" with the size of the object, and then the call that gets the memory for it.
      if (bytes[p] === 0x68 && bytes[p + 5] === 0xe8 && view.getInt32(p + 6, true) + p + 10 + BASE === HELP.memory) size = view.getUint32(p + 1, true);
      const from = bytes[p] === 0xe8 && name && !types.has(name) ? view.getInt32(p + 1, true) + p + 5 : 0;
      if (from < at(CODE[0]) || from >= at(CODE[1])) continue;
      let to = from + 1;
      while (to < at(CODE[1]) && !isStart(to)) to++;
      const found = readClass(bytes, view, added, from, to);
      if (found.isClass) types.set(name, { ...found, name, made: from + BASE, from, to, size });
    }
    for (const { place } of chain(view, added, HEADS.types)) {
      const [title, made, room, length, base] = [4, 8, 12, 16, 20].map(offset => view.getUint32(place + offset, true)), from = placeIn(added, made), own = textAt(bytes, title, added);
      types.set(own, { ...readClass(bytes, view, added, from, from + length), name: own, made, from, to: from + length, size: room, base: textAt(bytes, base, added), isAdded: true });
    }
    for (const { place } of chain(view, added, HEADS.sounds)) {
      const [type, animation, file] = [4, 8, 12].map(offset => textAt(bytes, view.getUint32(place + offset, true), added)), found = types.get(type)?.animations.find(item => item.name === animation);
      if (found) found.sound = file;
    }
    return types;
  }

  const read = bytes => ({ types: readTypes(bytes), files: readFiles(bytes, viewOf(bytes), addedIn(bytes)) });

  // Where the addresses of texts are pushed or listed, by address.
  function usesOf(bytes, view, added) {
    const uses = new Map(), note = (address, place) => {
      if (address < DATA[0] || address >= DATA[1] && !inside(added, address)) return;
      if (!uses.has(address)) uses.set(address, []);
      uses.get(address).push(place);
    };
    for (let p = at(CODE[0]); p < at(CODE[1]); p++) if (bytes[p] === 0x68) note(view.getUint32(p + 1, true), p + 1);
    for (const { kind, place, size } of blocksOf(bytes, added)) {
      if (kind === KINDS.table) for (let i = 0; i < view.getUint32(place, true); i++) note(view.getUint32(place + 12 + i * 12, true), place + 12 + i * 12);
      if (kind === KINDS.sound) note(view.getUint32(place + 12, true), place + 12);
      if (kind === KINDS.copy) for (let p = place; p < place + size - 4; p++) if (bytes[p] === 0x68) note(view.getUint32(p + 1, true), p + 1);
    }
    return uses;
  }

  // Every file name and other text that the program uses, with the places in the EXE that lead to it. Names of functions are left out,
  // and also words in capitals, which are the names of classes, animations and actions.
  function readFiles(bytes, view, added) {
    const found = new Map();
    for (const [address, places] of usesOf(bytes, view, added)) {
      if (!inside(added, address) && bytes[at(address) - 1]) continue;
      const text = textAt(bytes, address, added), isFile = FILES.test(text ?? '') && !/^[A-Z]:\\|^\./i.test(text);
      if (!text || !isFile && (!/^[\x20-\x7e]{3,}$/.test(text) || !/[a-z]{2}.* .*[a-z]{2}/i.test(text) || /::|\(\)|:\\|\.(cpp|h)$|^[^\x41-\x7a]/i.test(text))) continue;
      const key = isFile ? text.toLowerCase() : text, fits = roomAt(bytes, address, added);
      if (!found.has(key)) found.set(key, { text, isFile, room: Infinity, places: [] });
      const item = found.get(key);
      item.places.push(...places);
      item.room = Math.min(item.room, isFile ? Math.max(fits, longest(text)) : fits);
    }
    return [...found.values()].sort((a, b) => a.text.localeCompare(b.text));
  }

  // A copy of the EXE that can grow.
  function workOn(source) {
    if (!isKnown(source)) throw new Error('This is not a version of SpongeBob.exe that the editor knows.');
    const work = { bytes: source.slice(), added: addedIn(source) };
    const resize = length => {
      const next = new Uint8Array(length);
      next.set(work.bytes);
      work.bytes = next;
      work.view = viewOf(next);
    };
    work.view = viewOf(work.bytes);

    function addSection() {
      const { pe, sections, next } = headers(work.bytes), start = work.bytes.length + 0xfff & ~0xfff, address = work.view.getUint32(pe + 80, true);
      if (work.bytes.subarray(next, next + 40).some(Boolean) || next + 40 > Math.min(...sections.map(section => section.start).filter(Boolean))) throw new Error('This EXE has no room for more data.');
      resize(start + STEP);
      work.bytes.set(new TextEncoder().encode(SECTION), next);
      [[8, STEP], [12, address], [16, STEP], [20, start], [36, 0xe0000060]].forEach(([offset, value]) => work.view.setUint32(next + offset, value, true));
      work.view.setUint16(pe + 6, sections.length + 1, true);
      work.view.setUint32(pe + 80, address + STEP, true);
      work.view.setUint32(start, MARK, true);
      work.view.setUint32(start + 4, START, true);
      work.added = addedIn(work.bytes);
      work.view.setUint32(start + 8, addPlayer(), true);
    }

    // Gives the place in the file of a new block.
    function add(kind, size) {
      if (!work.added) addSection();
      const { start } = work.added, whole = size + 3 & ~3, used = work.view.getUint32(start + 4, true);
      while (used + 8 + whole > work.added.raw) {
        const { pe, sections } = headers(work.bytes), { raw, size, address } = work.added, end = start + raw, isLast = sections.every(section => section.address <= address);
        // The Info Editor can put sections behind this one, and then leaves room in memory for it to grow. They move in the file.
        if (!isLast && raw + STEP > size) throw new Error('This EXE has no room for more data.');
        resize(work.bytes.length + STEP);
        work.bytes.copyWithin(end + STEP, end, work.bytes.length - STEP);
        work.bytes.fill(0, end, end + STEP);
        for (const section of sections) if (section.start >= end) work.view.setUint32(section.place + 20, section.start + STEP, true);
        work.view.setUint32(work.added.place + 8, Math.max(size, raw + STEP), true);
        work.view.setUint32(work.added.place + 16, raw + STEP, true);
        if (isLast) work.view.setUint32(pe + 80, address + Math.max(size, raw + STEP), true);
        work.added = addedIn(work.bytes);
      }
      work.view.setUint32(start + used, kind, true);
      work.view.setUint32(start + used + 4, whole, true);
      work.view.setUint32(start + 4, used + 8 + whole, true);
      return start + used + 8;
    }

    const address = place => addressIn(work.added, place);
    // Machine code, where a number in a list of its own is the address that a call or jump leads to. A text such as "end" is a short
    // jump to the place with that name, which is given as ":end".
    function addCode(parts) {
      const names = new Map();
      const size = parts.reduce((sum, part) => {
        if (typeof part === 'string' && part[0] === ':') return void names.set(part.slice(1), sum) ?? sum;
        return sum + (Array.isArray(part) ? 4 : 1);
      }, 0), place = add(KINDS.code, size);
      let p = place;
      for (const part of parts) {
        if (typeof part === 'string') {
          if (part[0] === ':') continue;
          const by = place + names.get(part) - p - 1;
          if (!(by >= -128 && by < 128)) throw new Error('A jump is too long.');
          work.view.setInt8(p++, by);
        } else if (Array.isArray(part)) {
          work.view.setInt32(p, part[0] - address(p) - 4, true);
          p += 4;
        } else work.bytes[p++] = part;
      }
      return address(place);
    }

    // Makes an animation from a table: eax is the table, and the rest is as in a call of 4012BF.
    const addPlayer = () => addCode([
      0x53, 0x56, 0x57, 0x55, 0x89, 0xcb, 0x89, 0xc6, 0x8b, 0x7c, 0x24, 0x14, // push ebx, esi, edi, ebp; ebx = object; esi = table; edi = name
      0xff, 0x76, 0x04, 0xff, 0x36, 0x57, 0x89, 0xd9, 0xe8, [CALLS.create], // create(name, count, speed)
      0x8b, 0x2e, 0x83, 0xc6, 0x0c, // ebp = count; esi = first frame
      0x85, 0xed, 0x74, 0x2c, // while (ebp)
      0xb8, 0xfe, 0xff, 0xff, 0xff, 0x83, 0x3e, 0x00, 0x74, 0x13, // eax = -2, for a frame without a picture
      0xff, 0x76, 0x08, 0xff, 0x76, 0x04, 0xff, 0x36, 0x8b, 0x0d, 0x8c, 0x22, 0x4e, 0x00, 0xe8, [CALLS.load], // eax = load(file, folder, mirror)
      0x50, 0x57, 0x89, 0xd9, 0xe8, [CALLS.addFrame], 0x83, 0xc6, 0x0c, 0x4d, 0xeb, 0xd0, // addFrame(name, eax); next frame
      0x5d, 0x5f, 0x5e, 0x5b, 0xc2, 0x0c, 0x00
    ]);
    const lead = (call, to) => work.view.setInt32(call + 1, to - (address(call) + 5), true);
    const bytesOf = value => [value & 255, value >>> 8 & 255, value >>> 16 & 255, value >>> 24];

    function putText(place, text, room) {
      work.bytes.fill(0, place, place + room);
      [...text].forEach((letter, i) => { work.bytes[place + i] = letter.charCodeAt(0); });
    }

    function addText(text) {
      const room = LONG + 4, place = add(KINDS.text, room);
      putText(place, text, room);
      return address(place);
    }

    // Changes the text that these places lead to. The old text stays when something else uses it too, or when the new one does not fit there.
    function setText(places, text) {
      if (!text || /[^\x20-\x7e]/.test(text)) throw new Error('A name needs plain letters, numbers and signs.');
      const uses = usesOf(work.bytes, work.view, work.added), left = new Set(places);
      for (const target of new Set(places.map(place => work.view.getUint32(place, true)))) {
        const own = places.filter(place => work.view.getUint32(place, true) === target), old = textAt(work.bytes, target, work.added), fits = roomAt(work.bytes, target, work.added), isFile = FILES.test(old);
        const codes = value => (value.match(/%[^a-z%]*[a-z%]/gi) ?? []).join();
        if (codes(old) !== codes(text)) throw new Error(`The game fills in ${codes(old) || 'nothing'} here, so the new text needs exactly that too.`);
        if (isFile && text.toLowerCase().split('.').pop() !== old.toLowerCase().split('.').pop()) throw new Error(`The name must end with .${old.split('.').pop()}.`);
        if (text.length <= fits && uses.get(target).every(place => left.has(place))) putText(placeIn(work.added, target), text, fits);
        else {
          if (!isFile || text.length > longest(old)) throw new Error(`"${text}" is too long. There can be ${isFile ? Math.max(fits, longest(old)) : fits} letters here.`);
          const next = addText(text);
          own.forEach(place => work.view.setUint32(place, next, true));
        }
      }
    }

    function setNumber({ place, places, call, argument, whole }, number) {
      if (!Number.isFinite(number)) throw new Error('That is not a number.');
      const put = spot => whole ? work.view.setInt32(spot, number, true) : work.view.setFloat32(spot, number, true);
      if (places) return places.forEach(put);
      // The same call can have been changed just before.
      const { values, table } = call === undefined ? {} : follow(work.bytes, work.view, work.added, call), now = table === undefined ? values?.get(argument) ?? place : table + 4;
      if (now !== null) return put(now);
      const target = work.view.getInt32(call + 1, true) + address(call) + 5;
      lead(call, addCode([0xc7, 0x44, 0x24, 4 + argument * 4, 0, 0, 0, 0, 0xe9, [target]]));
      return put(follow(work.bytes, work.view, work.added, call).values.get(argument));
    }

    // Gives the place of a table in the added section with these frames.
    function addTable(frames, speed) {
      const names = namesFor(frames), room = frames.length + 15 & ~15, place = add(KINDS.table, 12 + room * 12);
      work.view.setUint32(place + 8, room, true);
      work.view.setFloat32(place + 4, speed, true);
      fillTable(place, frames, names);
      return place;
    }

    function fillTable(place, frames, names) {
      work.view.setUint32(place, frames.length, true);
      frames.forEach(({ folder = 1, mirror = false }, i) => [names[i], folder, Number(mirror)].forEach((value, k) => work.view.setUint32(place + 12 + i * 12 + k * 4, value, true)));
    }

    const playTable = place => addCode([0xb8, ...bytesOf(address(place)), 0xe9, [player()]]), player = () => work.view.getUint32(work.added.start + 8, true);

    function namesFor(frames) {
      if (!frames.length) throw new Error('An animation needs at least one frame.');
      if (frames.length > 500) throw new Error('The game can only load 1000 pictures in a zone.');
      const known = new Map();
      return frames.map(({ file }) => {
        if (!file) return 0;
        if (!/^[\x21-\x7e]+\.pcx$/i.test(file) || file.length > LONGEST.pcx) throw new Error(`"${file}" cannot be used. A picture needs a name that ends with .pcx and has at most ${LONGEST.pcx} letters.`);
        if (!known.has(file)) known.set(file, addText(file));
        return known.get(file);
      });
    }

    function setFrames({ call, table, link, started, sites }, frames) {
      if (table === undefined || work.view.getUint32(table + 8, true) < frames.length) {
        const spot = table === undefined ? follow(work.bytes, work.view, work.added, call).values.get(started.argument) ?? started.place : table + 4;
        const place = addTable(frames, spot === null ? started.value : work.view.getFloat32(spot, true));
        if (link === undefined) lead(call, playTable(place));
        else work.view.setUint32(link, address(place), true);
        if (table !== undefined) work.view.setUint32(table, 0, true);
      } else fillTable(table, frames, namesFor(frames));
      // The calls that added the old frames only take away what was pushed for them: "add esp" and two times "nop".
      for (const { add: adding, load } of sites) {
        work.bytes.set([0x83, 0xc4, 0x08, 0x90, 0x90], adding);
        if (load !== null) work.bytes.set([0x83, 0xc4, 0x0c, 0x90, 0x90], load);
      }
    }

    // Where the lists of new types and sounds start.
    function heads() {
      const place = headsIn(work.view, work.added) ?? add(KINDS.data, 32);
      work.view.setUint32(work.added.start + 12, address(place), true);
      return place;
    }

    function addItem(kind, head, values) {
      heads();
      const place = add(kind, 4 + values.length * 4), first = heads() + head;
      [work.view.getUint32(first, true), ...values].forEach((value, i) => work.view.setUint32(place + i * 4, value, true));
      work.view.setUint32(first, address(place), true);
    }

    // A block that nothing uses any more stays, but its names are not listed again.
    const forget = place => work.view.setUint32(place - 8, KINDS.data, true);

    function dropItem({ link, place }) {
      work.view.setUint32(link, work.view.getUint32(place, true), true);
      forget(place);
    }

    const typeNamed = name => {
      const found = readTypes(work.bytes).get(name);
      if (!found) throw new Error(`The EXE does not have the type ${name}.`);
      return found;
    };

    // Asks the list of new types first, and then the function of the game: eax = maker(name).
    function useMaker() {
      const makers = MAKES.map(call => work.view.getInt32(at(call) + 1, true) + call + 5);
      if (makers.every(maker => inside(work.added, maker))) return;
      if (makers.some(maker => maker !== MAKER)) throw new Error('This EXE makes its objects in another way.');
      const list = bytesOf(address(heads() + HEADS.types)), code = addCode([
        0x56, 0x51, 0x8b, 0x35, ...list, // push esi, ecx; esi = first type
        ':next', 0x85, 0xf6, 0x74, 'none', 0xff, 0x76, 0x04, 0xff, 0x74, 0x24, 0x10, 0xe8, [HELP.same], 0x83, 0xc4, 0x08, // same(name, type.name)
        0x85, 0xc0, 0x74, 'found', 0x8b, 0x36, 0xeb, 'next',
        ':none', 0x59, 0x5e, 0xe9, [MAKER],
        ':found', 0xff, 0x76, 0x0c, 0xe8, [HELP.memory], 0x83, 0xc4, 0x04, 0x85, 0xc0, 0x74, 'end', 0x89, 0xc1, 0xff, 0x56, 0x08, // type.constructor(memory(type.size))
        ':end', 0x59, 0x5e, 0xc2, 0x04, 0x00
      ]);
      MAKES.forEach(call => lead(at(call), code));
    }

    // The code that calls the usual constructor first and then makes the animations of a list.
    const makeList = (list, base) => addCode([
      0x90, 0xb8, ...bytesOf(address(list)), 0x53, 0x56, 0x57, 0x89, 0xcb, 0x89, 0xc6, 0xe8, [base], // push ebx, esi, edi; ebx = object; esi = list; base()
      0x8b, 0x3e, 0x83, 0xc6, 0x04, ':next', 0x85, 0xff, 0x74, 'end', // edi = how many
      0x6a, 0x00, 0x6a, 0x00, 0xff, 0x36, 0x8b, 0x46, 0x04, 0x89, 0xd9, 0xe8, [player()], 0x83, 0xc6, 0x08, 0x4f, 0xeb, 'next',
      ':end', 0x89, 0xd8, 0x5f, 0x5e, 0x5b, 0xc3
    ]);

    function addList(items) {
      const place = add(KINDS.data, 4 + items.length * 8);
      [items.length, ...items.flat()].forEach((value, i) => work.view.setUint32(place + i * 4, value, true));
      return place;
    }

    function setList(type, items) {
      const [first] = callsIn(work.bytes, work.view, work.added, type.from, type.to), { address: base } = follow(work.bytes, work.view, work.added, first.place);
      lead(first.place, items.length ? makeList(addList(items), base) : base);
    }

    const listOf = ({ from, to }) => {
      const [first] = callsIn(work.bytes, work.view, work.added, from, to), { list } = follow(work.bytes, work.view, work.added, first.place);
      return list === undefined ? [] : Array.from({ length: work.view.getUint32(list, true) }, (_, i) => [4, 8].map(by => work.view.getUint32(list + i * 8 + by, true)));
    };

    function addAnimation({ type: title, name, frames, speed }) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(name) || name.length > 31) throw new Error('The name of an animation needs capital letters and numbers, and has at most 31 of them.');
      if (!frames.length) throw new Error('An animation needs at least one frame.');
      if (!work.added) addSection();
      const type = typeNamed(title);
      if (!type.animations.length) throw new Error('This type is a model or has no pictures, so it cannot have an animation of pictures.');
      if (type.animations.some(item => item.name === name)) throw new Error(`There already is an animation ${name}.`);
      const item = [addText(name), address(addTable(frames, speed))];
      setList(type, [...listOf(type), item]);
    }

    function removeAnimation({ type: title, name }) {
      const type = typeNamed(title), item = type.animations.find(animation => animation.name === name);
      if (!item?.isAdded) throw new Error('Only animations that were added can be removed, because the game uses the others.');
      setSound({ type: title, animation: name, file: '' });
      work.view.setUint32(item.table, 0, true);
      setList(type, listOf(type).filter(([, table]) => placeIn(work.added, table) !== item.table));
    }

    // A new type is a copy of the constructor of another one. The game asks what an object is by looking for a name in a text with the names
    // of all its classes (4275D3). The copy adds its own name after the old ones, so it still does everything that the other one does.
    function addType({ name, from: source }) {
      if (!/^C[A-Z][A-Z0-9]+$/.test(name) || name.length > TYPE_ROOM) throw new Error(`The name of a type starts with C and has capital letters and numbers, at most ${TYPE_ROOM} of them.`);
      if (/^CZONE/.test(source) || source === 'CEDITOR') throw new Error('The game needs exactly one of these, so it cannot be copied.');
      if (/^CZONE/.test(name)) throw new Error('A name cannot start with CZONE. Those are the zones.');
      const type = typeNamed(source), types = readTypes(work.bytes), base = type.base ?? source;
      if (types.has(name)) throw new Error(`There already is a type ${name}.`);
      const other = [...[...types.values()].filter(({ isAdded }) => !isAdded).map(known => known.name), ...ASKED].find(known => name.includes(known) && !base.includes(known));
      if (other) throw new Error(`The name has ${other} in it, so the game would take it for that. Choose another name.`);
      const alike = [...types.keys()].find(known => known.endsWith(name) || name.endsWith(known));
      if (alike) throw new Error(`The name ends like ${alike}, and sounds could not tell them apart. Choose another name.`);
      if (!work.added) addSection();
      const length = type.to - type.from, place = add(KINDS.copy, length), title = addText(name);
      work.bytes.copyWithin(place, type.from, type.to);
      for (const { place: call, target } of callsIn(work.bytes, work.view, work.added, type.from, type.to)) {
        const { address: end } = follow(work.bytes, work.view, work.added, call);
        lead(place + call - type.from, end === CALLS.className ? addCode([
          0xba, ...bytesOf(title), 0x52, 0x51, 0xff, 0x74, 0x24, 0x0c, 0xe8, [CALLS.className], 0x59, 0xe8, [CALLS.className], 0xc2, 0x04, 0x00 // className(old name); className(new name)
        ]) : inside(work.added, target) ? copyCode(target) : target);
      }
      useMaker();
      addItem(KINDS.type, HEADS.types, [title, address(place), type.size, length, addText(base)]);
      for (const { name: animation, sound } of type.animations) if (sound) setSound({ type: name, animation, file: sound });
    }

    // A copy must not share its tables and numbers with the type it is from.
    function copyCode(target) {
      const place = placeIn(work.added, target), copyTable = from => {
        const count = work.view.getUint32(from, true), room = work.view.getUint32(from + 8, true), next = add(KINDS.table, 12 + room * 12);
        work.bytes.copyWithin(next, from, from + 12 + count * 12);
        return next;
      };
      if (work.bytes[place] === 0xb8) return playTable(copyTable(placeIn(work.added, work.view.getUint32(place + 1, true))));
      if (work.bytes[place] === 0x90) {
        const list = placeIn(work.added, work.view.getUint32(place + 2, true)), base = work.view.getInt32(place + 14, true) + target + 18;
        const items = Array.from({ length: work.view.getUint32(list, true) }, (_, i) => [4, 8].map(by => work.view.getUint32(list + i * 8 + by, true)));
        return makeList(addList(items.map(([name, table]) => [name, address(copyTable(placeIn(work.added, table)))])), base);
      }
      let end = place;
      while (work.bytes[end] === 0xc7) end += 8;
      return addCode([...work.bytes.slice(place, end + 1), [work.bytes[end] === 0xe9 ? (() => {
        const next = work.view.getInt32(end + 1, true) + address(end) + 5;
        return inside(work.added, next) ? copyCode(next) : next;
      })() : target]]);
    }

    function removeType(name) {
      const type = typeNamed(name), item = chain(work.view, work.added, HEADS.types).find(({ place }) => textAt(work.bytes, work.view.getUint32(place + 4, true), work.added) === name);
      if (!item) throw new Error('Only types that were added can be removed.');
      type.animations.forEach(({ name: animation, table }) => {
        setSound({ type: name, animation, file: '' });
        if (table !== undefined) work.view.setUint32(table, 0, true);
      });
      forget(type.from);
      dropItem(item);
    }

    // Plays the sound of an animation when an object changes to it. 401ACF starts an animation, and looks for it with the call at 401ADD: there,
    // [ebp-4] is the object and [ebp+8] the name. It is quiet while a level is loaded or an object is made, because the object has no place yet.
    function useSounds() {
      const place = at(START_CALL), target = work.view.getInt32(place + 1, true) + START_CALL + 5;
      if (inside(work.added, target)) return;
      if (work.bytes[place] !== 0xe8 || target !== HELP.find) throw new Error('This EXE starts its animations in another way.');
      lead(place, addCode([
        0xff, 0x74, 0x24, 0x04, 0xe8, [HELP.find], 0x85, 0xc0, 0x74, 'done', 0x8b, 0x55, 0xfc, 0x3b, 0x82, 0xd8, 0x03, 0x00, 0x00, 0x74, 'done', // is it found, and not what the object already does?
        0x60, 0x89, 0xd3, // pushad; ebx = object
        0x83, 0xbb, 0xd4, 0x00, 0x00, 0x00, 0x00, 0x75, 'placed', 0x83, 0xbb, 0xdc, 0x00, 0x00, 0x00, 0x00, 0x74, 'end', // is it at 0, 0?
        ':placed', 0xa1, ...bytesOf(GRAPHICS), 0x83, 0x78, 0x24, 0x00, 0x74, 'end', 0x8b, 0x40, 0x74, 0x85, 0xc0, 0x74, 'end', 0x83, 0x78, 0x0c, 0x00, 0x75, 'end', // is there a camera, and is no level being loaded?
        0x8b, 0x35, ...bytesOf(address(heads() + HEADS.sounds)), 0xeb, 'next',
        ':end', 0x61, ':done', 0xc2, 0x04, 0x00,
        ':next', 0x85, 0xf6, 0x74, 'end', 0xff, 0x76, 0x08, 0xff, 0x75, 0x08, 0xe8, [HELP.same], 0x83, 0xc4, 0x08, 0x85, 0xc0, 0x75, 'on', // same(name, sound.animation)
        0x8d, 0x7b, 0x0c, 0x57, 0xe8, [HELP.length], 0x59, 0x01, 0xc7, 0xff, 0x76, 0x04, 0xe8, [HELP.length], 0x59, 0x29, 0xc7, // edi = the last letters of the class, as many as in sound.type
        0x8d, 0x43, 0x0c, 0x39, 0xc7, 0x72, 'on', 0xff, 0x76, 0x04, 0x57, 0xe8, [HELP.same], 0x83, 0xc4, 0x08, 0x85, 0xc0, 0x75, 'on',
        0x6a, 0x00, 0x6a, 0x00, 0x6a, 0x09, 0xff, 0x76, 0x0c, 0x89, 0xd9, 0xe8, [HELP.sound], 0xeb, 'end', // sound(file, 9, 0, 0), where 9 is a sound at the place of the object
        ':on', 0x8b, 0x36, 0xeb, 'next'
      ]));
    }

    function setSound({ type, animation, file }) {
      const { sound } = typeNamed(type).animations.find(({ name }) => name === animation) ?? {};
      if (file && (!/^[\x21-\x7e][\x20-\x7e]*\.wav$/i.test(file) || file.length > LONG)) throw new Error(`"${file}" cannot be used. A sound needs a name that ends with .wav and has at most ${LONG} letters.`);
      if (sound) dropItem(chain(work.view, work.added, HEADS.sounds).find(({ place }) => [[4, type], [8, animation]].every(([by, text]) => textAt(work.bytes, work.view.getUint32(place + by, true), work.added) === text)));
      if (!file) return;
      if (!work.added) addSection();
      useSounds();
      addItem(KINDS.sound, HEADS.sounds, [addText(type), addText(animation), addText(file)]);
    }

    return Object.assign(work, { setText, setNumber, setFrames, addType, removeType, addAnimation, removeAnimation, setSound });
  }

  // Edits are { places, text }, { number, at } with a number as "read" gives it, { animation, frames }, or the name of one of the functions for
  // new things with what it needs, such as { addType: { name, from } }.
  function write(source, edits) {
    const work = workOn(source);
    for (const { places, text, number, at: spot, animation, frames, ...made } of edits) {
      const [action] = Object.keys(made).filter(name => ['addType', 'removeType', 'addAnimation', 'removeAnimation', 'setSound'].includes(name));
      if (action) work[action](made[action]);
      else if (text !== undefined) work.setText(places, text);
      else if (frames) work.setFrames(animation, frames);
      else work.setNumber(spot, number);
    }
    return work.bytes;
  }

  const same = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

  function use(bytes, item) {
    open = { ...read(bytes), bytes, saved: bytes, item, past: [] };
    return open;
  }

  function change(edits) {
    const bytes = write(open.bytes, edits);
    open = { ...open, ...read(bytes), bytes, past: [...open.past, open.bytes].slice(-30) };
  }

  function stepBack() {
    const bytes = open.past.at(-1);
    if (bytes) open = { ...open, ...read(bytes), bytes, past: open.past.slice(0, -1) };
  }

  async function setFiles(files) {
    const kept = open && isDirty() ? open : null;
    programs = [];
    for (const item of files.filter(({ path }) => /\.exe$/i.test(path))) {
      const { size = 0 } = await item.handle.getFile().catch(() => ({}));
      if (size >= at(DATA[1]) && size < 4 << 20 && isKnown(await host.read(item.handle))) programs.push(item);
    }
    if (kept && programs.some(({ path }) => path === kept.item.path)) return;
    open = null;
    if (programs.length) use(await host.read(programs[0].handle), programs[0]);
  }

  const isDirty = () => Boolean(open) && open.bytes !== open.saved && !same(open.bytes, open.saved);

  // The first EXE that is replaced stays next to it as a backup.
  async function save() {
    const { item, bytes, saved } = open, backup = `${item.path}.bak`;
    if (!same(await host.read(item.handle), saved)) throw new Error('The EXE was changed by another program. Click Refresh and try again.');
    const made = await host.keepCopy(backup, saved);
    await host.write(item.handle, bytes);
    if (!same(await host.read(item.handle), bytes)) throw new Error(`The EXE was not written correctly. Restore it from ${backup}.`);
    open = { ...open, saved: bytes };
    return `Saved ${item.path}. ${made ? `The EXE from before the change is kept as ${backup}.` : `The first backup is still in ${backup}.`}`;
  }

  const type = name => open?.types.get(name) ?? null;
  // The part of the path after the folder of the zone, as the pictures are looked up.
  const pictureOf = frame => frame?.file ? `${FOLDERS[frame.folder] ?? ''}${frame.file.toLowerCase()}` : null;

  return {
    init: options => { host = options; }, setFiles, FOLDERS, isKnown, read, write, change, save, isDirty, type, pictureOf, LONGEST, stepBack, canStepBack: () => Boolean(open?.past.length), undo: () => { if (open) use(open.saved, open.item); },
    current: () => open, all: () => open ? [...open.types.values()] : [], files: () => open?.files ?? []
  };
})();
