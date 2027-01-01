const SceneCheck = (() => {
  const COLOURS = ['blue', 'red', 'yellow', 'teal', 'green', 'purple'];
  const { contains } = SceneWorld;

  function texts(scene) {
    const found = [];
    const add = (element, mode, text) => { if (text) found.push({ element, mode, text }); };
    for (const element of scene.elements) {
      if (element.tag === 'MUSC') { element.entries.forEach(({ when }) => add(element, 'condition', when)); continue; }
      if (element.tag === 'EVNT') { element.entries.forEach(({ when, then }) => { add(element, 'condition', when); add(element, 'script', then); }); continue; }
      add(element, 'condition', element.condition);
      add(element, 'script', element.script);
      add(element, 'script', element.sub?.BINK?.endScript);
      [element.scripts, element.sub?.IDLE?.routines, element.sub?.MODL?.outfits].forEach((list, i) => list?.forEach(({ when, then }) => { add(element, 'condition', when); if (i < 2 || scene.game !== 'brt') add(element, 'script', then); }));
      element.labels?.forEach(({ when }) => add(element, 'condition', when));
      element.sub?.ANIM?.swaps?.forEach(({ when }) => add(element, 'condition', when));
    }
    return found;
  }

  function minigames(scene, all) {
    const uses = name => all.find(({ mode, text }) => mode === 'script' && SceneScript.follow(text, scene).some(({ part, here }) => here === scene && new RegExp(`^${name}\\s+(start|load)\\b`, 'i').test(part)));
    const count = (name, tag) => scene.elements.filter(element => element.file && contains(element.file, name) && (!tag || element.tag === tag)).length;
    const problems = [];
    const need = (element, name, amount, result, tag) => {
      const has = count(name, tag);
      if (has < amount) problems.push({ element, text: `${result} The scene needs ${amount} ${tag === 'DOOR' ? 'doors' : `with "${name}" in the file name`} and has ${has}.` });
    };
    const guitar = uses('guitar'), chaser = uses('chaser'), chopper = uses('chopper'), cave = uses('cave');
    if (guitar) {
      COLOURS.forEach(colour => {
        need(guitar.element, `string${colour}_model`, 1, 'Guitar game: these notes can never be hit.');
        need(guitar.element, `note${colour}`, 3, 'Guitar game: this can crash the game.');
      });
      need(guitar.element, 'noteglow', 6, 'Guitar game: this can crash the game.');
    }
    if (chaser) {
      need(chaser.element, 'robotsb_model', 1, 'Chase game: it will not start.');
      need(chaser.element, '', 2, 'Chase game: this crashes the game after the last patty.', 'DOOR');
      need(chaser.element, 'patty', 10, 'Chase game: it can never be won.');
    }
    if (chopper) {
      need(chopper.element, 'plankton_model', 1, 'Chopper game: it will not start.');
      need(chopper.element, 'smoke', 1, 'Chopper game: this crashes the game.');
      need(chopper.element, 'bar', 1, 'Chopper game: this crashes the game.');
      need(chopper.element, 'jellyfish_model', 5, 'Chopper game: this crashes the game.');
    }
    if (cave) [1, 2, 3, 4, 5].forEach(number => {
      if (!count(`glow${number}`) && !count(`glow0${number}`)) problems.push({ element: cave.element, text: `Cave game: door ${number} has no glow. Add a 2D animation with "glow${number}" in the file name.` });
    });
    return problems;
  }

  // The game shows the first text that fits, so a word alone hides the ones for a certain thing below it.
  function hiddenLabels(scene) {
    return scene.elements.filter(({ tag, labels }) => tag === 'INVI' && labels).flatMap(element => element.labels.flatMap(({ when }, i) => {
      const [word, target] = when.trim().toLowerCase().split(/\s+/);
      return target && element.labels.slice(0, i).some(other => other.when.trim().toLowerCase() === word) ? [{ element, text: `The text for "${when.trim()}" never shows, because "${word}" is above it. Put "${word}" last.` }] : [];
    }));
  }

  const LOOKUPS = {
    bailar: 'mcqueen_model, ramone_model', bodyshopgame: 'background, muffler, object, bolt, oil', bonusgame: 'wall, washo, brusho, soapo, rinseo, waxo, dryo, and the videos wash, brush, soap, rinse, wax and dry',
    carwashgame: 'sheriff, overlay, oil, gas, boost, antifreeze, brakefluid, washerfluid, and the same six with an o at the end', chopper: 'dinacomater_model, dinacoblades_model, chopper, backdrop, flag, gas, wrench',
    drag: 'mcqueen, snotrod, tacometer, needle, shiftcircleback, shiftcirclebar, shiftcirclelock, dot, lineback, lineover, shift, winner, off, red, yellow, green', entired: 'guido, luigi, tire, tirefall, tireflip, anvil, toolbox, wrenchfall, gas, wrench3',
    memory: 'inventory, leftarrow, rightarrow, start, starto, shape, circle, plate, postcard, square, sticker, background', race: 'mater_model, sheriff_model, snotrod_model, dj_model, boost_model, wingo_model, chick_model, usercar, backfire, track, arch, line, roadblock01, roadblock02, roadblock04, roadblock05, oil, gas, stopwatch',
    stranded: 'mcqueen_model, sheriff_model, highlight, usercar, smallcar, bigcar, horz', towtheline: 'background, towhook, block01 and up, usercar, mater_model, border_left, border_top, border_right, border_bottom, border_shack, targetred, targetgreen, gas, wrench',
    tractor: 'franksfield, mcqueen_sprite, mater_sprite, tractor_sprite, mcqueen_model, mater_model, tractor_model, smoke, loop, border_left, border_top, border_right, border_bottom, gas, stopwatch, horn',
    training: 'mcqueen_model, cliff, behindtrack, track, foreground, startline, finishline, rocks, tires01, tires02, hole, oil, trench, barrels01, barrels02, woodwall, gas, wrench, pillar, tree, flag'
  };

  function room(scene) {
    const path = scene.elements.find(({ tag }) => tag === 'SCEN')?.path ?? '', found = SceneWorld.roomOf(path);
    if (!found) return { warning: /^elements[\\/]|[\\/]level\d/i.test(path) ? '' : 'The game cannot open a scene with this path. It must look like scenes\\curioshop\\curioshop03.car, with the folder name and two digits.' };
    const last = SceneWorld.lastRoom(found.name), first = SceneWorld.roomFile(found.name, last + 1);
    return { ...found, last, warning: last && found.number > last + 1 ? `The mod folder has no ${first}. The game stops loading a location at the first missing number, so this scene cannot be opened unless ${first} exists.` : '' };
  }

  const CARRIED = ['SCEN', 'CAMR', 'LITE', 'INVI', '2DAN'];

  function inventory(scene) {
    const problems = scene.elements.filter(({ tag }) => !CARRIED.includes(tag) && !['RAW', 'SHOW'].includes(tag)).map(element => ({ element, text: 'The game does not understand this type of tag in an inventory scene. It can also miss the tags after it, so remove it.' }));
    if (!scene.elements.some(({ tag }) => tag === '2DAN')) problems.push({ element: scene.elements[0], text: 'This inventory has no slots. Add a 2D animation for every item the player can carry at the same time.' });
    const slots = scene.elements.filter(({ tag }) => tag === '2DAN');
    if (scene.game === 'sb5') {
      if (slots.length && slots.length < 6) problems.push({ element: slots[0], text: `This inventory has ${slots.length} slots. The game shows 6 items at a time, so it can crash when the player carries more than ${slots.length}. Add slots until there are 6.` });
      if (slots.length > 12) problems.push({ element: slots[12], text: `This inventory has ${slots.length} slots. The game only has memory for 12 and uses 6, so remove the rest.` });
      if (scene.elements.filter(({ tag }) => tag === 'INVI').length > 90) problems.push({ element: scene.elements[0], text: 'The player can only carry 90 items at the same time.' });
    }
    return problems;
  }

  function missing(scene) {
    const wanted = scene.elements.flatMap(element => {
      const { HOTS: hot, ANIM: motion } = element.sub ?? {};
      const paths = [element.file, element.sound, hot?.hoverSound, hot?.clickSound, ...(motion?.swaps ?? []).map(({ replacement }) => replacement), ...(scene.game === 'brt' ? element.sub?.MODL?.outfits ?? [] : []).map(({ then }) => then), ...(element.tag === 'MUSC' ? element.entries.map(({ then }) => then) : [])];
      return [...new Set(paths)].filter(path => path && SceneImages.holds(path) && !SceneImages.has(path)).map(path => ({ element, text: `Not in the mod folder: ${path}. This is fine if it is a file from the original game.` }));
    });
    return wanted;
  }

  function endless(scene) {
    if (scene.game === 'car') return [];
    return scene.elements.filter(({ tag, file }) => {
      const start = tag === '2DAN' && file?.match(/(\d\d)\.[^.]{3}$/)?.[1];
      return start && Array.from({ length: 100 - start }, (_, i) => String(Number(start) + i).padStart(2, '0')).every(frame => SceneImages.has(file.replace(/\d\d(?=\.[^.]{3}$)/, frame)));
    }).map(element => ({ element, text: 'This animation has a frame 99. The game then jumps back to frame 10 and keeps adding frames, so the last frame must be 98 or lower.' }));
  }

  function doubles(scene) {
    return scene.elements.flatMap(element => [...new Set([element.file, element.sound])].filter(Boolean).map(path => [path, SceneImages.packed(path, scene.game)]).filter(([, packed]) => packed).map(([path, packed]) => ({ element, text: `The mod folder has both ${path.split('\\').pop()} and ${packed}. The game uses ${packed}, so changes to the other file do not show.` })));
  }

  function run(scene, path, files = false) {
    const all = texts(scene), first = scene.elements[0];
    const problems = all.map(({ element, mode, text }) => ({ element, text: SceneScript.check(mode, text, scene) })).filter(({ text }) => text);
    const inside = SceneWorld.sceneName(scene), outside = SceneWorld.fileName(path);
    const carried = SceneWorld.isInventoryScene(scene), helper = carried || /(^|[\\/])(interface|loading)[\\/]/i.test(path);
    if (!helper && !contains(scene.elements.find(({ tag }) => tag === 'SCEN')?.path ?? '', outside)) problems.push({ element: first, text: `The path inside the scene says "${inside}" but the file is called "${outside}". The "scene" command uses the path inside, so "scene ${outside}" does not find it.` });
    if (carried) problems.push(...inventory(scene));
    else if (scene.game === 'sb4') problems.push(...minigames(scene, all));
    if (scene.game === 'sb4') problems.push(...hiddenLabels(scene));
    if (scene.elements.length > 1000) problems.push({ element: first, text: 'The game stops loading after about 1000 elements.' });
    if (scene.game === 'car') {
      const { warning } = room(scene);
      if (warning) problems.push({ element: first, text: warning });
    } else {
      if (!helper && SceneWorld.locations().length && !SceneWorld.placesOf(scene).length) problems.push({ element: first, text: 'No location in the mod folder includes this scene, so "scene" cannot open it. Use the Locations button.' });
    }
    problems.push(...endless(scene));
    if (files) problems.push(...doubles(scene), ...missing(scene));
    return problems;
  }

  return { run, room, LOOKUPS };
})();
