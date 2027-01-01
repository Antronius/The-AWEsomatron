// Reads and changes the colours that the speakers of the dialogue have in the EXE of the movie game, Lights, Camera, Pants! and Cars. It does
// not touch the DOM. A list is { speakers: [{ name, colour, others }], everyone }. "others" is the colour of everybody who is not in the list
// while this speaker is the player, or null. In Cars there is only one such colour, "everyone". Colours are numbers such as 0xff8caa.
const SpeakerProgram = (() => {
  // The games have the names and colours in the code of one function, so there is no room for more. write() makes a new function that goes
  // through a table, in the section ".spk", and the old one jumps to it. The section starts with MARK, the address of the old function, the
  // address of the function that compares names, "everyone" or 0, and how many speakers the table behind it has.
  const SECTION = '.spk', MARK = 0x524b5053, TABLE = 32, ITEM = 12, FLAGS = 0x60000060, LONGEST = 31, MOST = 200;

  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const plain = colour => colour & 0xffffff, solid = colour => (colour | 0xff000000) >>> 0;
  const added = head => head.sections.find(({ name, start }) => name === SECTION && head.view.getUint32(start, true) === MARK);

  // "push name" and then, a few bytes later, the call that compares and "add esp, 8".
  function findNames(bytes, head) {
    const { view, sections, base } = head, found = [];
    for (const { start, raw, flags } of sections) {
      if (!(flags & 0x20000000)) continue;
      const end = Math.min(start + raw, bytes.length) - 24;
      for (let p = bytes.indexOf(0x68, start); p >= 0 && p < end; p = bytes.indexOf(0x68, p + 1)) {
        let call = p + 5;
        while (call < p + 11 && !(bytes[call] === 0xe8 && bytes[call + 5] === 0x83 && bytes[call + 6] === 0xc4 && bytes[call + 7] === 8)) call++;
        if (call === p + 11) continue;
        const name = InfoProgram.textAt(bytes, head, view.getUint32(p + 1, true), 60);
        if (name && /^[\x20-\x7e]+$/.test(name)) found.push({ place: p, end: call + 8, name, compare: InfoProgram.addressOf(head, call) + 5 + view.getInt32(call + 1, true) >>> 0 });
      }
    }
    return found;
  }

  // "mov dword ptr [register + offset], colour"
  function colourAt(bytes, from, to, offset) {
    for (let p = from; p < to; p++) if (bytes[p] === 0xc7 && bytes[p + 1] >= 0x40 && bytes[p + 1] < 0x48 && bytes[p + 1] !== 0x44 && bytes[p + 2] === offset) return plain(viewOf(bytes).getUint32(p + 3, true));
    return null;
  }

  // The function as the game came with it.
  function readCode(bytes, head) {
    const { view } = head, names = findNames(bytes, head);
    for (let i = 0; i < names.length; i++) {
      const list = [names[i]];
      while (names[i + list.length]?.compare === list[0].compare && names[i + list.length].place - list.at(-1).place < 80) list.push(names[i + list.length]);
      const first = list[0].place, last = list.at(-1);
      // The function ends with "ret 8".
      let stop = last.end;
      while (stop < last.end + 80 && !(bytes[stop] === 0xc2 && bytes[stop + 1] === 8 && !bytes[stop + 2])) stop++;
      const until = k => list[k + 1]?.place ?? stop;
      if (list.length < 3 || list.slice(0, -1).some((item, k) => colourAt(bytes, item.end, until(k), 0x50) === null)) continue;
      let start = first;
      while (start > first - 64 && ((InfoProgram.addressOf(head, start) & 15) || ![0x90, 0xcc, 0xc3].includes(bytes[start - 1]))) start--;
      if (start === first - 64) continue;
      let everyone = null;
      const speakers = list.map(({ name, end }, k) => {
        const colour = colourAt(bytes, end, until(k), 0x50), others = colourAt(bytes, end, until(k), 0x54);
        if (colour !== null) return { name, colour, others };
        // The last one is shorter in some games: "or eax, -1" for white, or "and eax, difference" and "add eax, the colour of the others".
        for (let p = end; p < stop; p++) {
          if (bytes[p] === 0x83 && bytes[p + 1] === 0xc8 && bytes[p + 2] === 0xff) return { name, colour: 0xffffff, others: 0xffffff };
          if (bytes[p] === 0x25 && bytes[p + 5] === 5) {
            everyone = plain(view.getUint32(p + 6, true));
            return { name, colour: plain(view.getUint32(p + 1, true) + view.getUint32(p + 6, true)), others: null };
          }
        }
        return null;
      });
      if (speakers.includes(null)) continue;
      return { start, compare: list[0].compare, speakers, everyone };
    }
    return null;
  }

  function readSection(bytes, head, section) {
    const { view } = head, at = offset => view.getUint32(section.start + offset, true), everyone = at(12);
    return {
      start: InfoProgram.placeOf(head, at(4) - head.base), compare: at(8), everyone: everyone ? plain(everyone) : null,
      speakers: Array.from({ length: at(16) }, (_, i) => {
        const [name, colour, others] = [0, 4, 8].map(offset => at(TABLE + i * ITEM + offset));
        return { name: InfoProgram.textAt(bytes, head, name), colour: plain(colour), others: others ? plain(others) : null };
      })
    };
  }

  function find(bytes) {
    const head = InfoProgram.headers(bytes), section = added(head);
    return section ? readSection(bytes, head, section) : readCode(bytes, head);
  }

  // Gives null when the EXE has no such list.
  function read(bytes) {
    const found = find(bytes);
    return found && { speakers: found.speakers, everyone: found.everyone };
  }

  // The games look whether the name of the speaker has the name in the list anywhere in it, and take the first one that fits.
  const fits = (speaker, name) => speaker.toLowerCase().includes(name.toLowerCase());
  const speakerFor = ({ speakers }, name) => speakers.find(item => fits(name, item.name)) ?? null;
  // Where a new name has to be, so that no shorter one in front of it is taken first.
  const placeFor = (speakers, name) => {
    const at = speakers.findIndex(item => fits(name, item.name));
    return at < 0 ? speakers.length : at;
  };

  function problemWith(speakers, name, own = null) {
    if (!name.trim() || name !== name.trim()) return 'The name needs at least one letter, and no spaces around it.';
    if (name.length > LONGEST) return `The name can have at most ${LONGEST} letters.`;
    if (!/^[\x20-\x7e]+$/.test(name)) return 'The name can only have plain letters, numbers and signs.';
    return speakers.some(item => item !== own && item.name.toLowerCase() === name.toLowerCase()) ? `${name} is already in the list.` : '';
  }

  // The new function. "at" is its address, and ESI is the object of the dialogue: 50h is the colour of the text, 54h the one of the others.
  function codeFor({ table, compare, everyone }, at) {
    const out = [], labels = {}, jumps = [], number = value => [0, 8, 16, 24].map(shift => value >>> shift & 255);
    const put = (...bytes) => out.push(...bytes), label = name => { labels[name] = out.length; }, jump = (code, name) => {
      put(code, 0);
      jumps.push([out.length - 1, name]);
    };
    const JE = 0x74, JMP = 0xeb, isPlayer = [0x83, 0x7c, 0x24, 0x10, 0];
    put(0x56, 0x57, 0x8b, 0xf1); // push esi, push edi, mov esi, ecx
    put(0xbf, ...number(table)); // mov edi, table
    put(0x8b, 0x46, 0x54, 0x89, 0x46, 0x50); // mov eax, [esi+54h], mov [esi+50h], eax
    if (everyone !== null) {
      put(...isPlayer); // cmp dword ptr [esp+10h], 0
      jump(JE, 'next');
      put(0xc7, 0x46, 0x54, ...number(solid(everyone))); // mov dword ptr [esi+54h], everyone
    }
    label('next');
    put(0x8b, 0x07, 0x85, 0xc0); // mov eax, [edi], test eax, eax
    jump(JE, 'none');
    put(0x50, 0xff, 0x74, 0x24, 0x10); // push eax, push dword ptr [esp+10h]
    put(0xe8, ...number(compare - (at + out.length + 5))); // call compare
    put(0x83, 0xc4, 8, 0x85, 0xc0); // add esp, 8, test eax, eax
    jump(JE, 'other');
    put(0x8b, 0x47, 4, 0x89, 0x46, 0x50); // mov eax, [edi+4], mov [esi+50h], eax
    put(0x8b, 0x47, 8, 0x85, 0xc0); // mov eax, [edi+8], test eax, eax
    jump(JE, 'end');
    put(...isPlayer);
    jump(JE, 'end');
    put(0x89, 0x46, 0x54); // mov [esi+54h], eax
    jump(JMP, 'end');
    label('other');
    put(0x83, 0xc7, ITEM); // add edi, 12
    jump(JMP, 'next');
    label('none');
    if (everyone !== null) put(0xc7, 0x46, 0x50, ...number(solid(everyone)));
    label('end');
    put(0x5f, 0x5e, 0xc2, 8, 0); // pop edi, pop esi, ret 8
    for (const [place, name] of jumps) out[place] = labels[name] - place - 1 & 255;
    return out;
  }

  // Gives a new EXE with this list.
  function write(source, { speakers, everyone }) {
    const found = find(source);
    if (!found) throw new Error('This EXE has no list of speakers.');
    if (speakers.length > MOST) throw new Error(`There can be at most ${MOST} speakers.`);
    for (const item of speakers) {
      const problem = problemWith(speakers, item.name, item);
      if (problem) throw new Error(problem);
    }
    const names = TABLE + speakers.length * ITEM + 4, code = names + speakers.reduce((sum, { name }) => sum + name.length + 1, 0) + 15 & ~15, needed = code + 256;
    let bytes = source.slice(), section = added(InfoProgram.headers(bytes));
    if (!section) ({ bytes } = InfoProgram.addSection(bytes, SECTION, needed, FLAGS));
    else if (needed > section.raw) bytes = InfoProgram.grow(bytes, section.address, needed);
    if (!bytes) throw new Error('This EXE has no room for more speakers.');
    const head = InfoProgram.headers(bytes), { view, base } = head;
    section = head.sections.find(({ name }) => name === SECTION);
    const { start, raw } = section, address = base + section.address, oldCode = InfoProgram.addressOf(head, found.start), put = (offset, value) => view.setUint32(start + offset, value, true);
    bytes.fill(0, start, start + raw);
    [MARK, oldCode, found.compare, everyone === null ? 0 : solid(everyone), speakers.length].forEach((value, i) => put(i * 4, value));
    let at = names;
    speakers.forEach(({ name, colour, others }, i) => {
      [address + at, solid(colour), others === null ? 0 : solid(others)].forEach((value, k) => put(TABLE + i * ITEM + k * 4, value));
      bytes.set(Uint8Array.from(name, letter => letter.charCodeAt(0)), start + at);
      at += name.length + 1;
    });
    bytes.set(codeFor({ table: address + TABLE, compare: found.compare, everyone }, address + code), start + code);
    bytes[found.start] = 0xe9;
    view.setInt32(found.start + 1, address + code - (oldCode + 5), true);
    return InfoProgram.finish(bytes);
  }

  // Nighty Nightmare and Avatar have one colour for all speech, which a script sets: "talkcolor", and red, green and blue from 0 to 1.
  const TALK = /^([ \t]*talkcolor[ \t]+)([\d.]+)([ \t]+)([\d.]+)([ \t]+)([\d.]+)/im;
  function readTalk(text) {
    const found = TALK.exec(text);
    return found && [2, 4, 6].reduce((sum, i) => sum * 256 + Math.round(Math.max(0, Math.min(1, Number(found[i]) || 0)) * 255), 0);
  }
  const writeTalk = (text, colour) => text.replace(TALK, (_, start, r, space, g, space2) => {
    const [red, green, blue] = [16, 8, 0].map(shift => Number(((colour >> shift & 255) / 255).toFixed(3)));
    return `${start}${red}${space}${green}${space2}${blue}`;
  });

  return { LONGEST, read, write, speakerFor, placeFor, problemWith, readTalk, writeTalk };
})();
