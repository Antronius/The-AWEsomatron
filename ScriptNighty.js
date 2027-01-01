// The script language of SpongeBob SquarePants: Nighty Nightmare (nn) and Avatar: The Last Airbender (av), and the files their scripts use.
// Both games have the same engine. Avatar is a little older, and its table is at 4C84C0 in AVATAR.exe, handled at 440390.
// The commands and their order come from the table at 4C39A0 in SB6.exe, and the words each one reads from its part of 43C3D0.
const ScriptNighty = (() => {
  const LINE = 179, TITLES = { nn: 'SpongeBob: Nighty Nightmare', av: 'Avatar: The Last Airbender' };
  // Whether a game has levels and this script language.
  const isGame = game => Object.hasOwn(TITLES, game);
  const arg = (name, kind = 'word', more = {}) => ({ name, kind, ...more });
  const number = (name, value = '', optional = false) => ({ name, kind: 'number', value, optional });
  const pick = (name, ...options) => ({ name, kind: 'pick', options });
  const maybe = item => ({ ...item, optional: true });
  const YES = (name, yes = 'Yes', no = 'No') => pick(name, ['true', yes], ['false', no]);
  const OBJECT = arg('Object', 'nnObject'), CHARACTER = arg('Character', 'nnObject'), DEF = arg('Definition', 'nnDef', { hint: 'spotlight.def' }), ITEM = arg('Item', 'nnItem', { hint: 'I_BINOCS' });
  const X = number('Left / right', 0), Y = number('Up / down', 0), Z = number('Depth', 500);
  // The rest of the line, which is a command of its own.
  const REST = (name, optional = false) => ({ name, kind: 'nnCommand', rest: true, optional, value: '' });
  const CONDITIONS = [['=', 'is the number'], ['!=', 'is not the number'], ['>', 'is more than'], ['<', 'is less than'], ['>=', 'is at least'], ['<=', 'is at most'], ['isstring', 'is the text'], ['!isstring', 'is not the text'], ['touching', 'touches the object'], ['!touching', 'does not touch the object'], ['has', 'has the item'], ['!has', 'does not have the item'], ['hasatall', 'has the item anywhere'], ['!hasatall', 'has the item nowhere'], ['isequipped', 'uses the item'], ['!isequipped', 'does not use the item'], ['hastrunk', 'has the item in the trunk'], ['!hastrunk', 'does not have the item in the trunk']];
  const NOTHING = 'It is in the list of commands of the game, but none of its scripts use it.';

  const COMMANDS = [
    ['Decisions and values', [
      ['if', 'If', 'Runs the command only when the condition is true. For two conditions, the command can be another "if".', [arg('This', 'nnValue', { hint: 'enemieskilled' }), pick('Condition', ...CONDITIONS), arg('That', 'nnValue', { hint: '3' }), REST('Command')]],
      ['set', 'Change a variable', 'Changes a number or text that the game remembers.', [arg('Variable', 'nnVariable'), pick('How', ['=', 'Make it'], ['+=', 'Add'], ['-=', 'Subtract'], ['*=', 'Multiply by'], ['/=', 'Divide by']), arg('Value', 'nnValue', { value: '1' })]],
      ['var', 'Make a variable', 'Makes a new variable. It has to be made before it is used.', [pick('Kind', ['float', 'Number'], ['int', 'Whole number'], ['string', 'Text']), arg('Name', 'nnVariable'), { ...pick('Keep it', ['', 'No'], ['1', 'Yes, "Save the variables" saves it']), optional: true }]],
      ['getrandom', 'Random number', 'Puts a random whole number in a variable.', [arg('Variable', 'nnVariable'), number('From', 1), number('To', 3)]],
      ['getobjvar', 'Read a property as text', 'Puts the value of a property of an object in a variable.', [OBJECT, arg('Property', 'nnProperty'), arg('Variable', 'nnVariable')]],
      ['getobjvarfloat', 'Read a property as a number', 'Puts the value of a property of an object in a variable that holds a number.', [OBJECT, arg('Property', 'nnProperty'), arg('Variable', 'nnVariable')]],
      ['savevarlist', 'Save the variables', 'Writes the variables that are kept to a file that is a script, so they can be loaded again.', [arg('File', 'nnFile', { value: 'cmn/scr/savedvars.txt' })]],
      ['watch', 'Show a variable on the screen', 'Shows a variable as a number on the screen, or stops showing it.', [arg('Variable', 'nnVariable'), YES('Show it'), maybe(number('Across the screen')), maybe(number('Down the screen'))]],
      ['clearwatchvars', 'Stop showing variables', 'Removes every variable from the screen.', []]
    ]],
    ['Script', [
      ['script', 'Run a script', 'Runs a script of this level, or one from CMN\\SCR. The words after the name are param1 to param6 in that script.', [arg('Script', 'script'), ...[1, 2, 3, 4, 5, 6].map(i => maybe(arg(`param${i}`, 'nnValue')))]],
      ['wait', 'Wait', 'Waits this many seconds before the next line. With a command after it, only that command waits.', [number('Seconds', 1), REST('Only this command', true)]],
      ['return', 'Stop this script', 'The lines below are not run.', []],
      ['resetscript', 'Forget waiting commands', 'Stops everything that is waiting because of "wait".', []],
      ['pausescripttimers', 'Pause waiting commands', 'Holds everything that is waiting because of "wait".', [YES('Pause')]],
      ['addanimtimer', 'Run a command during an animation', 'Runs a command when the animation has played for some time.', [CHARACTER, arg('Animation', 'nnAnimation'), number('Seconds', 0.5), REST('Command')]],
      ['timer', 'Clock', 'Shows a clock that counts down. The script timerended runs when it gets to 0. With 0 seconds it goes away.', [number('Across the screen', 700), number('Down the screen', 30), number('Seconds', 60)]]
    ]],
    ['Objects', [
      ['show', 'Show an object', 'Makes the object visible.', [OBJECT]], ['hide', 'Hide an object', 'Makes the object invisible.', [OBJECT]],
      ['enable', 'Show or hide a button', 'Shows and turns on a picture or button on the screen, or hides and turns it off.', [OBJECT, YES('Turn it', 'On', 'Off')]],
      ['activate', 'Switch an object on or off', 'An object that is off does not do anything.', [OBJECT, YES('Turn it', 'On', 'Off')]],
      ['spawnatobj', 'Make an object from a definition', 'Makes a new object at the place of another object.', [arg('At the object', 'nnObject'), DEF, maybe(number('Move across')), maybe(number('Move up')), maybe(YES('Visible'))]],
      ['createobj', 'Make an empty object', NOTHING, [arg('Tag'), pick('Kind', ['c3danimatedobject', 'Model'], ['c3dpiecesplayer', 'Player']), X, Y, Z]],
      ['deleteobj', 'Remove an object', 'Removes the object from the level.', [OBJECT]],
      ['setobjvar', 'Change a property', 'Changes a property of an object, like in the Level Editor.', [OBJECT, arg('Property', 'nnProperty'), arg('Value', 'nnValue')]],
      ['setallobjvar', 'Change a property of many objects', 'Changes a property of every object with this value for NAME.', [arg('NAME of the objects', 'nnName'), arg('Property', 'nnProperty'), arg('Value', 'nnValue')]],
      ['addobjvar', 'Add a property', NOTHING, [OBJECT, arg('Property', 'nnProperty'), arg('Value', 'nnValue')]], ['remobjvar', 'Remove a property', NOTHING, [OBJECT, arg('Property', 'nnProperty'), arg('Value', 'nnValue')]],
      ['setflag', 'Change a flag', NOTHING, [OBJECT, number('Flag', 1), YES('Turn it', 'On', 'Off')]],
      ['settexture', 'Change the picture', 'Gives a 2D object another picture.', [OBJECT, arg('Picture', 'nnPicture')]],
      ['translucent', 'Opacity', 'Changes how much can be seen through the object. 100 is solid and 0 is invisible.', [OBJECT, number('Percent', 100)]],
      ['fadein', 'Fade in', 'Shows the object slowly.', [OBJECT, number('Seconds', 1), maybe(number('Second number'))]], ['fadeout', 'Fade out', 'Hides the object slowly.', [OBJECT, number('Seconds', 1), maybe(number('Second number'))]],
      ['setopl', 'When an object works', 'Objects with a lower level than the game stand still. See "What works in the game".', [OBJECT, number('Level', 1)]], ['setcollision', 'Set collision', NOTHING, [OBJECT]],
      ['tag', 'Tag', NOTHING, [arg('Tag')]], ['setpiece', 'Change a piece of the player', NOTHING, [OBJECT, pick('Piece', ['hair', 'Hair'], ['head', 'Head'], ['shoes', 'Shoes']), arg('Value')]]
    ]],
    ['Places and movement', [
      ['setposition', 'Put in a place', 'Puts the object in a place at once.', [OBJECT, X, Y, Z]], ['addposition', 'Move by a distance', 'Moves the object at once, counted from where it is.', [OBJECT, X, Y, number('Depth', 0)]],
      ['setpositionobj', 'Put at another object', 'Puts the object at the place of another object.', [OBJECT, arg('At the object', 'nnObject')]], ['setdefaultposobj', 'Set the place to return to', 'The character returns to the place of the other object.', [CHARACTER, arg('At the object', 'nnObject')]],
      ['moveto', 'Slide to a place', 'Moves a picture on the screen to a place.', [OBJECT, X, Y, number('Speed', 300), number('Acceleration', 0)]], ['movetoobj', 'Slide to another object', 'Moves a picture on the screen to another object.', [OBJECT, arg('To the object', 'nnObject'), number('Speed', 300), number('Acceleration', 0)]],
      ['scaleto', 'Change the size slowly', 'Changes the size of a picture on the screen.', [OBJECT, number('Width', 1), number('Height', 1), number('Speed', 1)]], ['setscale', 'Set the size', 'Changes the size of the object at once.', [OBJECT, number('Width', 1), number('Height', 1), number('Depth', 1)]],
      ['setrotation', 'Set the rotation', 'Turns the object at once.', [OBJECT, number('Around x', 0), number('Around y', 0), number('Around z', 0)]], ['rotateto', 'Turn slowly', 'Turns a model at this speed.', [OBJECT, number('Around x', 0), number('Around y', 0), number('Around z', 0), number('Speed', 90)]],
      ['runtopos', 'Run to a place', 'The character runs to a place in the level.', [CHARACTER, X, Y]], ['lockto', 'Attach to a character', 'The object follows the character.', [CHARACTER, OBJECT]],
      ['setcollisiongrid', 'Switch walls', 'Turns a group of walls off or on. The groups are painted in the Level Editor.', [number('Group of walls', 1), pick('Walls', ['0', 'Off'], ['1', 'On'])]]
    ]],
    ['Characters', [
      ['playanim', 'Play an animation', 'Plays an animation of a character or model.', [OBJECT, arg('Animation', 'nnAnimation'), YES('Repeat'), maybe(number('Speed'))]], ['stopanim', 'Stop an animation', NOTHING, [OBJECT, arg('Animation', 'nnAnimation')]],
      ['addcurrhitpoints', 'Change the health', 'Adds health to a character. A number below 0 hurts it.', [CHARACTER, number('Health', 10)]], ['takehit', 'Be hit', NOTHING, [CHARACTER]],
      ['fireprojectile', 'Shoot', 'The character fires its bullet, or the one of the definition. The three numbers say where to, counted from the character.', [CHARACTER, maybe(number('Across')), maybe(number('Up')), maybe(number('Depth')), maybe(DEF)]], ['executeweapon', 'Use a weapon', 'The character uses a weapon.', [CHARACTER, arg('Weapon', 'nnWeapon')]], ['disableweapons', 'Take the weapons away', 'The character cannot use weapons any more.', [CHARACTER]],
      ['stopplayer', 'Stop the player', 'The player stops walking.', []], ['activateplayer', 'Activate the player', NOTHING, []], ['setplayer', 'Choose the player', 'The player controls this character.', [CHARACTER]], ['setstealth', 'Sneak', 'Turns sneaking on or off.', [YES('Sneak')]],
      ['resetai', 'Start the characters again', 'Every character goes back to its own behaviour, except these.', [1, 2, 3].map(i => maybe(arg(`Not this one ${i}`, 'nnObject')))], ['waitai', 'Make the characters wait', 'Every character stands still, except these.', [1, 2, 3].map(i => maybe(arg(`Not this one ${i}`, 'nnObject')))], ['applyplayerstatsto', 'Give the skills of the player', NOTHING, [CHARACTER]],
      ['activatecheckpoint', 'Use a checkpoint', 'The character comes back at this checkpoint.', [CHARACTER, arg('Checkpoint', 'nnObject')]], ['lastcheckpoint', 'Back to the checkpoint', 'Puts the character at the last checkpoint.', [CHARACTER]]
    ]],
    ['Items', [
      ['addinventory', 'Give an item to carry', 'Gives a character an item that can be used, such as a key or a bubble blaster.', [CHARACTER, arg('Definition', 'nnDef', { hint: 'inv_vac.def' })]], ['removeinventory', 'Take a carried item', 'Takes an item from "Give an item to carry" away.', [CHARACTER, arg('Definition', 'nnDef', { hint: 'inv_vac.def' })]],
      ['displayinventory', 'Show the carried items', 'Shows the items of a character on the screen. 0 shows nothing.', [CHARACTER, number('How', 2)]],
      ['has', 'Give an item', 'The character has the item from now on.', [CHARACTER, ITEM, maybe(number('Number'))]], ['removehas', 'Take an item', 'The character does not have the item any more.', [CHARACTER, ITEM, maybe(number('Number'))]],
      ['equip', 'Use an item', 'The character starts to use an item.', [CHARACTER, ITEM, maybe(arg('Value', 'nnValue'))]], ['unequip', 'Stop using an item', 'The character stops using an item.', [CHARACTER, ITEM]], ['numequipped', 'Count the used items', 'Puts the number of items the character uses in the variable NumFound.', [CHARACTER]],
      ['grab', 'Hold an object', 'The mouse pointer holds the object, or lets go of it.', [OBJECT, YES('Hold it')]], ['setequiphas', 'Set a used item', NOTHING, [CHARACTER, ITEM, maybe(number('Number'))]], ['addtolife', 'Make an item last longer', NOTHING, [CHARACTER, ITEM, number('Amount', 1)]],
      ['setpermanent', 'Keep an item', 'Sets whether the character keeps an item for good.', [CHARACTER, ITEM, pick('Keep it', ['1', 'Yes'], ['0', 'No'])]], ['removenonperm', 'Take the items that are not kept', NOTHING, [CHARACTER]],
      ['sethaslocation', 'Set the place of an item', NOTHING, [CHARACTER, ITEM, number('Place', 0)]], ['drawlocations', 'Draw places for items', NOTHING, [number('Place', 0), number('Across', 0), number('Down', 0), number('Width', 0), number('Height', 0)]]
    ]],
    ['Speech', [
      ['talk', 'Start a conversation', 'Starts a conversation from dialogue\\dialogue.txt. The script dialogended runs after it, with both numbers as one word: 6 and 1 give 61.', [arg('Conversation', 'nnTalk'), number('Part', 1)]],
      ['stoptalk', 'Stop the conversation', 'Stops the conversation at once.', []], ['canceltalk', 'Cancel the conversation', 'Closes the conversation.', []], ['pausetalk', 'Pause the conversation', 'Pauses or continues the conversation.', [YES('Pause')]],
      ['talkcolor', 'Colour of the speech', 'Each number goes from 0 to 1.', [number('Red', 1), number('Green', 1), number('Blue', 1)]], ['loadtalk', 'Open another dialogue file', 'Uses this file from the dialogue folder.', [arg('File', 'word', { hint: 'dialogue.txt' })]],
      ['drawtext', 'Show text', 'Shows a word on the screen. Spaces are not possible in it.', [number('Seconds', 3), number('Across the screen', 400), number('Down the screen', 300), number('Size', 1), pick('Colour', ['white', 'White'], ['black', 'Black'], ['red', 'Red'], ['green', 'Green'], ['blue', 'Blue']), arg('Text')]]
    ]],
    ['Sound and film', [
      ['playsound', 'Play a sound', 'Plays a sound. The variable keeps which sound it is, so it can be stopped.', [arg('Sound', 'nnSound'), YES('Repeat'), arg('Variable', 'nnVariable', { optional: true })]], ['playonesound', 'Play only this sound', 'Like "Play a sound", but stops the sound that is in the variable first.', [arg('Sound', 'nnSound'), YES('Repeat'), arg('Variable', 'nnVariable')]],
      ['stopsound', 'Stop a sound', 'Stops the sound that is in the variable.', [arg('Variable', 'nnVariable')]], ['stopallsounds', 'Stop every sound', 'Stops everything that plays, also the music.', []], ['pauseallsounds', 'Pause every sound', 'Pauses everything that plays.', []], ['unpauseallsounds', 'Continue every sound', 'Continues the paused sounds.', []], ['cachesound', 'Load a sound', NOTHING, [arg('Sound', 'nnSound')]],
      ['playbink', 'Play a film', 'Plays a film. The script BinkDone runs after it.', [arg('Film', 'nnMovie'), maybe(YES('Second word'))]]
    ]],
    ['Camera and picture', [
      ['fixcamera', 'Fix the camera', 'Keeps the camera in one place, or lets it follow the player again.', [YES('Fix it', 'Yes', 'No, follow the player'), number('Left / right', 1), number('Up / down', 1)]], ['setcameratoobj', 'Look at an object', 'Puts the camera at the object at once.', [OBJECT]], ['lockcameratoobj', 'Follow an object', 'The camera follows this character.', [CHARACTER]],
      ['movecamerato', 'Move the camera', 'Moves the camera to a place. The script cameraarrived runs when it gets there.', [X, Y, number('Speed', 200)]], ['movecameratoobj', 'Move the camera to an object', 'The script cameraarrived runs when it gets there.', [OBJECT, number('Speed', 200)]],
      ['zoomto', 'Zoom', 'Changes the zoom slowly. The scripts of the game use 0 to go back to the normal zoom.', [number('Zoom', 0)]], ['setcamz', 'Set the height of the camera', NOTHING, [number('Height', 0)]],
      ['spawneffect', 'Show an effect', NOTHING, [arg('Effect', 'nnPicture'), number('Seconds', 1), X, Y, number('Width', 1), number('Height', 1)]], ['spawneffect2', 'Show an effect with a tag', NOTHING, [arg('Effect', 'nnPicture'), arg('Tag'), X, Y, number('Width', 1), number('Height', 1)]]
    ]],
    ['Screen', [
      ['cursor', 'Mouse pointer', 'Changes the mouse pointer.', [pick('Pointer', ['on', 'Show'], ['off', 'Hide'], ...['walk', 'grab', 'point', 'target', 'shoot', 'talk', 'drop', 'arrow', 'dig', 'locked', 'stealth', 'none'].map(name => [`cursor_${name}`, name[0].toUpperCase() + name.slice(1)]))]],
      ['setmeter', 'Set a meter', 'Fills a meter, such as the bar of killed enemies.', [arg('Meter', 'nnObject'), arg('Value', 'nnValue'), arg('Full at', 'nnValue', { value: '100' })]], ['addtometer', 'Add to a meter', 'Fills a meter further.', [arg('Meter', 'nnObject'), number('Amount', 1)]],
      ['bonuspoints', 'Give points', 'Shows points at an object and adds them.', [OBJECT, number('Move across', 0), number('Move up', 0), number('Points', 50)]], ['showstats', 'Show the statistics', 'Shows or hides the statistics.', [YES('Show')]], ['menuactive', 'Menu', 'Tells the game that a menu is open.', [YES('Open')]], ['setui', 'Choose the screen', 'Shows one of the screens inside the game program. 0 is none.', [number('Screen', 0)]],
      ['setloadscreen', 'Picture while loading', 'Sets the pictures that are shown while the next level loads.', [arg('Picture in front', 'nnPicture'), maybe(arg('Picture behind', 'nnPicture'))]]
    ]],
    ['Levels and the game', [
      ['loadlevel', 'Open a level', 'Leaves this level and opens another.', [arg('Level', 'nnLevel', { hint: 'level1/levelfile/sbhappy' }), maybe(YES('Add it to this level')), maybe(number('Seconds', 0.001))]], ['loadhud', 'Open a HUD', 'Shows a level with the pictures on the screen, such as the health. It is in the folder of this level, or in CMN\\Levelfile.', [arg('HUD', 'nnHud')]],
      ['loadmini', 'Open a small level', NOTHING, [arg('Level', 'nnLevel')]], ['unloadmini', 'Leave the small level', NOTHING, [maybe(arg('At the object', 'nnObject'))]], ['savelevel', 'Save the level', NOTHING, [arg('File')]],
      ['pause', 'Pause the game', 'Pauses or continues the game.', [YES('Pause')]], ['gameactive', 'Run the game', 'Lets the game run, or holds it.', [YES('Run')]], ['setgpl', 'What works in the game', 'Only objects with this level or a higher one work. 0 is nothing, 1 is normal, 2 is for windows, and 3 for windows over those.', [number('Level', 1)]],
      ['saveplayer', 'Save the player', 'Saves the player to disk.', []], ['restoreplayerlist', 'Restore the player', NOTHING, []], ['setmission', 'Set the mission', 'Sets the number of the mission.', [number('Mission', 1)]], ['winepisode', 'Win a chapter', NOTHING, [number('Chapter', 1)]], ['hasepisode', 'Ask if a chapter is there', NOTHING, [number('Chapter', 1), arg('Variable', 'nnVariable')]],
      ['minigame', 'Start a minigame', 'The minigames are left from an older game, and their files are not there.', [number('Minigame', 0)]], ['cleargamestates', 'Clear the game states', 'Forgets the states of the game.', []], ['exitgame', 'Leave the game', 'Closes the game.', []],
      ['canspendpoints', 'Ask if there are points to spend', NOTHING, [arg('Variable', 'nnVariable')]], ['modstats', 'Change the skills', NOTHING, [YES('Done')]], ['fileexists', 'Ask if a file is there', NOTHING, [arg('File', 'nnFile'), arg('Variable', 'nnVariable')]], ['deletefile', 'Delete a file', NOTHING, [arg('File', 'nnFile')]], ['setdir', 'Set the script folder', NOTHING, [arg('Folder')]]
    ]],
    ['For testing', [
      ['print', 'Print a value', 'Writes a variable or text to the debug log.', [arg('Variable or text', 'nnValue')]], ['debug', 'Debug', 'Turns the debug texts on or off.', [pick('Texts', ['on', 'On'], ['off', 'Off'], ['log', 'Log'])]], ['setdebug', 'Debug a character', 'Shows what the character does.', [CHARACTER]], ['cheat', 'Cheat', 'What it does is not fully known.', []]
    ]]
  ].flatMap(([group, list]) => list.map(([name, title, about, args]) => ({ group, name, title, about, args, literal: '' })));

  // What is different in Avatar. The rest of its commands read the same words.
  const AVATAR = [...COMMANDS.filter(({ name }) => name !== 'stoptalk').map(item => {
    const change = {
      talk: { about: 'Starts a conversation from dialogue\\dialogue.txt, and the player stops walking. The script dialogended runs after it, with both numbers as one word: 6 and 1 give 61.', args: [...item.args, maybe(pick('Player stops walking', ['', 'Yes'], ['false', 'No']))] },
      lockcameratoobj: { about: 'The camera follows this character. With a second object, it keeps both of them in the picture.', args: [CHARACTER, maybe(arg('And this object', 'nnObject'))] },
      movetoobj: { about: 'Moves a picture on the screen or an effect to another object.' },
      addinventory: { about: 'Gives a character an item that can be used, such as a kind of bending.' }
    }[item.name], args = change?.args ?? item.args, hints = { 'inv_vac.def': 'inv_airblast.def', 'spotlight.def': 'fireblast.def', I_BINOCS: '', 'level1/levelfile/sbhappy': 'kyoshi/levelfile/start' };
    return { ...item, ...change, args: args.map(each => each.hint in hints ? { ...each, hint: hints[each.hint] } : each) };
  }),
  { group: 'Objects', name: 'destroyallbullets', title: 'Remove every bullet', about: 'Removes all the bullets that are in the level.', args: [], literal: '' },
  { group: 'Screen', name: 'interfaceclicked', title: 'Set if the screen was clicked', about: 'Sets whether the game thinks that a button on the screen was clicked, and not the level. The menus use it.', args: [YES('Clicked')], literal: '' }];
  const commandsOf = game => game === 'av' ? AVATAR : COMMANDS;

  // The scripts that the program starts by itself.
  const STARTED = {
    init: 'when the level is opened', postload: 'after the level is loaded', gameinit: 'when the game starts', hudinit: 'when a HUD is opened', savedvars: 'to load the saved variables', help: 'when help is asked for', loadgamemenu: 'to open the menu of the game', escapehit: 'when Esc is pressed',
    enemykilled: 'when an enemy is destroyed. param1 is the enemy', died: 'when a character dies. param1 is the character', fainted: 'when the player has no health left', bosskilled: 'when the boss is destroyed', nextwave: 'for each wave of enemies. param1 is the number of the wave', damageblocked: 'when a hit is blocked', frozen: 'when a character freezes', unfrozen: 'when a character stops being frozen',
    enemyattacking: 'when an enemy attacks. param1 is the enemy', searchfound: 'when a character finds what it searched for', invulnerableclick: 'when the player shoots at something that cannot be hurt', hiteffect: 'when something is hit', dialogstarted: 'when a conversation starts. param1 is its numbers as one word', dialogended: 'when a conversation ends. param1 is its numbers as one word',
    binkdone: 'when a film ends', cameraarrived: 'when the camera arrives', timerended: 'when the clock gets to 0', updateinvdraw: 'when the items change', toofar: 'when the player clicks on something too far away', effectclicked: 'when an effect is clicked', effectdone: 'when an effect ends', meterempty: 'when a meter is empty', metermaxed: 'when a meter is full',
    laserstart: 'when a laser starts', laserfired: 'when a laser is fired', stealthon: 'when sneaking starts', stealthoff: 'when sneaking ends', deactivaterapidfire: 'when rapid fire ends', deactivateshield: 'when the shield ends', deactivatespeed: 'when the speed ends', showtextbox: 'to show a question', hidetextbox: 'to hide a question', tbyes: 'when the player answers yes', tbno: 'when the player answers no',
    menurotatecomplete: 'when a menu has turned', activateweapon: 'when a weapon starts', deactivateweapon: 'when a weapon stops', blockanim: 'when a character blocks', mapclicked: 'when the map is clicked', minigamedone: 'when a minigame ends'
  };

  const STARTED_AVATAR = { ...STARTED, combo: 'when the character plays its COMBO animation', hitbullettype: 'when a bullet hits an object that has a TYPE. param1 is the TYPE', endreached: 'when an effect gets to the place "moveto" sent it to. param1 is the effect' };
  const startedBy = (name, game) => (game === 'av' ? STARTED_AVATAR : STARTED)[name.toLowerCase()];
  const WEAPONS = ['w_laser', 'w_meleeattack', 'w_fireprojectile', 'w_speedburst', 'w_stealth', 'w_callminions', 'w_minions', 'w_vac', 'w_shroud'];
  const weaponsOf = game => game === 'av' ? ['w_airblast', 'w_airthrust', 'w_airshield', 'w_airscooter', 'w_arcticwaters', 'w_avatarmode', ...WEAPONS] : WEAPONS;

  const AREA = /^(?:(.*)\/)?([^/]+)\/(scripfile|levelfile)\/([^/]+)(?:\/[^/]*)?$/i, COMMON = /^(?:(.*)\/)?cmn\/scr\/[^/]*$/i;
  const baseName = path => path.split(/[\\/]/).pop();
  const bare = path => baseName(path).replace(/\.[^.]*$/, '');
  const isScript = path => /\.txt$/i.test(path) && (/(^|\/)scripfile\/[^/]+\/[^/]+$/i.test(path) || COMMON.test(path));
  const folderOf = path => path.split('/').slice(0, -1).join('/').toLowerCase();
  // The folder of the game that a script, level or definition is in, with a / at the end.
  const rootOf = path => {
    const found = AREA.exec(path) ?? COMMON.exec(path) ?? /^(?:(.*)\/)?def\/.*$/i.exec(path);
    return found?.[1] ? `${found[1]}/` : '';
  };
  let files = [], variables = [], reading = null, talks = new Map(), games = new Map();

  function setFiles(entries) {
    files = entries;
    games = new Map();
    variables = [];
    talks = new Map();
    reading = null;
  }

  // Which game a script, level or definition belongs to. A copy of the game has its program, and otherwise the folders with the levels tell it.
  function gameOf(path) {
    const root = rootOf(path).toLowerCase();
    if (!games.has(root)) {
      const has = pattern => files.some(file => file.path.toLowerCase().startsWith(root) && pattern.test(file.path.slice(root.length)));
      games.set(root, has(/^avatar\.exe$/i) ? 'av' : has(/^sb6\.exe$/i) ? 'nn' : has(/^(bato|isle|kyoshi|north|omashu|scar|zuko)\/(levelfile|scripfile)\//i) ? 'av' : 'nn');
    }
    return games.get(root);
  }

  const isLevel = path => /(^|\/)levelfile\/[^/.]+$/i.test(path);
  const isCommon = path => COMMON.test(path);
  const inGame = path => {
    const root = rootOf(path).toLowerCase();
    return files.filter(file => file.path.toLowerCase().startsWith(root));
  };
  const local = (file, path) => file.path.slice(rootOf(path).length);

  // The level a script belongs to, or null for the scripts of every level.
  function levelOf(path) {
    const found = AREA.exec(path);
    if (!found || found[3].toLowerCase() !== 'scripfile') return null;
    const wanted = `${rootOf(path)}${found[2]}/levelfile/${found[4]}`.toLowerCase();
    return files.find(file => file.path.toLowerCase() === wanted) ?? null;
  }

  // The scripts that can be started by the script, level or definition at the path. Those of its own level are first.
  function scriptsFor(path) {
    const found = AREA.exec(path), root = rootOf(path).toLowerCase(), own = found ? `${root}${found[2]}/scripfile/${found[4]}`.toLowerCase() : null;
    const all = inGame(path).filter(file => isScript(file.path)), mine = own && all.filter(file => folderOf(file.path) === own), common = all.filter(file => isCommon(file.path));
    return mine ? [...mine, ...common] : [...common, ...all.filter(file => !isCommon(file.path))];
  }

  const scriptFor = (path, name) => scriptsFor(path).find(file => bare(file.path).toLowerCase() === name.toLowerCase().replace(/\.txt$/, '')) ?? null;

  // Whether a script can be started from another place. The own scripts of a level cannot be started from other levels.
  function reaches(from, script) {
    if (rootOf(from).toLowerCase() !== rootOf(script).toLowerCase()) return false;
    if (isCommon(script) || isCommon(from) || /\.def$/i.test(from)) return true;
    const a = AREA.exec(from), b = AREA.exec(script);
    return Boolean(a && b) && a[2].toLowerCase() === b[2].toLowerCase() && (isLevel(from) || a[4].toLowerCase() === b[4].toLowerCase());
  }

  const text = new TextDecoder('windows-1252');
  const textOf = async file => text.decode(await (await file.handle.getFile()).arrayBuffer());

  // Reads the variables and conversations of the game once. "ready" is called when they are there.
  function read(path, ready) {
    const root = rootOf(path).toLowerCase();
    if (reading === root) return;
    reading = root;
    (async () => {
      const mine = files, all = inGame(path), names = new Map(), spoken = new Map();
      const texts = await Promise.all(all.filter(file => isScript(file.path)).map(file => textOf(file).catch(() => '')));
      for (const [, name] of texts.join('\n').matchAll(/^[ \t]*var[ \t]+(?:float|int|string)[ \t]+(\S+)/gim)) if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
      const dialogue = all.find(file => local(file, path).toLowerCase() === 'dialogue/dialogue.txt');
      for (const line of dialogue ? (await textOf(dialogue)).split(/\r?\n/) : []) {
        const [scene, talk, part, , speaker, words] = line.split('\t');
        if (!/^\d+$/.test(talk ?? '') || !words) continue;
        const key = `${talk} ${part}`;
        if (!spoken.has(key)) spoken.set(key, { scene, lines: [] });
        spoken.get(key).lines.push(`${speaker}: ${words.trim()}`);
      }
      if (mine !== files) return;
      variables = [...names.values()].sort((a, b) => a.localeCompare(b));
      talks = spoken;
      ready();
    })().catch(() => {});
  }

  const spoken = (talk, part) => talks.get(`${talk} ${part}`)?.lines.join('\n') ?? '';
  const PLAYERS = [['myplayer', 'The player'], ['player', 'The player']], PARAMS = [1, 2, 3, 4, 5, 6].map(i => [`param${i}`, `Word ${i} after the name of this script`]);
  const PATHS = { nnSound: /\.wav$/i, nnPicture: /\.(tga|jpg|png|dds|bmp)$/i, nnMovie: /\.bik$/i, nnLevel: /(^|\/)levelfile\/[^/.]+$/i };
  const unique = list => [...new Map(list.filter(Boolean).map(item => [(Array.isArray(item) ? item[0] : item).toLowerCase(), item])).values()];

  // What can be written in a field. "objects" are those of the level the script runs in, and "lines" those of the script.
  function names(kind, { path = '', objects = [], lines = [] } = {}) {
    const all = () => inGame(path), own = isScript(path) ? PARAMS : [];
    const made = lines.flatMap(line => /^\s*var\s+\S+\s+(\S+)/i.exec(line)?.[1] ?? []);
    const property = name => [...new Set(objects.map(object => object.get(name)).filter(value => value && !/^none$/i.test(value)))].sort();
    if (PATHS[kind]) return all().filter(file => PATHS[kind].test(file.path)).map(file => local(file, path)).sort();
    switch (kind) {
      case 'script': return unique(scriptsFor(path).map(file => bare(file.path)));
      case 'nnObject': return unique([...PLAYERS, ...own, ...objects.map(object => object.name).filter(Boolean).sort()]);
      case 'nnName': return property('NAME');
      case 'nnDef': return unique([...own, ...all().filter(file => /(^|\/)def\/.+\.def$/i.test(file.path)).map(file => baseName(file.path)).sort()]);
      case 'nnItem': return unique([...own, ...all().filter(file => /(^|\/)def\/.*\/i_[^/]*\.def$/i.test(file.path)).map(file => bare(file.path)).sort()]);
      case 'nnVariable': return unique([...made, ...variables]);
      case 'nnValue': return unique([...own, ...made, ...variables, 'player', 'true', 'false']);
      case 'nnProperty': return unique(['ai_state', 'is_visible', 'can_collide', 'is_active', 'file', 'hitpoints', 'speed', 'color_rgba', 'translucency', ...objects.flatMap(object => object.props.map(([name]) => name.toLowerCase()))]);
      case 'nnAnimation': return unique(['idle1', 'idle2', 'walk', 'run', 'attack1', 'attack2', 'hit', 'died', 'talk', ...all().filter(file => /\.gr2$/i.test(file.path) && !/_model[^/]*$/i.test(file.path)).map(file => bare(file.path)).sort()]);
      case 'nnWeapon': return weaponsOf(gameOf(path));
      case 'nnHud': return unique(all().filter(file => isLevel(file.path)).map(file => baseName(file.path)));
      case 'nnTalk': return unique([...talks].map(([key, { scene, lines: [first] }]) => [key.split(' ')[0], `${scene}: ${first.slice(0, 60)}`]));
      default: return [];
    }
  }

  const KINDS = { nnSound: 'sound', nnPicture: 'picture', nnMovie: 'film', nnLevel: 'level', nnDef: 'definition', nnHud: 'HUD' };

  // Says what is missing when a word names a file that is not in the mod folder.
  function missing(kind, value, path) {
    if (!KINDS[kind] || !value || /^(param\d|none)$/i.test(value)) return '';
    const tidy = value.replaceAll('\\', '/').replace(/\/+/g, '/').toLowerCase(), wanted = kind === 'nnDef' && !/\.def$/.test(tidy) ? `${tidy}.def` : tidy;
    return names(kind, { path }).some(item => (Array.isArray(item) ? item[0] : item).toLowerCase() === wanted) ? '' : `The mod folder has no ${KINDS[kind]} called "${value}".`;
  }

  return { LINE, TITLES, CONDITIONS, isGame, gameOf, commandsOf, startedBy, weaponsOf, isScript, isLevel, isCommon, rootOf, setFiles, levelOf, scriptsFor, scriptFor, reaches, read, spoken, names, missing };
})();
