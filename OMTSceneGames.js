const OMTSceneGames = (() => {
  const LIST = [
    ['l4g1', 'putting shapes in place'], ['l4g2', 'costume puzzle'], ['l6g1', 'trapdoors'], ['l6g2', 'running and jumping'], ['l6g3', 'shooting monsters'], ['l3g1', 'dressing up'],
    ['l3g2', 'running and jumping'], ['l3g3', 'dancing'], ['l7g1', 'mine cart'], ['l8g1', 'mixing potions'], ['l7g3', 'sledge'], ['l5g1', 'repairing electronics'],
    ['l9g2', 'running and jumping'], ['l7g4', 'jousting'], ['l7g2', 'running and jumping'], ['l8g3', 'wheels'], ['l8g4', 'pods'], ['l8g2', 'running and jumping']
  ];
  const EXTRA = [['l0g1', 'dancing'], ['l3g4', 'dancing'], ['l3g5', 'dancing']];
  const USERS = ['Scooby', 'Shaggy', 'Velma', 'Fred', 'Daphne'];
  const OPTIONS = ['Story movies in chosen minigames', 'Music', 'Captions', 'Sound', 'Saved player', 'Chosen minigame'];
  const CLOTHES = ['shirt', 'trousers', 'top', 'accessory'], COSTUME = ['top', 'middle', 'boots', 'weapon'];

  const GOALS = {
    l3g2: 'The player wins when a snack brings the score to exactly 30 points. A small snack gives 1 point and a big one 5.', l6g2: 'The player wins after collecting 6 game pieces.',
    l7g1: 'The player needs at least 50 points at the end to win.', l7g3: 'The player needs at least 50 points at the end to win.'
  };

  const NEXT = { l4g1: 'l4g2s1', l4g2: 'l6g1s1', l6g1: 'l6g2s1', l6g2: 'l6g3s1', l6g3: 'l3g1s1', l3g1: 'l3g2s1', l3g2: 'l3g3s1', l3g3: 'l7g1s1', l7g1: 'l8g1s1', l8g1: 'l7g3s1', l7g3: 'l5g1s1', l5g1: 'l9g2s1', l9g2: 'l7g4s1', l7g4: 'l7g2s1', l7g2: 'l8g3s1', l8g3: 'l8g4s1', l8g4: 'l8g2s1' };

  const DANCE = 'scoobytall bkdance minerdance eyeball shaggydance bone00 skull00 moon00 bat00 box', RUN = 'tar blackknight smoke eyeball miner49er shaggydance scoobytall pterodactyl ped03 meter light1 light2 platform platform2 exhaust';
  const NAMES = {
    l0g1: 'velma mask fred daphne scoobytall shaggydance bone00 skull00 moon00 bat00 boxover', l3g1: 'scoobytall shaggydance access##', l3g2: RUN, l3g3: DANCE, l3g4: DANCE, l3g5: DANCE,
    l4g1: 'long01 long02 long03 wide01 wide02 wide03 short01 short02 short03 tall01 tall02 tall03', l4g2: 'weapon## shape# body# top#a top#b middle#a middle#b boots#a boots#b weapon#a weapon#b',
    l5g1: 'wireA4 wireB4 chipA4 chipB4 chipC4 tubeA4 tubeB4 fuseA4 fuseB4 fuseC4 leftarrow rightarrow menu', l6g1: 'anvil bomb mormon smana gscout pman trap1 trap2 trap3 trap4 splash background2 background3 fish fan red', l6g2: RUN,
    l6g3: 'spark greenb smoke cutler blackknight miner49er', l7g1: 'cart miner49er eyeball sn00', l7g2: RUN, lock: 'green## topgreenlight', l7g3: 'dirt', l7g4: 'fred03 target', l8g1: 'scoobytall scooby smoke mixer## potion## drag#a drag#b potion##h hint##',
    l8g2: RUN, l8g3: 'wheel wheel1 wheel2 wheel3 cotton scooby shaggy candyparts', l8g4: 'tar miner black', l9g2: RUN
  };

  const known = (list, text) => /^\d+$/.test(text ?? '') ? list[Number(text)] : undefined;
  const gameName = text => known(LIST, text) ? `minigame ${text}, ${known(LIST, text).join(' ')}` : `minigame ${text}`;
  const userName = text => known(USERS, text) ? `${known(USERS, text)}'s saved player` : `saved player ${text}`;
  const optionName = text => known(OPTIONS, text)?.toLowerCase() ?? `option ${text}`;
  const optionValue = (option, value) => option === '4' ? userName(value) : option === '5' ? Number(value) ? gameName(String(value - 1)) : 'none, the story is played' : value === '0' ? 'off' : 'on';

  function codeOf(scene) {
    const found = scene.match(/^(l\dg\d)s(\d)/i);
    return found ? { code: found[1].toLowerCase(), number: Number(found[2]) } : null;
  }

  function gameOf(scene) {
    const at = codeOf(scene ?? ''), entry = at && [...LIST, ...EXTRA].find(([code]) => code === at.code);
    if (!entry || at.number < 2 || at.code === 'l3g5' && at.number !== 2) return null;
    if (at.code === 'l7g2' && at.number > 2) return at.number === 3 ? { code: 'lock', title: 'door lock puzzle' } : null;
    return { code: at.code, title: entry[1] };
  }

  const titleOf = scene => [...LIST, ...EXTRA].find(([code]) => code === codeOf(scene)?.code)?.[1] ?? '';

  function entrance(scene) {
    const from = Object.entries(NEXT).find(([, next]) => next === scene.toLowerCase())?.[0];
    return from ? `The story comes here after the minigame ${from}.` : scene.toLowerCase() === 'l4g1s1' ? 'This is the first minigame in the story.' : '';
  }

  const wanted = scene => (NAMES[gameOf(scene)?.code] ?? '').split(' ').filter(Boolean);
  const fits = (pattern, name) => new RegExp(`^${pattern.replace(/#/g, '\\d')}$`, 'i').test(name);
  const needs = (scene, name) => Boolean(name) && wanted(scene).some(pattern => fits(pattern, name));

  function about(scene) {
    const game = gameOf(scene), at = codeOf(scene);
    if (game) return `The game starts a minigame in this scene because of its name: ${game.title}.${GOALS[game.code] ? ` ${GOALS[game.code]}` : ''}${NEXT[game.code] ? ` The next minigame in the story is ${NEXT[game.code]}. This order is built into the EXE.` : ''}`;
    return at ? 'There is no minigame in this scene. The game starts one when the name is the name of a minigame with scene number 2 or higher, such as l3g1s2.' : 'There is no minigame in this scene, because its name is not the name of a minigame, such as l3g1s2.';
  }

  function describeFunction([first = '', second = ''], scene, menu) {
    const game = gameOf(scene), number = Number(first);
    if (!game) {
      if (!menu) return 'Does nothing in this scene. It only works in a minigame, or when "Kind of scene" of the camera is the minigame menu.';
      if (known(LIST, first)) return `Chooses ${gameName(first)}.`;
      return { 20: 'Goes back to choosing a minigame.', 30: 'Plays the chosen minigame.', 40: 'Switches the story movies on or off.', 50: 'Continues the story with the first minigame that is not completed.' }[first] ?? 'This number does nothing in the minigame menu.';
    }
    switch (game.code) {
      case 'l3g1': return `Picks up a piece of clothing: ${known(CLOTHES, first) ?? `kind ${first}`} ${second}.`;
      case 'l4g2': return `Picks up a piece of a costume: ${COSTUME[number - 1] ?? `kind ${first}`} ${second}.`;
      case 'l5g1': return { 20: 'Goes to the previous part that is not finished.', 30: 'Goes to the next part that is not finished.' }[first] ?? (first === '10' ? 'Plays a beep, once.' : 'Only redraws the parts.');
      case 'l8g1': return first === '99' ? 'Shaggy gives a hint about the potion.' : `Picks up potion ${number + 1}.`;
      case 'lock': return number < 4 ? `Switches lamp ${number + 1} of the lock and the ones next to it. The door opens when all four are on.` : first === '10' ? 'Plays the sound for a wrong button.' : 'This number does nothing here.';
      default: return 'This minigame does not use functions.';
    }
  }

  const choices = list => list.map((name, i) => [String(i), `${i}: ${Array.isArray(name) ? name.join(' ') : name}`]);

  return { titleOf, entrance, wanted, fits, needs, about, describeFunction, gameName, userName, optionName, optionValue, gameOf, GAMES: choices(LIST), USERS: choices(USERS), OPTIONS: choices(OPTIONS) };
})();
