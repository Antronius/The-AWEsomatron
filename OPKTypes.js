// Names and groups for the classes of Operation Krabby Patty, and the picture that each one is drawn with.
const OPKTypes = (() => {
  const GROUPS = { zone: 'System', player: 'Players', person: 'Townspeople', trigger: 'Path points and triggers' };
  const TITLES = {
    CTRIGGER: 'Path point or trigger', CLOCATION: 'Place', CEDITOR: 'Editor of the game', CEXIT: 'Exit', CPAUSE: 'Pause menu', CFREEZE: 'Freeze', CBONUS: 'Bonus', CENABLEMAP: 'Map pickup', CKELPBAR: 'Kelp bar', CSWITCHER: 'Switcher', CANIM2D: 'Plain sprite',
    CBUBBLES: 'Bubbles 1', CBUBBLES2: 'Bubbles 2', CBUBBLES3: 'Bubbles 3', CSPONGEBOB: 'SpongeBob', CSPONGEBOB2: 'SpongeBob on the hook', CSPONGEBOB3: 'SpongeBob with a net', CSPONGEBOB4: 'SpongeBob on the ship', CROBOKRAB: 'Robotic Mr. Krabs', CPATRICK: 'Patrick with a rod', CPATRICK2: 'Patrick with a net',
    CSANDY: 'Sandy', CSQUIDWARD: 'Squidward', CSPEEDBOAT: 'Speed boat', CSCHOOLBOAT: 'Boating school boat', CBONUSBOAT: 'Bonus boat', CZ2PUFF: 'Mrs. Puff', CZ2MM: 'Mermaid Man', CZ2BB: 'Barnacle Boy', CZ4LENNY: 'Lenny', CZ5DUTCH: 'Flying Dutchman', CZ5KRABS: 'Mr. Krabs', CZ1KRUST: 'Krusty Krab 1', CZ1KRUST2: 'Krusty Krab 2',
    CZ1KSIGN: 'Krusty Krab sign', CZ1CHUMT: 'Chum Bucket', CZ1BIKINI: 'Bikini Bottom', CZ1SHOCKER: 'Shocker 1', CZ1SHOCKER2: 'Shocker 2', CZ1HOUST1: 'House top 1', CZ1HOUST2: 'House top 2', CZ4BOTRIDGE1: 'Ridge at the bottom 1', CZ4BOTRIDGE2: 'Ridge at the bottom 2', CZ3TIREROCK: 'Tire rock', CZ4ARCHROCK: 'Arch rock'
  };
  const SYSTEM = ['CEDITOR', 'CPAUSE', 'CFREEZE', 'CENABLEMAP', 'CKELPBAR', 'CSWITCHER', 'CEXIT', 'CBONUS', 'CLOCATION'];
  const ICONS = [[/^CSPONGEBOB/, 'sponge'], [/^CROBO/, 'robo'], [/^CPATRICK/, 'pat'], [/^CSANDY/, 'sandy'], [/^CSQUID/, 'squid'], [/^CSPEED/, 'speed'], [/^CSCHOOL|^CBONUSBOAT/, 'school']];

  function title(type) {
    if (TITLES[type]) return TITLES[type];
    const zone = /^CZONE(\d)$/.exec(type);
    if (zone) return `Zone ${zone[1]}`;
    const [, name, end] = /^C(?:Z\d)?(ARCH|CANNON)([A-Z]\d)$/.exec(type) ?? /^C(?:Z\d)?([A-Z]+?)(\d*[A-D]?)$/.exec(type) ?? [null, type, ''];
    return `${name[0]}${name.slice(1).toLowerCase()} ${end}`.trim();
  }

  // The type of the game that an added type is a copy of, or else the type itself.
  const baseOf = type => OPKProgram.type(type)?.base ?? type;
  const group = (type, kind = OPKFormat.kindOf(type)) => GROUPS[kind] ?? (SYSTEM.includes(baseOf(type)) ? 'System' : 'Scenery and animals');
  // The zone that has the pictures of this class, or 0 when every zone has them.
  const zoneIn = type => Number(/^CZ(?:ONE)?([1-5])/.exec(type)?.[1]) || 0, zone = type => zoneIn(type) || zoneIn(baseOf(type));
  const label = object => {
    const tag = OPKFormat.get(object, 'tag');
    return tag && tag.toUpperCase() !== object.type ? `${tag} - ${title(object.type)}` : title(object.type);
  };

  function animation(type, name) {
    const about = OPKProgram.type(type), wanted = (name || about?.first || '').toUpperCase();
    return about?.animations.find(item => item.name === wanted) ?? about?.animations.find(item => item.name === about.first) ?? about?.animations[0] ?? null;
  }

  const seen = new Map();
  // What to draw for a class: { image, width, height }, where the size is what the game centres it by.
  function sprite(type, zoneNumber, name = '', time = 0) {
    const icon = ICONS.find(([test]) => test.test(baseOf(type)))?.[1];
    if (icon) {
      const { image } = OPKPictures.get(`zone${zoneNumber}/map/${icon}.pcx`);
      return image ? { image, width: image.width, height: image.height } : null;
    }
    const moves = animation(type, name), frames = moves?.frames ?? [], frame = frames[Math.floor(time * (moves?.speed.value ?? 0)) % frames.length], path = OPKProgram.pictureOf(frame);
    if (!path) return null;
    const { image } = OPKPictures.get(`zone${zoneNumber}/${path}`, frame.mirror), size = OPKPictures.get(`zone${zoneNumber}/${OPKProgram.pictureOf(OPKProgram.type(type).sizeFrame)}`).image ?? image;
    if (image) seen.set(`${type} ${zoneNumber} ${moves.name}`, image);
    // While the next picture loads, the one before it stays.
    const shown = image ?? seen.get(`${type} ${zoneNumber} ${moves.name}`);
    return shown ? { image: shown, width: (size ?? shown).width, height: (size ?? shown).height } : null;
  }

  return { title, group, zone, label, baseOf, animation, sprite, forget: () => seen.clear() };
})();
