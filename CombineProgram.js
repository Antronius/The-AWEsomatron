// Adds item combinations to the EXE of the movie game, Lights, Camera, Pants!, Bratz and Employee of the Month. It does not touch the DOM.
// The built-in ones are in the code of the games, and SceneCombine and OMTSceneProgram change those. The added ones are { items: [a, b], result,
// text }, where "text" is the script, or the name that the player sees in Employee of the Month.
const CombineProgram = (() => {
  // The section ".cmb" starts with MARK and how many combinations there are. Then there is a table with the addresses of both items, the new
  // item and the text, and the number of the combination. The places where a game finds out that no built-in one fits jump to code behind it.
  const SECTION = '.cmb', MARK = 0x424d4341, TABLE = 32, ITEM = 20, FLAGS = 0x60000060, MOST = 100, BUILT_IN = 7;
  const JE = 0x74, JNE = 0x75, JMP = 0xeb, BASE = 0x400000;

  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const number = value => [0, 8, 16, 24].map(shift => value >>> shift & 255);

  // A small assembler. "jump" goes to a label, "go", "call" and "goUnless" to an address of the game.
  function assembler(start) {
    const out = [], labels = {}, jumps = [], here = () => start + out.length;
    const code = {
      put: (...bytes) => { out.push(...bytes); },
      label: name => { labels[name] = out.length; },
      jump: (kind, name) => {
        out.push(kind, 0);
        jumps.push([out.length - 1, name]);
      },
      go: address => code.put(0xe9, ...number(address - here() - 5)),
      call: address => code.put(0xe8, ...number(address - here() - 5)),
      // "kind" is the second byte of a long jump: 86h for "not above", 83h for "not below".
      goWhen: (kind, address) => code.put(0x0f, kind, ...number(address - here() - 6)),
      here,
      finish: () => {
        for (const [place, name] of jumps) {
          const far = labels[name] - place - 1;
          if (far < -128 || far > 127) throw new Error('The new code is too long.');
          out[place] = far & 255;
        }
        return out;
      }
    };
    return code;
  }

  // ESI and EDI are the two names. Gives the line of the table that fits in EAX, or 0. EBX has to be kept by the caller. "equal" is what the
  // comparison of the game gives for two texts that fit: the later games look whether the name is in the other text anywhere (not 0), and
  // Employee of the Month compares whole names (0).
  function search(code, table, compare, isZero) {
    const fits = isZero ? JE : JNE, fails = isZero ? JNE : JE, check = (offset, name) => {
      code.put(0xff, 0x73, offset, name); // push dword ptr [ebx+offset], push esi or edi
      code.call(compare);
      code.put(0x83, 0xc4, 8, 0x85, 0xc0); // add esp, 8, test eax, eax
    }, ESI = 0x56, EDI = 0x57;
    code.put(0xbb, ...number(table)); // mov ebx, table
    code.label('line');
    code.put(0x8b, 0x03, 0x85, 0xc0); // mov eax, [ebx], test eax, eax
    code.jump(JE, 'done');
    check(0, ESI);
    code.jump(fails, 'turned');
    check(4, EDI);
    code.jump(fits, 'found');
    code.label('turned');
    check(0, EDI);
    code.jump(fails, 'next');
    check(4, ESI);
    code.jump(fits, 'found');
    code.label('next');
    code.put(0x83, 0xc3, ITEM); // add ebx, 20
    code.jump(JMP, 'line');
    code.label('found');
    code.put(0x8b, 0xc3); // mov eax, ebx
    code.label('done');
  }

  // EAX is a line of the table or 0, and becomes the number of the combination or 0.
  function toNumber(code) {
    code.put(0x85, 0xc0);
    code.jump(JE, 'nothing');
    code.put(0x8b, 0x40, 16); // mov eax, [eax+16]
    code.label('nothing');
  }

  // EAX is the number of a combination, less 1. Goes to "other" when it is not an added one, and makes the line of the table of it.
  function toLine(code, table, count, other) {
    code.put(0x83, 0xe8, BUILT_IN, 0x3d, ...number(count)); // sub eax, 7, cmp eax, count
    code.goWhen(0x83, other);
    code.put(0x6b, 0xc0, ITEM, 0x05, ...number(table)); // imul eax, eax, 20, add eax, table
  }

  // Bratz has the same code as the movie game, CA70h further.
  const later = far => ({
    compare: 0x4105ac + far,
    hooks: [
      // No combination fits: "pop edi, xor ax, ax, pop esi, ret 8".
      { at: 0x410856 + far, bytes: [0x5f, 0x66, 0x33, 0xc0, 0x5e, 0xc2, 8, 0], make(code, { table, compare }) {
        code.put(0x53);
        search(code, table, compare, false);
        code.put(0x5b);
        toNumber(code);
        code.put(0x5f, 0x5e, 0xc2, 8, 0);
      } },
      // "cmp ebp, 6, ja": the name of the new item, which is copied to a place for 32 letters.
      { at: 0x4108b6 + far, bytes: [0x83, 0xfd, 6, 0x77], make(code, { table, count }) {
        code.put(0x83, 0xfd, 6);
        code.goWhen(0x86, 0x4108bb + far);
        code.put(0x8b, 0xc5); // mov eax, ebp
        toLine(code, table, count, 0x41092a + far);
        code.put(0x8b, 0x78, 8, 0x8d, 0x54, 0x24, 0x10); // mov edi, [eax+8], lea edx, [esp+10h]
        code.go(0x41090d + far);
      } },
      // The script.
      { at: 0x410981 + far, bytes: [0x83, 0xfd, 6, 0x77], make(code, { table, count }) {
        code.put(0x83, 0xfd, 6);
        code.goWhen(0x86, 0x410986 + far);
        code.put(0x8b, 0xc5);
        toLine(code, table, count, 0x4109d5 + far);
        code.put(0x8b, 0x40, 12, 0x80, 0x38, 0); // mov eax, [eax+12], cmp byte ptr [eax], 0
        code.goWhen(0x84, 0x4109d5 + far);
        code.put(0x56, 0x56, 0x50); // push esi, push esi, push eax
        code.go(0x4109ca + far);
      } }
    ]
  });

  const GAMES = {
    sb4: later(0), brt: later(0xca70),
    sb5: {
      compare: 0x425270,
      hooks: [
        // The built-in combinations jump to the code 3 bytes behind this, so there is only room for a short jump to the empty space behind it.
        { at: 0x425552, bytes: [0xcc, 0xcc, 0xcc, 0xcc, 0xcc], from: 0x425549, before: [0x66, 0x33, 0xc0, 0x8b, 0xe5, 0x5d, 0xc2, 8, 0], make(code, { table, compare }) {
          code.put(0x53, 0x56, 0x57, 0x8b, 0x75, 8, 0x8b, 0x7d, 12); // push ebx, esi, edi, mov esi, [ebp+8], mov edi, [ebp+12]
          search(code, table, compare, false);
          code.put(0x5f, 0x5e, 0x5b);
          toNumber(code);
          code.put(0x8b, 0xe5, 0x5d, 0xc2, 8, 0);
        } },
        { at: 0x4255b0, bytes: [0x83, 0x7d, 0xcc, 6, 0x0f, 0x87], make(code, { table, count, calls: [copy] }) {
          code.put(0x8b, 0x45, 0xcc, 0x83, 0xf8, 6); // mov eax, [ebp-34h], cmp eax, 6
          code.goWhen(0x86, 0x4255ba);
          toLine(code, table, count, 0x425647);
          code.put(0xff, 0x70, 8, 0x8d, 0x45, 0xdc, 0x50); // push dword ptr [eax+8], lea eax, [ebp-24h], push eax
          code.call(copy);
          code.put(0x83, 0xc4, 8);
          code.go(0x425647);
        } },
        { at: 0x4256fa, bytes: [0x83, 0x7d, 0xc8, 6, 0x0f, 0x87], make(code, { table, count, calls: [, run] }) {
          code.put(0x8b, 0x45, 0xc8, 0x83, 0xf8, 6);
          code.goWhen(0x86, 0x425704);
          toLine(code, table, count, 0x4257a9);
          code.put(0x8b, 0x40, 12, 0x80, 0x38, 0);
          code.goWhen(0x84, 0x4257a9);
          code.put(0x6a, 0, 0x6a, 0, 0x50, 0x8b, 0x0d, ...number(0x4c9e4c)); // push 0, push 0, push eax, mov ecx, [4C9E4Ch]
          code.call(run);
          code.go(0x4257a9);
        } }
      ],
      calls: [0x4255cd, 0x42571d]
    },
    scn: {
      compare: 0x421895,
      hooks: [
        // EDI is the name of the first item, EBX the second item and ESI the inventory. The new item is made as for the built-in ones.
        { at: 0x421c32, bytes: [0x5f, 0x5e, 0x32, 0xc0, 0x5b, 0xc2, 8, 0], make(code, { table, compare, calls: [find, setItem] }) {
          code.put(0x56, 0x53, 0x8d, 0xb3, ...number(0x2c4)); // push esi, push ebx, lea esi, [ebx+2C4h]
          search(code, table, compare, true);
          code.put(0x5b, 0x5e, 0x85, 0xc0); // pop ebx, pop esi, test eax, eax
          code.jump(JNE, 'make');
          code.put(0x5f, 0x5e, 0x32, 0xc0, 0x5b, 0xc2, 8, 0);
          code.label('make');
          code.put(0x50, 0x8b, 0x4e, 8, 0x68, ...number(0x4954454d)); // push eax, mov ecx, [esi+8], push "ITEM"
          code.call(find);
          code.put(0x8d, 0xb8, ...number(-0xe0), 0x8b, 0x04, 0x24); // lea edi, [eax-0E0h], mov eax, [esp]
          code.put(0xff, 0x70, 8, 0x8b, 0x0d, ...number(0x457330)); // push dword ptr [eax+8], mov ecx, [457330h]
          code.call(setItem);
          code.put(0x59, 0x8b, 0x07, 0x6a, 1, 0xff, 0x71, 12, 0xff, 0x71, 8); // pop ecx, mov eax, [edi], push 1, push the title, push the name
          code.go(0x421bcc);
        } }
      ],
      calls: [0x421b9b, 0x421bb9]
    }
  };

  const sectionOf = head => head.sections.find(({ name, start }) => name === SECTION && head.view.getUint32(start, true) === MARK);
  // Where a "call" of the game goes to.
  const targetOf = (view, place) => view.getUint8(place - BASE) === 0xe8 ? place + 5 + view.getInt32(place - BASE + 1, true) >>> 0 : 0;

  // Whether this EXE has the code that has to be changed. In the code of these games the place in the file is the address less BASE.
  function canAdd(bytes, game) {
    const layout = GAMES[game];
    if (!layout) return false;
    const view = viewOf(bytes), isOurs = Boolean(sectionOf(InfoProgram.headers(bytes)));
    return [layout.compare, ...layout.calls ?? []].every(place => targetOf(view, place)) && layout.hooks.every(({ at, bytes: old, from, before = [] }) =>
      isOurs ? bytes[at - BASE] === 0xe9 : old.every((byte, i) => bytes[at - BASE + i] === byte) && before.every((byte, i) => bytes[from - BASE + i] === byte));
  }

  function read(bytes) {
    const head = InfoProgram.headers(bytes), section = sectionOf(head), { view } = head;
    return Array.from({ length: section ? view.getUint32(section.start + 4, true) : 0 }, (_, i) => {
      const [a, b, result, text] = [0, 4, 8, 12].map(offset => InfoProgram.textAt(bytes, head, view.getUint32(section.start + TABLE + i * ITEM + offset, true)));
      return { items: [a, b], result, text };
    });
  }

  // Gives a new EXE with these combinations. Without any, an EXE that never had some stays as it is.
  function write(source, game, list) {
    const old = sectionOf(InfoProgram.headers(source));
    if (!old && !list.length) return source;
    if (!canAdd(source, game)) throw new Error('This version of the EXE has other code, so no combinations can be added to it.');
    if (list.length > MOST) throw new Error(`At most ${MOST} combinations can be added.`);
    const texts = TABLE + list.length * ITEM + 4, fields = list.map(({ items, result, text }) => [...items, result, text]), codeAt = texts + fields.flat().reduce((sum, text) => sum + text.length + 1, 0) + 15 & ~15, needed = codeAt + 1024;
    let bytes = source.slice();
    if (!old) ({ bytes } = InfoProgram.addSection(bytes, SECTION, needed, FLAGS));
    else if (needed > old.raw) bytes = InfoProgram.grow(bytes, old.address, needed);
    if (!bytes) throw new Error('This EXE has no room for more combinations.');
    const head = InfoProgram.headers(bytes), { view } = head, { start, raw, address } = head.sections.find(({ name }) => name === SECTION), home = head.base + address, layout = GAMES[game];
    bytes.fill(0, start, start + raw);
    view.setUint32(start, MARK, true);
    view.setUint32(start + 4, list.length, true);
    let at = texts;
    fields.forEach((line, i) => {
      line.forEach((text, k) => {
        view.setUint32(start + TABLE + i * ITEM + k * 4, home + at, true);
        bytes.set(Uint8Array.from(text, letter => letter.charCodeAt(0)), start + at);
        at += text.length + 1;
      });
      view.setUint32(start + TABLE + i * ITEM + 16, BUILT_IN + 1 + i, true);
    });
    const about = { table: home + TABLE, count: list.length, compare: targetOf(view, layout.compare), calls: (layout.calls ?? []).map(place => targetOf(view, place)) };
    let next = codeAt;
    for (const { at: place, from, make } of layout.hooks) {
      const code = assembler(home + next);
      make(code, about);
      const made = code.finish();
      bytes.set(made, start + next);
      if (from) bytes.set([JMP, place - from - 2], from - BASE);
      bytes[place - BASE] = 0xe9;
      view.setInt32(place - BASE + 1, home + next - place - 5, true);
      next += made.length + 15 & ~15;
    }
    return InfoProgram.finish(bytes);
  }

  return { MOST, canAdd, read, write };
})();
