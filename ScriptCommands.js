const ScriptCommands = (() => {
  const GAMES = {
    sb4: { title: 'The SpongeBob SquarePants Movie', word: 63, line: 255 },
    sb5: { title: 'SpongeBob: Lights, Camera, Pants!', word: 63, line: 255 },
    car: { title: 'Cars', word: 63, line: 255 },
    brt: { title: 'Bratz: Rock Angelz', word: 63, line: 255 },
    sb2: { title: 'SpongeBob: Employee of the Month', word: 31, line: 255, lines: 50, tabs: true },
    sd2: { title: 'Scooby-Doo 2: Monsters Unleashed', word: 31, line: 255, lines: 100, tabs: true },
    bfbb: { title: 'Battle for Bikini Bottom (PC)', word: 31, line: 255, lines: 50, tabs: true },
    ...Object.fromEntries(Object.entries(ScriptNighty.TITLES).map(([game, title]) => [game, { title, word: ScriptNighty.LINE, line: ScriptNighty.LINE }]))
  };
  const number = (name, value = '', optional = false) => ({ name, kind: 'number', value, optional });
  const word = (name, kind = 'word', optional = false, hint = '') => ({ name, kind, optional, hint });
  const pick = (name, ...options) => ({ name, kind: 'pick', options });
  const SWITCH = pick('Switch', ['on', 'On'], ['off', 'Off']);
  const PLACE = [number('Left / right', 0), number('Far / near', 0)], SQUARE = [number('Square across', 1), number('Square away', 1)];
  const command = (group, name, title, about, args = [], literal = '') => ({ group, name, title, about, args, literal });

  const SB2 = [
    command('Characters', 'setchar', 'Choose who acts', 'The commands after this one control this character.', [word('Character', 'person')]),
    command('Characters', 'walk', 'Walk to a place', 'Walks to a place in the scene.', PLACE),
    command('Characters', 'run', 'Run to a place', 'Like walking, but faster.', PLACE),
    command('Characters', 'walkgrid', 'Walk to a floor square', 'Walks to a square of the walk grid.', SQUARE),
    command('Characters', 'move', 'Put in a place at once', 'The character appears there without walking.', PLACE),
    command('Characters', 'movey', 'Put at a height at once', 'The character appears at this height.', [number('Up / down', 0)]),
    command('Characters', 'movegrid', 'Put on a floor square at once', 'The character appears on this square of the walk grid.', SQUARE),
    command('Characters', 'rotate', 'Turn', 'Turns to a direction in degrees.', [number('Degrees', 0)]),
    command('Characters', 'anim', 'Play an animation', 'Plays an animation from the model.', [word('Animation'), number('Times', '', true)]),
    command('Characters', 'startanim', 'Start an animation', 'Starts the animation and carries on with the next command.', [word('Animation'), number('Times', '', true)]),
    command('Characters', 'climb', 'Climb', 'The character climbs.', [number('Height', 0)]),
    command('Characters', 'hide', 'Hide', 'Hides a character or an element.', [word('Name', 'person')]),
    command('Characters', 'show', 'Show', 'Shows a hidden character or element.', [word('Name', 'person')]),
    command('Characters', 'shadow', 'Shadow', 'Switches the shadow of the character.', [SWITCH]),
    command('Characters', 'texture', 'Change the look', 'Puts another picture from the .omt file of the character on the whole character.', [word('Character', 'person'), word('Name of the picture')]),
    command('Characters', 'attach', 'Hold an item', 'Fastens an item to a bone of the character.', [word('Item', 'thing'), word('Bone of the character'), word('Bone of the item', 'word', true)]),
    command('Characters', 'detach', 'Let go of the item', 'The character lets go of the item.'),
    command('Characters', 'hideattach', 'Hide the held item', 'Hides the item in the hands of the character.'),
    command('Characters', 'showattach', 'Show the held item', 'Shows the item in the hands of the character.'),
    command('Characters', 'terrain', 'Stay on the floor', 'Off lets the character leave the height of the floor.', [SWITCH]),
    command('Characters', 'swapchar', 'Swap SpongeBob and SpongeBob with a helmet', 'Swaps the characters sb and sbhelm.'),
    command('Characters', 'save', 'Remember the character', 'Remembers where the character is, for the next visit to the scene.'),
    command('Talking', 'talk', 'Start a dialogue', 'Three letters from the dialogue file of the scene.', [word('Dialogue', 'dialogueId', false, 'AAA')]),
    command('Talking', 'narrate', 'Start a dialogue as a narrator', 'Three letters from the dialogue file of the scene.', [word('Dialogue', 'dialogueId', false, 'AAA')]),
    command('Talking', 'comment', 'Say a comment', 'The character says a line from the comments file.', [word('Comment', 'commentId', false, 'h121a')]),
    command('Order', 'wait', 'Wait for the command before', 'Waits until the command before is finished.'),
    command('Order', 'idle', 'Wait a while', 'Waits before the next command.', [number('Seconds', 1)]),
    command('Order', 'skipif', 'Skip two commands if', 'When the condition is true, the next two commands are skipped.', [word('Condition', 'condition', false, 'its1')]),
    command('Order', 'exitif', 'Stop if', 'When the condition is true, the script stops here.', [word('Condition', 'condition', false, 'its1')]),
    command('Order', 'loop', 'Start again', 'Goes back to the first command. Use "Stop if" above it to get out.'),
    command('Order', 'script', 'Continue with another script', 'Runs another script from the scripts folder instead of the rest of this one.', [word('Script', 'script')]),
    command('Order', 'undo', 'Forget a script', 'Forgets that this script has been run.', [word('Script', 'script')]),
    command('Order', 'control', 'Player control', 'On lets the player walk and click while the script runs. Off makes the player wait.', [SWITCH]),
    command('Scene', 'switch', 'Go to another scene', 'Opens another scene, such as c1l2s1.', [word('Scene', 'scene')]),
    command('Scene', 'movie', 'Play a movie', 'Plays a BIK file from the movies folder.', [word('Movie', 'movie')]),
    command('Scene', 'setdoor', 'Choose the door', 'Makes the click area with this name the door that is used by the "door" animation of the character.', [word('Click area')]),
    command('Scene', 'block', 'Block a floor square', 'Nobody can walk on this square any more.', SQUARE),
    command('Scene', 'unblock', 'Open a floor square', 'This square can be walked on again.', SQUARE),
    command('Scene', 'checkgrid', 'Go to the floor at a height', 'If the character is not at this height, the character goes there first.', [number('Up / down', 0)]),
    command('Inventory', 'add', 'Give an item to the player', 'Adds an item to the inventory.', [word('Item', 'thing')]),
    command('Inventory', 'unlock', 'Show that something was unlocked', 'Shows the item model its1 spinning on the screen.'),
    command('Inventory', 'video', 'Show that a movie was unlocked', 'Shows the item model ivt1 spinning on the screen.'),
    command('Sound', 'sound', 'Play a sound', 'Plays a sound from the sound files.', [word('Sound'), { ...pick('Side', ['', 'Both'], ['left', 'Left'], ['right', 'Right']), optional: true }]),
    command('Picture', 'transition', 'Curtain', 'Covers or shows the scene.', [pick('Curtain', ['close', 'Close'], ['open', 'Open'], ['out', 'Out'], ['in', 'In'])]),
    command('Picture', 'letterbox', 'Black bars', 'Black bars above and below the scene. When the player skips the script, the game jumps to the command that closes the bars.', [pick('Bars', ['open', 'Open'], ['close', 'Close'], ['init', 'There at once'])]),
    command('Picture', 'sparkle', 'Sparkle', 'Shows a sparkle on the screen.', [number('Across the screen', 320), number('Down the screen', 240)]),
    command('Picture', 'anim2d', 'Play a 2D animation', 'Plays a 2D animation of the scene.', [word('2D animation')]),
    command('Picture', 'shake', 'Shake', 'Shakes the 2D objects and 2D animations of the scene for a moment.'),
    command('Picture', 'blending', 'See-through drawing', 'Switches see-through drawing.', [SWITCH]),
    command('Sound', 'skip', 'Next song', 'Plays the next song from the music file of the chapter.'),
    command('Minigames', 'slots', 'Slot machine', 'A step of the slot machine.', [pick('Step', ['init', 'Get ready'], ['spin', 'Spin'])]),
    command('Minigames', 'maze', 'Maze', 'A step of the maze.', [number('Number', 1)]),
    command('Minigames', 'phone', 'Phone', 'Presses a button of the phone, from 1 to 11.', [number('Button', 1)]),
    command('Minigames', 'darts', 'Darts', 'A step of the darts game, 1 or 2.', [number('Step', 1)]),
    command('Minigames', 'kickit', 'Kick the ball', 'The character kicks the ball.'),
    command('Minigames', 'goal', 'Goal', 'Scores a goal, with cheering.'),
    command('Minigames', 'shock', 'Electric shock', 'Shows the electric shock on the player.')
  ];

  const PLAYERS = ['Scooby', 'Shaggy', 'Velma', 'Fred', 'Daphne'], OPTIONS = ['Story movies in chosen minigames', 'Music', 'Captions', 'Sound', 'Saved player', 'Chosen minigame'];
  const listed = (name, titles) => pick(name, ...titles.map((title, i) => [String(i), title]));
  const TIMES = number('Times', '', true), WHICH = number('Which one, if there are several', '', true);
  const RUN = { ...pick('Speed', ['', 'Walk'], ['run', 'Run']), optional: true };
  const SPEAKER = word('Who talks', 'person', true), SOUNDS = [word('Sound'), word('Sound file', 'soundFile', true), SPEAKER];
  const SD2 = [
    command('Characters', 'setchar', 'Choose who acts', 'The commands after this one control this character.', [word('Character', 'person'), WHICH]),
    command('Characters', 'walk', 'Walk to a place', 'Walks to a place in the scene and waits until the character arrives.', PLACE),
    command('Characters', 'run', 'Run to a place', 'Like walking, but faster.', PLACE),
    command('Characters', 'walkgrid', 'Walk to a floor square', 'Walks to a square of the walk grid and waits until the character arrives.', [...SQUARE, RUN]),
    command('Characters', 'startwalk', 'Walk to a floor square without waiting', 'Starts walking and carries on with the next command.', [...SQUARE, RUN]),
    command('Characters', 'rotate', 'Turn', 'Turns to a direction in degrees and waits.', [number('Degrees', 0)]),
    command('Characters', 'rotate', 'Turn towards the player', 'Turns towards the player and waits.', [], 'rotate player'),
    command('Characters', 'anim', 'Play an animation', 'Plays an animation from the model and waits. With 0 times, the script carries on.', [word('Animation'), TIMES]),
    command('Characters', 'startanim', 'Start an animation', 'Starts the animation and carries on with the next command.', [word('Animation'), TIMES]),
    command('Characters', 'show', 'Show', 'Shows a hidden character or element.', [word('Name', 'person'), WHICH]),
    command('Characters', 'hide', 'Hide', 'Hides a character or an element.', [word('Name', 'person'), WHICH]),
    command('Characters', 'clothing', 'Change clothes', 'Uses models\\items\\(clothing)_model.', [word('Character', 'person'), word('Clothing', 'thing'), number('Number', 1)]),
    command('Characters', 'animtex', 'Play pictures on a model', 'Shows the pictures (name)01, (name)02 and so on after each other on the model, and waits until the last one.', [word('Name', 'person'), number('Number of pictures', 2), number('Seconds for each picture', 0.1)]),
    command('Characters', 'terrain', 'Stay on the floor', 'Off lets the character leave the height of the floor.', [SWITCH]),
    command('Talking', 'caption', 'Say a line with a caption', 'Plays a voice line and shows its caption. The number chooses the line of the caption file, and the first line is 0. Two digits choose one at random: 1-4 starts at line 1 and picks from 4 lines.', [word('Voice line'), word('Caption number', 'captionId', false, '0'), SPEAKER]),
    command('Talking', 'startcaption', 'Start a line with a caption', 'Like the command above, but the caption stays until "Hide the caption".', [word('Voice line'), word('Caption number', 'captionId', false, '0'), SPEAKER]),
    command('Talking', 'endcaption', 'Hide the caption', 'Ends the caption of "Start a line with a caption".'),
    command('Order', 'idle', 'Wait a while', 'Waits before the next command.', [number('Seconds', 1)]),
    command('Order', 'if', 'Only if', 'The next command only runs when the condition is true.', [word('Condition', 'condition', false, 'completed 3')]),
    command('Order', 'skipif', 'Skip if', 'The next command is skipped when the condition is true.', [word('Condition', 'condition', false, 'completed 3')]),
    command('Order', 'exitif', 'Stop if', 'When the condition is true, the script stops here.', [word('Condition', 'condition', false, 'completed 3')]),
    command('Order', 'loop', 'Start again', 'Goes back to the first command. Use "Stop if" above it to get out.'),
    command('Order', 'script', 'Continue with another script', 'Runs another script from the scripts folder.', [word('Script', 'script')]),
    command('Order', 'control', 'Player control', 'On lets the player walk and click while the script runs. Off makes the player wait.', [SWITCH]),
    command('Order', 'abort', 'Where skipping goes', 'When the player skips the script, the game goes to this scene.', [word('Scene', 'scene')]),
    command('Order', 'interactive', 'Forget the first skip scene', 'The game can set its own scene for skipping, which is used before the one from "Where skipping goes". This clears it.'),
    command('Memory', 'condition', 'Remember a value', 'Stores a number that conditions can check later.', [word('Name', 'word', false, 'outfit'), number('Value', 1)]),
    command('Scene', 'scene', 'Go to another scene', 'Opens another scene. When the script was started with an extra word, that scene is opened instead.', [word('Scene', 'scene')]),
    command('Scene', 'scene', 'Go to the next scene', 'Opens the scene that comes after this one.', [], 'scene next'),
    command('Scene', 'movie', 'Play a movie', 'Plays a BIK file.', [word('Movie', 'movie')]),
    command('Scene', 'block', 'Block a floor square', 'Nobody can walk on this square any more.', SQUARE),
    command('Scene', 'unblock', 'Open a floor square', 'This square can be walked on again.', SQUARE),
    command('Scene', 'unload', 'Load the next scene again', 'The next scene is loaded from the start, even if the game still has it in its memory.'),
    command('Scene', 'door', 'Open a door', 'Opens the door with this name.', [word('Door')]),
    command('Scene', 'exit', 'Exit the game', 'Starts the exit from the game.'),
    command('Scene', 'showdesc', 'Show the description', 'Shows the name on hover as a message for a moment. Only works in minigame scenes.'),
    command('Sound', 'sound', 'Play a sound', 'Plays a sound and carries on. Without a sound file, the game uses the one of the room, which has the name of the scene without its last two characters. The character who talks moves the mouth until the sound ends.', SOUNDS),
    command('Sound', 'syncsound', 'Play a sound and wait', 'Plays a sound and waits.', SOUNDS),
    command('Sound', 'queuesound', 'Play a sound after the last one', 'Starts when the last "Play a sound" is finished.', SOUNDS),
    command('Picture', 'letterbox', 'Black bars', 'Puts black bars above and below the scene.', [], 'transition letterbox'),
    command('Picture', 'transition', 'Curtain', 'Covers or shows the scene and waits.', [pick('Curtain', ['close', 'Close'], ['open', 'Open'], ['closehalf', 'Close halfway'], ['openhalf', 'Open halfway'], ['wipeon', 'Wipe to black'], ['wipeoff', 'Wipe away the black'], ['black', 'Black at once'])]),
    command('Picture', 'transition', 'Curtain of the next scene', 'Chooses the curtain that is used when the next scene opens.', [number('Number', 1)], 'transition nextscene'),
    command('Picture', 'scroll', 'Move the view', 'Moves the view. In a minigame it is centred on this point of the screen.', [number('Across', 0), number('Down', 0)]),
    command('Picture', 'scroll', 'Move the view back', 'Undoes the last "Move the view".', [], 'scroll back'),
    command('Picture', 'fade', 'Fade a 2D element', 'Fades a 2D element of the scene and waits.', [word('2D element')]),
    command('Picture', 'anim2d', 'Play a 2D animation', 'Plays one 2D animation, or two at the same time.', [word('2D animation'), word('Second 2D animation', 'word', true)]),
    command('Picture', 'blending', 'See-through drawing', 'Switches see-through drawing.', [SWITCH]),
    command('Minigames', 'points', 'Give points', 'Gives points in the middle of the screen. Only works in minigame scenes.', [number('Points', 100)]),
    command('Minigames', 'damage', 'Hurt the player', 'Tells the minigame that the player was hurt.'),
    command('Minigames', 'win', 'Win', 'Wins the minigame.'),
    command('Minigames', 'need', 'Say how many are needed', 'Shows the message about how many are needed.', [number('Number', 1)]),
    command('Minigames', 'function', 'Call a minigame function', 'What the numbers do depends on the minigame.', [number('First number', 0), number('Second number', '', true)]),
    command('Minigames', 'ranking', 'Show the ranking', 'Opens the window of a game that was won.'),
    command('Minigames', 'code', 'Show the code', 'Opens the window with a code.'),
    command('Minigames', 'clue', 'Get the clue', 'Handles the clue without showing it.'),
    command('Minigames', 'clue', 'Show the clue', 'Shows the clue to the player.', [], 'clue show'),
    command('Settings', 'options', 'Change an option', '0 is off and 1 is on.', [listed('Option', OPTIONS), number('Value', 1)]),
    command('Settings', 'user', 'Choose a saved player', 'Chooses whose saved game is used.', [listed('Saved player', PLAYERS)])
  ];

  const MINIGAMES = ['l4g1 putting shapes in place', 'l4g2 costume puzzle', 'l6g1 trapdoors', 'l6g2 running and jumping', 'l6g3 shooting monsters', 'l3g1 dressing up', 'l3g2 running and jumping', 'l3g3 dancing', 'l7g1 mine cart', 'l8g1 mixing potions', 'l7g3 sledge', 'l5g1 repairing electronics', 'l9g2 running and jumping', 'l7g4 jousting', 'l7g2 running and jumping', 'l8g3 wheels', 'l8g4 pods', 'l8g2 running and jumping'];
  const condition = (group, name, title, about, args = [], write = values => [name, ...values].join(' ')) => ({ group, name, title, about, args, write });
  const alone = ([value]) => value;
  const CONDITIONS = {
    sb2: [
      condition('Progress', 'script', 'A script has been run', 'True after the script has been used.', [word('Script', 'script', false, 'scustomer')], alone),
      condition('Progress', 'visited', 'A scene has been visited', 'True after the player has been in the scene.', [word('Scene', 'scene', false, 'c1l2s1')], alone),
      condition('Progress', 'heard', 'A dialogue has been heard', 'Three letters for a dialogue in this scene, or three numbers and three letters for another scene. 121CAA is dialogue CAA in chapter 1, level 2, scene 1.', [word('Dialogue', 'word', false, '121CAA')], alone),
      condition('Player', 'item', 'The player has an item', 'The name of the item, which starts with an i.', [word('Item', 'thing', false, 'ikp6')], alone),
      condition('Player', 'touching', 'The player is there', 'True when the player has walked to the place.'),
      condition('Other', 'zero', 'Never', 'Never true.'),
      condition('Other', 'debug', 'Cheats are on', 'Only true in the debug mode of the developers.')
    ],
    sd2: [
      condition('Progress', 'completed', 'A minigame is completed', 'True when the player has won this minigame.', [listed('Minigame', MINIGAMES)]),
      condition('Progress', 'played', 'A minigame has been played', 'True when the player has played this minigame.', [listed('Minigame', MINIGAMES)]),
      condition('Progress', 'level', 'Level', 'Compares the level of the minigame.', [number('Number', 1)]),
      condition('Progress', 'score', 'Score is at least', 'True when the score of the minigame is this high or higher.', [number('Score', 1)]),
      condition('Player', 'from', 'Came from a scene', 'True when the player came from this scene.', [word('Scene', 'scene')]),
      condition('Player', 'player', 'Player is', 'True when the minigame is played with this character.', [word('Name', 'person')]),
      condition('Player', 'user', 'The saved player is', 'True when this saved player is chosen.', [listed('Saved player', PLAYERS)]),
      condition('Other', 'variable', 'A remembered value is', 'Compares a value that was stored with "Remember a value".', [word('Name', 'word', false, 'outfit'), number('Value', 1)], values => values.join(' ')),
      condition('Other', 'options', 'An option is', 'Compares one of the options of the game. 0 is off and 1 is on.', [listed('Option', OPTIONS), number('Value', 1)]),
      condition('Other', 'cinematics', 'Movies are on', 'Always true in the story. When a minigame was chosen from the menu, it is only true if the story movies are switched on there.'),
      condition('Other', 'zero', 'Never', 'Never true.'),
      condition('Other', 'debug', 'Cheats are on', 'Only true in the debug mode of the developers.')
    ]
  };
  const BFBB_CONDITIONS = [
    condition('Progress', 'completed', 'A minigame is completed', 'Checks the saved result of a minigame.', [number('Minigame', 0), number('Value', 0)]),
    condition('Progress', 'level', 'Level', 'Compares the level of the minigame.', [number('Number', 1)]),
    condition('Progress', 'result', 'Minigame result', 'Compares the result of the last minigame with a number.', [number('Result', 1)]),
    condition('Progress', 'condition', 'Minigame condition', 'Asks the code of the minigame. What the numbers mean depends on the minigame.', [number('First number', 0), number('Second number', '', true)]),
    condition('Player', 'from', 'Came from a scene', 'True when the player came from this scene.', [word('Scene', 'scene')]),
    condition('Player', 'user', 'The saved player is', 'True when this saved player is chosen.', [number('Saved player', 0)]),
    condition('Other', 'options', 'An option is', 'Compares one of the options of the game with a value.', [number('Option', 1), number('Value', 1)]),
    condition('Other', 'zero', 'Never', 'Never true.'),
    condition('Other', 'demo', 'Demo mode', 'Never true in this version of the game.'),
    condition('Other', 'debug', 'Cheats are on', 'Never true in this version of the game.')
  ];
  const SIZES = { first: 1, cinematics: 1, debug: 1, zero: 1, 0: 1, options: 3 };

  function parts(text, game) {
    const words = text.trim().split(/\s+/).filter(Boolean), found = [];
    for (let i = 0; i < words.length;) {
      if (/^(or|and)$/i.test(words[i])) {
        i++;
        continue;
      }
      const not = words[i][0] === '!', name = words[i].replace(/^!/, ''), size = game === 'sb2' ? 1 : SIZES[name.toLowerCase()] ?? 2;
      found.push({ not, size, words: [name, ...words.slice(i + 1, i + size)] });
      i += size;
    }
    return found;
  }

  function say(words, game) {
    const [first, second = '', third = ''] = words, name = first.toLowerCase(), titled = (list, value) => list[Number(value)] ?? value;
    if (game === 'bfbb' && name === 'result') return `the minigame result is ${second}`;
    if (game === 'bfbb' && name === 'demo') return 'the game is a demo';
    if (game === 'bfbb' && name === 'completed') return `the minigame ${second} is completed with the value ${third}`;
    if (game === 'bfbb' && name === 'user') return `the saved player is ${second}`;
    if (game === 'bfbb' && name === 'options') return `option ${second} is ${third}`;
    if (game === 'bfbb' && name === 'condition') return `the minigame says yes to ${second}${third ? ` and ${third}` : ''}`;
    if (name === 'zero' || name === '0') return 'never';
    if (name === 'debug') return 'cheats are on';
    if (game === 'sb2') {
      if (name === 'touching') return 'the player is there';
      if (/^c\d/i.test(first)) return `the scene ${first} has been visited`;
      if (/^s/i.test(first) && first !== first.toUpperCase()) return `the script ${first} has been run`;
      if (/^i/i.test(first) && first !== first.toUpperCase()) return `the player has ${first}`;
      return `the dialogue ${first} has been heard`;
    }
    const known = {
      completed: `the minigame ${titled(MINIGAMES, second)} is completed`, played: `the minigame ${titled(MINIGAMES, second)} has been played`, level: `the level is ${second}`, score: `the score is at least ${second}`, first: 'it is the first time',
      from: `the player came from ${second}`, player: `the player is ${second}`, user: `the saved player is ${titled(PLAYERS, second)}`, options: `the option "${titled(OPTIONS, second)}" is ${third}`, cinematics: 'movies are on'
    };
    return known[name] ?? `the value ${first} is ${second}`;
  }

  // Battle for Bikini Bottom reads one condition of up to three words and has no "and" or "or".
  function single(text) {
    const [first = '', ...values] = text.trim().split(/\s+/), name = first.replace(/^!/, '');
    return { not: first[0] === '!', name, values, item: BFBB_CONDITIONS.find(item => item.name === name.toLowerCase()) };
  }

  function checkSingle(text) {
    const { name, values, item } = single(text);
    if (!name || name === '0' && !values.length) return '';
    if (!item) return `"${name}" is not a condition the game knows, so it is never true.`;
    if (item.args.some((arg, i) => !arg.optional && !values[i])) return `"${name}" needs another word after it.`;
    return values.length > item.args.length ? `The game only reads the first condition, so "${values.slice(item.args.length).join(' ')}" does nothing.` : '';
  }

  function explain(text, game) {
    if (game === 'bfbb') {
      const { not, name, values, item } = single(text);
      if (text.trim() === '0') return 'Always true.';
      return name && !checkSingle(text).endsWith('after it.') && item ? `True when ${not ? 'it is not the case that ' : ''}${say([name, ...values.slice(0, item?.args.length ?? 0)], game)}.` : '';
    }
    const found = parts(text, game);
    return found.length ? `True when ${found.map(({ not, words }) => `${not ? 'it is not the case that ' : ''}${say(words, game)}`).join(game !== 'sd2' && / or /i.test(text) ? ', or ' : ', and ')}.` : '';
  }

  function checkCondition(text, game) {
    if (game === 'bfbb') return checkSingle(text);
    const found = parts(text, game);
    if (game === 'sb2') {
      const odd = found.find(({ words: [name] }) => !/^(touching|debug|zero|0|xxxx|s.+|i.+|c\dl\ds\d+|(\d{3})?[a-z]{3})$/i.test(name));
      return odd ? `"${odd.words[0]}" is not a condition the game knows.` : '';
    }
    const short = found.find(({ words, size }) => words.length < size);
    if (short) return `"${short.words[0]}" needs ${short.size === 3 ? 'two more words' : 'another word'} after it.`;
    if (found.some(({ words: [name] }) => name.toLowerCase() === 'first')) return '"first" is never true in a script. It only works in scenes.';
    return '';
  }

  // Nighty Nightmare and Avatar have levels and their own script language.
  const inLevels = ScriptNighty.isGame;
  const lists = new Map(), builtins = new Map(), others = new Map(), names = new Map();
  const OLDER = [...SD2, ...SB2.filter(({ name }) => !SD2.some(other => other.name === name))];
  // The commands that the script interpreter in sb3.exe compares with.
  const BFBB_NAMES = new Set('caption startcaption transition setchar idle scene rotate walk walkgrid anim startanim startwalk sound anim2d if skipif hide show clothing script syncsound queuesound fade climb run movie unload loop exitif blending terrain block unblock control'.split(' '));
  const BFBB = [
    ...OLDER.filter(item => BFBB_NAMES.has(item.name) && !['rotate player', 'transition letterbox'].includes(item.literal)).map(item => {
      if (item.name === 'clothing') return { ...item, about: 'Uses models\\people\\(character)\\(clothing)_model.', args: [item.args[0], word('Clothing')] };
      if (['setchar', 'show', 'hide'].includes(item.name)) return { ...item, args: item.args.slice(0, 1) };
      if (item.name === 'transition' && !item.literal) return { ...item, args: [pick('Curtain', ['close', 'Close'], ['open', 'Open'], ['closehalf', 'Close halfway'], ['openhalf', 'Open halfway'], ['black', 'Black'])] };
      return item;
    }),
    command('Picture', 'transition', 'Black bars', 'Shows letterbox bars.', [], 'transition letterbox'),
    command('Characters', 'moveto', 'Move to a position immediately', 'Places the character at the given coordinates.', [...PLACE, number('Height', '', true)]),
    command('Characters', 'newwalk', 'Set walking animation', 'Changes the walking animation.', [word('Animation')]),
    command('Characters', 'newrun', 'Set running animation', 'Changes the running animation.', [word('Animation')]),
    command('Characters', 'pauseanim', 'Pause an animation', 'Pauses the named animation.', [word('Animation')]),
    command('Picture', 'scroll', 'Move the view', 'Moves the view sideways and waits. A number below 0 moves it the other way.', [number('Across', 0)]),
    command('Sound', 'stop', 'Stop a sound', 'Stops the sound with this name.', [word('Sound')]),
    command('Minigames', 'function', 'Call a minigame function', 'What the numbers do depends on the minigame.', [number('First number', 0), number('Second number', '', true)]),
    command('Settings', 'options', 'Change an option', 'Sets an option of the game to a value.', [number('Option', 1), number('Value', 1)]),
    command('Settings', 'user', 'Choose a saved player', 'Chooses whose saved game is used.', [number('Saved player', 0)]),
    command('Scene', 'exit', 'Exit the game', 'Starts the exit from the game.')
  ];
  function commands(game) {
    if (!lists.has(game)) {
      const base = { sb2: SB2, sd2: SD2, bfbb: BFBB }[game] ?? (inLevels(game) ? ScriptNighty.commandsOf(game) : null) ?? SceneScript.COMMANDS.filter(item => SceneScript.allowed(item, game));
      const sceneCommands = ['sb4', 'sb5', 'car', 'brt'].includes(game);
      const forms = base.map(item => {
        const args = item.args.map(arg => {
          const optional = sceneCommands && (['anim', 'anima'].includes(item.name) && arg.name === 'Number' ||
            ['scene', 'location'].includes(item.name) && arg.name === 'Start point');
          return optional ? { ...arg, optional: true } : arg;
        });
        if (sceneCommands && ['show', 'hide'].includes(item.name) && args.length === 1) args.push(number('Which one, if there are several', '', true));
        if (game === 'sb2' && item.name === 'add') args.push(word('Display name', 'word', true));
        if (game === 'sb2' && item.name === 'letterbox') args[0] = pick('Bars', ['open', 'Open'], ['close', 'Close'], ['init', 'There at once'], ['in', 'In'], ['out', 'Out']);
        return { ...item, args };
      });
      const blinkSwitch = { ...pick('Switch', ['', 'Default'], ['on', 'On'], ['off', 'Off'], ['1', 'On (1)'], ['0', 'Off (0)']), optional: true };
      // Not in the EXE of sb2, sd2, bfbb, sb4 or car. The other games have not been checked.
      if (['sb5', 'brt'].includes(game)) forms.push(command('Characters', 'blinking', 'Set blinking', 'Controls the character’s blinking.', [blinkSwitch]),
        command('Characters', 'blink', 'Blink', 'Makes the character blink.', [word('Value', 'word', true)]));
      if (sceneCommands) {
        for (const name of ['anim', 'anima']) {
          const original = forms.find(item => item.name === name);
          if (original) forms.push({ ...original, args: [original.args[0], original.args[2]] });
        }
        const anima = forms.find(item => item.name === 'anima');
        if (anima) {
          forms.push({ ...anima, args: [number('Number', 1), word('Animation', 'animation')] });
          forms.push({ ...anima, args: [] });
        }
      }
      lists.set(game, forms);
    }
    return lists.get(game);
  }

  const NOTHING = 'The game accepts this command, but does nothing with it.', UNSURE = 'The game uses this command itself. What it does in a script is not fully known.';
  const step = pick('Step', ['init', 'Get ready'], ['play', 'Play']);
  const BUILTIN = {
    juncture: ['Junction', NOTHING], mainloop: ['Main loop', NOTHING], terminate: ['Terminate', NOTHING],
    capture: ['Take the picture of the saved game', 'Takes the small picture that is shown with a saved game.'], cmdepisode: ['Film episode', 'Controls the screen where the film is shown. "exit" leaves it.', [word('Step'), word('Second word', 'word', true)]], quitmenu: ['Leave the menu', 'Closes the menu that is open.'],
    convert: ['Free the taken floor squares', 'Opens the floor squares that were only taken for a while, and remembers it for this scene.'], insert: ['Insert an item', 'Puts an item in the inventory. The game uses this command itself.', [word('Item', 'item')]],
    use: ['Use an item', 'The player starts to use this item. The game uses this command itself.', [word('Item', 'item', true)]], savelast: ['Save as the last game', 'Saves the game under the name "last", for "Continue the last game".'],
    lastgame: ['Continue the last game', 'Fades out and opens the game that was saved last.'], load: ['Open the saved game', 'Goes to the place of the saved game. The game uses this after "lastgame".'], newgame: ['Start a new game', 'Asks the player whether to start a new game, or starts one.'],
    initoptions: ['Prepare the options screen', 'Used by the options screen of the game.'], initload: ['Prepare the screen for saved games', 'Used by the screen where the player chooses a saved game.'],
    removestate: ['Forget a state', 'Removes something the game remembers. "wearing" and a name forget the clothing of that character.', [word('State'), word('Character', 'character', true)]],
    hidecursor: ['Mouse pointer', 'Hides or shows the mouse pointer.', [pick('Pointer', ['true', 'Hide'], ['false', 'Show'])]], setacnum: ['Choose an act', 'Used by the film screens, which mark the acts with checkmark01 to checkmark09.', [number('Number', 1)]],
    resetproptags: ['Set the prop tags again', 'Used by the film screens for the props of the scenes sc01 to sc09.'], games: ['Games menu', 'A step of the menu for playing again.', [step]], fashion: ['Fashion game', 'A step of the fashion game.', [step]], photo: ['Photo game', 'A step of the photo game.', [step]], user: ['Saved players', 'A step of the screen with the saved players.', [step]]
  };

  function namesOf(game) {
    if (!names.has(game)) names.set(game, new Set([...commands(game).map(item => headOf(item)[0].toLowerCase()), ...(SceneScript.OTHER[game] ?? '').split(' ').filter(Boolean)]));
    return names.get(game);
  }

  const nameIn = (line, by) => line.split(by).map(text => text.trim()).find(Boolean)?.replace(/^\uFEFF/, '').toLowerCase() ?? '';
  const ownSeparator = game => GAMES[game].tabs ? '\t' : ' ';

  function separatorOf(line, game) {
    if (inLevels(game)) return ' ';
    const own = ownSeparator(game), other = own === '\t' ? ' ' : '\t', known = namesOf(game);
    if (!line.includes(other) || known.has(nameIn(line, own))) return own;
    return known.has(nameIn(line, other)) || !line.includes(own) && other === '\t' ? other : own;
  }

  function wordsOf(line, game) {
    if (inLevels(game)) return line.split(/[ \t\r]+/).filter(Boolean);
    const separator = separatorOf(line, game), words = line.split(separator === '\t' ? /[\t\0]+/ : / +/).map(text => text.replace(/[\r\0]+$/, '').trim()).filter(text => text !== '');
    return GAMES[game].tabs && separator === ' ' && /^(if|skipif|exitif)$/i.test(words[0]) && words.length > 2 ? [words[0], words.slice(1).join(' ')] : words;
  }

  function builtin(name, game) {
    const key = `${game} ${name}`;
    if (!builtins.has(key)) {
      const [title, about, args = []] = BUILTIN[name] ?? [`Built-in command "${name}"`, UNSURE, []];
      builtins.set(key, command('Used by the game itself', name, title, about, args));
    }
    return builtins.get(key);
  }

  function otherForm(name) {
    if (!others.has(name)) others.set(name, { ...command('Other', name, `The command "${name}" in another form`, 'The game has this command, but the editor does not know this way of using it.', [1, 2, 3, 4].map(i => word(`Word ${i}`, 'word', true))), odd: true });
    return others.get(name);
  }

  const learned = new Map();
  const HINTS = { blinking: 'It probably switches the blinking of the eyes of the character.', blink: 'It probably makes the character blink.' };
  const STATES = [['on', 'On'], ['off', 'Off'], ['true', 'Yes'], ['false', 'No']];

  function fieldFor(value, i) {
    const at = STATES.findIndex(([key]) => key === value.toLowerCase());
    if (at >= 0) return { ...pick(i ? `Switch ${i + 1}` : 'Switch', ...STATES.slice(at < 2 ? 0 : 2, at < 2 ? 2 : 4)), optional: true };
    return word(`${Number.isFinite(Number(value)) ? 'Number' : 'Word'} ${i + 1}`, 'word', true);
  }

  function learn([name, ...values]) {
    const low = name.toLowerCase();
    let args = values.map(fieldFor);
    if (!args.length) args = [low === 'blinking' ? { ...pick('Switch', ['', 'Nothing chosen'], ...STATES.slice(0, 2)), optional: true } : word('Word 1', 'word', true)];
    const key = `${low} ${args.map(arg => arg.name + (arg.options?.[0][0] ?? '')).join()}`;
    if (!learned.has(key)) learned.set(key, { ...command('Other', low, low[0].toUpperCase() + low.slice(1), `This command is not in any of the game programs this editor was made from. ${HINTS[low] ?? 'What it does can only be guessed from its name.'}`, args), learned: true });
    return learned.get(key);
  }

  function near(a, b) {
    if (a === b || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0;
    while (i < a.length && a[i] === b[i]) i++;
    while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
    const left = a.slice(i, a.length - j), right = b.slice(i, b.length - j);
    return left.length <= 1 && right.length <= 1 || left.length === 2 && left === right[1] + right[0];
  }

  const meant = (name, game) => name.length < 4 ? undefined : [...namesOf(game)].find(other => near(name.toLowerCase(), other));

  const restOf = item => item?.args.findIndex(({ rest }) => rest) ?? -1;

  // In Nighty Nightmare and Avatar the last field of some commands is a command itself.
  function folded(item, values) {
    const at = restOf(item);
    return at < 0 || values.length <= at ? values : [...values.slice(0, at), values.slice(at).join(' ')];
  }

  // The command that is run in the end, such as the one after "if".
  function core(line, game) {
    const step = read(line, game), at = restOf(step.item);
    return at >= 0 && step.values[at] ? core(step.values[at], game) : step;
  }

  const headOf = item => (item.literal || item.name).split(' ');
  const optionOf = option => Array.isArray(option) ? option : [option, option];

  function fits(arg, value) {
    if (value === undefined || value === '') return Boolean(arg.optional);
    if (arg.prefix) return value.startsWith(arg.prefix) && Number.isFinite(Number(value.slice(arg.prefix.length)));
    if (arg.kind === 'number') return Number.isFinite(Number(value));
    if (arg.kind === 'pick') return arg.options.some(option => optionOf(option)[0].toLowerCase() === value.toLowerCase());
    return true;
  }

  // In Nighty Nightmare and Avatar a variable or a word of the script can be used instead of a number.
  const suits = (arg, value, game) => fits(arg, value) || inLevels(game) && Boolean(value) && (arg.kind === 'number' || /^param\d$/i.test(value));

  function closest(words, game) {
    const name = words[0].toLowerCase();
    let best = null;
    for (const item of commands(game)) {
      if (item.name.toLowerCase() !== name && headOf(item)[0] !== name) continue;
      const head = headOf(item);
      if (!head.every((part, i) => part === words[i]?.toLowerCase() || name === 'light' && i === 1)) continue;
      const values = folded(item, words.slice(head.length)), exact = values.length <= item.args.length && item.args.every((arg, i) => suits(arg, values[i], game));
      const score = (exact ? 100 : 0) + head.length * 10 + item.args.filter(({ kind }) => kind === 'number' || kind === 'pick').length + (exact && item.args.some(({ prefix }) => prefix) ? 1 : 0);
      if (!best || score > best.score) best = { item, score, exact };
    }
    return best;
  }

  function match(line, game) {
    const words = wordsOf(line, game), name = words[0]?.toLowerCase();
    if (!name) return { words, item: null, exact: false };
    if (inLevels(game) ? /^\s*[*/]/.test(line) : /^\s*(\/\/|#|;|\*|--|')/.test(line)) return { words, item: null, exact: false, note: true };
    const best = closest(words, game);
    if (best) return { words, item: best.item, exact: best.exact };
    if (namesOf(game).has(name)) return { words, item: commands(game).some(item => headOf(item)[0] === name) ? otherForm(name) : builtin(name, game), exact: false };
    const foreign = Object.keys(GAMES).find(other => other !== game && !inLevels(other) && closest(words, other));
    return foreign ? { words, item: closest(words, foreign).item, exact: false, foreign } : { words, item: null, exact: false };
  }

  function build(item, head, values, game, separator = ownSeparator(game)) {
    const kept = [...values];
    while (kept.length && kept.at(-1) === '') kept.pop();
    return [...head, ...kept].join(separator);
  }

  const first = arg => arg.optional ? '' : arg.kind === 'pick' ? optionOf(arg.options[0])[0] : (arg.prefix ?? '') + (arg.value ?? '');
  const start = (item, game) => build(item, headOf(item), item.args.map(first), game);

  function problem(line, game, scripts, self, item = match(line, game).item, loosely = false) {
    const words = wordsOf(line, game), limits = GAMES[game], name = words[0]?.toLowerCase();
    if (!words.length) return '';
    const found = match(line, game);
    if (found.note) return '';
    const similar = (!item || item.learned) && meant(words[0], game);
    if (similar) return `The editor does not know "${words[0]}". Did you mean "${similar}"?`;
    if (loosely && (item?.learned || found.foreign && found.item === item)) return '';
    if (!item || item.learned) return ['sd2', 'bfbb'].includes(game) ? `"${words[0]}" is not a command the editor knows. The game may run it like an action in a scene.` : `"${words[0]}" is not a command the game knows, so it does nothing.`;
    if (found.foreign && found.item === item) return `This is a command of ${GAMES[found.foreign].title}. The game chosen in "Commands of" does not know it.`;
    if (item.odd) return 'The editor does not know this way of using the command.';
    if (loose(line, game)) return limits.tabs ? 'The game needs tabs between the words of this line, not spaces.' : 'The game needs spaces between the words of this line, not tabs.';
    if (limits.tabs && separatorOf(line, game) === '\t' && /^ | $/.test(line.split('\t').find(text => text.trim()) ?? '')) return 'There is a space next to the name of the command, so the game does not know it. Remove the space.';
    if (line.length > limits.line) return `This line is too long. The game reads ${limits.line} characters at most.`;
    const long = words.find(text => text.length > limits.word);
    if (long) return `"${long}" is too long. The limit is ${limits.word} characters.`;
    if (!limits.tabs && !inLevels(game) && /,(\s|$)/.test(line)) return 'Write one command on each line. Commas only work between commands inside a scene.';
    const values = folded(item, words.slice(headOf(item).length)), room = inLevels(game) ? Infinity : limits.tabs ? 4 : 5;
    const empty = item.args.find((arg, i) => !arg.optional && !values[i]);
    if (empty) return `Fill in "${empty.name}".`;
    const wrong = item.args.findIndex((arg, i) => !suits(arg, values[i], game));
    if (wrong >= 0) return `The game may not understand "${values[wrong]}" as "${item.args[wrong].name}".`;
    const asked = item.args.findIndex(({ kind }) => kind === 'condition'), doubt = asked >= 0 && checkCondition(values[asked], game);
    if (doubt) return doubt;
    if (words.length > room) return `The game only reads the first ${room} words of a line.`;
    if (values.length > item.args.length) return 'There are more words here than the game uses for this command.';
    if (restOf(item) >= 0 && values[restOf(item)]) return problem(values[restOf(item)], game, scripts, self, undefined, loosely);
    if (name === 'script' && inLevels(game)) return /^param\d$/i.test(values[0]) || !scripts.length || scripts.some(name => name.toLowerCase() === values[0].toLowerCase()) ? '' : `This level has no script called "${values[0]}", and there is none in CMN\\SCR.`;
    if (name === 'script') {
      const target = values[0].toLowerCase();
      if (!limits.tabs && target === self.toLowerCase()) return 'This script runs itself, and the game would never get to the end of it.';
      if (game === 'sb2' && !/^s/i.test(target)) return 'The name of a script starts with an s in this game.';
      if (scripts.length && !scripts.some(name => name.toLowerCase() === target)) return `There is no script called "${values[0]}" in the mod folder.`;
    }
    if (!limits.tabs && /^(walka?|f?runa?)$/.test(name) && values.length === 2 && values.some(value => Number(value) < -1 || Number(value) > 63)) return 'The floor only has squares from 0 to 63, so the game skips this.';
    return '';
  }

  const loose = (line, game) => separatorOf(line, game) !== ownSeparator(game) && wordsOf(line, game).length > 1 && !(game === 'sd2' && /^(scene|script|movie|sound|caption|function|points|need|options|user|door)$/i.test(wordsOf(line, game)[0]));
  const repair = (line, game) => loose(line, game) ? wordsOf(line, game).join(ownSeparator(game)) : line;

  function read(line, game, used) {
    const { words, item: found, note } = match(line, game), item = used ?? found, separator = separatorOf(line, game), size = item ? headOf(item).length : 0;
    return { line, item, note, separator, blank: !words.length, head: words.slice(0, size), values: folded(item, used && !inLevels(game) ? line.split(separator).slice(size) : words.slice(size)) };
  }

  function gap({ item, values }) {
    const at = item ? item.args.findIndex((arg, i) => !values[i] && values.slice(i + 1).some(Boolean)) : -1;
    return at < 0 ? '' : `Fill in "${item.args[at].name}" too. Without it, the next word moves into its place.`;
  }

  function lost(steps, game) {
    if (!GAMES[game].tabs) return -1;
    const reached = new Set([0]);
    steps.forEach(({ item }, i) => {
      if (!reached.has(i)) return;
      const jump = skipped(item, game);
      if (jump) reached.add(i + 1 + jump);
      if (item?.name !== 'loop') reached.add(i + 1);
    });
    return steps.findIndex(({ blank }, i) => !blank && !reached.has(i));
  }

  // The small files next to models say which pictures the game swaps when a character blinks.
  const isBlinkFile = name => /_(blink|talk)\d*$/i.test(name);
  const BLINKS = Object.fromEntries([
    command('Blinking', 'replace', 'Picture to replace', 'The picture of the model that changes. A part of its name is enough.', [word('Picture')]),
    command('Blinking', 'name', 'Pictures to show', 'The start of the names of the pictures inside the model. The game adds 01, 02 and so on.', [word('Name')]),
    command('Blinking', 'frames', 'Number of pictures', 'How many pictures there are.', [number('Pictures', 2)]),
    command('Blinking', 'speed', 'Speed', 'How many seconds each picture is shown.', [number('Seconds', 0.25)]),
    command('Blinking', 'blink', 'Blink', 'The game skips this line.')
  ].map(item => [item.name, item]));

  function analyseBlinks(lines, game) {
    return lines.map(line => {
      const step = read(line, game), [name = '', ...values] = line.trim().split(/\s+/), item = BLINKS[name.toLowerCase()];
      const warning = step.blank ? '' : !item ? `The game does not know "${name}" in a file like this.` : item.args.length && !values[0] ? `Fill in "${item.args[0].name}".` : '';
      return { ...step, ...item && { item, head: [name], values }, actor: '', depth: 0, warning };
    });
  }

  function analyse(lines, game, scripts, self, { hintOf = () => undefined, loosely = false } = {}) {
    if (isBlinkFile(self ?? '')) return analyseBlinks(lines, game);
    const script = looksLikeScript(lines, game);
    const steps = lines.map(line => {
      const step = read(line, game, hintOf(line)), words = wordsOf(line, game);
      return step.item || step.note || step.blank || !script || !/^[a-z][\w-]*$/i.test(words[0]) ? step : { ...step, item: learn(words), head: words.slice(0, 1), values: words.slice(1) };
    }), { lines: room } = GAMES[game], unreached = lost(steps, game);
    let actor = '', depends = 0;
    steps.forEach((step, i) => {
      step.actor = actor;
      step.depth = depends > 0 ? 1 : 0;
      if (step.blank) {
        step.warning = '';
        if (depends && GAMES[game].tabs) depends--;
        return;
      }
      step.loose = !loosely && loose(step.line, game);
      const line = loosely ? repair(step.line, game) : step.line;
      step.warning = step.note ? '' : gap(step) || problem(line, game, scripts, self, step.item ?? undefined, loosely);
      if (!step.warning && room && i >= room) step.warning = `The game only has room for ${room} lines, and this is line ${i + 1}.`;
      if (!step.warning && i === unreached) step.warning = 'The game never gets here, because "Start again" is above it.';
      if (depends) depends--;
      depends = Math.max(depends, skipped(step.item, game));
      if (step.item?.name === 'setchar') actor = step.values[0] ?? '';
    });
    return steps;
  }

  function summary({ line, item, values, note }, game) {
    if (note) return `Note: ${line.trim()}`;
    if (!item) return `Not a command: ${line.trim().replace(/\t+/g, ' ')}`;
    if (item.name === 'if' && inLevels(game)) return `If ${values[0] ?? '?'} ${(ScriptNighty.CONDITIONS.find(([key]) => key === values[1]?.toLowerCase())?.[1] ?? values[1] ?? '?')} ${values[2] ?? '?'}: ${values[3] ? summary(read(values[3], game), game) : 'nothing'}`;
    const shown = values.map((value, i) => {
      if (item.args[i]?.rest) return value && summary(read(value, game), game);
      const option = item.args[i]?.kind === 'pick' && value && item.args[i].options.map(optionOf).find(([key]) => key.toLowerCase() === value.toLowerCase());
      return option ? option[1] : value;
    }).filter(Boolean);
    return item.title + (shown.length ? `: ${shown.join(', ')}` : '');
  }

  function rate(lines, game) {
    return lines.reduce((sum, line) => {
      const { item, exact, foreign } = match(line, game);
      return sum + (item && !foreign ? (exact ? 1 : 0.6) - (loose(line, game) ? 0.3 : 0) : 0);
    }, 0);
  }

  function guess(lines, candidates, preferred) {
    const pickBest = games => games.map(game => [game, rate(lines, game) + (game === preferred ? 0.5 : 0)]).reduce((best, next) => next[1] > best[1] ? next : best);
    const [likely, score] = pickBest(candidates), filled = lines.filter(line => line.trim()).length, rest = Object.keys(GAMES).filter(game => !inLevels(game) && !candidates.includes(game));
    if (!rest.length || score >= filled * 0.6) return likely;
    const [other, most] = pickBest(rest);
    return most > score + 1.5 ? other : likely;
  }

  function looksLikeScript(lines, game) {
    const filled = lines.filter(line => line.trim());
    return !filled.length || filled.filter(line => match(line, game).item).length >= filled.length * 0.3;
  }

  const skipped = (item, game) => ({ if: 1, skipif: game === 'sb2' ? 2 : 1 })[GAMES[game].tabs ? item?.name : ''] ?? 0;

  return { GAMES, commands, match, repair, looksLikeScript, isBlinkFile, separatorOf, build, first, start, problem, guess, skipped, analyse, read, core, summary, explain, conditions: game => CONDITIONS[game] ?? (game === 'bfbb' ? BFBB_CONDITIONS : []), wordsOf, headOf, optionOf };
})();
