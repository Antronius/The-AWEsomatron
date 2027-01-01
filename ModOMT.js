// Changes of an OMT file for mods: only the pictures, sounds and so on that are different, so several mods can change the same file. It does
// not touch the DOM. A "part" is the length of its details, the details as JSON, and then the data of the entries one after another.
const ModOMT = (() => {
  // This entry lists the numbers of all others with nine bytes each, for every type. Two mods that add something both change it.
  const LIST = 'mCTy', SELF = '0HDR';
  // A material has the number of its picture at this place, behind "Canv".
  const PICTURE = 'Canv', MATERIAL = '3DMa', LINK = 42;
  const utf8 = new TextEncoder(), fromUTF8 = new TextDecoder();
  const viewOf = bytes => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  function equal(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  const keyOf = (type, id) => `${type} ${id}`;

  // { head, types: [{ type, head, items: Map of number to five bytes }], rest }, or null when it is not as expected. "rest" is left over from
  // when the list was longer. The games do not look at it.
  function readList(data) {
    if (data.length < 6) return null;
    const view = viewOf(data), types = [];
    let at = 6;
    for (let i = view.getUint32(2); i > 0; i--) {
      if (at + 12 > data.length) return null;
      const type = PictureFiles.text(data.subarray(at, at + 4)), head = [...data.subarray(at + 4, at + 8)], count = view.getUint32(at + 8), items = new Map();
      at += 12;
      if (at + count * 9 > data.length) return null;
      for (let k = 0; k < count; k++, at += 9) items.set(view.getUint32(at), [...data.subarray(at + 4, at + 9)]);
      if (items.size !== count || types.some(other => other.type === type)) return null;
      types.push({ type, head, items });
    }
    return { head: [...data.subarray(0, 2)], types, rest: data.slice(at) };
  }

  function buildList({ head, types, rest }) {
    const { be } = PictureFiles, letters = text => Array.from(text, letter => letter.charCodeAt(0)), data = [...head, ...be(types.length, 4)];
    for (const { type, head, items } of types) {
      data.push(...letters(type), ...head, ...be(items.size, 4));
      for (const [id, flags] of items) data.push(...be(id, 4), ...flags);
    }
    const bytes = new Uint8Array(data.length + rest.length);
    bytes.set(data);
    bytes.set(rest, data.length);
    return bytes;
  }

  const listOf = ({ groups }) => {
    const entries = groups.find(({ type }) => type === LIST)?.entries ?? [];
    return entries.length === 1 ? readList(entries[0].data) : null;
  };

  function compareLists(before, after) {
    const changes = [];
    for (const { type, head, items } of after.types) {
      const old = before.types.find(other => other.type === type), set = [...items].filter(([id, flags]) => !old?.items.has(id) || !equal(old.items.get(id), flags)), remove = old ? [...old.items.keys()].filter(id => !items.has(id)) : [];
      if (!old || set.length || remove.length) changes.push({ type, head, set, remove });
    }
    for (const { type, head, items } of before.types) if (!after.types.some(other => other.type === type)) changes.push({ type, head, set: [], remove: [...items.keys()] });
    return changes;
  }

  // What an OMT has, without the order and the places.
  function contentOf(omt) {
    const list = listOf(omt), content = new Map();
    for (const { type, entries } of omt.groups) if (type !== SELF && !(type === LIST && list)) for (const { id, name, data } of entries) content.set(keyOf(type, id), { type, id, name, data });
    return { list, content };
  }

  function isSame(a, b) {
    const one = contentOf(a), other = contentOf(b), sorted = list => list && JSON.stringify(list.types.filter(({ items }) => items.size).map(({ type, items }) => [type, [...items].sort((a, b) => a[0] - b[0])]).sort((a, b) => a[0] < b[0] ? -1 : 1));
    return one.content.size === other.content.size && sorted(one.list) === sorted(other.list) && [...one.content].every(([key, { name, data }]) => other.content.get(key)?.name === name && equal(other.content.get(key).data, data));
  }

  // Gives { part, keys, changed, added, removed }, null when both have the same in them, or undefined when only the whole file will do.
  function compare(clean, changed) {
    try {
      const before = PictureFiles.parseOMT(clean), after = PictureFiles.parseOMT(changed);
      if (isSame(before, after)) return null;
      const old = contentOf(before), next = contentOf(after), set = [], data = [], remove = [];
      if (Boolean(old.list) !== Boolean(next.list)) return undefined;
      for (const [key, entry] of next.content) {
        const was = old.content.get(key);
        if (was && was.name === entry.name && equal(was.data, entry.data)) continue;
        set.push({ type: entry.type, id: entry.id, name: entry.name, size: entry.data.length, isNew: !was });
        data.push(entry.data);
      }
      for (const [key, { type, id }] of old.content) if (!next.content.has(key)) remove.push({ type, id });
      const head = utf8.encode(JSON.stringify({ set, remove, list: old.list ? compareLists(old.list, next.list) : [] })), part = new Uint8Array(4 + head.length + data.reduce((sum, { length }) => sum + length, 0));
      viewOf(part).setUint32(0, head.length, true);
      part.set(head, 4);
      let at = 4 + head.length;
      for (const bytes of data) {
        part.set(bytes, at);
        at += bytes.length;
      }
      if (!isSame(PictureFiles.parseOMT(apply(clean, part)), after)) return undefined;
      const added = set.filter(({ isNew }) => isNew).length;
      return { part, keys: [...set.filter(({ isNew }) => !isNew), ...remove].map(({ type, id }) => keyOf(type, id)), changed: set.length - added, added, removed: remove.length };
    } catch (error) {
      console.warn(error);
      return undefined;
    }
  }

  function readPart(part) {
    const size = part.length > 4 ? viewOf(part).getUint32(0, true) : 0;
    if (!size || size > part.length - 4) throw new Error('The changes of an OMT file in this mod are damaged.');
    const details = JSON.parse(fromUTF8.decode(part.subarray(4, 4 + size)));
    let at = 4 + size;
    const set = details.set.map(item => {
      if (!/^[\x20-\x7e]{4}$/.test(item.type) || item.type === SELF || !Number.isInteger(item.size) || item.size < 0 || at + item.size > part.length || item.name.length > 255) throw new Error('The changes of an OMT file in this mod are damaged.');
      at += item.size;
      return { ...item, data: part.slice(at - item.size, at) };
    });
    return { set, remove: details.remove, list: details.list };
  }

  function apply(bytes, part) {
    const omt = PictureFiles.parseOMT(bytes), { set, remove, list } = readPart(part), moved = new Map();
    const groupOf = type => {
      let group = omt.groups.find(group => group.type === type);
      // The entry about the file itself stays the last one.
      if (!group) omt.groups.splice(omt.groups.findIndex(({ type }) => type === SELF) < 0 ? omt.groups.length : omt.groups.findIndex(({ type }) => type === SELF), 0, group = { type, entries: [] });
      return group;
    };
    for (const { type, id } of remove) {
      const group = omt.groups.find(group => group.type === type);
      if (group) group.entries = group.entries.filter(entry => entry.id !== id);
    }
    // Materials come last, because then it is known which pictures got another number.
    for (const { type, id, name, data, isNew } of [...set.filter(({ type }) => type !== MATERIAL), ...set.filter(({ type }) => type === MATERIAL)]) {
      if (type === MATERIAL && data.length >= LINK + 8 && PictureFiles.text(data.subarray(LINK, LINK + 4)) === PICTURE) {
        const view = viewOf(data), next = moved.get(keyOf(PICTURE, view.getUint32(LINK + 4)));
        if (next !== undefined) view.setUint32(LINK + 4, next);
      }
      const { entries } = groupOf(type), known = entries.find(entry => entry.id === id);
      let old = known;
      // Another mod can have added something else with the same number. The games look for names, so then this one gets another number.
      if (isNew && name && known?.name !== name) {
        old = entries.find(entry => entry.name.toLowerCase() === name.toLowerCase());
        const free = old?.id ?? (known ? entries.reduce((most, { id }) => id < 0x7fffffff ? Math.max(most, id) : most, 0) + 1 : id);
        if (free !== id) moved.set(keyOf(type, id), free);
      }
      const entry = { id: moved.get(keyOf(type, id)) ?? id, name, data, offset: old?.offset ?? Number.MAX_SAFE_INTEGER };
      if (old) entries[entries.indexOf(old)] = entry;
      else entries.push(entry);
    }
    if (list.length) {
      const now = listOf(omt);
      if (!now) throw new Error('This OMT file has another list than the one the mod was made for.');
      for (const { type, head, set, remove } of list) {
        let old = now.types.find(other => other.type === type);
        if (!old) now.types.push(old = { type, head, items: new Map() });
        for (const id of remove) old.items.delete(id);
        for (const [id, flags] of set) old.items.set(moved.get(keyOf(type, id)) ?? id, flags);
      }
      const [entry] = groupOf(LIST).entries;
      entry.data = buildList(now);
    }
    return PictureFiles.buildOMT(omt);
  }

  const describe = ({ changed, added, removed }) => [[changed, 'changed'], [added, 'new'], [removed, 'removed']].filter(([count]) => count).map(([count, what]) => `${count} ${what}`).join(', ');

  return { compare, apply, readList, readPart, describe, isSame: (a, b) => isSame(PictureFiles.parseOMT(a), PictureFiles.parseOMT(b)) };
})();
