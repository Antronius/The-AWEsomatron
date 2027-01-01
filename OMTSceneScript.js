const OMTSceneScript = (() => {
  const SCENE = { name: 'Scene', kind: 'scene' }, POINT = { name: 'Start point', kind: 'number', optional: true };
  const ACTIONS = {
    scn: [
      { group: 'Going somewhere', name: 'scene', title: 'Go to another scene', about: 'Opens another scene. The start point is the numbered place where the player appears.', args: [SCENE, POINT], write: ([scene, point]) => scene + (point ? `p${point}` : '') },
      { group: 'Talking', name: 'dialogue', title: 'Start a dialogue', about: 'Three letters from the dialogue file of this scene, such as AAA.', args: [{ name: 'Dialogue', kind: 'dialogue', hint: 'AAA' }], write: ([id]) => id },
      { group: 'Talking', name: 'comment', title: 'Say a comment', about: 'A line from the comments or help dialogue file, such as h121a.', args: [{ name: 'Comment', kind: 'comment', hint: 'h121a' }], write: ([id]) => /^h/i.test(id) ? id : `h${id}` },
      { group: 'Scripts and movies', name: 'script', title: 'Run a script', about: 'Runs a script file from the scripts folder. The name of the script must start with an s.', args: [{ name: 'Script', kind: 'script', hint: 'scustomer' }], write: ([id]) => id },
      { group: 'Scripts and movies', name: 'movie', title: 'Play a movie', about: 'Plays a BIK file from the movies folder. The name of the movie must start with an m. A scene can be opened when it ends.', args: [{ name: 'Movie', kind: 'movie', hint: 'mSpongeBob' }, { name: 'Scene afterwards', kind: 'scene', optional: true }], write: values => values.filter(Boolean).join(' ') }
    ],
    stoo: [
      { group: 'Going somewhere', name: 'scene', title: 'Go to another scene', about: 'Opens another scene. The start point is the numbered place where the player appears.', args: [SCENE, POINT], write: ([scene, point]) => `scene ${scene}${point ? `p${point}` : ''}` },
      { group: 'Going somewhere', name: 'door', title: 'Open a door', about: 'Opens the door with this name in the scene.', args: [{ name: 'Door' }] },
      { group: 'Going somewhere', name: 'exit', title: 'Exit the game', about: 'Starts the exit from the game, with a voice line by Velma.', args: [] },
      { group: 'Scripts and movies', name: 'script', title: 'Run a script', about: 'Runs a script file from the scripts folder. Some scripts use an extra word, such as the scene to open.', args: [{ name: 'Script', kind: 'script', hint: 'help' }, { name: 'Extra word', kind: 'scene', optional: true }] },
      { group: 'Scripts and movies', name: 'movie', title: 'Play a movie', about: 'Plays a BIK file. A scene can be opened when it ends.', args: [{ name: 'Movie', kind: 'movie' }, { name: 'Scene afterwards', kind: 'scene', optional: true }] },
      { group: 'Showing and playing', name: 'sound', title: 'Play a sound', about: 'Plays a sound from the sound files.', args: [{ name: 'Sound', kind: 'sound' }] },
      { group: 'Showing and playing', name: 'caption', title: 'Say a line with a caption', about: 'Plays a voice line by its name and shows its caption.', args: [{ name: 'Voice line', kind: 'sound' }, { name: 'Number', kind: 'number', optional: true }] },
      { group: 'Showing and playing', name: 'showdesc', title: 'Show the description', about: 'Shows the name on hover as a message for a moment. Only works in minigame scenes.', args: [] },
      { group: 'Minigames', name: 'function', title: 'Call a minigame function', about: 'One or two numbers. What they do depends on the minigame. The line below the action explains the numbers the editor knows.', args: [{ name: 'First number', kind: 'number' }, { name: 'Second number', kind: 'number', optional: true }] },
      { group: 'Minigames', name: 'points', title: 'Give points', about: 'Gives points in the middle of the screen. Only works in minigame scenes.', args: [{ name: 'Points', kind: 'number' }] },
      { group: 'Minigames', name: 'damage', title: 'Hurt the player', about: 'Tells the minigame that the player was hurt. Only works in minigame scenes.', args: [] },
      { group: 'Minigames', name: 'win', title: 'Win', about: 'Wins the minigame. Only works in minigame scenes.', args: [] },
      { group: 'Minigames', name: 'need', title: 'Say how many are needed', about: 'Shows the message about how many are needed, with this number. Only works in minigame scenes.', args: [{ name: 'Number', kind: 'number' }] },
      { group: 'Settings', name: 'options', title: 'Change an option', about: 'Sets one of the options of the game. 0 is off and 1 is on. For the saved player, the value is the number of the player. For the chosen minigame, it is the number of the minigame plus 1, or 0 for the story.', args: [{ name: 'Option', options: OMTSceneGames.OPTIONS }, { name: 'Value', kind: 'number' }] },
      { group: 'Settings', name: 'user', title: 'Choose a saved player', about: 'Chooses whose saved game is used.', args: [{ name: 'Saved player', options: OMTSceneGames.USERS }] }
    ]
  };
  const CONDITIONS = {
    scn: [
      { group: 'Progress', name: 'script', title: 'A script has been run', about: 'True after the script has been used.', args: [{ name: 'Script', kind: 'script', hint: 'scustomer' }], write: ([id]) => id },
      { group: 'Progress', name: 'visited', title: 'A scene has been visited', about: 'True after the player has been in the scene.', args: [SCENE], write: ([scene]) => scene },
      { group: 'Progress', name: 'heard', title: 'A dialogue has been heard', about: 'Three letters for a dialogue in this scene, or three numbers and three letters for another scene. 121CAA is dialogue CAA in chapter 1, level 2, scene 1.', args: [{ name: 'Dialogue', kind: 'dialogue', hint: '121CAA' }], write: ([id]) => id },
      { group: 'Player', name: 'item', title: 'The player has an item', about: 'The name of the item, which starts with an i.', args: [{ name: 'Item', kind: 'thing', hint: 'ikp6' }], write: ([id]) => id },
      { group: 'Player', name: 'touching', title: 'The player is there', about: 'True when the player has walked to the place.', args: [] },
      { group: 'Other', name: 'zero', title: 'Never', about: 'Never true.', args: [] },
      { group: 'Other', name: 'debug', title: 'Cheats are on', about: 'Only true in the developers\' debug mode.', args: [] }
    ],
    stoo: [
      { group: 'Progress', name: 'completed', title: 'A minigame is completed', about: 'True when the player has won this minigame.', args: [{ name: 'Minigame', options: OMTSceneGames.GAMES }] },
      { group: 'Progress', name: 'played', title: 'A minigame has been played', about: 'True when the player has played this minigame.', args: [{ name: 'Minigame', options: OMTSceneGames.GAMES }] },
      { group: 'Progress', name: 'level', title: 'Level', about: 'Compares the level of the minigame.', args: [{ name: 'Number', kind: 'number' }] },
      { group: 'Progress', name: 'score', title: 'Score is at least', about: 'True when the score of the minigame is this high or higher.', args: [{ name: 'Score', kind: 'number' }] },
      { group: 'Progress', name: 'first', title: 'First time', about: 'True the first time.', args: [] },
      { group: 'Player', name: 'from', title: 'Came from a scene', about: 'True when the player came from this scene.', args: [SCENE] },
      { group: 'Player', name: 'player', title: 'Player is', about: 'True when the minigame is played with this character.', args: [{ name: 'Name' }] },
      { group: 'Player', name: 'user', title: 'The saved player is', about: 'True when this saved player is chosen.', args: [{ name: 'Saved player', options: OMTSceneGames.USERS }] },
      { group: 'Other', name: 'variable', title: 'A remembered value is', about: 'Compares a value that the game or a script remembers, such as outfit -1.', args: [{ name: 'Name', hint: 'outfit' }, { name: 'Value', kind: 'number' }], write: ([name, value]) => `${name} ${value}` },
      { group: 'Other', name: 'options', title: 'An option is', about: 'Compares one of the options of the game. 0 is off and 1 is on.', args: [{ name: 'Option', options: OMTSceneGames.OPTIONS }, { name: 'Value', kind: 'number' }] },
      { group: 'Other', name: 'cinematics', title: 'Movies are on', about: 'Always true in the story. When a minigame was chosen from the menu, it is only true if the story movies are switched on there.', args: [] },
      { group: 'Other', name: 'zero', title: 'Never', about: 'Never true.', args: [] },
      { group: 'Other', name: 'debug', title: 'Cheats are on', about: 'Only true in the developers\' debug mode.', args: [] }
    ]
  };
  const EVENTS = { stoo: ['scene', 'function', 'options', 'sound', 'movie', 'damage', 'points', 'user', 'win', 'exit', 'door', 'caption', 'need', 'script', 'showdesc'] };
  const SPONGE = /^c(\d)l(\d)s(\d+)(?:p(\d+))?$/i, SCOOBY = /^(.+)p(\d)$/i;

  function destination(text, game) {
    if (game === 'scn3') return OMTSceneBFBBCommands.destination(text);
    const words = text.trim().split(/\s+/);
    if (game === 'scn') {
      const target = words.find(word => SPONGE.test(word))?.match(SPONGE);
      return target ? { name: `c${target[1]}l${target[2]}s${target[3]}`, point: Number(target[4] ?? 0) } : null;
    }
    const wanted = /^scene$/i.test(words[0]) ? words[1] : /^(script|movie)$/i.test(words[0]) && OMTSceneWorld.room(game, roomOnly(words[2] ?? '')) ? words[2] : null;
    if (!wanted) return null;
    return { name: roomOnly(wanted), point: Number(wanted.match(SCOOBY)?.[2] ?? 0) };
  }

  function scriptOf(text, game) {
    const words = text.trim().split(/\s+/);
    if (game === 'scn3') return /^script$/i.test(words[0]) ? words[1] ?? '' : '';
    if (game === 'stoo') return /^script$/i.test(words[0]) ? words[1] ?? '' : '';
    return /^s\w+$/i.test(text.trim()) && !/^skip$/i.test(text.trim()) ? text.trim() : '';
  }

  function opens(name, game, room) {
    const places = [...new Set(OMTSceneWorld.scriptExits(name, game, room).map(place))];
    return places.length ? ` It can go to ${places.slice(0, 5).join(', and to ')}.` : '';
  }

  const roomOnly = word => word.match(SCOOBY)?.[1] ?? word;
  const place = ({ name, point }) => `${name}${point ? `, start point ${point}` : ''}`;

  const DIRECTIONS = ['to the left', 'to the left and towards the camera', 'towards the camera', 'to the right and towards the camera', 'to the right', 'to the right and away from the camera', 'away from the camera', 'to the left and away from the camera'];
  const facing = degrees => `faces ${DIRECTIONS[(Math.round(degrees / 45) % 8 + 8) % 8]}`;
  const said = (kind, id, room) => {
    const line = OMTSceneText.quote(kind, id, room);
    return line ? ` ${line}` : '';
  };

  function describe(text, game, room, menu) {
    const value = text.trim(), words = value.split(/\s+/), [first, second, third] = words;
    if (!value) return '';
    const target = destination(value, game);
    if (game === 'scn') {
      if (SPONGE.test(value)) return `Goes to ${place(target)}.`;
      if (/^unlock$/i.test(value)) return 'Shows the item model its1 spinning on the screen, to tell the player that something was unlocked.';
      if (/^skip$/i.test(value)) return 'Plays the next song from the music file of the chapter.';
      if (/^h/i.test(value)) return `Says the comment ${value}.${said('comment', value, room)}`;
      if (/^movies$/i.test(first)) return 'Opens the movies.';
      if (/^m/i.test(value)) return `Plays the movie ${first}${target ? `, then goes to ${place(target)}` : ''}.`;
      if (/^s/i.test(value)) return `Runs the script ${value}.${opens(value, game, room)}`;
      if (/^[a-z]{3}$/i.test(value)) return `Starts dialogue ${value.toUpperCase()} from this scene.${said('dialogue', value, room)}`;
      return '';
    }
    switch (first.toLowerCase()) {
      case 'scene': return target ? `Goes to ${place(target)}.` : '';
      case 'script': return second ? `Runs the script ${second}${third ? ` with "${words.slice(2).join(' ')}"` : ''}.${opens(second, game, room)}` : '';
      case 'movie': return second ? `Plays the movie ${second}${third ? `, then goes to ${third}` : ''}.` : '';
      case 'sound': return second ? `Plays the sound ${second}.` : '';
      case 'function': return OMTSceneGames.describeFunction(words.slice(1), room, menu);
      case 'user': return second ? `Chooses ${OMTSceneGames.userName(second)}.` : '';
      case 'options': return third ? `Sets ${OMTSceneGames.optionName(second)} to ${OMTSceneGames.optionValue(second, third)}.` : '';
      default: return ACTIONS.stoo.find(({ name }) => name === first.toLowerCase())?.about ?? '';
    }
  }

  function describeWord(words, game) {
    const [first, second, third] = words, name = first.toLowerCase();
    if (name === 'zero' || name === '0') return 'never';
    if (name === 'debug') return 'cheats are on';
    if (game === 'scn') {
      if (name === 'touching') return 'the player is there';
      if (SPONGE.test(first)) return `${first} has been visited`;
      if (/^\d{3}[a-z]{3}$/i.test(first)) return `dialogue ${first.slice(3)} in c${first[0]}l${first[1]}s${first[2]} has been heard`;
      if (/^[a-z]{3}$/i.test(first) && first === first.toUpperCase()) return `dialogue ${first} has been heard`;
      if (/^s/i.test(first)) return `the script ${first} has been run`;
      if (/^i/i.test(first)) return `the player has ${first}`;
      return `dialogue ${first} has been heard`;
    }
    const known = { completed: `${OMTSceneGames.gameName(second)} is completed`, played: `${OMTSceneGames.gameName(second)} has been played`, level: `the level is ${second}`, first: 'it is the first time', cinematics: 'movies are on', user: `${OMTSceneGames.userName(second)} is chosen`, player: `the player is ${second}`, options: `${OMTSceneGames.optionName(second)} is ${OMTSceneGames.optionValue(second, third)}`, score: `the score is at least ${second}`, from: `the player came from ${second}` };
    return known[name] ?? `${first} is ${second}`;
  }

  const SIZES = { first: 1, cinematics: 1, debug: 1, zero: 1, 0: 1, options: 3 };

  function split(text, game) {
    const words = text.trim().split(/\s+/).filter(Boolean), parts = [];
    let any = false;
    for (let i = 0; i < words.length;) {
      if (/^or$/i.test(words[i])) { any = true; i++; continue; }
      if (/^and$/i.test(words[i])) { i++; continue; }
      const not = words[i][0] === '!', name = words[i].replace(/^!/, '');
      const size = game === 'scn' ? 1 : SIZES[name.toLowerCase()] ?? 2;
      parts.push({ not, words: [name, ...words.slice(i + 1, i + size)], size });
      i += size;
    }
    return { any: any && game === 'scn', parts: parts.filter(({ words: [name] }) => name) };
  }

  function describeCondition(text, game, room) {
    if (game === 'scn3') return OMTSceneBFBBCommands.describe(text, 'condition');
    const { any, parts } = split(text, game);
    if (!parts.length) return '';
    if (parts.length === 1 && !parts[0].not && /^(zero|0)$/i.test(parts[0].words[0])) return 'Never, unless a script or the game itself does it.';
    return `Only when ${parts.map(({ not, words }) => `${not ? 'it is not true that ' : ''}${describeWord(words, game)}`).join(any ? ', or ' : ', and ')}.`;
  }

  function lost(word, room) {
    const other = word.match(/^(\d)(\d)(\d)([a-z]{3})$/i), id = other ? other[4] : word, place = other ? `c${other[1]}l${other[2]}s${other[3]}` : room;
    return /^[a-z]{3}$/i.test(id) && OMTSceneText.missing('dialogue', id, place) ? `The dialogue file of ${place} has no "${id.toUpperCase()}".` : '';
  }

  function checkEvent(text, game, room) {
    const value = text.trim(), [first = ''] = value.split(/\s+/), target = destination(value, game);
    if (!value) return '';
    if (text !== text.trimStart()) return 'Remove the space at the start. The game reads the first letter to see what to do.';
    if (game === 'scn') {
      if (!/^(unlock|skip|h.+|m.+|s.+)$/i.test(value) && !SPONGE.test(value) && !/^[a-z]{3}$/i.test(value)) return `"${value}" is not an action the game knows. A dialogue has three letters, and a scene looks like c1l2s3p1.`;
      if (/^h/i.test(value) && OMTSceneText.missing('comment', value)) return `The comments and help dialogue files have no "${value}".`;
      if (!target && lost(value, room)) return lost(value, room);
    } else {
      if (!EVENTS.stoo.includes(first.toLowerCase())) return `"${first}" is not an action in this game.`;
      if (['scene', 'script', 'movie', 'sound', 'door', 'points', 'user', 'function'].includes(first.toLowerCase()) && !value.includes(' ')) return `"${first}" needs another word after it.`;
      if (value.split(/\s+/).length > 5) return 'The game only reads the first five words.';
    }
    if (game === 'scn' && /s\d\d/i.test(target?.name ?? '')) return `The game only reads one digit after the s correctly. In ${target.name} the player always arrives at start point 1.`;
    const script = scriptOf(value, game), lostPoint = script && OMTSceneWorld.scriptExits(script, game, room).find(({ name, point }) => {
      const known = point && OMTSceneWorld.room(game, name);
      return known?.points && !known.points.has(point);
    });
    if (lostPoint) return `The script ${script} opens ${lostPoint.name} at start point ${lostPoint.point}, but that start point is not set.`;
    if (target?.point) {
      const room = OMTSceneWorld.room(game, target.name);
      if (target.point > (game === 'scn' ? 10 : 5)) return game === 'scn' ? 'A scene only has 10 start points.' : 'The player can only appear at start points 1 to 5.';
      if (room?.points && !room.points.has(target.point)) return `${target.name} has no start point ${target.point}. Add it in that scene's start points.`;
    }
    return '';
  }

  function checkCondition(text, game, room) {
    const { parts } = split(text, game);
    if (game === 'scn') {
      const odd = parts.find(({ words: [word] }) => !/^(touching|debug|zero|0|xxxx|s.+|i.+)$/i.test(word) && !SPONGE.test(word) && !/^(\d{3})?[a-z]{3}$/i.test(word));
      return odd ? `"${odd.words[0]}" is not a condition the game knows.` : parts.filter(({ words: [word] }) => !/^(s.+|i.+)$/.test(word)).map(({ words: [word] }) => lost(word, room)).find(Boolean) ?? '';
    }
    const short = parts.find(({ words, size }) => words.length < size);
    if (short) return `"${short.words[0]}" needs ${short.size === 3 ? 'two more words' : 'another word'} after it.`;
    return '';
  }

  const check = (mode, text, game, room) => game === 'scn3' ? OMTSceneBFBBCommands.check(text, mode) : mode === 'event' ? checkEvent(text, game, room) : checkCondition(text, game, room);
  const explain = (mode, text, game, room, menu) => game === 'scn3' ? OMTSceneBFBBCommands.describe(text, mode) : mode === 'event' ? describe(text, game, room, menu) : describeCondition(text, game, room);

  function choices(kind, scene, room) {
    if (kind === 'dialogue' || kind === 'comment') return OMTSceneText.list(kind, room);
    if (kind === 'thing') return [...new Set([...OMTSceneWorld.list('thing', scene.game).filter(name => /^i/i.test(name)), ...scene.elements.filter(({ tag, name }) => tag === 'ITEM' && name).map(({ name }) => name)])];
    if (kind === 'script' && scene.game === 'scn') return OMTSceneWorld.list(kind, scene.game).filter(name => /^s/i.test(name));
    if (kind === 'movie' && scene.game === 'scn') return OMTSceneWorld.list(kind, scene.game).filter(name => /^m/i.test(name));
    return kind && kind !== 'number' ? OMTSceneWorld.list(kind, scene.game) : [];
  }

  const options = (kind, scene, room) => choices(kind, scene, room).map(value => Object.assign(document.createElement('option'), { value, label: kind === 'dialogue' || kind === 'comment' ? `${value} ${OMTSceneText.quote(kind, value, room, 60)}` : value }));

  function open(mode, text, scene, room) {
    const { game } = scene, list = game === 'scn3' ? OMTSceneBFBBCommands[mode === 'event' ? 'actions' : 'conditions'] : (mode === 'event' ? ACTIONS : CONDITIONS)[game], adding = mode === 'condition' && game !== 'scn3' && Boolean(text.trim());
    const $ = id => document.getElementById(id), dialog = $('stepDialog'), select = $('stepList'), args = $('stepArgs');
    const make = (tag, props) => Object.assign(document.createElement(tag), props);
    let inputs = [];
    const current = () => list[Number(select.value)];
    const step = () => {
      const item = current(), values = inputs.map(input => input.value.trim().replace(/\s+/g, ''));
      if (!item || item.args.some((arg, i) => !arg.optional && !values[i])) return '';
      const written = item.write ? item.write(values) : [item.name, ...values].filter(Boolean).join(' ');
      return (mode === 'condition' && $('stepNot').checked ? '!' : '') + written;
    };
    const preview = () => {
      const added = step(), joiner = game !== 'stoo' && $('stepJoin').value === 'or' ? ' or ' : ' ', result = added && adding ? text.trim() + joiner + added : added;
      $('stepPreview').textContent = result || 'Fill in the fields above.';
      $('stepAdd').disabled = !result;
    };
    const showItem = () => {
      const item = current();
      $('stepAbout').textContent = item?.about ?? '';
      inputs = [];
      args.replaceChildren(...(item?.args ?? []).map((arg, i) => {
        const label = make('label', { textContent: arg.name + (arg.optional ? ' (optional)' : '') });
        const input = arg.options ? make('select', {}) : make('input', arg.kind === 'number' ? { type: 'number', step: 1 } : { type: 'text', maxLength: OMTSceneFormat.LIMIT, placeholder: arg.hint ? `For example ${arg.hint}` : '' });
        if (arg.options) input.append(...arg.options.map(([value, name]) => new Option(name, value)));
        const known = arg.options ? [] : options(arg.kind, scene, room);
        if (known.length) {
          const list = make('datalist', { id: `stepOptions${i}` });
          list.append(...known);
          input.setAttribute('list', list.id);
          label.append(list);
        }
        input.oninput = preview;
        inputs.push(input);
        label.append(input);
        return label;
      }));
      preview();
    };
    const fill = () => {
      const words = $('stepSearch').value.toLowerCase().split(/\s+/), groups = new Map();
      list.forEach((item, i) => {
        if (!words.every(word => `${item.group} ${item.name} ${item.title} ${item.about}`.toLowerCase().includes(word))) return;
        if (!groups.has(item.group)) groups.set(item.group, make('optgroup', { label: item.group }));
        groups.get(item.group).append(new Option(item.title, i));
      });
      select.replaceChildren(...groups.values());
      select.selectedIndex = 0;
      showItem();
    };
    $('stepTitle').textContent = mode === 'event' ? 'Choose an action' : game === 'scn3' ? 'Choose a condition' : 'Add a condition';
    $('stepAdd').textContent = mode === 'event' ? 'Use this action' : game === 'scn3' ? 'Use this condition' : 'Add';
    $('stepLogic').hidden = mode === 'event';
    $('stepNot').checked = false;
    $('stepJoin').value = / or /i.test(text) ? 'or' : 'and';
    $('stepJoin').disabled = / or /i.test(text);
    $('stepJoin').closest('label').hidden = !adding || game === 'stoo';
    $('stepSearch').value = '';
    $('stepSearch').oninput = fill;
    $('stepNot').onchange = $('stepJoin').onchange = preview;
    select.onchange = showItem;
    fill();
    dialog.returnValue = '';
    $('stepAdd').onclick = () => dialog.close($('stepPreview').textContent);
    $('stepCancel').onclick = () => dialog.close('');
    dialog.showModal();
    return new Promise(resolve => dialog.addEventListener('close', () => resolve(dialog.returnValue || null), { once: true }));
  }

  const strings = element => Object.entries(element).filter(([key, value]) => key !== 'tag' && typeof value === 'string' && value).map(([, value]) => value);

  return { open, check, explain, destination, scriptOf, choices, options, strings, facing };
})();
