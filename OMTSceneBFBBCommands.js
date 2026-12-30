const OMTSceneBFBBCommands = (() => {
  const arg = (name, kind = 'number', optional = false) => ({ name, kind, optional });
  const action = (group, name, title, about, args = []) => ({ group, name, title, about, args });
  const actions = [
    action('Scenes', 'scene', 'Go to another scene', 'Opens a scene by name.', [arg('Scene', 'scene'), arg('Start point', 'number', true)]),
    action('Scripts', 'script', 'Run a script', 'Runs an SB3 script. Some scripts take an extra word.', [arg('Script', 'script'), arg('Extra word', 'text', true)]),
    action('Game', 'function', 'Call a game function', 'Calls a function handled by the current scene or minigame.', [arg('Function number'), arg('Value', 'number', true)]),
    action('Game', 'options', 'Change an option', 'Sets a game option to a value.', [arg('Option number'), arg('Value')]),
    action('Game', 'user', 'Choose a saved player', 'Selects a saved player.', [arg('Player number')]),
    action('Scenes', 'movie', 'Play a movie', 'Plays a movie, with an optional scene afterwards.', [arg('Movie', 'movie'), arg('Scene afterwards', 'scene', true)]),
    action('Other', 'exit', 'Exit', 'Runs the exit action.'),
    action('Other', 'exit2', 'Exit 2', 'Runs the second exit action.'),
    action('Other', 'left', 'Left', 'Uses the left action in this scene.'),
    action('Other', 'right', 'Right', 'Uses the right action in this scene.')
  ];
  const conditions = [
    action('Progress', 'completed', 'Minigame completed', 'Checks the minigame and completion value.', [arg('Minigame number'), arg('Value')]),
    action('Progress', 'level', 'Level', 'Compares the current level.', [arg('Level')]),
    action('Progress', 'scene', 'Scene visited', 'Checks a scene name.', [arg('Scene', 'scene')]),
    action('Player', 'user', 'Saved player', 'Checks the selected saved player.', [arg('Player number')]),
    action('Settings', 'options', 'Option value', 'Compares an option with a value.', [arg('Option number'), arg('Value')]),
    action('Other', 'demo', 'Demo mode', 'Checks whether the game is in demo mode.'),
    action('Other', 'debug', 'Debug mode', 'Checks debug mode.'),
    action('Other', 'zero', 'Never', 'Always false.')
  ];
  actions[0].write = ([scene, point]) => 'scene ' + scene + (point ? 'p' + point : '');
  const arity = Object.fromEntries(conditions.map(item => [item.name, item.args.length]));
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
      /^(movie|script)$/i.test(words[0]) ? words[2] : null;
    if (!name) return null;
    const point = name.match(/^(.*)p(\d)$/i);
    return { name: point ? point[1] : name, point: point ? Number(point[2]) : 0 };
  }
  function split(text) {
    const words = text.trim().split(/\s+/).filter(Boolean), parts = [];
    for (let i = 0; i < words.length;) {
      if (/^(and|or)$/i.test(words[i])) { i++; continue; }
      const not = words[i].startsWith('!'), name = words[i].replace(/^!/, ''), size = 1 + (arity[name.toLowerCase()] ?? 0);
      parts.push({ not, words: [name, ...words.slice(i + 1, i + size)], size });
      i += size;
    }
    return { any: /\bor\b/i.test(text), parts };
  }
  function describe(text, mode) {
    if (!text.trim()) return '';
    if (mode === 'condition') return split(text).parts.map(({ not, words }) =>
      (not ? 'Not: ' : '') + (conditions.find(item => item.name === words[0].toLowerCase())?.title ?? words[0]) +
      (words.length > 1 ? ' (' + words.slice(1).join(', ') + ')' : '')).join(split(text).any ? ' or ' : ' and ');
    const [name, ...args] = text.trim().split(/\s+/);
    return (actions.find(item => item.name === name.toLowerCase())?.about ?? name) + (args.length ? ' ' + args.join(' ') : '');
  }
  function check(text, mode) {
    if (!text.trim()) return '';
    if (mode === 'condition') {
      const short = split(text).parts.find(part => part.words.length < part.size);
      return short ? short.words[0] + ' needs more values.' : '';
    }
    const [name, ...args] = text.trim().split(/\s+/), item = actions.find(item => item.name === name.toLowerCase());
    if (!item) return 'This action is not in the known SCN3 action list.';
    if (item.args.some((arg, i) => !arg.optional && !args[i])) return name + ' needs more values.';
    return '';
  }
  return { actions, conditions, commands, syntax, destination, split, describe, check };
})();
