// The property panel of the Level Editor.
const LevelFields = (() => {
  const TYPES = {
    '2SPR': 'Picture', '3DAI': 'Character or model', '3DSC': 'Flying character', '3DSG': 'Model', '2CHK': 'Checkpoint', '3PAT': 'Patrol point', '2POW': 'Powerup', '2ITM': 'Trigger', '2PIC': 'Item to pick up', '2EFF': 'Effect',
    '2INT': 'Button', '2MET': 'Meter', '2MEN': 'Menu', '2SPO': 'Animated picture', '3PAR': 'Particles'
  };
  const HITS = ['AIR', 'CHEESE', 'FOAM', 'LASER', 'OIL', 'FIRE', 'ICE', 'FREEZE', 'BLAST', 'SHIELDELIMINATOR'];
  const AI = ['AI_NONE', 'AI_WAITING', 'AI_PLAYERCONTROL', 'AI_GUARD', 'AI_RETURNTOGUARD', 'AI_PATROL', 'AI_PATROLATTACK', 'AI_WAITTOATTACK', 'AI_ATTACK', 'AI_RANGEDATTACK', 'AI_SENTRYATTACK', 'AI_WANDERATTACK', 'AI_TURRET', 'AI_FLYING', 'AI_FEAR', 'AI_SEARCHING', 'AI_THINKING', 'AI_ARENA', 'AI_PROTECT', 'AI_BUDDIE', 'AI_LOOSEBUDDIE', 'AI_FROZEN'];
  const CONDITIONS = ['NONE', 'CLICK', 'UNCLICK', 'ROLLOVER', 'UNROLLOVER', 'TOUCH', 'DROP', 'ARRIVED'];
  const ANIMATIONS = ['ANIM', 'IDLE1', 'IDLE2', 'WALK', 'RUN', 'TURN', 'BACKUP', 'JUMP', 'RUNJUMP', 'TALK', 'HIT', 'BLASTED', 'DIED', 'DEATH', 'ATTACK1', 'ATTACK2', 'ATTACK3', 'ATTACK4', 'ATTACK5', 'ATTACK6', 'ATTACK7', 'COMBO', 'BLOCK', 'AIM', 'IDLEGUN', 'RUNGUN', 'GUNIDLE', 'STEALTHWALK', 'SPEEDBURST', 'ANIMSTATE'];
  const TITLES = { LSTRAFE: 'Dodge left', RSTRAFE: 'Dodge right', FREEZEANIM: 'Frozen' };

  // [property, label, kind]. What is not listed here is shown under "Other properties".
  const GROUPS = [
    ['General', true, [['BASEID', 'Type of object', 'kind'], ['TAG', 'Tag', 'tag'], ['NAME', 'Name', 'text'], ['TYPE', 'Kind', 'text'], ['DEF_FILE', 'Definition', 'def'], ['FILE', 'File', 'file'], ['IS_VISIBLE', 'Visible', 'flag'], ['IS_ACTIVE', 'Active', 'flag']]],
    ['Place', true, [['POSITION', 'Position', 'vector'], ['ROTATION', 'Rotation', 'vector'], ['SCALE', 'Size', 'vector'], ['LAYER', 'Layer', 'number'], ['IS_BEHIND', 'Behind the models', 'flag'], ['IS_WORLD', 'Part of the level', 'flag'], ['IS_HUD', 'Fixed on the screen', 'flag']]],
    ['Conditions and events', true, [1, 2, 3, 4].flatMap(i => [[`CONDITION${i}`, `Condition ${i}`, 'condition'], [`EVENT${i}`, `Event ${i}`, 'event']]).concat([['CALLSCRIPT', 'When picked up', 'event'], ['CLICKSCRIPT', 'When clicked', 'event'], ['CLICKCHECKOBJ', 'Object that must be near', 'object'], ['CLICKRADIUS', 'How near', 'number'], ['TRIGGERBY', 'Set off by', 'object'], ['OBJTOTRIGGER', 'Object to set off', 'object'], ['TRIGGERWHENVISIBLE', 'Only when visible', 'flag'], ['TIMESTOTRIGGER', 'Times (-1 is always)', 'number']])],
    ['Behaviour', true, [['AI_STATE', 'Behaviour', 'ai'], ['NEXTPATROL', 'Next patrol point', 'patrol'], ['HITPOINTS', 'Health', 'number'], ['INVULNERABLE', 'Cannot be hurt', 'flag'], ['IS_ENEMY', 'Enemy', 'flag'], ['SPEED', 'Speed', 'number'], ['RUNSPEED', 'Running speed', 'number'], ['TURNSPEED', 'Turning speed', 'number'], ['AGGRESSION', 'Aggression', 'number'], ['VISIBLERANGE', 'Sees this far', 'number'], ['ATTACKRANGE', 'Attacks this far', 'number'], ['ATTACKRADIUS', 'Attack radius', 'number'], ['DAMAGEPERHIT', 'Damage for each hit', 'number'], ['HAS_WEAPON', 'Has a weapon', 'flag'], ['LEFTBUTTON', 'Left mouse button', 'weapon'], ['RIGHTBUTTON', 'Right mouse button', 'weapon'], ['BULLET', 'Bullet', 'def'], ['BULLETSPEED', 'Bullet speed', 'number'], ['REFIRERATE', 'Time between shots', 'number'], ['FIREDELAYTIME', 'Delay before a shot', 'number'], ['SHOOTOFFSET', 'Shoots from', 'vector'], ['DEATHSPAWN', 'Appears when destroyed', 'def'], ['DROPITEM', 'Drops', 'def'], ['ATTACHEDTO', 'Attached to', 'object'], ['ATTACHEDOFFSET', 'Attached at', 'vector'], ['METER', 'Meter for its health', 'def'], ['HEALTHBAR', 'Has a health bar', 'flag'], ['RING', 'Has a ring on the floor', 'flag'], ['DAMAGEIMMUNITY', 'Not hurt by', 'hit'], ['AFRAIDOFDEATH', 'Runs away when weak', 'flag'], ['RETREATTIME', 'Seconds it runs away', 'number'], ['FORCESTATIC', 'Never pushed away', 'flag'], ['TALKTOME', 'Can be talked to', 'flag'], ['POINTS', 'Points', 'number']]],
    ['Bullet or effect', true, [['DAMAGETYPE', 'Kind of hit', 'hit'], ['LIFE', 'Seconds it lasts (-1 is always)', 'number'], ['TRAIL', 'Trail', 'picture'], ['TRAILTIME', 'Seconds the trail lasts', 'number'], ['CREATESOUND', 'Sound when made', 'sound'], ['HITSOUND', 'Sound when it hits', 'sound'], ['HITSOUND2', 'Second hit sound', 'sound'], ['HITSOUND3', 'Third hit sound', 'sound'], ['COLLIDEWITH', 'Can touch this object', 'object'], ['EXPANDSPEED', 'Growing speed', 'number'], ['DISSIPATIONTIME', 'Seconds to disappear', 'number'], ['FADEINTIME', 'Seconds to fade in', 'number'], ['FADEOUTTIME', 'Seconds to fade out', 'number'], ['ROTATIONSPEED', 'Turning speed', 'number'], ['ROTATESPEED', 'Turning speed', 'number'], ['SCALEXSPEED', 'Growing speed across', 'number'], ['SCALEYSPEED', 'Growing speed up', 'number'], ['DEFAULTSCALE', 'Usual size', 'number'], ['PULSATESPEED', 'Pulse speed', 'number'], ['PULSATEMIN', 'Smallest pulse', 'number'], ['PULSATEMAX', 'Largest pulse', 'number'], ['SPOTLIGHT', 'Spotlight size', 'number'], ['OFFSET', 'Moved by', 'vector'], ['ATTACHSPEED', 'Following speed', 'number']]],
    ['Item', true, [['CAN_PICKUP', 'Can be picked up', 'flag'], ['CAN_GRAB', 'Can be held', 'flag'], ['CANCLICK', 'Can be clicked', 'flag'], ['IS_LEFTMAPPABLE', 'For the left button', 'flag'], ['IS_RIGHTMAPPABLE', 'For the right button', 'flag'], ['WEAPON', 'Weapon', 'weapon'], ['SOUND', 'Sound when picked up', 'sound'], ['DANCE', 'Moves up and down', 'flag'], ['RECHARGESPEED', 'Filling speed', 'number']]],
    ['Look', false, [['COLOR_RGBA', 'Colour', 'colour'], ['TRANSLUCENCY', 'Opacity (0 to 1)', 'number'], ['TEXTURE', 'Texture', 'picture'], ['GLOW', 'Glow', 'picture'], ['SHADOWSIZE', 'Shadow size', 'number'], ['FRAMENAME', 'Frame name', 'text'], ['NUMFRAMES', 'Frames', 'number'], ['FPS', 'Frames each second', 'number'], ['ANIMDIR', 'Animation folder', 'text']]],
    ['Collision', false, [['CAN_COLLIDE', 'Collides', 'flag'], ['CAN_PASSTHRU', 'Can be passed through', 'flag'], ['IS_STATIC', 'Never moves', 'flag'], ['HAS_GRAVITY', 'Gravity', 'flag'], ['RADIUS', 'Radius', 'number'], ['COLLISION_OFFSET', 'Centre', 'vector']]],
    ['Animations', false, ANIMATIONS.map(name => [name, name.charAt(0) + name.slice(1).toLowerCase(), 'animation']).concat(Object.entries(TITLES).map(([name, title]) => [name, title, 'animation']))]
  ];
  // In a definition, these hold the event for the condition with the same name.
  GROUPS.find(([title]) => title === 'Conditions and events')[2].push(['CLICK', 'Clicked', 'event'], ['ROLLOVER', 'Pointer on it', 'event'], ['UNROLLOVER', 'Pointer leaves it', 'event'], ['DROP', 'Something dropped on it', 'event']);
  const KNOWN = new Map(GROUPS.flatMap(([, , rows]) => rows.map(([name, , kind]) => [name, kind])));
  // What kind of value a property without a label holds, such as (animation)EFFECT, which names a definition.
  const guessKind = value => /\.def$/i.test(value ?? '') ? 'def' : /\.wav$/i.test(value ?? '') ? 'sound' : /\.(tga|jpg|png|dds|bmp)$/i.test(value ?? '') ? 'picture' : 'text';
  const isFlag = value => /^(true|false)$/i.test(value);
  const opened = new Map(GROUPS.map(([title, open]) => [title, open]));
  let host = null, lists = 0;

  const typeName = object => TYPES[object.type] ?? DefinitionFormat.KINDS[object.type] ?? object.type;

  function describe(object) {
    const file = LevelWorld.baseName(object.get('DEF_FILE') || object.get('FILE') || '').replace(/\.[^.]*$/, '').toLowerCase();
    return `${object.name || file || typeName(object)}${object.name && file && file !== object.name.toLowerCase() ? ` (${file})` : ''}`;
  }

  function make(tag, values = {}, ...children) {
    const element = Object.assign(document.createElement(tag), values);
    element.append(...children.filter(Boolean));
    return element;
  }

  const button = (text, action, title = '') => make('button', { type: 'button', textContent: text, onclick: action, title });

  // The value the chosen objects share, or null when they are not the same.
  function shared(objects, name) {
    const first = objects[0].get(name);
    return objects.every(object => object.get(name) === first) ? first : null;
  }

  function set(name, value) {
    host.change(name, value);
  }

  function textInput(objects, name, label, choices) {
    const value = shared(objects, name), input = make('input', { type: 'text', value: value ?? '', placeholder: value === null ? 'Different values' : '', maxLength: name === 'TAG' ? 31 : LevelFormat.VALUE - 1, spellcheck: false });
    input.setAttribute('aria-label', label);
    input.dataset.property = name;
    input.onchange = () => set(name, input.value.trim());
    if (!choices?.length) return [input];
    const list = make('datalist', { id: `levelChoices${++lists}` }, ...choices.map(choice => new Option(choice, choice)));
    input.setAttribute('list', list.id);
    return [input, list];
  }

  function parts(objects, name, label, names, step) {
    const all = objects.map(object => LevelFormat.numbers(object.get(name), names.length));
    return names.map((title, i) => {
      const same = all.every(values => values[i] === all[0][i]), input = make('input', { type: 'number', step, value: same ? Number(all[0][i].toFixed(Math.abs(all[0][i]) < 100 ? 3 : 1)) : '', placeholder: same ? '' : '...', title });
      input.setAttribute('aria-label', `${label} ${title}`);
      input.dataset.property = `${name}.${title}`;
      input.onchange = () => {
        if (input.value === '' || !Number.isFinite(input.valueAsNumber)) return host.rebuild();
        host.changeEach(object => {
          const values = LevelFormat.numbers(object.get(name), names.length);
          values[i] = input.valueAsNumber;
          return { [name]: LevelFormat.vector(values) };
        });
      };
      return input;
    });
  }

  const hex = values => `#${values.slice(0, 3).map(value => Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, '0')).join('')}`;

  function goButton(name) {
    const target = host.level().objects.find(object => object.name && object.name.toUpperCase() === (name ?? '').trim().toUpperCase());
    return target && button('Go to', () => host.select([target]), 'Select this object');
  }

  function scriptOf(value) {
    return /(?:^|[,;\s])script\s+([^\s,;]+)/i.exec(value ?? '')?.[1] ?? null;
  }

  const game = () => ScriptNighty.gameOf(host.path());

  // What is wrong with the command of an event, or nothing.
  const eventProblem = (value, scripts) => value && !/^none$/i.test(value.trim()) ? ScriptCommands.problem(value.trim(), game(), scripts, '') : '';

  // A field of a command, for the window where a command is chosen.
  function commandControl(arg, value) {
    if (arg.kind === 'pick') {
      const select = make('select', {}, ...arg.options.map(([key, title]) => new Option(title, key)));
      select.value = value || arg.options[0][0];
      return { input: select, read: () => select.value };
    }
    const input = make('input', { type: 'text', value, spellcheck: false, autocomplete: 'off', placeholder: arg.hint ? `For example ${arg.hint}` : '' }), names = ScriptNighty.names(arg.kind, { path: host.path(), objects: host.level().objects });
    if (names.length) {
      const list = make('datalist', { id: `levelChoices${++lists}` }, ...names.map(item => Array.isArray(item) ? new Option(item[1], item[0]) : new Option(item, item)));
      input.setAttribute('list', list.id);
      queueMicrotask(() => input.after(list));
    }
    return { input, read: () => input.value };
  }

  function control(objects, name, label, kind) {
    const value = shared(objects, name);
    if (kind === 'flag') {
      const input = make('input', { type: 'checkbox', checked: LevelFormat.isOn(value), indeterminate: value === null });
      input.setAttribute('aria-label', label);
      input.dataset.property = name;
      input.onchange = () => set(name, input.checked ? 'TRUE' : 'FALSE');
      return [input];
    }
    if (kind === 'number') {
      if (value !== null && value.trim() !== '' && !Number.isFinite(Number(value))) return textInput(objects, name, label);
      const input = make('input', { type: 'number', step: 'any', value: value === null || value === '' ? '' : Number(value), placeholder: value === null ? 'Different' : '' });
      input.setAttribute('aria-label', label);
      input.dataset.property = name;
      input.onchange = () => Number.isFinite(input.valueAsNumber) ? set(name, String(input.valueAsNumber)) : host.rebuild();
      return [input];
    }
    if (kind === 'vector') return parts(objects, name, label, ['x', 'y', 'z'], 'any');
    if (kind === 'colour') {
      const values = LevelFormat.numbers(objects[0].get(name), 4), input = make('input', { type: 'color', value: hex(values), title: value === null ? 'Different colours' : '' });
      input.setAttribute('aria-label', label);
      input.dataset.property = name;
      input.onchange = () => {
        const colour = [1, 3, 5].map(at => parseInt(input.value.slice(at, at + 2), 16) / 255);
        host.changeEach(object => ({ [name]: LevelFormat.vector([...colour, LevelFormat.numbers(object.get(name), 4)[3]]) }));
      };
      return [input];
    }
    if (kind === 'file' || kind === 'picture') {
      const model = kind === 'file' && objects[0].solid, input = textInput(objects, name, label), item = value && LevelWorld.find(value), extra = [];
      const choose = button('Choose', async () => {
        const path = await host.chooseFile(model ? 'model' : 'picture', value ?? '');
        if (path) set(name, path);
      });
      if (!model && item) extra.push(button('Preview', () => host.preview(value), 'Shows the whole picture'), GameFolder.editorFor(item.path) && button('Edit', () => window.open(GameFolder.editorFor(item.path)), `Opens ${item.path} in a new tab`));
      if (model && item) extra.push(button('Open', () => window.open(`ModelEditor.html${GameFolder.linkTo(item.path)}`), 'Opens the model in the Model Editor'));
      if (value && !item) extra.push(make('small', { className: 'missing', textContent: 'Not in the mod folder' }));
      return [...input, choose, ...extra];
    }
    if (kind === 'def') {
      const input = textInput(objects, name, label, LevelWorld.allDefs().map(({ path }) => LevelWorld.baseName(path).toUpperCase()).sort());
      const found = value && LevelWorld.def(value);
      return [...input, found && button('Open', () => window.open(`DefinitionEditor.html${GameFolder.linkTo(found.path)}`), 'Opens the definition in the Definition Editor'), value && !/^none$/i.test(value) && !found && make('small', { className: 'missing', textContent: 'Not in the mod folder' })];
    }
    if (kind === 'kind') {
      const input = make('select', {}, ...Object.entries(DefinitionFormat.KINDS).map(([id, title]) => new Option(`${title} (${id})`, id)));
      if (!DefinitionFormat.KINDS[value?.toUpperCase()]) input.prepend(new Option(value || 'Choose', value ?? ''));
      input.value = DefinitionFormat.KINDS[value?.toUpperCase()] ? value.toUpperCase() : value ?? '';
      input.setAttribute('aria-label', label);
      input.dataset.property = name;
      input.onchange = () => set(name, input.value);
      return [input];
    }
    if (kind === 'sound') {
      const input = textInput(objects, name, label, LevelWorld.list(/\.wav$/i)), item = value && LevelWorld.find(value);
      return [...input, item && button('Play', () => host.play(item)), item && GameFolder.editorFor(item.path) && button('Edit', () => window.open(GameFolder.editorFor(item.path)), `Opens ${item.path} in a new tab`), value && !item && make('small', { className: 'missing', textContent: 'Not in the mod folder' })];
    }
    if (kind === 'hit') return textInput(objects, name, label, HITS);
    if (kind === 'ai') return textInput(objects, name, label, game() === 'av' ? [...AI, 'AI_CONFUSED'] : AI);
    if (kind === 'weapon') return textInput(objects, name, label, ScriptNighty.weaponsOf(game()).map(name => name.toUpperCase()));
    if (kind === 'condition') return textInput(objects, name, label, CONDITIONS);
    if (kind === 'event') {
      const script = scriptOf(value);
      const about = value && !/^none$/i.test(value) ? ScriptCommands.read(value, game()) : null, warning = about && eventProblem(value, LevelWorld.scripts().map(({ name }) => name));
      const choose = button('Choose', async () => {
        const added = await ScriptDialogs.addCommand(game());
        if (added) set(name, added.line);
      }, 'Choose a command and its values');
      return [...textInput(objects, name, label, ['NONE', ...LevelWorld.scripts().map(({ name }) => `script ${name}`)]), choose, script && button(LevelWorld.script(script) ? 'Open script' : 'New script', () => host.openScript(script)), about && make('small', { className: warning ? 'missing' : 'about', textContent: warning || ScriptCommands.summary(about, game()) })];
    }
    if (kind === 'object' || kind === 'patrol') {
      const tags = [...new Set(host.level().objects.filter(object => object.name && (kind === 'object' || object.type === '3PAT')).map(object => object.name.toUpperCase()))].sort();
      return [...textInput(objects, name, label, ['NONE', ...tags]), goButton(value)];
    }
    return textInput(objects, name, label);
  }

  function row(objects, name, label, kind, removable) {
    const content = control(objects, name, label, kind).filter(Boolean);
    const line = make('div', { className: 'row', title: label === name ? '' : name }, make('span', { textContent: label }), make('div', { className: ['file', 'event', 'picture', 'def', 'sound'].includes(kind) ? 'control wide' : 'control' }, ...content));
    if (removable) line.lastChild.append(button('×', () => set(name, null), `Remove ${name}`));
    return line;
  }

  function group(title, rows) {
    const box = make('details', { open: opened.get(title) ?? false }, make('summary', { textContent: title }), ...rows);
    box.ontoggle = () => opened.set(title, box.open);
    return box;
  }

  function addRow(objects) {
    const input = make('input', { type: 'text', placeholder: 'Name of a property', maxLength: 31, spellcheck: false }), names = host.propertyNames(objects[0]).filter(name => !objects.every(object => object.has(name)));
    const list = make('datalist', { id: `levelChoices${++lists}` }, ...names.map(name => new Option(name, name)));
    input.setAttribute('list', list.id);
    input.setAttribute('aria-label', 'Name of the new property');
    const add = () => {
      const name = input.value.trim().toUpperCase();
      if (!name) return;
      if (!/^[A-Z0-9_]+$/.test(name)) return host.status('The name of a property can only have letters, numbers and _.');
      if (objects.every(object => object.has(name))) return host.status(`${name} is already in the list.`);
      host.changeEach(object => object.has(name) ? {} : { [name]: host.usualValue(object, name) });
    };
    input.onkeydown = event => {
      if (event.key === 'Enter') add();
    };
    return make('div', { className: 'row' }, make('span', { textContent: 'Add a property' }), make('div', { className: 'control' }, input, list, button('Add', add)));
  }

  function build(objects) {
    if (!objects.length) return [make('p', { textContent: 'Select an object in the viewport or in the list.' })];
    const [first] = objects, every = first.props.map(([name]) => name.toUpperCase()).filter((name, i, all) => all.indexOf(name) === i && objects.every(object => object.has(name)));
    const heading = objects.length === 1 ? typeName(first) : `${objects.length} objects. A change is made to all of them.`;
    const groups = GROUPS.flatMap(([title, , rows]) => {
      const found = rows.filter(([name]) => every.includes(name));
      return found.length ? [group(title, found.map(([name, label, kind]) => row(objects, name, label, kind, Boolean(host.sparse) && name !== 'BASEID')))] : [];
    });
    const others = every.filter(name => !KNOWN.has(name)).sort().map(name => row(objects, name, name, objects.every(object => isFlag(object.get(name))) ? 'flag' : guessKind(first.get(name)), host.sparse || !LevelFormat.FLAGS[name]));
    return [make('p', { className: 'heading' }, make('strong', { textContent: heading }), ...(host.extra?.(objects) ?? [])), ...groups, group('Other properties', [...others, addRow(objects)])];
  }

  function init(options) {
    host = options;
    ScriptDialogs.prepare({ control: commandControl });
  }

  return { init, build, eventProblem, describe, typeName, scriptOf, TYPES };
})();
