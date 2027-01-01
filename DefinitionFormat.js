// Reads and changes the DEF files of SpongeBob SquarePants: Nighty Nightmare and Avatar: The Last Airbender. They are text files with a "name=value" on each line.
// The game reads them at 428180 in SB6.exe and 42AD40 in AVATAR.exe: it skips lines that start with * or /, and makes the names and values upper case.
const DefinitionFormat = (() => {
  const NAME = 31, VALUE = 95, LINE = 255;
  const chars = new TextDecoder('windows-1252').decode(Uint8Array.from({ length: 256 }, (_, i) => i)), codes = new Map(Array.from(chars, (letter, i) => [letter, i]));

  // The types the program can make: 42E960 for placed objects and 4287B0 for simple ones.
  const KINDS = {
    '2SPR': 'Picture', '2SPO': 'Animated picture', '2PIC': 'Item to pick up', '2POW': 'Powerup', '2EFF': 'Effect', '2PRO': 'Bullet', '2EXP': 'Explosion', '2GLO': 'Glow', '2INT': 'Button', '2MEN': 'Menu', '2MET': 'Meter', '2HEA': 'Health bar', '2IIT': 'Item on the screen', '2ITM': 'Trigger', '2TRI': 'Area trigger', '2CHK': 'Checkpoint', '2PAT': 'Patrol point', '2SPW': 'Spawn point', '2IMG': 'Simple picture',
    '3DAI': 'Character or model', '3DSC': 'Flying character', '3EFF': '3D effect', '3PRO': '3D bullet', '3SBU': 'Flat bullet', '3ITM': '3D item', '3CRA': 'Crate', '3VEH': 'Vehicle', '3PLY': 'Player', '3PIE': 'Player in pieces', '3SPR': 'Flat picture in 3D', '3MES': 'Simple model', '3ANI': 'Simple animated model', '3BOX': 'Box', '3PLA': 'Plane', PARE: 'Particles'
  };
  const isDefinition = path => /(^|\/)def\/[^/]+\/[^/]+\.def$/i.test(path);

  const decode = bytes => Array.from(bytes, byte => chars[byte]).join('');

  function encode(text) {
    return Uint8Array.from(text, letter => {
      if (!codes.has(letter)) throw new Error(`The letter ${letter} cannot be used in this game.`);
      return codes.get(letter);
    });
  }

  // Gives { name, value, line, start } for each property. "start" is where the value begins in its line.
  function entries(text) {
    return text.split('\n').flatMap((whole, line) => {
      const row = whole.replace(/\r$/, ''), at = row.indexOf('=');
      return at < 1 || /^[*/]/.test(row) || !row.slice(0, at).trim() ? [] : [{ name: row.slice(0, at).trim().toUpperCase(), value: row.slice(at + 1).trim(), line, start: at + 1 }];
    });
  }

  // The definition as an object like those of a level, so the property panel can show it. When a name is there twice, the game uses the last value.
  function view(text) {
    const props = [], values = new Map();
    for (const { name, value } of entries(text)) {
      values.set(name, value);
    }
    props.push(...values);
    const type = (values.get('BASEID') ?? '').toUpperCase();
    return { key: 'definition', props, type, name: values.get('TAG') ?? '', solid: /^(3|PARE)/.test(type), flat: type.startsWith('2'), has: name => values.has(name), get: name => values.get(name) };
  }

  // Changes the text. null removes a property. Everything else, such as notes and the order, stays as it was.
  function change(text, changes) {
    const lines = text.split('\n'), end = lines.some(line => line.endsWith('\r')) || lines.length < 2 ? '\r' : '', gone = new Set(), added = [];
    const known = entries(text);
    for (const [key, given] of Object.entries(changes)) {
      const name = key.toUpperCase(), found = known.filter(entry => entry.name === name), value = given === null ? null : String(given).replace(/[\r\n]/g, ' ').trim();
      if (value === null) found.forEach(({ line }) => gone.add(line));
      else if (found.length) found.slice(-1).forEach(({ line, start }) => { lines[line] = lines[line].slice(0, start) + value + (lines[line].endsWith('\r') ? '\r' : ''); });
      else added.push(`${name.toLowerCase()}=${value}`);
    }
    let result = lines.filter((_, i) => !gone.has(i)).join('\n');
    if (gone.size && !text.endsWith('\n')) result = result.replace(/\r?\n$/, '');
    if (!added.length) return result;
    const closed = !result || result.endsWith('\n');
    return `${result}${closed ? '' : `${end}\n`}${added.join(`${end}\n`)}${closed && result ? `${end}\n` : ''}`;
  }

  // Finds mistakes that keep the game from reading a line.
  function mistakes(text) {
    const found = [], seen = new Map();
    text.split('\n').forEach((whole, line) => {
      const row = whole.replace(/\r$/, ''), at = row.indexOf('='), say = words => found.push({ line, text: words });
      if (!row.trim() || /^[*/]/.test(row)) return;
      if (at < 1) return say('This line has no name and value, so the game skips it. Notes start with a *.');
      const name = row.slice(0, at), value = row.slice(at + 1);
      if (name !== name.trim()) say(`There is a space next to the name ${name.trim()}, so the game does not know it.`);
      if (!value.trim()) say(`${name.trim()} has no value.`);
      if (name.length > NAME) say(`The name ${name} is too long. The game has room for ${NAME} letters.`);
      if (value.length > VALUE) say(`The value of ${name} is too long. The game has room for ${VALUE} letters.`);
      if (row.length > LINE) say('This line is too long for the game.');
      const key = name.trim().toUpperCase();
      if (seen.has(key)) say(`${key} is already on line ${seen.get(key) + 1}. The game uses the last one.`);
      seen.set(key, line);
    });
    if (!seen.has('BASEID')) found.unshift({ line: 0, text: 'There is no "baseid", so the game cannot make this object.' });
    return found;
  }

  return { NAME, VALUE, KINDS, isDefinition, decode, encode, entries, view, change, mistakes };
})();
