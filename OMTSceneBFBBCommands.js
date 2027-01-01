const OMTSceneBFBBCommands = (() => {
  const arg = (name, kind = 'number', optional = false) => ({ name, kind, optional });
  const action = (group, name, title, about, args = []) => ({ group, name, title, about, args });
  const actions = [
    action('Scenes', 'scene', 'Go to another scene', 'Opens a scene by name.', [arg('Scene', 'scene'), arg('Start point', 'number', true)]),
    action('Scripts', 'script', 'Run a script', 'Runs an SB3 script. Some scripts take an extra word.', [arg('Script', 'script'), arg('Extra word', 'text', true)]),
    action('Game', 'function', 'Call a game function', 'Calls a function handled by the current scene or minigame.', [arg('Function number'), arg('Value', 'number', true)]),
    action('Game', 'options', 'Change an option', 'Sets a game option to a value.', [arg('Option number'), arg('Value')]),
    action('Game', 'user', 'Choose a saved player', 'Selects a saved player.', [arg('Player number')]),
    action('Scenes', 'movie', 'Play a movie', 'Plays a movie. To open a scene afterwards, use a script.', [arg('Movie', 'movie')]),
    action('Sound', 'sound', 'Play a sound', 'Plays a sound. Without a sound file, the game uses the one of the scene.', [arg('Sound', 'sound'), arg('Sound file', 'text', true)]),
    action('Other', 'exit', 'Exit', 'Runs the exit action.'),
    action('Other', 'exit2', 'Exit 2', 'Runs the second exit action.'),
    action('Other', 'left', 'Left', 'Only works in puzzles that look for this word.'),
    action('Other', 'right', 'Right', 'Only works in puzzles that look for this word.')
  ];
  const conditions = [
    action('Progress', 'completed', 'Minigame completed', 'Checks the minigame and completion value.', [arg('Minigame number'), arg('Value')]),
    action('Progress', 'level', 'Level', 'Compares the current level.', [arg('Level')]),
    action('Progress', 'result', 'Minigame result', 'Compares the result of the last minigame with a number.', [arg('Result')]),
    action('Progress', 'condition', 'Minigame condition', 'Asks the code of the minigame. What the numbers mean depends on the minigame.', [arg('First number'), arg('Second number', 'number', true)]),
    action('Player', 'from', 'Came from a scene', 'True when the player came from this scene.', [arg('Scene', 'scene')]),
    action('Player', 'user', 'Saved player', 'Checks the selected saved player.', [arg('Player number')]),
    action('Settings', 'options', 'Option value', 'Compares an option with a value.', [arg('Option number'), arg('Value')]),
    action('Other', 'demo', 'Demo mode', 'Never true in this version of the game.'),
    action('Other', 'debug', 'Debug mode', 'Never true in this version of the game.'),
    action('Other', 'zero', 'Never', 'Always false.')
  ];
  actions[0].write = ([scene, point]) => 'scene ' + scene + (point ? 'p' + point : '');
  const commands = {
    transition: 'Changes the scene transition', setchar: 'Selects the character used by following commands',
    startanim: 'Starts a character animation', anim: 'Plays a character animation', pauseanim: 'Pauses an animation',
    anim2d: 'Controls a 2D animation', caption: 'Shows a caption', startcaption: 'Starts a caption sequence',
    walk: 'Moves the character', walkgrid: 'Walks to a floor square', startwalk: 'Starts walking to a floor square',
    newwalk: 'Uses a walking animation', newrun: 'Uses a running animation', run: 'Runs to a position',
    climb: 'Climbs', rotate: 'Turns the character', moveto: 'Moves to a position', idle: 'Sets the idle animation',
    sound: 'Plays a sound', syncsound: 'Synchronizes a sound', queuesound: 'Queues a sound', stop: 'Stops an effect',
    show: 'Shows an element', hide: 'Hides an element', fade: 'Fades an element', scroll: 'Scrolls the view',
    clothing: 'Changes character clothing', scene: 'Opens a scene', script: 'Runs another script',
    movie: 'Plays a movie', if: 'Runs conditionally', skipif: 'Skips conditionally', loop: 'Loops the script',
    unload: 'Unloads the current resource'
  };
  const syntax = {
    transition: 'transition <type>', setchar: 'setchar <character>', startanim: 'startanim <animation> [value]',
    anim: 'anim <animation>', pauseanim: 'pauseanim <animation>', anim2d: 'anim2d <name>',
    caption: 'caption <voice> <line> <character>', startcaption: 'startcaption <voice> <line> <character>',
    walk: 'walk <x> <z>', walkgrid: 'walkgrid <column> <row>', startwalk: 'startwalk <column> <row>',
    newwalk: 'newwalk <animation>', newrun: 'newrun <animation>', run: 'run <x> <z>', climb: 'climb <distance>',
    rotate: 'rotate <angle>', moveto: 'moveto <x> <z> [value]', idle: 'idle <value>',
    sound: 'sound <sound> <character> [voice]', syncsound: 'syncsound <sound>', queuesound: 'queuesound <sound>',
    stop: 'stop <effect>', show: 'show <name>', hide: 'hide <name>', fade: 'fade <name>', scroll: 'scroll <distance>',
    clothing: 'clothing <character> <outfit>', scene: 'scene <scene>', script: 'script <name> [value]',
    movie: 'movie <name>', if: 'if <condition> [value]', skipif: 'skipif <condition> [value]', loop: 'loop', unload: 'unload'
  };
  function destination(text) {
    const words = text.trim().split(/\s+/), name = /^(scene)$/i.test(words[0]) ? words[1] :
      /^script$/i.test(words[0]) ? words[2] : null;
    if (!name) return null;
    const point = name.match(/^(.*)p(\d)$/i);
    return { name: point ? point[1] : name, point: point ? Number(point[2]) : 0 };
  }
  // The game reads one condition of up to three words. It has no "and" or "or", and ignores everything after it.
  function split(text) {
    const [first = '', ...rest] = text.trim().split(/\s+/), name = first.replace(/^!/, '');
    return { not: first.startsWith('!'), name, item: conditions.find(item => item.name === name.toLowerCase()) ?? null, values: rest };
  }
  function describe(text, mode) {
    if (!text.trim()) return '';
    if (mode === 'condition') {
      if (text.trim() === '0') return 'Always';
      const { not, name, item, values } = split(text), used = values.slice(0, item?.args.length ?? 0);
      return (not ? 'Not: ' : '') + (item?.title ?? name) + (used.length ? ' (' + used.join(', ') + ')' : '');
    }
    const [name, ...args] = text.trim().split(/\s+/);
    return (actions.find(item => item.name === name.toLowerCase())?.about ?? name) + (args.length ? ' ' + args.join(' ') : '');
  }
  function check(text, mode) {
    if (!text.trim()) return '';
    if (mode === 'condition') {
      const { name, item, values } = split(text);
      if (name === '0' && !values.length) return '';
      if (!item) return '"' + name + '" is not a condition the game knows, so it is never true.';
      if (item.args.some((arg, i) => !arg.optional && !values[i])) return name + ' needs more values.';
      return values.length > item.args.length ? 'The game only reads the first condition, so "' + values.slice(item.args.length).join(' ') + '" does nothing.' : '';
    }
    const [name, ...args] = text.trim().split(/\s+/), item = actions.find(item => item.name === name.toLowerCase());
    if (!item) return 'This action is not in the known SCN3 action list.';
    if (item.args.some((arg, i) => !arg.optional && !args[i])) return name + ' needs more values.';
    if (item.name === 'movie' && args.length > 1) return 'The game only reads the name of the movie, so "' + args.slice(1).join(' ') + '" does nothing.';
    return '';
  }
  return { actions, conditions, commands, syntax, destination, split, describe, check };
})();
