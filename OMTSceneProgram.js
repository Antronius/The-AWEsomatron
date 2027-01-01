const OMTSceneProgram = (() => {
  const BASE = 0x400000, SPACE = [0x44c900, 0x44d000], MARK = 'AWEOMT01', OFF = '?', NAME = 31, LARGEST = 4194304;
  const RECIPES = [
    { items: [[0x42188d, 0x4218d5], [0x4218ab, 0x4218bd]], result: [0x421908, 0x42191b], title: [0x421916], first: ['ikp1', 'ikp2', 'ikp3', 'Krabby Patty'], turns: [0] },
    { items: [[0x421925, 0x421967], [0x42193d, 0x42194f]], other: [[0x421a49, 0x421a8f], [0x421a61, 0x421a77]], result: [0x42199a, 0x4219ad], title: [0x4219a8], first: ['ikp2', 'ikp7', 'ikp6', 'Krabby Patty on Plate', 'ikp3', 'ikp5'], turns: [1, 3] },
    { items: [[0x4219b7, 0x4219f9], [0x4219cf, 0x4219e1]], result: [0x421a2c, 0x421a3f], title: [0x421a3a], first: ['ikp1', 'ikp5', 'ikp7', 'Plain Patty on Plate'], turns: [2] },
    { items: [[0x421aa5, 0x421ae7], [0x421abd, 0x421acf]], result: [0x421b1a, 0x421b2d], title: [0x421b28], first: ['iuc1', 'ict1', 'ict2', 'Urchin Chip Pie'], turns: [4] },
    { items: [[0x421b37, 0x421b7d], [0x421b4f, 0x421b61]], result: [0x421bb4, 0x421bc7], title: [0x421bc2], first: ['ifm1', 'ikc1', 'ikc2', 'Kelpsi Can Full of Diet Cola'], turns: [5] }
  ];
  const WRONG = { places: [0x420be9], first: 'H000F' }, START = { places: [0x40a1d8, 0x40bfd9], first: 'c1l2s6p1' };
  const UNKNOWN = 'This is not a version of sb2.exe that the editor knows.';
  let host = null, programs = [], open = null;

  const at = address => address - BASE;
  const pointer = (bytes, address) => new DataView(bytes.buffer, bytes.byteOffset).getUint32(at(address), true);

  function textAt(bytes, address) {
    const start = at(address), end = bytes.indexOf(0, start);
    return start <= 0 || start >= bytes.length || end < 0 || end - start > NAME ? null : String.fromCharCode(...bytes.subarray(start, end));
  }

  const groupsOf = recipe => [...recipe.items, recipe.result, recipe.title, ...recipe.other ?? []];
  const FIXED = [...RECIPES.flatMap(recipe => groupsOf(recipe).map((places, i) => [places, recipe.first[i]])), [WRONG.places, WRONG.first], [START.places, START.first]];

  function valueAt(bytes, places) {
    const texts = places.map(place => bytes[at(place)] === 0x68 ? textAt(bytes, pointer(bytes, place + 1)) : null);
    return texts.every(text => text !== null && text.toLowerCase() === texts[0].toLowerCase()) ? texts[0] : null;
  }

  const isKnown = bytes => bytes.length >= at(SPACE[1]) && bytes[0] === 0x4d && bytes[1] === 0x5a && FIXED.every(([places]) => valueAt(bytes, places) !== null);

  function valuesFrom(value) {
    const shown = (places, first) => {
      const text = value(places, first);
      return text === OFF ? '' : text;
    };
    return {
      recipes: RECIPES.map(({ items, other, result, title, first }) => ({
        items: items.map((places, i) => shown(places, first[i])), result: shown(result, first[2]), title: shown(title, first[3]), other: other?.map((places, i) => shown(places, first[i + 4])) ?? null
      })),
      wrong: value(WRONG.places, WRONG.first), start: value(START.places, START.first)
    };
  }

  const originals = () => valuesFrom((places, first) => first);

  function read(bytes) {
    if (!isKnown(bytes)) throw new Error(UNKNOWN);
    const values = valuesFrom(places => valueAt(bytes, places));
    values.recipes.push(...CombineProgram.read(bytes).map(({ items, result, text }) => ({ items, result, title: text, other: null, added: true })));
    return values;
  }

  const pairsOf = recipe => [recipe.items, ...recipe.other ? [recipe.other] : []];

  function problem(recipe) {
    const pairs = pairsOf(recipe), names = [...pairs.flat(), recipe.result];
    if (names.some(name => name.length > NAME)) return `Item names can have up to ${NAME} characters.`;
    if (names.some(name => /[^\w-]/.test(name))) return 'Item names can only have letters, numbers, "-" and "_".';
    if (recipe.title.length > NAME || /[^\x20-\x7e]/.test(recipe.title)) return `The name the player sees can have up to ${NAME} characters, without special letters.`;
    if (recipe.added && !recipe.items.every(Boolean)) return 'Fill in both items, or remove the combination.';
    if (pairs.some(([a, b]) => Boolean(a) !== Boolean(b))) return 'Fill in both items, or leave both empty to turn the combination off.';
    if (pairs.some(([a]) => a) && !recipe.result) return 'Fill in the new item.';
    return '';
  }

  function check(values) {
    const wrong = values.recipes.findIndex(problem);
    if (wrong >= 0) return `Combination ${wrong + 1}: ${problem(values.recipes[wrong])}`;
    if (!/^h\w{1,30}$/i.test(values.wrong)) return 'The comment must start with an h, such as H000F.';
    if (!/^c\dl\ds\d(p([1-9]|10))?$/i.test(values.start)) return 'The first scene must look like c1l2s6p1.';
    return '';
  }

  function clash(recipes, index) {
    const all = recipes.flatMap((recipe, i) => pairsOf(recipe).map((pair, n) => ({ i, turn: RECIPES[i]?.turns[n] ?? 100 + i, key: pair.map(name => name.toLowerCase()).sort().join(' '), used: Boolean(pair[0]) }))).filter(({ used }) => used);
    const lost = all.filter(({ i }) => i === index).map(pair => all.find(other => other.i !== index && other.key === pair.key && other.turn < pair.turn)).find(Boolean);
    return lost ? lost.i : -1;
  }

  function write(source, values) {
    if (!isKnown(source)) throw new Error(UNKNOWN);
    const wrong = check(values);
    if (wrong) throw new Error(wrong);
    const bytes = source.slice(), view = new DataView(bytes.buffer), [low, high] = SPACE, room = bytes.subarray(at(low), at(high));
    if (room.some(byte => byte) && String.fromCharCode(...room.subarray(0, MARK.length)) !== MARK) throw new Error('Another change to this EXE already uses the space the editor needs.');
    room.fill(0);
    const placed = new Map(), known = new Map(ORIGINALS.map(([text, address]) => [text, address]));
    let next = low + MARK.length;
    const put = (places, text) => {
      let target = known.get(text) ?? placed.get(text);
      if (!target) {
        if (next + text.length + 1 > high) throw new Error('The names are too long to fit in the EXE.');
        target = next;
        placed.set(text, target);
        [...text].forEach((letter, i) => { bytes[at(target) + i] = letter.charCodeAt(0); });
        next += text.length + 1;
      }
      places.forEach(place => view.setUint32(at(place + 1), target, true));
    };
    RECIPES.forEach(({ items, other, result, title }, i) => {
      const recipe = values.recipes[i];
      items.forEach((places, n) => put(places, recipe.items[n] || OFF));
      other?.forEach((places, n) => put(places, recipe.other[n] || OFF));
      put(result, recipe.result || OFF);
      put(title, recipe.title || recipe.result || OFF);
    });
    put(WRONG.places, values.wrong);
    put(START.places, values.start);
    if (placed.size) [...MARK].forEach((letter, i) => { room[i] = letter.charCodeAt(0); });
    return CombineProgram.write(bytes, 'scn', values.recipes.filter(({ added }) => added).map(({ items, result, title }) => ({ items, result, text: title || result })));
  }

  const ORIGINALS = [
    ['ikp1', 0x45557c], ['ikp2', 0x4553cc], ['ikp3', 0x455574], ['ikp5', 0x4553c4], ['ikp6', 0x455554], ['ikp7', 0x45555c], ['iuc1', 0x45551c], ['ict1', 0x455514], ['ict2', 0x45550c], ['ifm1', 0x4554f4], ['ikc1', 0x4554ec], ['ikc2', 0x4554e4],
    ['Krabby Patty', 0x455564], ['Krabby Patty on Plate', 0x45553c], ['Plain Patty on Plate', 0x455524], ['Urchin Chip Pie', 0x4554fc], ['Kelpsi Can Full of Diet Cola', 0x4554c4], ['H000F', 0x45515c], ['c1l2s6p1', 0x4544cc]
  ];

  function use(bytes, path, handle) {
    open = { values: read(bytes), bytes, path, handle };
    return open;
  }

  async function load(item) {
    open = null;
    return use(await host.read(item.handle), item.path, item.handle);
  }

  async function setFiles(found) {
    const wanted = open?.handle ? open.path : null;
    programs = [];
    open = null;
    for (const item of found) {
      if (await item.handle.getFile().then(async ({ size }) => size < LARGEST && isKnown(await host.read(item.handle))).catch(() => false)) programs.push(item);
    }
    const chosen = programs.find(({ path }) => path === wanted) ?? programs[0];
    if (chosen) await load(chosen).catch(() => null);
  }

  async function save(values) {
    const { path, handle, bytes } = open, next = write(bytes, values), backup = `${path}.bak`, fresh = await host.read(handle);
    if (fresh.length !== bytes.length || fresh.some((byte, i) => byte !== bytes[i])) throw new Error('The EXE was changed by something else. Click Refresh and try again.');
    const made = await host.keepCopy(backup, bytes);
    await host.writeBytes(handle, next);
    const done = await host.read(handle);
    if (done.length !== next.length || done.some((byte, i) => byte !== next[i])) throw new Error(`The EXE was not written correctly. Restore it from ${backup}.`);
    use(next, path, handle);
    return `Saved ${path}. ${made ? `The EXE from before the change is kept as ${backup}.` : `The first backup is still in ${backup}.`}`;
  }

  return {
    init: options => { host = options; }, setFiles, use, load, save, read, write, isKnown, problem, check, clash, originals, pairsOf, NAME,
    programs: () => programs, current: () => open, values: () => open?.values ?? originals()
  };
})();
