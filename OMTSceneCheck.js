const OMTSceneCheck = (() => {
  const EVENTS = ['event', 'altEvent', 'itemEvent', 'wrongEvent', 'haveEvent', 'friendEvent', 'enterEvent'], CONDITIONS = ['condition', 'visible', 'attachCondition', 'locked'];

  function texts(scene) {
    return scene.elements.flatMap(element => [
      ...EVENTS.filter(key => element[key]).map(key => ({ element, mode: 'event', text: element[key] })),
      ...CONDITIONS.filter(key => element[key]).map(key => ({ element, mode: 'condition', text: element[key] }))
    ]);
  }

  function missing(scene, path) {
    const { game } = scene, name = OMTSceneWorld.fileName(path), problems = [];
    const need = (element, kind, value, title) => {
      if (value && OMTSceneWorld.list(kind, game).length && !OMTSceneWorld.has(kind, value, game)) problems.push({ element, text: `Not in the mod folder: ${title} "${value}". This is fine if it is from the original game.` });
    };
    for (const element of scene.elements) {
      if (['CHAR', 'NPCX', 'PCXX'].includes(element.tag) || OMTSceneBFBB.people.has(element.tag)) need(element, 'person', element.name, 'the model');
      if (['ITEM', 'PIEC'].includes(element.tag) || OMTSceneBFBB.pickups.has(element.tag)) need(element, 'thing', element.name, 'the model');
      if (element.tag === 'BINK') need(element, 'movie', element.name, 'the movie');
      ['sound', 'hoverSound', 'clickSound', 'walkSound', 'runSound', 'soundLoop'].forEach(key => need(element, 'sound', element[key], 'the sound'));
      need(element, 'background', element.ambientSound, 'the background sound');
      need(element, 'music', element.music, 'the music');
      EVENTS.filter(key => element[key]).forEach(key => {
        const target = OMTSceneScript.destination(element[key], game);
        if (target) need(element, 'scene', target.name, 'the scene');
        else if (game === 'scn3') {
          const script = OMTSceneScript.scriptOf(element[key], game);
          if (script) need(element, 'script', script, 'the script');
        }
        else if (game === 'scn' && /^s\w+$/i.test(element[key]) && !/^skip$/i.test(element[key])) need(element, 'script', element[key], 'the script');
      });
    }
    if (!OMTSceneImages.ownArt(name) && scene.elements.some(({ tag }) => tag === '2DOB' || tag === 'ANIM')) problems.push({ element: scene.elements[0], text: `Not in the mod folder: sceneart\\${name}.omt, with the background and the pictures of this scene. This is fine if it is from the original game.` });
    return problems;
  }

  function doubles(scene, path) {
    const { game, elements } = scene, room = OMTSceneWorld.fileName(path), words = texts(scene).flatMap(({ text }) => text.split(/[\s!]+/));
    const found = [...game === 'scn' ? OMTSceneWorld.doubles('dialogue', game).filter(name => [room, 'comments', 'help'].some(wanted => wanted.toLowerCase() === name)) : [], ...OMTSceneWorld.doubles('script', game).filter(name => words.some(word => word.toLowerCase() === name))];
    const format = game === 'scn3' ? 'SB3' : game === 'scn' ? 'SB2' : 'SD2';
    return found.map(name => ({ element: elements[0], text: `The mod folder has "${name}" both as a ${format} file and as a TXT file. The game only reads the ${format} file.` }));
  }

  function run(scene, path, files = false) {
    const { game, elements } = scene, first = elements[0], name = OMTSceneWorld.fileName(path);
    const problems = texts(scene).map(({ element, mode, text }) => ({ element, text: OMTSceneScript.check(mode, text, game, name) })).filter(({ text }) => text);
    const add = (element, text) => problems.push({ element, text });
    if (game === 'scn' && !/^c\dl\ds\d+$/i.test(name)) add(first, `The game only opens scenes with a name such as c1l2s3, with one digit each for the chapter, the level and the scene. It cannot open "${name}".`);
    else if (game === 'scn' && !/s\d$/i.test(name)) add(first, `Use a scene number from 0 to 9. In "${name}" the player always arrives at start point 1, and conditions mix it up with ${name.replace(/(s\d)\d+$/i, '$1')}.`);
    if (game === 'stoo' && /p\d$/i.test(name)) add(first, `The game reads the end of "${name}" as a start point, so it looks for "${name.slice(0, -2)}" instead. Choose another name.`);
    if (game === 'scn') OMTSceneRooms.missing(name, elements.map(element => element.name ?? '')).forEach(needed => add(first, `The slot machine needs an animation or a 2D object named "${needed}". The game can crash without it.`));
    const [, begin, point = '1'] = OMTSceneProgram.values().start.match(/^(.*?)(?:p(\d+))?$/i);
    if (game === 'scn' && begin.toLowerCase() === name.toLowerCase() && !OMTSceneWorld.used(elements.find(({ tag }) => tag === 'STPT')?.points[point - 1] ?? {})) add(first, `A new game starts in this scene at start point ${point}, but start point ${point} is not set.`);
    const floors = elements.filter(({ tag }) => tag === 'GRID'), { half } = OMTSceneFormat.GAMES[game];
    floors.filter(floor => floor.half > half).forEach(floor => add(floor, `This floor has more than ${half * 2} squares on each side, which is too many for the game.`));
    const usedFloors = OMTSceneFormat.floorsOf(scene), onFloor = y => usedFloors.some(floor => Math.abs(floor.y - y) < 0.001), [lower, upper] = usedFloors;
    if (usedFloors.length) {
      const starts = elements.find(({ tag }) => tag === 'STPT');
      starts?.points.forEach((point, i) => {
        if (OMTSceneWorld.used(point) && !onFloor(point.y)) add(starts, `Start point ${OMTSceneView.pointName(i, game)} is not at the height of a floor, so the player cannot walk from there.`);
      });
      elements.filter(({ tag, player, terrain }) => tag === 'CHAR' && player && terrain).filter(({ y }) => !onFloor(y)).forEach(element => add(element, 'The player is not at the height of a floor, so the player cannot walk. Use "Put it on the floor".'));
    }
    if (upper && Math.abs(lower.y - upper.y) < 0.001) add(upper, 'Both floors are at the same height, so the game cannot tell them apart. Move one up or down.');
    else if (upper) usedFloors.forEach((floor, i) => {
      if (!elements.some(element => OMTSceneFormat.isStairs(element) && Math.abs(element.y - floor.y) < 0.001)) add(floor, `The player cannot leave the ${i ? 'second' : 'first'} floor by clicking the other one. Put a trigger at this height, with an action that has "up" or "down" in its name.`);
    });
    const players = elements.filter(({ tag, player, visible }) => tag === 'CHAR' && player === 1 && !visible);
    if (players.length > 1) add(players[1], 'More than one character is always controlled by the player. Give them conditions, or switch it off for the others.');
    for (const element of elements) {
      if (element.gridX > 0 && element.gridY > 0) {
        const size = Math.max(0, ...floors.map(floor => floor.half * 2));
        if (element.gridX > size || element.gridY > size) add(element, `The player should walk to square ${element.gridX}, ${element.gridY}, but the floor only has squares from 1 to ${size}.`);
      } else if (element.gridX > 0 || element.gridY > 0) add(element, 'Only one of the two square numbers is set, so the game does not use the square. Choose the square again.');
      if (['2DOB', 'ANIM', 'BINK', 'CHAR', 'ITEM', 'NPCX', 'PCXX', 'PIEC'].includes(element.tag) && !element.name) add(element, `This ${OMTSceneFields.TYPES[element.tag][0].replace(/^[A-Z](?=[a-z])/, letter => letter.toLowerCase())} has no ${element.tag === '2DOB' || element.tag === 'ANIM' ? 'image' : element.tag === 'BINK' ? 'movie' : 'model'}.`);
      if (['SNAK', 'SUBX'].includes(element.tag) && !OMTSceneGames.gameOf(name)) add(element, 'The player can only collect this in a minigame, and the name of this scene does not start one.');
      if (element.tag === 'ANIM' && element.frames < 1) add(element, 'This animation has no frames.');
      // The minigames have elements that only use the position.
      const { left, right, top, bottom } = element, unused = !left && !right && !top && !bottom && !element.event;
      if (OMTSceneFormat.AREAS.includes(element.tag) && !unused && !(element.right > element.left && element.bottom > element.top)) add(element, 'This area has no size, so the player cannot click it.');
      if (element.accepts && !element.itemEvent) add(element, `Using "${element.accepts}" here does nothing. Choose an action for the right item.`);
    }
    if (files) problems.push(...doubles(scene, path), ...missing(scene, path));
    return problems;
  }

  return { run };
})();
