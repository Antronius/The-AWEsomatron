// Finds things in a level of Operation Krabby Patty that go wrong in the game. Gives a list of { object, text }.
const OPKCheck = (() => {
  // Every level of the game has these.
  const NEEDED = ['CEDITOR', 'CPAUSE', 'CBONUS', 'CENABLEMAP', 'CKELPBAR', 'CBUBBLES'];
  // Names of the objects that a zone makes while it is played (459672 and 461BE6 in the EXE).
  const MADE = { 4: 'J', 5: 'P' };
  const { get, has } = OPKFormat;

  function eventProblems(object, tags) {
    const event = get(object, 'event'), isGoTo = object.kind !== 'trigger' || get(object, 'action') === OPKFormat.GOTO;
    if (!event || !isGoTo) return [];
    const [, letter, count, from] = /^(.)([^?]*)\?(.*)$/.exec(event) ?? [], own = get(object, 'tag').toUpperCase();
    if (letter !== undefined) {
      if (!/^\d+$/.test(count) || Number(count) < 1) return [`"${event}" makes the game crash. A random goal needs one letter, how many there are, and a question mark, such as P4?`];
      if (from && !/^\d+$/.test(from)) return [`"${event}" can only have a number after the question mark.`];
      if (Number(count) === 1 && object.kind === 'trigger' && OPKFormat.targets(event)[0].toUpperCase() === own) return [`"${event}" can only lead to this point itself, and the game keeps looking for another one forever.`];
    }
    const missing = OPKFormat.targets(event).filter(name => !tags.has(name.toUpperCase()));
    return missing.length ? [`"${event}" leads to ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? ` and ${missing.length - 5} more` : ''}, which ${missing.length === 1 ? 'is' : 'are'} not in this level.`] : [];
  }

  function run({ objects }, path = '', files = false) {
    const found = [], add = (object, text) => found.push({ object, text }), zones = objects.filter(({ kind }) => kind === 'zone'), zone = OPKFormat.zoneOf({ objects }), tags = new Map();
    for (const object of objects) tags.set(get(object, 'tag').toUpperCase(), (tags.get(get(object, 'tag').toUpperCase()) ?? 0) + 1);
    if (!zones.length) add(objects[0], 'The level has no zone, so the game has nothing to run.');
    else if (objects[0].kind !== 'zone') add(zones[0], 'The zone must be the first object. The others look for their pictures in the folder of the zone.');
    if (zones.length > 1) add(zones[1], 'A level can only have one zone.');
    const named = /zone(\d)[rw]\.sav$/i.exec(path)?.[1];
    if (zone && named && Number(named) !== zone) add(zones[0], `The file is for zone ${named}, but the zone in it is ${zone}.`);
    for (const type of NEEDED) if (!objects.some(object => OPKTypes.baseOf(object.type).replace(/^(CBUBBLES)\d$/, '$1') === type)) add(objects[0], `There is no ${OPKTypes.title(type)} (${type}). Every level of the game has one.`);
    if (!objects.some(({ kind }) => kind === 'player')) add(objects[0], 'There is no player.');
    const goals = new Set(objects.filter(({ kind }) => kind === 'trigger').flatMap(object => OPKFormat.targets(get(object, 'event'))).map(name => name.toUpperCase())), told = new Set();
    for (const object of objects) {
      const own = OPKTypes.zone(object.type), tag = get(object, 'tag').toUpperCase(), by = get(object, 'triggeredBy').toUpperCase(), program = OPKProgram.type(object.type);
      if (own && zone && own !== zone) add(object, `This belongs to zone ${own}. Its pictures are not in the folder of zone ${zone}.`);
      if (OPKProgram.current() && !program) add(object, `The EXE does not know ${object.type}. Add this type in "Object types", or remove the object.`);
      else if (program && object.kind !== OPKFormat.kindOf(object.type)) add(object, `${object.type} is a copy of another kind of object in this EXE than when it was put in the level, so the game cannot read the level.`);
      eventProblems(object, tags).forEach(text => add(object, text));
      if (object.kind === 'trigger') {
        if (by && !tags.has(by) && by !== MADE[zone]) add(object, `It waits for "${get(object, 'triggeredBy')}", but no object has that name.`);
        if (goals.has(tag) && tags.get(tag) > 1 && !told.has(tag)) {
          told.add(tag);
          add(object, `${tags.get(tag)} objects are called "${get(object, 'tag')}". The game always goes to the first one.`);
        }
      }
      if (has(object, 'animation') && program?.animations.length && !program.animations.some(({ name }) => name === get(object, 'animation').toUpperCase())) add(object, `It has no animation called "${get(object, 'animation')}".`);
      if (files && program && zone && (!own || own === zone)) {
        const missing = [...new Set(program.animations.flatMap(({ frames }) => frames.map(OPKProgram.pictureOf)).filter(name => name && !OPKPictures.find(`zone${zone}/${name}`)))];
        if (missing.length && !told.has(object.type)) {
          told.add(object.type);
          add(object, `${missing.length} of its pictures ${missing.length === 1 ? 'is' : 'are'} not found: ${missing.slice(0, 4).join(', ')}${missing.length > 4 ? '...' : ''}`);
        }
      }
    }
    return found;
  }

  return { run, eventProblems };
})();
