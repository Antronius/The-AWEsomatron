// The levels (.sav) of SpongeBob SquarePants: Operation Krabby Patty. A level is a list of objects without a header:
// 32 bytes with the class of the object, and then the values its class loads (428D28, 40207D, 42240A, 40B83C and 43C416 in SpongeBob.exe).
const OPKFormat = (() => {
  const CLASS = 32, TEXT = 64;
  // Name and kind of each value, in the order of the file: v is three floats, f a float, i a whole number, s a text of 64 bytes.
  const BASE = [
    ['turn', 'v'], ['unknown1', 'v'], ['unknown2', 'v'], ['position', 'v'], ['before', 'v'], ['unknown3', 'i'], ['radius', 'f'], ['mass', 'f'], ['touched', 'i'], ['collision', 'i'], ['vision', 'i'], ['pushable', 'i'],
    ['active', 'i'], ['visible', 'i'], ['solid', 'i'], ['event', 's'], ['firstEvent', 's'], ['tag', 's'], ['triggeredBy', 's'], ['instigator', 's'], ['endEvent', 's'], ['keepInWorld', 'i'], ['start', 'v'], ['log', 'i'], ['base', 'f']
  ];
  const SIZE = [['scale', 'v']];
  const ANIM = [['drawn', 'v'], ['animation', 's'], ['centerX', 'f'], ['centerY', 'f']];
  const LAYOUTS = {
    zone: BASE,
    sprite: [...BASE, ...SIZE, ...ANIM],
    person: [...BASE, ...SIZE, ...ANIM, ['ignoreMachines', 'i'], ['ignoreArea', 'i'], ['dontRunOver', 'i']],
    player: [...BASE, ...SIZE, ['playerX', 'f'], ['playerZ', 'f'], ['screenX', 'f'], ['screenY', 'f'], ['unknown4', 'i'], ['unknown5', 'i']],
    trigger: [...BASE, ...SIZE, ...ANIM, ['when', 'i'], ['firstWhen', 'i'], ['action', 'i'], ['firstAction', 'i'], ['delay', 'f'], ['firstDelay', 'f'], ['reach', 'f'], ['firstReach', 'f'], ['unknown6', 'i']]
  };
  const LENGTH = { v: 12, f: 4, i: 4, s: TEXT };
  const PLACES = Object.fromEntries(Object.entries(LAYOUTS).map(([kind, fields]) => {
    let at = CLASS;
    const places = new Map(fields.map(([name, type]) => {
      const place = { at, type };
      at += LENGTH[type];
      return [name, place];
    }));
    return [kind, { places, size: at }];
  }));
  const PEOPLE = /^CZ(1(BUN|LETTUCE|PATTY|TOMATO|ONION|PICKLE|ANT|SHOCKER2?)|2(FISH[A-D]|PUFF)|3(FISH[A-D]|SLUG|HERMIT)|4LENNY|5DUTCH)$/;
  const PLAYERS = /^C(SPONGEBOB[2-4]?|ROBOKRAB|PATRICK2?|SANDY|SQUIDWARD|SPEEDBOAT|SCHOOLBOAT|BONUSBOAT)$/;
  const WHEN = ['Never', 'Every time it is touched', 'The first time it is touched', 'Again and again while touched', 'After the delay, again and again', 'After the delay, once'];
  const ACTIONS = ['Nothing', 'Start another trigger', 'Go to', 'Send away from', 'Come here', 'Play an animation', 'Play a sound', 'Turn on', 'Turn off', 'Play a movie', 'Make invisible'];
  const GOTO = 2;
  let lastKey = 0;

  // Types that were added to the EXE are copies of others and have the same values: name => the type it is a copy of. For types that
  // nobody told about, the kind is what fits in the file.
  let bases = new Map();
  const guessed = new Map();
  const learn = known => { bases = new Map(known); };
  const kindOf = type => bases.has(type) ? originalKind(bases.get(type)) : guessed.get(type) ?? originalKind(type);
  const originalKind = type => /^CZONE[1-5]$/.test(type) ? 'zone' : type === 'CTRIGGER' ? 'trigger' : PEOPLE.test(type) ? 'person' : PLAYERS.test(type) ? 'player' : 'sprite';
  const isClass = type => /^C[A-Z][A-Z0-9]*$/.test(type);

  function textAt(bytes, at, length) {
    const end = bytes.subarray(at, at + length).indexOf(0);
    return new TextDecoder('windows-1252').decode(bytes.subarray(at, end < 0 ? at + length : at + end));
  }

  // An object keeps its kind, whatever happens to the types in the EXE.
  function wrap(bytes, kind, key = ++lastKey) {
    const type = textAt(bytes, 0, CLASS).toUpperCase();
    return { key, type, kind: kind ?? kindOf(type), bytes };
  }

  function get({ kind, bytes }, name) {
    const place = PLACES[kind].places.get(name);
    if (!place) return undefined;
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    if (place.type === 's') return textAt(bytes, place.at, TEXT);
    if (place.type === 'v') return [0, 4, 8].map(by => view.getFloat32(place.at + by, true));
    return place.type === 'f' ? view.getFloat32(place.at, true) : view.getInt32(place.at, true);
  }

  const has = ({ kind }, name) => PLACES[kind].places.has(name);

  function putText(bytes, at, length, text) {
    if (/[^\x20-\x7e]/.test(text)) throw new Error('Names can only have plain letters, numbers and signs.');
    if (text.length >= length) throw new Error(`"${text}" is too long. There is room for ${length - 1} letters.`);
    bytes.fill(0, at, at + length);
    [...text].forEach((letter, i) => { bytes[at + i] = letter.charCodeAt(0); });
  }

  // Gives the object with other values, or the same object when nothing is different. Values it does not have are left out.
  function change(object, values) {
    const bytes = object.bytes.slice(), view = new DataView(bytes.buffer);
    for (const [name, value] of Object.entries(values)) {
      const place = PLACES[object.kind].places.get(name);
      if (!place) continue;
      const numbers = [value].flat();
      if (place.type !== 's' && !numbers.every(Number.isFinite)) throw new Error('That is not a number.');
      if (place.type === 's') {
        if (value !== get(object, name)) putText(bytes, place.at, TEXT, value);
      } else if (place.type === 'i') view.setInt32(place.at, value, true);
      else numbers.forEach((number, i) => view.setFloat32(place.at + i * 4, number, true));
    }
    return bytes.every((byte, i) => byte === object.bytes[i]) ? object : wrap(bytes, object.kind, object.key);
  }

  // A trigger and an event keep a second copy of their first values, which the editor in the game sets too.
  const FIRST = { event: 'firstEvent', when: 'firstWhen', action: 'firstAction', delay: 'firstDelay', reach: 'firstReach' };
  const set = (object, name, value) => change(object, { [name]: value, ...FIRST[name] ? { [FIRST[name]]: value } : {} });

  // The place in the big picture of the level: right is z, and down is x times 1.2 (42B38D).
  const DEEP = 1.2;
  const placeOf = object => {
    const [x, , z] = get(object, 'position');
    return [z, x * DEEP];
  };

  function moveTo(object, x, z) {
    const [, y] = get(object, 'position'), place = [x, y, z], player = object.kind === 'player' && (get(object, 'playerX') || get(object, 'playerZ'));
    return change(object, { position: place, before: place, start: place, drawn: [Math.trunc(z), 0, Math.trunc(x * DEEP)], ...player ? { playerX: x, playerZ: z } : {} });
  }

  const moveBy = (object, right, down) => {
    const [x, , z] = get(object, 'position');
    return moveTo(object, x + down / DEEP, z + right);
  };

  // The kind of the object at this place: the usual one of its type, or else one after which another object starts or the file ends.
  function kindAt(bytes, at, type) {
    const usual = kindOf(type), fits = kind => {
      const end = at + PLACES[kind].size;
      return end === bytes.length || end + CLASS <= bytes.length && isClass(textAt(bytes, end, CLASS).toUpperCase());
    };
    return fits(usual) ? usual : Object.keys(PLACES).find(fits) ?? usual;
  }

  function parse(bytes) {
    const objects = [];
    for (let at = 0; at < bytes.length;) {
      const type = textAt(bytes, at, CLASS).toUpperCase();
      if (!isClass(type)) throw new Error(objects.length ? `The object after ${objects.at(-1).type} is damaged or of an unknown kind.` : 'It is not a level of Operation Krabby Patty.');
      const kind = kindAt(bytes, at, type), { size } = PLACES[kind];
      if (kind !== kindOf(type) && !bases.has(type)) guessed.set(type, kind);
      if (at + size > bytes.length) throw new Error(`The file ends in the middle of ${type}.`);
      objects.push(wrap(bytes.slice(at, at + size), kind));
      at += size;
    }
    if (!objects.length) throw new Error('The file is empty.');
    return { objects };
  }

  function build({ objects }) {
    const bytes = new Uint8Array(objects.reduce((sum, object) => sum + object.bytes.length, 0));
    let at = 0;
    for (const object of objects) {
      bytes.set(object.bytes, at);
      at += object.bytes.length;
    }
    return bytes;
  }

  const copy = object => wrap(object.bytes.slice(), object.kind);

  // A new object from another one of the same kind. Names and events are only kept when it is of the same class.
  function create(type, example) {
    if (example.type === type) return copy(example);
    const bytes = example.bytes.slice();
    putText(bytes, 0, CLASS, type);
    const object = wrap(bytes);
    if (object.kind !== example.kind) throw new Error(`${type} cannot be made from ${example.type}.`);
    return change(object, { tag: type, event: '', firstEvent: '', triggeredBy: '', instigator: '', endEvent: '', ...object.kind === 'sprite' && bases.get(type) !== example.type ? { animation: 'DEFAULT' } : {} });
  }

  // The names a "go to" event can lead to. "P28?" is one of P0 to P27, and "P4?28" one of the 4 names from P28 on (43B24D).
  function targets(event) {
    const [, letter, count, from] = /^(.)([^?]*)\?(.*)$/.exec(event) ?? [];
    if (letter === undefined) return event ? [event] : [];
    const amount = parseInt(count, 10) || 0, first = parseInt(from, 10) || 0;
    return Array.from({ length: Math.max(0, Math.min(amount, 1000)) }, (_, i) => `${letter}${first + i}`);
  }

  const zoneOf = ({ objects }) => Number(/^CZONE(\d)$/.exec(objects.find(({ kind }) => kind === 'zone')?.type)?.[1]) || 0;
  const isLevel = path => /\.sav$/i.test(path);

  return { LAYOUTS, WHEN, ACTIONS, GOTO, DEEP, learn, kindOf, get, has, change, set, placeOf, moveTo, moveBy, parse, build, copy, create, targets, zoneOf, isLevel };
})();
