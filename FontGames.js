// Which fonts the games have, which picture belongs to which letter and how the games put the letters next to each other. Does not touch the DOM.
// A font is { key, name, game, kind, path, slots, rules }. "kind" is "omt" (pictures in Font.omt), "letters" (a file for every letter) or "outline" (TTF and PFB).
// A slot is { key, label, char } and the place of its picture: "id" in the OMT, or "path" and "handle". Slots without a "char" cannot be used in normal text.
const FontGames = (() => {
  const EACH = { digits: '0123456789', large: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', small: 'abcdefghijklmnopqrstuvwxyz' };
  const ELLIPSIS = '…';

  // The tables at 49AA5C in sb3.exe and 454D44 in sb2.exe. The games write "…" as { and the apostrophe ’ as '.
  const NUMBERS = { '!': 62, [ELLIPSIS]: 67, $: 66, '&': 68, "'": 63, '*': 73, '+': 71, ',': 64, '-': 65, '.': 70, ':': 74, '=': 72, '?': 69 };
  [...EACH.digits, ...EACH.large, ...EACH.small].forEach((char, i) => { NUMBERS[char] = i; });
  // Scooby-Doo 2 looks for names instead (419E30).
  const WORDS = { '!': 'ex', $: 'do', '&': 'am', "'": 'ap', '*': 'ti', '+': 'pl', ',': 'ma', '-': 'da', '.': 'pe', '/': 'fo', ':': 'on', '=': 'eq', '?': 'qu', [ELLIPSIS]: 'el' };
  const ORDER = [...EACH.large, ...EACH.small, ...EACH.digits, ...'.,!?\'":;…&-+*=/\\$%()<>|@^_×'];
  const place = ({ char }) => char && ORDER.includes(char) ? ORDER.indexOf(char) : 999;
  const inOrder = slots => slots.sort((a, b) => place(a) - place(b));

  const PICTURES = { space: 5, gap: 0, most: 630 };
  const SETS = {
    bfbb: { size: 75, names: ['Small', 'Large', 'Small, second colour', 'Large, second colour'], rules: [{ ...PICTURES, line: 22 }, { ...PICTURES, line: 28 }, { ...PICTURES, line: 22 }, { ...PICTURES, line: 28 }] },
    // Every letter starts one pixel earlier than the last one ends.
    sb2: { size: 71, names: ['Normal', 'Second colour'], rules: [{ ...PICTURES, gap: -1 }, { ...PICTURES, gap: -1 }], without: '*+:=' }
  };
  const LOOKS = [['4', 'Size 0'], ['2', 'Size 1'], ['sc', 'Size 2'], ['3', 'Size 3'], ['', 'Other sizes']];

  // The fonts in a Font.omt. "canvases" are its pictures as { id, name }.
  function inOMT(path, canvases) {
    const ids = new Map(canvases.map(item => [item.id, item])), names = new Map(canvases.map(item => [item.name.toLowerCase(), item]));
    const make = (key, name, game, slots, rules) => ({ key: `${path}|${key}`, name, game, kind: 'omt', path, slots: inOrder(slots), rules });
    if (names.has('cah') && names.has('4ca')) return LOOKS.flatMap(([start, label]) => ['', 'h'].map(end => {
      const nameOf = char => start + (EACH.digits.includes(char) ? char : EACH.large.includes(char) ? `c${char.toLowerCase()}` : EACH.small.includes(char) ? `s${char}` : WORDS[char]) + end;
      const slots = ORDER.flatMap(char => names.has(nameOf(char)) ? [{ key: char, char, label: char, id: names.get(nameOf(char)).id }] : []);
      return slots.length ? make(start + end, label + (end ? ', second colour' : ''), 'sd2', slots, PICTURES) : null;
    })).filter(Boolean);
    const game = ids.has(299) ? 'bfbb' : ids.has(141) ? 'sb2' : '';
    if (!game) return [];
    const { size, names: labels, rules, without = '' } = SETS[game];
    return labels.map((label, set) => make(set, label, game, Object.entries(NUMBERS).flatMap(([char, number]) => !without.includes(char) && ids.has(number + size * set) ? [{ key: char, char, label: char, id: number + size * set }] : []), rules[set]));
  }

  // Nighty Nightmare and Avatar (45F3E0 in AVATAR.exe). Every letter is 16 wide and high, and the next one starts 10 further, or 8 after a narrow one.
  const SIGNS = { excl: '!', at: '@', caret: '^', star: '*', open: '(', close: ')', minus: '-', plus: '+', under: '_', equal: '=', less: '<', greater: '>', quote: "'", colon: ':', or: '|', ques: '?', slash: '/', comma: ',', dot: '.', semi: ';' };
  const NARROW = "!^()-+<>':|,.;";

  function inNighty(folder, files, game) {
    const byName = new Map(files.map(item => [item.path.split('/').pop().toLowerCase(), item])), ending = files[0].path.split('.').pop(), start = files[0].path.split('/').slice(0, -1).join('/');
    const names = [...[...EACH.large].map(char => [char, char]), ...[...EACH.small].map(char => [char, `l${char}`]), ...[...EACH.digits].map(char => [char, char]), ...Object.entries(SIGNS).filter(([name]) => name !== 'semi' || game === 'av').map(([name, char]) => [char, name])];
    const slots = names.map(([char, name]) => ({ key: char, char, label: char, path: `${start}/mmm${name}.${ending}`, ...byName.get(`mmm${name}.${ending}`.toLowerCase()) }));
    return { key: start, name: start.split('/').pop(), game, kind: 'letters', path: start, slots: inOrder(slots), rules: { space: 10, advance: char => NARROW.includes(char) ? 8 : 10, line: 16, most: 800, fixed: true } };
  }

  // Operation Krabby Patty (41BAF5 and 41BD15). Number 22 is the sign for "times", and 23 and 24 are never loaded.
  const KRABBY = { '&': 10, '\\': 11, ':': 12, "'": 13, $: 14, '=': 15, '!': 16, '.': 17, '%': 18, '?': 19, '/': 20, '+': 21, '×': 22 };
  const UNTYPED = '\\+×';

  function inKrabby(files, isSmall) {
    const byName = new Map(files.map(item => [item.path.split('/').pop().toLowerCase(), item])), start = files[0].path.split('/').slice(0, -1).join('/'), names = [...[...EACH.large].map(char => [char, `l${char.toLowerCase()}`]), ...[...EACH.small].map(char => [char, `s${char}`]), ...[...EACH.digits].map(char => [char, char]), ...Object.entries(KRABBY).map(([char, number]) => [char, String(number)])];
    const slots = names.flatMap(([char, name]) => byName.has(`${name}.pcx`) ? [{ key: char, char: UNTYPED.includes(char) ? '' : char, label: char, ...byName.get(`${name}.pcx`) }] : []);
    inOrder(slots);
    [...'YesNo'].forEach((char, i) => {
      if (byName.has(`yn${i}.pcx`)) slots.push({ key: `yn${i}`, char: '', label: `${char} (${i < 3 ? 'Yes' : 'No'})`, ...byName.get(`yn${i}.pcx`) });
    });
    return { key: start, name: start.split('/').slice(-2).join(' '), game: 'opk', kind: 'letters', path: start, slots, rules: { space: isSmall ? 7 : 15, gap: isSmall ? 1 : 0, most: 640 } };
  }

  // The fonts that have a file for every letter, and those with outlines. Those in a Font.omt need the file itself, which "inOMT" is for.
  function inFolders(files) {
    const groups = new Map(), fonts = [];
    for (const item of files) {
      const [, folder] = /^(.*\/)[^/]+$/.exec(item.path) ?? [];
      if (!folder) continue;
      const kind = /(^|\/)tga\/font\/[^/]+\/$/i.test(folder) && /\/mmm[^/]+\.tga$/i.test(item.path) ? 'nighty' : /(^|\/)pics\/(zone[1-5]|command)\/(small)?font\/$/i.test(folder) && /\.pcx$/i.test(item.path) ? 'krabby' : '';
      if (!kind) continue;
      const key = `${kind}|${folder.toLowerCase()}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    }
    for (const [key, list] of groups) {
      const game = files.some(({ path }) => path.toLowerCase() === `${list[0].path.replace(/tga\/font\/[^/]+\/[^/]+$/i, '')}avatar.exe`.toLowerCase()) || /avatar|airbender/i.test(key) ? 'av' : 'nn';
      const font = key.startsWith('nighty') ? inNighty(key, list, game) : inKrabby(list, /smallfont\/$/.test(key));
      if (font.slots.filter(({ handle }) => handle).length > 9) fonts.push(font);
    }
    // Java brings its own fonts, which the game does not use.
    for (const item of files) if (!/(^|\/)jre\//i.test(item.path) && /\.(ttf|pfb)$/i.test(item.path)) fonts.push({ key: item.path, name: item.path.split('/').pop(), game: '', kind: 'outline', path: item.path, handle: item.handle, slots: [], rules: {} });
    return fonts;
  }

  // The sizes that the games make of these fonts. "main" is for most of the text, and is set in interface.sbt.
  const SIZES = { bikinibottom: [14], tikiisland: [24, 48], tikihut: [14, 24], snyderspeed: [12, 16], magneto: [20, 22], 'franklin gothic medium': [14, 22] };
  const sizesOf = name => SIZES[Object.keys(SIZES).find(key => name.toLowerCase().startsWith(key))] ?? [];
  // How many pixels one em of a size is (407700 in sb4.exe), with the usual 96 dots per inch of Windows.
  const pixelsOf = size => size * 96 / 72;

  // Puts a text into lines as the games do. "advance" gives the width of a character, or null when the font does not have it. Gives { letters: [{ char, x, y }], width, height, missing }.
  function layout(text, { advance, space, line, most = Infinity }) {
    const letters = [], missing = new Set();
    let x = 0, y = 0, widest = 0;
    const widthOf = word => [...word].reduce((sum, char) => sum + (advance(char) ?? 0), 0);
    for (const [i, row] of text.replaceAll('’', "'").split('\n').entries()) {
      if (i) {
        x = 0;
        y += line;
      }
      for (const part of row.split(/( +)/)) {
        if (!part) continue;
        if (part[0] === ' ') {
          x += space * part.length;
          continue;
        }
        if (x && x + widthOf(part) > most) {
          x = 0;
          y += line;
        }
        for (const char of part) {
          const width = advance(char);
          if (width === null || width === undefined) {
            missing.add(char);
            continue;
          }
          letters.push({ char, x, y });
          x += width;
        }
        widest = Math.max(widest, x);
      }
    }
    return { letters, width: widest, height: y + line, missing: [...missing] };
  }

  return { ORDER, inOMT, inFolders, sizesOf, pixelsOf, layout };
})();
