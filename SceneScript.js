const SceneScript = (() => {
  const ALL = 'sb4 sb5 car brt', SPONGE = 'sb4 sb5 brt', PIPES = ['sb4', 'sb5', 'brt'];
  const number = (name, value, optional) => ({ name, kind: 'number', value, optional });
  const word = (name, optional, hint = '') => ({ name, kind: 'word', optional, hint });
  const from = (kind, name, optional) => ({ name, kind, optional });
  const pick = (name, options, optional) => ({ name, kind: 'pick', options, optional });
  const ROLES = {
    1: 'Mermaid Man (MM or SpongeBob)', 2: 'Barnacle Boy (BB or Patrick)', 3: 'Larry, Dutchman, SpongeBob, Patrick or Plankton', 4: 'Squag, seahorse or treasure hunter',
    5: 'Mrs. Puff, gate guard, SpongeBob, Sandy or Karen', 6: 'Man Ray, camper 1, SpongeBob, cashier or old lady', 7: 'Dirty Bubble, oyster, SpongeBob, diver or snack guy', 8: 'Morty, robot SpongeBob, SpongeBob or bouncer',
    9: 'Doctor, Marvin, SpongeBob, camper 2 or hot dog vendor', 10: 'Kevin C. Cucumber, Squidward, SpongeBob, Spongar or biologist', 11: 'Reporter, Mr. Krabs, tour guide or Patar'
  };
  const CURSORS = ['bodyshop', 'carwash', 'curioshop', 'doc', 'drivein', 'flo', 'franksfield', 'freeway', 'lizzie', 'luigi', 'mater', 'mesaravine', 'paintshop', 'ramone', 'sarge', 'sheriff', 'surplus', 'tireshop', 'towyard'];
  const ANIMATIONS = {
    sb4: ['idle1', 'idle2', 'idle3', 'idle4', 'idlet1', 'idlet2', 'idlet3', 'idlet4', 'talk', 'walk', 'run', 'rotate', 'blink1', 'blink2', 'give', 'pickuplow1', 'pickuplow2', 'pickupmed1', 'pickupmed2', 'pickuphigh1', 'pickuphigh2', 'open', 'close'],
    sb5: ['idle1', 'idle2', 'idle3', 'idle4', 'idlet1', 'idlet2', 'idlet3', 'idlet4', 'talk', 'walk', 'run', 'rotate', 'blink1', 'blink2', 'give', 'pickuplow1', 'pickuplow2', 'pickupmed1', 'pickupmed2', 'pickuphigh1', 'pickuphigh2', 'open', 'close'],
    car: ['idle1', 'idle2', 'idle3', 'idle4', 'talk', 'talkidle1', 'talkidle2', 'talkidle3', 'talkidle4', 'walk', 'rotate', 'blink1', 'blink2', 'blink3', 'danceturn', 'danceturnback', 'danceturnidle'],
    brt: ['idle1', 'idle2', 'idle3', 'idle4', 'talkidle1', 'talkidle2', 'talkidle3', 'talkidle4', 'talk', 'walk', 'run', 'rotate', 'blink1', 'blink2', 'pickuplow1', 'pickuplow2', 'pickupmed1', 'pickupmed2', 'pickuphigh1', 'pickuphigh2', 'doorl1', 'doorl2', 'doorr1', 'doorr2', 'doorb1', 'doorb2', 'phonepickup', 'phonetalk', 'pose1', 'pose2', 'emote1', 'emote2', 'emote3', 'emote4', 'open', 'close']
  };

  const ACTORS = {
    bb: 'Barnacle Boy', biologist: 'Biologist', bouncer: 'Bouncer', camper1: 'Camper 1', camper2: 'Camper 2', cashier: 'Cashier', dbubble: 'Dirty Bubble', diver: 'Diver', doctor: 'Doctor', dutchman: 'Flying Dutchman',
    gategrd: 'Gate guard', hdvendor: 'Hot dog vendor', karen: 'Karen', kevincc: 'Kevin C. Cucumber', larry: 'Larry', manray: 'Man Ray', marvin: 'Marvin', mmm: 'Mermaid Man', morty: 'Morty', mrkrabs: 'Mr. Krabs', mrspuff: 'Mrs. Puff',
    oldlady: 'Old lady', oyster: 'Oyster', patar: 'Patar', patrick: 'Patrick', plankton: 'Plankton', reporter: 'Reporter', robosb: 'Robot SpongeBob', sammy: 'Sammy', sandy: 'Sandy', sb: 'SpongeBob', seahorse: 'Seahorse',
    snackguy: 'Snack guy', spongar: 'Spongar', squag: 'Squag', squidward: 'Squidward', thunter: 'Treasure hunter', tourguide: 'Tour guide'
  };
  const PRIZES = { '01': 'checkers', '02': 'bubble', '03': 'Javva', '04': 'peeper', '05': 'jellyfish', '06': 'boating', '07': 'riding' };
  const PROPS = Object.fromEntries(['01', '02', '03', '04', '05', '06', '07', '08', '09'].flatMap(number => ['good', 'great', 'awe'].map(rank => [rank + number, `${{ good: 'Good', great: 'Great', awe: 'Awesome' }[rank]} prop ${Number(number)}${PRIZES[number] ? `, from the ${PRIZES[number]} minigame` : ''}`])));
  const MAP = ['1A', '1B', '1C', '1D', '1E', '2A', '2B', '2C', '2D', '3A', '3B', '3C', '3D', '3E', '4A', '4B', '4C', '4D', '4E', '5A', '5B', '5C', '5D', '5E'].map(name => `location${name}`);
  const COMBINE = {
    sb4: 'brush + paste = brushpaste, horseshoe + thread = shoethread, icecream + tongs = creamtongs, scoop + wood = shovel (one name must also contain tar), ampa + speaker = ampspeak, ampa + vactube = ampvac, and ampspeak + vactube or ampvac + speaker = superamp',
    brt: 'brush + paste = brushpaste, horseshoe + thread = shoethread, icecream + tongs = creamtongs, scoop + wood = shovel (one name must also contain tar), ampa + speaker = ampspeak, ampa + vactube = ampvac, and ampspeak + vactube or ampvac + speaker = superamp',
    sb5: 'jellyJar + icecream = jellyicecream, map + compass = mapandcompass, pencilSharp + notepad = penpad, coffee + creamer = hotc, berrys + edRecipe = brecp, ChocoBar + barrelofnuts = choconut, and ampspeak + vactube or ampvac + speaker = superamp'
  };

  const command = (group, name, title, about, args = [], games = ALL, literal = '') => ({ group, name, title, about, args, games, literal });
  const spot = [number('Floor column', 32), number('Floor row', 32)];
  const TOWN = ['bodyshop', 'carwash', 'curioshop', 'drivein', 'franksfield', 'freeway', 'mesaravine', 'paintshop', 'surplus', 'tireshop', 'towyard'];
  const MINIGAMES = {
    bailar: 'Painting', bodyshopgame: 'Body shop', bonusgame: 'Car wash bonus', carwashgame: 'Car wash', chopper: 'Dinoco chopper', drag: 'Drag race', entired: 'Tires', memory: 'Memory', race: 'Freeway race',
    stranded: 'Drive-in parking', towtheline: 'Tow the line', tractor: 'Tractors', training: 'Training'
  };
  const BRATZ = { dash: 'Clothes dash', smoothie: 'Smoothies', hunt: 'Photo hunt', fashion: 'Fashion', rock: 'Rock concert', trumps: 'Card game' };
  const SIGNALS = {
    'Fashion': 'left right hint score vo done', 'Rock concert': 'blue yellow green cyan red', 'Card game': 'play playagain newgame'
  };
  const MENUS = ['menumain', 'menuhq', 'menudrag', 'menumg'];
  const YES = {
    sb4: [['0', 'Quit the game'], ['1', 'Go to the main menu'], ['7', 'Start a new game']],
    sb5: [['0', 'Quit the game'], ['1', 'Go to the main menu'], ['7', 'Start a new game'], ['8', 'Leave the minigame']],
    car: [['0', 'Quit the game'], ['1', 'Go to the minigame menu or the drag race menu'], ['7', 'Start a new game'], ['8', 'Start the minigame of this location']],
    brt: [['0', 'Quit the game'], ['1', 'Go to the main menu, or to the games menu when replaying']]
  };
  const HOLD = pick('Afterwards', [['', 'Go back to standing'], ['stop', 'Stay in the last pose']], true);
  const COMMANDS = [
    command('Characters', 'setchar', 'Choose who acts', 'The commands after this one control this character.', [from('character', 'Character')]),
    command('Characters', 'walk', 'Walk to a spot', 'Walks to a square on the floor and waits until the character arrives.', spot),
    command('Characters', 'walk', 'Walk to an element', 'Walks to another 3D element and waits.', [from('character', 'Walk to')]),
    command('Characters', 'walka', 'Walk to a spot without waiting', 'Starts walking and carries on with the next command.', spot),
    command('Characters', 'run', 'Run to a spot', 'Like walking, but faster.', spot),
    command('Characters', 'runa', 'Run to a spot without waiting', 'Starts running and carries on.', spot, 'car'),
    command('Characters', 'frun', 'Always run to a spot', 'Runs even where the game would normally walk.', spot, 'sb5'),
    command('Characters', 'rotate', 'Turn to an angle', 'Turns to a direction in degrees and waits.', [number('Degrees', 0)]),
    command('Characters', 'rotate', 'Turn towards something', 'Turns towards the camera, another element or the starting direction (home).', [from('facing', 'Turn towards')]),
    command('Characters', 'rotatea', 'Turn towards something without waiting', 'Starts turning and carries on.', [from('facing', 'Turn towards')]),
    command('Characters', 'anim', 'Play a model animation', 'Plays an animation from the model and waits.', [from('animation', 'Animation'), number('Number', 1), HOLD]),
    command('Characters', 'anima', 'Play a model animation without waiting', 'Starts the animation and carries on.', [from('animation', 'Animation'), number('Number', 1), HOLD]),
    command('Characters', 'backup', 'Drive backwards', 'The active car starts to reverse, and the script carries on.', [], 'car'),
    command('Characters', 'animate', 'Set the animation blend time', 'Seconds used to blend between animations.', [number('Seconds', 0.15)]),
    command('Characters', 'setanimrate', 'Set the animation speed', '1 is normal speed.', [from('character', 'Character'), number('Speed', 1)], 'sb5'),
    command('Characters', 'morph', 'Change facial expression', 'Uses a face shape stored in the model.', [pick('Expression', ['none', 'pirate', 'angry', 'ponder', 'gasp', 'happy', 'concerned', 'worried', 'notfunny', 'scaredsmile', 'stinky', 'old'])]),
    command('Characters', 'wear', 'Put on clothing', 'Uses models\\(character)\\clothing\\(name)b_model.gr2 and takes off what was worn before. The game remembers it in the next scenes.', [from('worn', 'Clothing')], 'sb5'),
    command('Characters', 'wear', 'Put on clothing', 'Uses items\\Chapter(number)\\(name)b_model.gr2 from the chapter of the location. The game remembers it in the next scenes.', [from('worn', 'Clothing')], 'sb4'),
    command('Characters', 'costume', 'Put on a numbered costume', 'Uses a model ending in this number from the clothing folder.', [word('Clothing', false, 'costume'), number('Costume number', 1)], 'sb5'),
    command('Characters', 'attach', 'Attach an object', 'Puts items\\Inventory\\(name)_model.gr2 in the hands of the character.', [from('item', 'Object')], 'sb5'),
    command('Characters', 'attach', 'Attach an object', 'Uses items\\Chapter(number)\\(name)b_model.gr2 from the chapter of the location.', [from('worn', 'Object')], 'sb4'),
    command('Characters', 'detach', 'Take off clothing or an object', 'Removes something that was worn or attached.', [word('Object')], SPONGE),
    command('Characters', 'showshadow', 'Show the shadow', 'Shows the shadow of the character.'),
    command('Characters', 'hideshadow', 'Hide the shadow', 'Hides the shadow of the character.'),
    command('Talking', 'talk', 'Talk', 'Plays a conversation and waits. Use its letter or number, or rand for a random one from a to f. Without a dialogue file, the file with the same name as the scene is used.', [from('line', 'Conversation'), from('dialogue', 'Dialogue file', true)], SPONGE),
    command('Talking', 'talk', 'Talk', 'Plays a conversation and waits. Use its letter or number, or rand for a random one from a to f. All scenes of a location share one dialogue file, such as dialogue\\curioshop.txt.', [from('line', 'Conversation')], 'car'),
    command('Talking', 'talka', 'Talk without waiting', 'Starts the conversation and carries on.', [from('line', 'Conversation'), from('dialogue', 'Dialogue file', true)], SPONGE),
    command('Talking', 'talka', 'Talk without waiting', 'Starts the conversation and carries on.', [from('line', 'Conversation')], 'car'),
    command('Talking', 'retalk', 'Restart a conversation', 'Starts the conversation with this letter again.', [from('line', 'Conversation')]),
    command('Scene', 'scene', 'Go to another scene', 'Changes the scene. The player appears at the start point.', [from('scene', 'Scene'), number('Start point', 1), pick('Arrive', [['', 'Default'], ['1', 'Walk in'], ['0', 'Stand still']], true)]),
    command('Scene', 'location', 'Go to another location', 'Loads every scene in scenes\\(location) and opens number 01. The player appears at the start point.', [from('room', 'Location'), number('Start point', 1), pick('Arrive', [['1', 'Walk in'], ['0', 'Stand still']])], 'car'),
    command('Scene', 'location', 'Go to another location', 'Loads a LOC file from the scenes folder and unlocks it on the map. A number chooses the start point and uses the normal loading screen. A name chooses a loading screen from elements\\interface\\loading.', [from('location', 'Location'), from('arrival', 'Start point or loading screen', true), from('scene', 'First scene', true)], 'sb5'),
    command('Scene', 'locmap', 'Go to a location on the map', 'Like the command above, but nothing happens while the location is locked.', [from('location', 'Location'), number('Start point', 1), from('scene', 'First scene', true), from('loading', 'Loading screen', true)], 'sb5'),
    command('Scene', 'unlockloc', 'Unlock a location on the map', 'Also remembers the tag map_(location).', [from('mapPlace', 'Location')], 'sb5'),
    command('Scene', 'lockloc', 'Lock a location on the map', 'The player can no longer travel there with the map.', [from('mapPlace', 'Location')], 'sb5'),
    command('Scene', 'location', 'Go to another location', 'Loads a LOC file from the scenes folder. Only scenes in that file can be opened afterwards.', [from('location', 'Location'), number('Start point', 1), from('loading', 'Loading screen', true), from('scene', 'First scene', true)], 'sb4 brt'),
    command('Scene', 'fade', 'Fade out', 'Fades the screen to black.', [], SPONGE, 'fade out'),
    command('Scene', 'fade', 'Fade in', 'Fades the scene back in.', [], SPONGE, 'fade in'),
    command('Scene', 'fade', 'Fade out', 'Fades the screen to black. 0 is fully visible and 255 is black.', [number('Darkness at the start', 0, true)], 'car', 'fade out'),
    command('Scene', 'fade', 'Fade in', 'Fades the scene back in. 0 is fully visible and 255 is black.', [number('Darkness at the start', 255, true)], 'car', 'fade in'),
    command('Scene', 'letterbox', 'Black cutscene bars', 'Start and end animate the bars. On and off switch them straight away.', [pick('Bars', ['start', 'end', 'on', 'off'])]),
    command('Scene', 'wait', 'Wait', 'Waits before the next command.', [number('Seconds', 1)]),
    command('Scene', 'movie', 'Play a movie', 'Plays a BIK file from the movies folder.', [from('movie', 'Movie')], SPONGE),
    command('Scene', 'movie', 'Play a movie', 'Plays a BIK file from the movies folder. The scene is closed first, so either return to it or go to another scene with the next commands.', [from('movie', 'Movie'), pick('Afterwards', [['savescene', 'Return to this scene'], ['', 'Go somewhere else']], true)], 'car'),
    command('Scene', 'script', 'Run a script file', 'Runs a text file from the scripts folder.', [from('scriptFile', 'Script name')]),
    command('Scene', 'update', 'Refresh the scene', 'Checks all "Only show if" conditions again.'),
    command('Scene', 'lock', 'Lock the script', 'Keeps the script from being interrupted until "unlock".'),
    command('Scene', 'unlock', 'Unlock the script', 'Lets the player interrupt the script again.'),
    command('Scene', 'loop', 'Repeat the idle script', 'Runs the idle script of the character again.'),
    command('Scene', 'savepos', 'Remember the position', 'Saves the scene and position of the player.'),
    command('Scene', 'load', 'Return to the remembered position', 'Goes back to the position saved with "savepos". This only works inside the same location.', [], 'car'),
    command('Scene', 'reset', 'Forget all progress', 'Used by the game before it starts a new game.', [], 'sb4 sb5 car'),
    command('Scene', 'quit', 'Quit the game', 'Closes the game.'),
    command('Scene', 'uiscene', 'Open an interface scene', 'Opens an SB5 interface scene on top of the current one.', [from('interface', 'Scene path')], 'sb5'),
    command('Scene', 'restorescene', 'Close the interface scene', 'Returns to the scene underneath.', [], 'sb5'),
    command('Scene', 'yesno', 'Ask yes or no', 'Shows a yes or no window. The question is the name of a text in elements\\text\\interface.txt. No closes the window.', [from('question', 'Question'), from('answer', 'What yes does')]),
    command('Elements', 'show', 'Show an element', 'Shows a hidden element.', [from('element', 'Element')]),
    command('Elements', 'hide', 'Hide an element', 'Hides an element.', [from('element', 'Element')]),
    command('Elements', 'hide', 'Hide this element', 'Hides the element the script belongs to.', [], ALL, 'hide this'),
    command('Elements', 'play', 'Play a 2D animation', 'Plays a 2D animation or video and waits.', [from('played', '2D animation')]),
    command('Elements', 'playa', 'Play a 2D animation without waiting', 'Starts it and carries on.', [from('played', '2D animation')]),
    command('Elements', 'open', 'Open a door', 'Opens the door and waits. "Stay open" stops it from closing.', [from('door', 'Door'), pick('Afterwards', [['', 'Close normally'], ['stayopen', 'Stay open']], true)], SPONGE),
    command('Elements', 'opena', 'Open a door without waiting', 'Starts opening the door and carries on.', [from('door', 'Door'), pick('Afterwards', [['', 'Close normally'], ['stayopen', 'Stay open']], true)], SPONGE),
    command('Elements', 'close', 'Close a door', 'Closes the door.', [from('door', 'Door')], SPONGE),
    command('Elements', 'light', 'Switch a light', 'Finds the light by its name. The game skips the first word after "light", so it can be anything.', [from('light', 'Light'), pick('Switch', ['on', 'off'])], ALL, 'light switch'),
    command('Elements', 'setlight', 'Change the colour of a light', 'Red, green and blue.', [from('light', 'Light'), number('Red', 1), number('Green', 1), number('Blue', 1)], 'sb5'),
    command('Inventory', 'take', 'Give an item to the player', 'Hides the item in the scene and adds it to the inventory. The item must also exist in the inventory scene.', [from('item', 'Item')], SPONGE),
    command('Inventory', 'remove', 'Remove an item', 'Removes an item from the inventory.', [from('item', 'Item')], SPONGE),
    command('Inventory', 'replace', 'Put an item back', 'Returns an item to its place in the inventory. Use this when the item was tried but not used up.', [from('item', 'Item')], SPONGE),
    command('Memory', 'tag', 'Remember something', 'Stores a tag that conditions can check later.', [from('tag', 'Tag'), number('Value', 1, true)]),
    command('Memory', 'removetag', 'Forget something', 'Removes a stored tag.', [from('tag', 'Tag')]),
    command('Sound', 'sound', 'Play a sound', 'Plays a WAV from the Sounds folder and waits.', [from('sound', 'Sound'), pick('Repeat', [['', 'Once'], ['loop', 'Loop']], true)]),
    command('Sound', 'sounda', 'Play a sound without waiting', 'Starts the sound and carries on.', [from('sound', 'Sound'), pick('Repeat', [['', 'Once'], ['loop', 'Loop']], true)]),
    command('Sound', 'musica', 'Play music', 'Starts a music file from the Sounds folder.', [from('sound', 'Music')]),
    command('Sound', 'stop', 'Stop a sound', 'Stops a playing sound.', [from('sound', 'Sound')]),
    command('Sound', 'stop', 'Stop every sound', 'Stops all sounds.', [], 'car', 'stop all'),
    command('Minigames', 'game', 'Start the minigame', 'Only works in the folder of that minigame. The game itself uses "fade out, scene towtheline02, game towtheline, fade in", where scene 01 has the instructions and 03 comes after the game.', [pick('Minigame', Object.entries(MINIGAMES))], 'car'),
    command('Minigames', 'action', 'Send a signal to the minigame', 'Only works while a minigame or a menu is running. "thiscar" and "nextcar" choose which car the next commands move, and "walkdone" tells the minigame that the car has arrived.', [from('signal', 'Signal'), word('Value', true)], 'car'),
    command('Scene', 'menu', 'Open a menu', 'Starts the buttons of a menu. First go to its scene. The game itself uses "location menumg, menu mg" and "location menudrag, menu drag".', [pick('Menu', [['mg', 'Minigames'], ['drag', 'Drag race'], ['users', 'Players'], ['custom', 'Paint your car'], ['options', 'Options'], ['scores', 'Scores'], ['movies', 'Movies'], ['demo', 'Demo'], ['none', 'Close the menu']])], 'car'),
    command('Sound', 'updatemusic', 'Refresh the music', 'Checks the music conditions again.'),
    command('Making the film', 'castactor', 'Add an actor to the cast', 'The player can now give this actor a role. Also remembers the tag cast_(actor).', [from('actor', 'Actor'), pick('Status', [['1', 'Ready for a role'], ['2', 'Already has a role']]), pick('Announcement', [['1', 'Show it to the player'], ['0', 'Keep it quiet']])], 'sb5'),
    command('Making the film', 'dismissactor', 'Remove an actor from the cast', 'Also forgets the tag cast_(actor).', [from('actor', 'Actor')], 'sb5'),
    command('Making the film', 'setrole', 'Give an actor a role', 'Puts the actor in this role and takes out whoever had it.', [from('actor', 'Actor'), pick('Role', Object.entries(ROLES).map(([value, name]) => [value, `${value}: ${name}`]))], 'sb5'),
    command('Making the film', 'placeprop', 'Give the player a prop', 'Also remembers the tag prop_(prop).', [from('prop', 'Prop'), pick('Announcement', [['1', 'Show it to the player'], ['0', 'Keep it quiet']])], 'sb5'),
    command('Making the film', 'awardprop', 'Give the prop won in a minigame', 'Use it as a scene event in the scene the player returns to. It does nothing if no prop was won. A great or awesome prize also gives the lower props.', [], 'sb5'),
    command('Making the film', 'setpropscene', 'Choose the film scene for props', 'Used by the prop screen. The next "setprop" changes the prop of this film scene.', [number('Film scene', 1), from('tag', 'Tag to set to 0', true)], 'sb5'),
    command('Making the film', 'setprop', 'Use a prop in the film', 'Picks the prop for the film scene chosen before.', [pick('Prop', [['good', 'Good'], ['great', 'Great'], ['awe', 'Awesome']])], 'sb5'),
    command('Making the film', 'splash', 'Show an announcement', 'Shows a full screen announcement.', [pick('Picture', [['2', 'New prop'], ['3', 'New actor'], ['4', 'Transition 1'], ['5', 'Transition 2'], ['6', 'Transition 3'], ['7', 'The end']]), number('Seconds', 3)], 'sb5'),
    ...[['jelly', 'jellyfish round-up'], ['bubble', 'bubble game'], ['boating', 'boating game'], ['check', 'checkers'], ['javva', 'Javva game'], ['peeper', 'peeper game'], ['riding', 'riding game'], ['trivia', 'trivia game']].map(([name, title]) => command('Minigames', `mg_${name}`, `Start the ${title}`, 'First go to the scene of the minigame with "scene". After a win, the tag is remembered and the player goes to the return scene. Add "setlose" before it to choose where a player who loses goes.', [from('returnPlace', 'Return to location'), from('scene', 'Return to scene'), from('tag', 'Tag to remember after a win')], 'sb5', `mg_${name} start`)),
    command('Minigames', 'mg_check', 'Set the checkers difficulty', 'Used by the buttons in the checkers scene.', [pick('Difficulty', [['modeeasy', 'Easy'], ['modemedium', 'Medium'], ['modehard', 'Hard']])], 'sb5'),
    command('Minigames', 'setlose', 'Come back here after losing', 'Remembers the current location and scene. A player who loses or leaves the next minigame returns there. It has no effect when the minigame uses location00.', [], 'sb5'),
    command('Minigames', 'mg_exit', 'Leave the minigame', 'Ends the running minigame and goes to its return scene.', [], 'sb5'),
    command('Minigames', 'guitar', 'Start the guitar game', 'Needs 6 string models, 3 notes of each colour, 6 pictures with noteglow in the name and amp01 to amp10. After 50 notes it runs "talk j" and the script file endgame.', [], 'sb4', 'guitar start'),
    command('Minigames', 'guitar', 'Play a guitar string', 'Used in the click action of a string.', [pick('String', [['0', 'Blue'], ['1', 'Red'], ['2', 'Yellow'], ['3', 'Teal'], ['4', 'Green'], ['5', 'Purple']])], 'sb4', 'guitar string'),
    command('Minigames', 'chaser', 'Start the robot chase', 'Needs the player, robotsb, 10 elements with patty in the name and 2 doors. One door opens when all patties are found.', [number('Part', 1)], 'sb4', 'chaser start'),
    command('Minigames', 'chaser', 'End the robot chase', 'Stops the chase and forgets the collected patties.', [], 'sb4', 'chaser leave'),
    command('Minigames', 'chopper', 'Start the chopper game', 'Needs a plankton model, 5 jellyfish models, smoke and a picture with bar in the name.', [], 'sb4', 'chopper start'),
    command('Minigames', 'cave', 'Start the cave door game', 'Shows which doors to enter by playing the 2D animations glow1 to glow5. With 3 doors the game goes on to CavernInt04, and with 4 to CavernInt05.', [pick('Doors to remember', ['3', '4'])], 'sb4', 'cave start'),
    command('Minigames', 'cave', 'Enter a cave door', 'Used in the click action of a door.', [number('Door number', 1)], 'sb4', 'cave door'),
    command('Minigames', 'cave', 'Show the cave doors again', 'Plays the same order again.', [], 'sb4', 'cave resume'),
    command('Minigames', 'maze', 'Start the maze', 'The player follows the mouse. A picture with fog in the name follows the player.', [number('Part', 1)], 'sb4', 'maze start'),
    command('Minigames', 'maze', 'End the maze', 'Gives normal walking back.', [], 'sb4', 'maze leave'),
    command('Characters', 'wear', 'Put on clothing', 'Changes to this model file, such as models\\cloe\\cloe_feet2.gr2, and remembers it in the next scenes.', [from('clothes', 'Clothing file')], 'brt'),
    command('Characters', 'attach', 'Attach an object', 'Puts items\\(name)_b_model.gr2 in the hands of the character.', [from('held', 'Object')], 'brt'),
    command('Characters', 'anim', 'Pose for the camera', 'Takes one of the poses of the photo game and waits. It only works while that minigame runs.', [], 'brt', 'anim pose'),
    command('Characters', 'anim', 'Pose for the camera at random', 'Like the command above, with a random pose.', [], 'brt', 'anim randpose'),
    command('Talking', 'vo', 'Play a voice file', 'Plays a WAV from the vo folder and carries on.', [from('voice', 'Voice file')], 'brt'),
    command('Talking', 'stopvo', 'Stop the voices', 'Stops every voice that is playing.', [], 'brt'),
    command('Scene', 'load', 'Return to the remembered position', 'Goes back to the position saved with "savepos".', [], 'brt'),
    command('Memory', 'tag', 'Count up', 'Adds to the number stored in a tag. A tag that does not exist yet counts as 0.', [from('tag', 'Tag'), { ...number('Add', 1), prefix: '+' }], 'brt'),
    command('Memory', 'tag', 'Count down', 'Subtracts from the number stored in a tag. A tag that does not exist yet counts as 0.', [from('tag', 'Tag'), { ...number('Subtract', 1), prefix: '-' }], 'brt'),
    command('Minigames', 'minigame', 'Start a minigame', 'First go to the scene of the minigame. The game looks for elements with fixed names there, so keep the names from the original scenes.', [pick('Minigame', Object.entries(BRATZ))], 'brt'),
    command('Minigames', 'action', 'Send a signal to the minigame', 'Used by the buttons in a minigame or a design screen. Each minigame only understands its own signals.', [from('signal', 'Signal')], 'brt'),
    command('Minigames', 'design', 'Open a design screen', 'First go to its scene.', [pick('Screen', ['1', '2', '3', '4'])], 'brt', 'design init'),
    command('Minigames', 'design', 'Close the design screen', 'Leaves the running design screen.', [], 'brt', 'design exit'),
    command('Minigames', 'end', 'Finish a part of the story', 'Remembers the tag end_(name), forgets the chosen clothing, saves the game and starts the next part.', [pick('Part', [...[1, 2, 3, 4].map(part => [`mini${part}`, `Minigame ${part}, then the script adv${part}start`]), ['mini5', 'Minigame 5, then the main menu'], ...['dash', 'fashion', 'photo', 'rock'].map((next, i) => [`adv${i + 1}`, `Adventure ${i + 1}, then the script ${next}start`])])], 'brt')
  ];
  const OTHER = {
    sb4: 'capture cave chaser chopper convert guitar initload initoptions insert juncture lastgame load mainloop maze newgame removestate savelast terminate use',
    sb5: 'capture setacnum convert resetproptags hidecursor initload initoptions insert juncture lastgame load mainloop mg_peeperclick cmdepisode exit newgame quitmenu removestate savelast alexiskylar terminate use',
    car: 'convert initoptions juncture mainloop removestate terminate',
    brt: 'capture convert fashion games initload initoptions insert juncture mainloop photo removestate terminate use user'
  };
  const condition = (name, title, about, args = [], games = ALL) => ({ group: 'Conditions', name, title, about, args, games, literal: '' });
  const CONDITIONS = [
    condition('tag', 'Something is remembered', 'True after the "tag" command has stored this tag. A value checks for that exact value.', [from('remembered', 'Tag'), number('Value', 1, true)]),
    condition('has', 'The player has an item', 'Checks the inventory.', [from('item', 'Item')], SPONGE),
    condition('use', 'The player is using an item', 'True while this item is being used on something.', [from('item', 'Item')], SPONGE),
    condition('wearing', 'The active character is wearing something', 'Checks clothing.', [from('worn', 'Clothing')], SPONGE),
    condition('open', 'A door is open', 'Checks a door in this scene.', [from('door', 'Door')], SPONGE),
    condition('talk', 'A line has been used', 'Checks a conversation of this scene. Use two letters: the conversation and its thread, such as aa.', [from('heard', 'Conversation and thread')]),
    condition('help', 'Hints are switched on', 'Follows the help setting of the game.', [], SPONGE),
    condition('inrect', 'The active character is in the click area', 'Set by the game while the character is inside an area.'),
    condition('lastgame', 'There is a last saved game', 'Checks for a saved game.', [], 'sb4 sb5'),
    condition('tag', 'A number is higher', 'True when the number stored in the tag is higher than this.', [from('remembered', 'Tag'), { ...number('Higher than', 0), prefix: '>' }], 'brt'),
    condition('tag', 'A number is lower', 'True when the number stored in the tag is lower than this.', [from('remembered', 'Tag'), { ...number('Lower than', 1), prefix: '<' }], 'brt'),
    condition('location', 'The player is in a location', 'Checks the name of the current location.', [from('location', 'Location')], 'brt'),
    condition('finished', 'The whole game is finished', 'True when every adventure and minigame has been finished.', [], 'brt'),
    condition('jumping', 'Playing again from the games menu', 'True while the player replays a part of the game.', [], 'brt'),
    condition('zero', 'Never', 'Always false. The original scenes use this for elements that only appear when a command shows them.'),
    condition('code', 'The code TRGTEXC was used', 'True after the player has entered this cheat code.', [], 'car'),
    condition('demo', 'This is the demo', 'Only true in the demo version.')
  ];
  const EXTRA = { sb4: ['0', 'zero', 'combine', 'give'], sb5: ['0', '1', 'zero', 'combine', 'give'], car: ['0', 'action', 'zero'], brt: ['0', '1', 'zero', 'combine', 'debug', 'e3', 'games', 'photo', 'round'] };
  const DOORS = ['open', 'opena', 'close', 'show', 'hide'];

  const allowed = (item, game) => item.games.split(' ').includes(game);
  const nameOf = element => SceneView.baseName(element.file ?? '').replace(/_model$/i, '');
  const without = (path, folder, extension) => path.replace(new RegExp(`^${folder}\\\\`, 'i'), '').replace(extension, '');

  function strings(value, found = []) {
    if (typeof value === 'string') found.push(value);
    else if (value && typeof value === 'object' && !ArrayBuffer.isView(value)) Object.entries(value).forEach(([key, child]) => { if (key[0] !== '$') strings(child, found); });
    return found;
  }

  const cameraOf = scene => scene.elements.find(({ tag }) => tag === 'CAMR');
  const walks = (text, scene) => follow(text, scene).filter(({ here }) => here === scene).map(({ part }) => part.match(/^(?:walka?|f?runa?)\s+(-?\d+)\s+(-?\d+)$/i)).filter(Boolean).map(([part, col, row]) => ({ part, col: Number(col), row: Number(row) }));

  function enclosed({ col, row }, scene) {
    const camera = cameraOf(scene), size = camera?.gridSize;
    if (!camera?.grid || col < 0 || row < 0 || col >= size || row >= size) return false;
    const seen = new Set([col * size + row]), queue = [[col, row]];
    while (queue.length) {
      const [x, y] = queue.pop();
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const nx = x + dx, ny = y + dy, key = nx * size + ny;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size || seen.has(key) || camera.grid[key] === 1) continue;
        seen.add(key);
        if (seen.size > 12) return false;
        queue.push([nx, ny]);
      }
    }
    return true;
  }

  const routes = (text, scene) => walks(text, scene).filter(walk => enclosed(walk, scene)).map(({ part }) => `${part}: this square is closed in by blocked floor, so the game skips the walk.`).join('\n');

  const spoken = ({ speaker, text }) => `${speaker}: ${text.length > 90 ? text.slice(0, 90) + '...' : text}`;
  const itemNames = (ending, scene, folder = /(^|\\)items\\/i) => [...SceneImages.list('model'), ...SceneWorld.inventoryItems(scene.game), ...scene.elements.map(({ file }) => file ?? '')].filter(path => folder.test(path) && ending.test(path)).map(path => path.split('\\').pop().replace(ending, '').toLowerCase()).sort();

  const clothing = scene => [...new Set([...SceneImages.list('model'), ...scene.elements.flatMap(({ sub }) => sub?.MODL?.outfits?.map(({ then }) => then) ?? [])].filter(path => /^models\\.*(upper|lower|feet|hair)\d*\.gr2$/i.test(path)))].sort();

  function follow(text, scene) {
    const parts = text.split(',').map(part => part.trim());
    let here = SceneWorld.isInventoryScene(scene) ? null : scene;
    return parts.map((part, i) => {
      const step = { part, here };
      if (/^(scene|location|locmap)\s+\S/i.test(part)) {
        const name = destination(parts.slice(0, i + 1).join(','), scene);
        here = name ? { game: scene.game, source: `${name}.${scene.game}`, elements: [] } : null;
      } else if (/^(lastgame|load|newgame|mg_exit|restorescene|uiscene|script)\b/i.test(part)) here = null;
      return step;
    });
  }

  function talks(text, scene) {
    return follow(text, scene).map(({ part, here }) => ({ here, words: part.split(/\s+/) })).filter(({ words: [name, line] }) => /^talka?$/i.test(name) && line && !/^rand$/i.test(line)).map(({ here, words: [, line, file] }) => ({ line, file, here }));
  }

  const threadOf = (lines, line) => /^[a-z]{2}/i.test(line) && lines.find(({ thread }) => thread?.[0]?.toLowerCase() === line[1].toLowerCase()) || lines[0];
  function voiceOf(line, { thread, nest }, scene, file) {
    const conversation = /^[a-z]/i.test(line) ? line[0] : line;
    const talk = SceneWorld.talkName(file, scene), folder = scene.game === 'car' ? 'sounds\\vo' : `vo\\${talk}`;
    return ['sb4', 'car', 'brt'].includes(scene.game) && /^[a-z0-9]$/i.test(thread ?? '') && /^[a-z]$/i.test(nest ?? '') ? `  (${folder}\\${talk}${conversation}${thread}${nest}.wav)`.toLowerCase() : '';
  }

  const preview = (text, scene) => talks(text, scene).map(({ line, file, here }) => ({ line, file, here, found: SceneWorld.conversation(file, line, here) })).filter(({ found }) => found).map(({ line, file, here, found }) => `${line}  ${spoken(threadOf(found, line))}${here ? voiceOf(line, threadOf(found, line), here, file) : ''}`).join('\n');
  const filmTags = () => [
    ...Object.entries(ACTORS).map(([name, title]) => [`cast_${name}`, `${title} is in the cast`]), ...Object.entries(PROPS).map(([name, title]) => [`prop_${name}`, `Has: ${title}`]),
    ...MAP.map(name => [`map_${name}`, `${name} is unlocked on the map`]), ['MAKEMOVIE', 'The film can be made'], ['ALLROLES', 'Every role is filled'], ['ALLPROPS', 'Every prop is chosen']
  ];

  function choices(kind, context) {
    const { scene, scenes } = context, elements = scene.elements.filter(({ file }) => file), found = test => elements.filter(test).map(nameOf);
    const numbered = test => {
      return elements.filter(test).map(element => {
        const name = nameOf(element), same = elements.filter(other => (element.tag !== 'DOOR' || other.tag === 'DOOR') && other.file.toLowerCase().includes(name.toLowerCase())), at = same.indexOf(element) + 1;
        return at > 1 ? `${name} ${at}` : name;
      });
    };
    const models = ({ tag }) => ['PCXX', 'NPCX', 'ITEM', 'DOOR', 'INVI'].includes(tag);
    switch (kind) {
      case 'character': return found(models);
      case 'facing': return ['camera', 'home', ...found(models)];
      case 'element': return numbered(() => true);
      case 'door': return numbered(({ tag }) => tag === 'DOOR');
      case 'played': return found(({ tag }) => tag === '2DAN' || tag === 'BINK');
      case 'light': return scene.elements.filter(({ tag, label }) => tag === 'LITE' && label).map(({ label }) => label);
      case 'animation': return ANIMATIONS[scene.game];
      case 'scene': return scenes;
      case 'sound': return SceneImages.list('sound').map(path => without(path, 'sounds', /\.wav$/i));
      case 'line': return ['rand', ...SceneWorld.conversations('', scene).map(({ word, lines }) => [word, spoken(lines[0])])];
      case 'heard': return SceneWorld.conversations('', scene).flatMap(({ word, lines }) => [...new Set(lines.map(({ thread }) => thread))].filter(thread => /^[a-z]/i.test(word) && /^[a-z]/i.test(thread ?? '')).map(thread => [(word + thread[0]).toLowerCase(), spoken(lines.find(line => line.thread === thread))]));
      case 'dialogue': return SceneWorld.dialogueNames();
      case 'scriptFile': return SceneWorld.scriptNames();
      case 'room': return [...new Set([...SceneWorld.roomNames().map(name => name.toLowerCase()), ...TOWN, ...Object.keys(MINIGAMES), ...MENUS])].map(name => [name, MINIGAMES[name] ? `Minigame: ${MINIGAMES[name]}` : MENUS.includes(name) ? 'Menu' : 'Location']);
      case 'signal': return scene.game === 'brt' ? Object.entries(SIGNALS).flatMap(([title, names]) => names.split(' ').map(name => [name, title])) : [['thiscar', 'The next commands move this car'], ['nextcar', 'The next commands move the next car'], ['walkdone', 'The car has arrived'], ['paint', 'Paint the car']];
      case 'question': return SceneWorld.questions();
      case 'answer': return YES[scene.game];
      case 'location': return SceneWorld.locations().map(({ name }) => name);
      case 'returnPlace': return [['location00', 'Stay in the current location'], ...choices('location', context)];
      case 'mapPlace': return MAP;
      case 'loading': return scene.game === 'brt' ? ['main', ...Array.from({ length: 9 }, (_, i) => `chap${i + 1}`)] : scenes.filter(name => scene.game === 'sb5' ? /^lo(ading|cation)/i.test(name) : /^loading/i.test(name));
      case 'arrival': return [...[1, 2, 3, 4, 5].map(point => [String(point), `Start point ${point}`]), ...choices('loading', context)];
      case 'interface': return [['Elements\\\\Interface\\\\Map\\\\uimapmain.sb5', 'Map'], ['Elements\\\\Interface\\\\Actors\\\\actors.sb5', 'Actors'], ['Elements\\\\Interface\\\\Props\\\\props.sb5', 'Props']];
      case 'actor': return Object.entries(ACTORS);
      case 'prop': return Object.entries(PROPS);
      case 'clothes': return clothing(scene);
      case 'held': return itemNames(/_b_model\.gr2$/i, scene);
      case 'voice': return SceneImages.list('sound').filter(path => /^vo\\/i.test(path)).map(path => without(path, 'vo', /\.wav$/i));
      case 'item': return scene.game === 'brt' ? itemNames(/(_[ab])?_model\.gr2$/i, scene) : scene.game === 'sb5' ? itemNames(/_model\.gr2$/i, scene) : itemNames(/[ab]?_model\.gr2$/i, scene);
      case 'worn': return scene.game === 'brt' ? clothing(scene).map(path => path.split('\\').pop().replace(/\.gr2$/i, '')) : scene.game === 'sb5' ? itemNames(/b_model\.gr2$/i, scene, /\\clothing\\/i) : itemNames(/b_model\.gr2$/i, scene);
      case 'remembered': return [...choices('tag', context), ...(scene.game === 'sb5' ? filmTags() : [])];
      case 'movie': return SceneImages.list('movie').map(path => without(path, 'movies', /\.bik$/i));
      case 'tag': return strings(scene.elements).flatMap(text => Array.from(text.matchAll(/(?:^|[,|]\s*)!?\s*(?:remove)?tag\s+([^\s,|]+)/gi), match => match[1]));
      default: return [];
    }
  }

  function splitArguments(args) {
    const parts = args.map(text => text.trim());
    while (parts.length && !parts.at(-1)) parts.pop();
    return parts;
  }

  const LOOKS = ['wear', 'costume', 'attach', 'detach', 'morph', 'showshadow', 'hideshadow', 'animate', 'setanimrate'];

  function open(mode, text, context, looks) {
    const { game } = context.scene, list = (mode === 'script' ? COMMANDS : CONDITIONS).filter(item => allowed(item, game) && (!looks || LOOKS.includes(item.name)));
    const $ = id => document.getElementById(id), dialog = $('stepDialog'), select = $('stepList'), args = $('stepArgs');
    const make = (tag, props) => Object.assign(document.createElement(tag), props);
    let inputs = [];
    const current = () => list[Number(select.value)];
    const joiner = () => mode === 'script' || $('stepJoin').value === 'and' ? ', ' : ' | ';
    const step = () => {
      const item = current();
      if (!item) return '';
      const values = splitArguments(inputs.map((input, i) => input.value.trim() && (item.args[i].prefix ?? '') + input.value));
      const missing = item.args.some((arg, i) => !arg.optional && !values[i]) || values.includes('');
      if (missing) return '';
      return (mode === 'condition' && $('stepNot').checked ? '!' : '') + [item.literal || item.name, ...values].join(' ');
    };
    const preview = () => {
      const added = step();
      $('stepPreview').textContent = added ? (text.trim() ? text.trim() + joiner() : '') + added : 'Fill in the fields above.';
      $('stepAdd').disabled = !added;
    };
    const showItem = () => {
      const item = current();
      $('stepAbout').textContent = item?.about ?? '';
      inputs = [];
      args.replaceChildren(...(item?.args ?? []).map((arg, i) => {
        const label = make('label', { textContent: arg.name + (arg.optional ? ' (optional)' : '') });
        let input;
        if (arg.kind === 'pick') {
          input = make('select', {});
          input.append(...arg.options.map(option => Array.isArray(option) ? new Option(option[1], option[0]) : new Option(option)));
        } else {
          input = make('input', arg.kind === 'number' ? { type: 'number', step: 'any', value: arg.optional ? '' : arg.value } : { type: 'text', maxLength: 63, placeholder: arg.hint ? `For example ${arg.hint}` : '' });
          const known = [...new Map(choices(arg.kind, context).filter(Boolean).map(value => Array.isArray(value) ? value : [value, value]))];
          if (known.length) {
            const options = make('datalist', { id: `stepOptions${i}` });
            options.append(...known.map(([value, name]) => new Option(name, value)));
            input.setAttribute('list', options.id);
            label.append(options);
          }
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
        const haystack = `${item.group} ${item.name} ${item.title} ${item.about}`.toLowerCase();
        if (!words.every(part => haystack.includes(part))) return;
        if (!groups.has(item.group)) groups.set(item.group, make('optgroup', { label: item.group }));
        groups.get(item.group).append(new Option(`${item.title} (${item.literal || item.name})`, i));
      });
      select.replaceChildren(...groups.values());
      select.selectedIndex = 0;
      showItem();
    };
    $('stepTitle').textContent = mode === 'script' ? 'Add a command' : 'Add a condition';
    $('stepLogic').hidden = mode === 'script';
    $('stepNot').checked = false;
    $('stepJoin').value = text.includes('|') ? 'or' : 'and';
    $('stepJoin').closest('label').hidden = !PIPES.includes(game) || !text.trim();
    $('stepJoin').disabled = !PIPES.includes(game) || !text.trim() || text.includes('|') || text.includes(',');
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

  function checkFilm(part) {
    const [name, first = '', ...rest] = part.split(/\s+/), target = first.toLowerCase();
    // The game looks for the word anywhere in the path of the picture of the actor, such as \patrick.tga.
    if (['castactor', 'dismissactor', 'setrole'].includes(name.toLowerCase()) && !Object.keys(ACTORS).some(actor => target && `\\${actor}.tga`.includes(target.replaceAll('\\\\', '\\')))) return `There is no actor called "${first}". Use a name such as kevincc or reporter.`;
    if (name.toLowerCase() === 'placeprop' && !(target in PROPS)) return `There is no prop called "${first}". Use good, great or awe with a number from 01 to 09, such as good05.`;
    if (/^mg_/i.test(name) && target === 'start' && rest.length < 3) return 'Starting a minigame needs three words after "start": the location, the scene to return to and the tag to remember after a win.';
    return '';
  }

  function checkRooms(text, scene) {
    let place = SceneWorld.roomOf(scene.elements.find(({ tag }) => tag === 'SCEN')?.path ?? '')?.name;
    for (const part of text.split(',')) {
      const [name, target] = part.trim().split(/\s+/), wanted = target?.toLowerCase();
      if (/^location$/i.test(name) && target) {
        if (!choices('room', { scene }).some(([room]) => room === wanted)) return `There is no location called "${target}". The game needs scenes\\${target}\\${target}01.car.`;
        place = target;
      }
      if (!/^scene$/i.test(name) || !target || !place) continue;
      const file = SceneWorld.roomIn(place, target);
      if (!file) return `"scene" only opens scenes of the location ${place}, so "${target}" does nothing. Use "location" to go to another location.`;
      if (file.toLowerCase() !== wanted) return `"${target}" opens "${file}", because its path contains "${target}" and it comes first.`;
    }
    return '';
  }

  function destination(text, scene) {
    const inside = scene.elements.find(({ tag }) => tag === 'SCEN')?.path ?? '', cars = scene.game === 'car';
    let places = cars ? [SceneWorld.roomOf(inside)?.name].filter(Boolean) : SceneWorld.placesOf(scene), found = null;
    for (const part of text.split(',')) {
      const [name = '', target, ...rest] = part.trim().toLowerCase().split(/\s+/);
      if (!target || !['scene', 'location', 'locmap'].includes(name)) continue;
      let wanted = target;
      if (name !== 'scene') {
        places = cars ? [target] : SceneWorld.locations().filter(place => place.name.toLowerCase() === target);
        wanted = cars ? `${target}01` : rest[scene.game === 'sb5' ? 1 : 2];
      }
      const match = places.map(place => cars ? SceneWorld.roomIn(place, wanted) : (wanted ? SceneWorld.targetIn(place, wanted) : place.scenes.find(({ start }) => start) ?? place.scenes[0])?.path).find(Boolean);
      found = match ? SceneWorld.fileName(match) : !cars && name === 'scene' ? target : null;
    }
    return found;
  }

  function checkScript(text, scene) {
    const known = new Set([...COMMANDS.filter(item => allowed(item, scene.game)).map(({ name }) => name), ...OTHER[scene.game].split(' ')]);
    const files = scene.elements.map(({ file }) => file?.toLowerCase()).filter(Boolean), inventory = SceneWorld.isInventoryScene(scene) ? null : SceneWorld.carried(scene);
    for (const { part, here } of follow(text, scene).filter(({ part }) => part)) {
      const [name, target] = part.toLowerCase().split(/\s+/);
      if (!known.has(name)) return `"${name}" is not a command in this game.`;
      if (name === 'take' && target && here === scene && scene.game !== 'car' && inventory) {
        const missing = inventory.find(({ files }) => !files.some(file => SceneWorld.contains(file, target)));
        if (missing) return `The inventory scene "${missing.name}" has no item called "${target}", and taking it can crash the game. Add it there as an inventory item first.`;
      }
      if (DOORS.includes(name) && here === scene && target && target !== 'this' && !files.some(file => file.includes(target))) return `No element in this scene is called "${target}".`;
      if (part.split(/\s+/).some(value => value.length > 63)) return 'One of the words is too long. The limit is 63 characters.';
      const size = part.split(/\s+/).length;
      if (name === 'light' && size < 4) return 'The game skips the first word after "light". Write "light switch NAME on" or "light switch NAME off".';
      if (name === 'yesno' && size < 3) return '"yesno" needs two words: the name of the question text and a number for what yes does.';
      const square = part.match(/^(?:walka?|f?runa?)\s+(-?\d+)\s+(-?\d+)$/i);
      if (square && square.slice(1).some(value => Number(value) < -1 || Number(value) > 63)) return `The floor only has squares from 0 to 63, so the game skips "${part}".`;
      const film = scene.game === 'sb5' ? checkFilm(part) : '';
      if (film) return film;
    }
    const silent = talks(text, scene).find(({ line, file, here }) => SceneWorld.talkFile(file, here) && !SceneWorld.conversation(file, line, here));
    if (silent) return `The dialogue file "${SceneWorld.talkFile(silent.file, silent.here).name}" has no conversation "${silent.line}", so the game skips it.`;
    if (scene.game === 'car') return checkRooms(text, scene);
    const places = /(?:^|,)\s*location\s/i.test(text) ? [] : SceneWorld.placesOf(scene);
    for (const [, target] of text.matchAll(/(?:^|,)\s*scene\s+([^\s,]+)/gi)) {
      const found = places.map(place => SceneWorld.targetIn(place, target));
      if (places.length && found.every(match => !match)) return `The location ${places.map(({ name }) => name).join(', ')} does not include "${target}", so this does nothing.`;
      const wanted = target.toLowerCase().replace(/\.\w+$/, ''), other = found.find((match, i) => match && SceneWorld.fileName(match.path).toLowerCase() !== wanted && places[i].scenes.filter(({ path }) => SceneWorld.contains(path, target)).length > 1);
      if (other) return `"${target}" opens "${SceneWorld.fileName(other.path)}", because its name also contains "${target}" and it comes first in the location.`;
    }
    return '';
  }

  function checkCondition(text, scene) {
    const known = [...CONDITIONS.filter(item => allowed(item, scene.game)).map(({ name }) => name), ...EXTRA[scene.game]];
    if (text.includes('|') && !PIPES.includes(scene.game)) return 'This game does not understand "|". Use "," when everything must be true.';
    if (text.includes('|') && text.includes(',')) return 'With "|" in the condition, one true part is enough, also for the parts split by ",".';
    for (const part of text.split(/[,|]/).map(value => value.trim()).filter(Boolean)) {
      const name = part.replace(/^!\s*/, '').split(/\s+/)[0].toLowerCase();
      if (!known.includes(name)) return `"${name}" is not a known condition, so this part is always ${part[0] === '!' ? 'true' : 'false'}.`;
      if (name === 'talk' && !/^!?\s*talk\s+[a-z]{2}/i.test(part)) return 'This can crash the game. "talk" needs two letters here: the conversation and its thread, such as "talk aa".';
    }
    return '';
  }

  const check = (mode, text, scene) => mode === 'script' ? checkScript(text, scene) : checkCondition(text, scene);

  const items = scene => [...new Set(choices('item', { scene, scenes: [] }))];
  const elementNames = scene => [...new Set(choices('element', { scene, scenes: [] }))];

  return { COMMANDS, OTHER, allowed, choices, open, items, elementNames, check, follow, preview, walks, routes, destination, strings, MINIGAMES, ROLES, CURSORS, ANIMATIONS, COMBINE };
})();
