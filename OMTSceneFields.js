const OMTSceneFields = (() => {
  const TYPES = {
    CAMR: ['Camera', 'The view, the overall light, the music and what happens when the scene starts'],
    LITE: ['Light', 'Lights up the 3D elements. Every scene has exactly five'],
    STPT: ['Start points', 'The numbered places where the player appears when a scene is opened'],
    GRID: ['Walkable floor', 'The squares the characters can walk on'],
    CHAR: ['Character', 'A 3D character, also the one the player controls'],
    ITEM: ['Item', 'A 3D object the player can click or pick up'],
    TRIG: ['Trigger', 'A door or another place in the 3D room that the player can use'],
    '2DOB': ['2D object', 'A cutout, button or other picture'],
    ANIM: ['2D animation', 'A picture made of numbered frames'],
    SPOT: ['Hotspot', 'An invisible area the player can click'],
    BINK: ['Video', 'A BIK movie played in the scene'],
    NPCX: ['Minigame character', 'A 3D character shown in its own box on the screen'],
    PCXX: ['Minigame player', 'The 3D character the player controls in a minigame'],
    PIEC: ['Game piece', 'A 3D object used in a minigame'],
    SNAK: ['Scooby Snack', 'A Scooby Snack shown in its own box on the screen'],
    SUBX: ['Sub sandwich', 'A sandwich shown in its own box on the screen'],
    SQRX: ['Game square', 'An area used in a minigame, such as a square on a board']
  };
  Object.assign(TYPES, {
    BOOT: ['Booty', 'A 3D collectible shown in its own box on the screen'], PRUP: ['Power up', 'A 3D power up shown in its own box on the screen'],
    PROP: ['Prop', 'A 3D object shown in its own box on the screen'], GADG: ['Gadget', 'A 3D gadget shown in its own box on the screen'], PART: ['Part', 'A 3D part shown in its own box on the screen'],
    GEAR: ['Gear', 'A 3D gear shown in its own box on the screen'], LKEY: ['Key', 'A 3D key shown in its own box on the screen'],
    BBPL: ['Bikini Bottom player', 'The character the player controls in a Bikini Bottom minigame'], PLAY: ['Cave player', 'The character the player controls in a cave minigame'],
    KELP: ['Kelp Forest player', 'The character the player controls in a Kelp Forest minigame'], DGPL: ['Graveyard player', 'The character the player controls in a graveyard minigame'],
    LABP: ['Lab player', 'The character the player controls in a lab minigame'], FORM: ['Platform', 'A picture in a minigame that can move'],
    BBOT: ['Bikini Bottom robot', 'A robot in a Bikini Bottom minigame'], CBOT: ['Cave robot', 'A robot in a cave minigame'], KBOT: ['Kelp Forest robot', 'A robot in a Kelp Forest minigame'],
    GBOT: ['Graveyard robot', 'A robot in a graveyard minigame'], LBOT: ['Lab robot', 'A robot in a lab minigame'],
    CREV: ['Crevice', 'An area on the screen where the player can fall'], LADD: ['Ladder', 'An area on the screen where the player can climb'], ROPE: ['Rope', 'An area on the screen where the player can hold on to a rope']
  });
  const FULL = 16384;
  let host, syncs = [], open = {}, lists = 0;

  const angle = (low = 0) => ({ min: low, max: low + 360, unit: '°', to: v => ((v * 360 / FULL - low) % 360 + 360) % 360 + low, from: v => Math.round((v % 360) * FULL / 360) });
  const degrees = (low, high) => ({ min: low, max: high, unit: '°', whole: true, to: v => ((v + 180) % 360 + 360) % 360 - 180 });
  const percent = (max = 300) => ({ min: 1, max, unit: '%', to: v => v * 100, from: v => v / 100 });
  const short = value => Math.max(-32768, Math.min(32767, Math.round(value)));

  function make(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(child => child !== null && child !== undefined));
    return node;
  }

  const button = (text, onclick) => make('button', { type: 'button', textContent: text, onclick });
  const note = text => make('p', { textContent: text });
  const update = () => syncs.forEach(run => run());

  function sync(run) {
    syncs.push(run);
    run();
  }

  function row(text, ...controls) {
    controls.forEach(control => { if (control.matches?.('input, select, textarea')) control.ariaLabel = text; });
    return make('div', { className: 'row' }, make('span', { textContent: text }), make('div', { className: 'control' }, ...controls));
  }

  function section(title, ...children) {
    const content = children.flat(3).filter(Boolean);
    if (!content.some(node => node.matches('.row, .check, .entry, .tools, div, button'))) return null;
    const node = make('details', { open: open[title] ?? true }, make('summary', { textContent: title }), ...content);
    node.addEventListener('toggle', () => { open[title] = node.open; });
    node.firstChild.addEventListener('click', () => { open[title] = !node.open; });
    return node;
  }

  const closed = (title, ...children) => {
    open[title] ??= false;
    return section(title, ...children);
  };

  function slider(text, get, set, options = {}) {
    const { min = 0, max = 100, step = 1, unit = '', to = v => v, from = v => v } = options;
    const range = make('input', { type: 'range', min, max, step }), number = make('input', { type: 'number', step: 'any' });
    const show = () => {
      const value = to(get());
      if (value < Number(range.min)) range.min = Math.floor(value);
      if (value > Number(range.max)) range.max = Math.ceil(value);
      if (document.activeElement !== range) range.value = value;
      if (document.activeElement !== number) number.value = Number(value.toFixed(step < 1 ? 4 : 1));
    };
    const edit = input => {
      if (input.value === '' || !Number.isFinite(Number(input.value))) return;
      const value = Math.max(-1e9, Math.min(1e9, Number(input.value)));
      set(from(options.whole ? short(value) : value));
      host.changed();
      update();
    };
    range.oninput = () => edit(range);
    number.oninput = () => edit(number);
    number.onblur = show;
    sync(show);
    return row(text, range, number, make('span', { className: 'unit', textContent: unit }));
  }

  const slide = (target, key, text, options) => key in target ? slider(text, () => target[key], value => { target[key] = value; }, options) : null;
  const count = (target, key, text, max, min = 0, unit = '') => slide(target, key, text, { min, max, whole: true, unit });

  function check(target, key, text) {
    if (!(key in target)) return null;
    const box = make('input', { type: 'checkbox', onchange: () => { target[key] = box.checked ? 1 : 0; host.changed(); update(); } });
    sync(() => { box.checked = Boolean(target[key]); });
    return make('label', { className: 'check' }, box, text);
  }

  function select(text, get, set, options) {
    const list = make('select', { onchange: () => { set(list.value); host.changed(); update(); } });
    sync(() => {
      const value = get(), known = options.some(([key]) => String(key) === String(value));
      list.replaceChildren(...options.map(([key, name]) => new Option(name, key)), ...(known ? [] : [new Option(`Custom (${value})`, value)]));
      list.value = value;
    });
    return row(text, list);
  }

  function facing(target, name = 'Facing') {
    if (!('heading' in target)) return null;
    const about = make('small', { className: 'speech' });
    sync(() => { about.textContent = `It ${OMTSceneScript.facing(target.heading * 360 / FULL)}.`; });
    return make('div', {}, slide(target, 'heading', name, angle()), about);
  }

  const choose = (target, key, text, options) => key in target ? select(text, () => target[key], value => { target[key] = Number(value); }, options) : null;

  function color(target, name, text, scale = 1) {
    if (!(name + 'R' in target)) return null;
    const input = make('input', { type: 'color' }), channels = ['R', 'G', 'B'];
    input.oninput = () => {
      channels.forEach((channel, i) => {
        const value = parseInt(input.value.slice(1 + i * 2, 3 + i * 2), 16);
        target[name + channel] = scale === 1 ? value / 255 : value;
      });
      host.changed();
    };
    sync(() => { input.value = '#' + channels.map(c => Math.round(Math.max(0, Math.min(1, target[name + c] / scale)) * 255).toString(16).padStart(2, '0')).join(''); });
    return row(text, input);
  }

  function suggestions(input, known) {
    if (!known?.length) return;
    const list = make('datalist', { id: `known${++lists}` }, ...known.map(value => new Option(value)));
    input.setAttribute('list', list.id);
    input.append(list);
  }

  function text(target, key, name, options = {}) {
    if (!(key in target)) return null;
    const { mode, kind, placeholder = '' } = options, { game } = host.scene();
    const input = make('input', { type: 'text', value: target[key], maxLength: OMTSceneFormat.LIMIT, placeholder, spellcheck: false });
    const warning = make('small', { className: 'warning' }), speech = make('small', { className: 'speech' });
    let exit = null;
    const go = mode === 'event' || kind === 'scene' ? button('Go to scene', () => host.openNamed(exit)) : null;
    let script = null;
    const goScript = mode === 'event' || kind === 'script' ? button('Open script', () => window.open(`ScriptEditor.html${GameFolder.linkTo(script)}`)) : null;
    const show = () => {
      if (mode) {
        warning.textContent = OMTSceneScript.check(mode, input.value, game, host.sceneName());
        speech.textContent = OMTSceneScript.explain(mode, input.value, game, host.sceneName(), host.scene().elements[0].gameType === 1);
      }
      if (goScript) {
        const called = kind === 'script' ? input.value.trim() : OMTSceneScript.scriptOf(input.value, game);
        script = called ? OMTSceneWorld.scriptPath(called, game, host.sceneName()) : null;
        goScript.hidden = !script;
        goScript.title = script ? `Opens ${script} in a new tab` : '';
      }
      if (!go) return;
      const target = OMTSceneScript.destination(kind === 'scene' && game === 'stoo' && input.value.trim() ? `scene ${input.value}` : input.value, game);
      exit = target && host.findNamed(target.name);
      go.hidden = !exit;
      go.title = exit ? `Opens ${exit.path}` : '';
    };
    input.oninput = () => {
      const value = OMTSceneFormat.clean(input.value);
      if (value !== input.value) input.value = value;
      target[key] = value;
      show();
      host.changed(true);
      if (key === 'name') update();
    };
    const use = value => {
      if (value.length > OMTSceneFormat.LIMIT) return host.status(`That is too long. The limit is ${OMTSceneFormat.LIMIT} characters.`);
      input.value = value;
      input.oninput();
      if (kind === 'image' || kind === 'frames') host.imageChosen();
    };
    if (kind === 'image' || kind === 'frames') input.onchange = () => host.imageChosen();
    const controls = [input];
    if (mode) controls.push(button(mode === 'event' ? 'Choose action' : 'Add condition', async () => {
      const value = await OMTSceneScript.open(mode, input.value, host.scene(), host.sceneName());
      if (value !== null) use(value);
    }));
    if (['sound', 'music', 'background'].includes(kind)) controls.push(button('Play', () => host.play(kind, input.value)));
    if (kind) controls.push(button('Choose', async () => {
      const value = await host.choose(kind, input.value);
      if (value) use(value);
    }));
    if (['image', 'frames', 'sound', 'music', 'background'].includes(kind)) {
      const edit = button('Edit', () => host.editMedia(kind, input.value.trim()));
      edit.title = 'Opens it in a new tab';
      controls.push(edit);
    }
    if (go) controls.push(go);
    if (goScript) controls.push(goScript);
    suggestions(input, options.known);
    show();
    const line = row(name, ...controls);
    if (controls.length > 2) line.querySelector('.control').classList.add('wide');
    return mode ? make('div', {}, line, warning, speech) : line;
  }

  const event = (target, key, name) => text(target, key, name, { mode: 'event', placeholder: 'Nothing' });
  const condition = (target, key, name, placeholder = 'Always') => text(target, key, name, { mode: 'condition', placeholder });

  function boneField(target, key, label, modelKey) {
    const line = text(target, key, label);
    if (!line) return null;
    const input = line.querySelector('input');
    const pick = button('Choose bone', async () => {
      pick.disabled = true;
      try {
        const result = await SceneMeshes.chooseBone(target[modelKey], target[key]);
        if (result.error) return host.status(result.error);
        if (result.value !== null) {
          input.value = result.value;
          input.oninput();
        }
      } catch (error) {
        host.status(error.message);
      } finally {
        pick.disabled = false;
      }
    });
    line.querySelector('.control').append(pick);
    return line;
  }

  function areaFields(e) {
    if (!('left' in e)) return null;
    const own = OMTSceneFormat.AREAS.includes(e.tag);
    const part = (name, low, high, max, position) => slider(name, () => position ? e[low] : e[high] - e[low], value => {
      const size = e[high] - e[low];
      if (position) { e[low] = value; e[high] = short(value + size); } else e[high] = short(e[low] + Math.max(0, value));
    }, { min: 0, max, whole: true, unit: 'px' });
    return section('Click area',
      note(own ? 'Drag the area or its corners in the viewport.' : 'The dashed red area in the viewport. Leave the width and height at 0 for no separate area.'),
      part('Left', 'left', 'right', 640, true), part('Top', 'top', 'bottom', 480, true), part('Width', 'left', 'right', 640), part('Height', 'top', 'bottom', 480),
      own ? null : button('Fit the area to this element', () => {
        const box = OMTSceneView.fitOf(e);
        if (!box || box.x > 635 || box.y > 475 || box.x + box.w < 4 || box.y + box.h < 4) return host.status('This element is outside the camera view.');
        Object.assign(e, { left: Math.round(Math.max(0, box.x)), top: Math.round(Math.max(0, box.y)), right: Math.round(Math.min(639, box.x + box.w)), bottom: Math.round(Math.min(479, box.y + box.h)) });
        host.changed();
        update();
      }));
  }

  function nearestSquare(floor, { x, z }) {
    const n = floor.half * 2, at = (v, from) => Math.max(0, Math.min(n - 1, Math.floor((v - from) / floor.cell + floor.half)));
    const col = at(x, floor.x), r = at(z, floor.z), free = [];
    floor.cells.forEach((blocked, i) => { if (!blocked) free.push([Math.floor(i / n), i % n]); });
    const far = ([c, d]) => (c - col) ** 2 + (d - r) ** 2;
    return (free.length ? free.reduce((best, cell) => far(cell) < far(best) ? cell : best) : [col, r]).map(v => v + 1);
  }

  function walkFields(e) {
    if (!('gridX' in e)) return null;
    const { elements } = host.scene(), floor = elements.find(({ tag }) => tag === 'GRID'), spot = e.tag === 'SPOT', solid = 'z' in e && 'heading' in e || e.tag === 'TRIG';
    const most = OMTSceneFormat.GAMES[host.scene().game].half * 2;
    const set = (x, y) => { Object.assign(e, { gridX: x, gridY: y }); host.changed(); host.rebuild(); };
    const square = e.gridX > 0 && e.gridY > 0, mode = square ? 'square' : (spot || solid) && e.gridX === -1 && e.gridY === -1 ? 'stay' : 'none';
    const player = elements.find(({ tag, player }) => tag === 'CHAR' && player);
    return [closed('Where the player walks to',
      select('The player walks to', () => mode, value => value === 'square' ? set(...nearestSquare(floor, solid ? e : player ?? floor)) : value === 'stay' ? set(-1, -1) : set(0, 0), [
        ['none', spot ? 'The place where the mouse clicked' : solid ? 'This tag' : 'Nowhere, the action starts at once'],
        ...(floor || square ? [['square', 'A square on the floor']] : []),
        ...(spot || solid ? [['stay', 'Nowhere, the action starts at once']] : [])
      ]),
      mode === 'none' && spot ? note('The action starts at once, while the player walks. Choose a square if the player should get there first.') : null,
      square ? [
        count(e, 'gridX', 'Square across', most, 1), count(e, 'gridY', 'Square away', most, 1),
        note('Squares are counted from 1, from the left and from the near end of the floor.'),
        floor ? make('div', { className: 'tools' }, button('Pick a square', () => host.pickSquare(set))) : null
      ] : null),
    spot ? closed('Stored position', note('The game stores this point for a hotspot, but clicks do not use it. Change the area instead.'),
      slide(e, 'x', 'Point left / right', { max: 640, unit: 'px' }), slide(e, 'y', 'Point up / down', { max: 480, unit: 'px' })) : null];
  }

  function clickFields(e) {
    if (!('event' in e)) return null;
    return section('Action',
      event(e, 'event', e.tag === 'CHAR' || e.tag === 'TRIG' ? 'When used' : 'When clicked'),
      condition(e, 'condition', 'Only if'),
      event(e, 'altEvent', 'Otherwise'),
      check(e, 'clickable', 'Can be clicked'),
      check(e, 'once', 'Only works once'),
      check(e, 'hoverCondition', 'The name on hover also needs the condition'));
  }

  const itemFields = e => 'accepts' in e ? closed('Using an item here',
    text(e, 'accepts', 'Item', { known: OMTSceneScript.choices('thing', host.scene()), placeholder: 'None' }),
    event(e, 'itemEvent', 'The right item is used'), event(e, 'wrongEvent', 'Another item is used'), event(e, 'haveEvent', 'The player has the item')) : null;

  const soundOptions = { kind: 'sound', placeholder: 'None' };
  const visibleField = e => condition(e, 'visible', 'Only show if');
  const depthNote = () => note('A higher distance is further away. The 3D elements use the same scale for "Far / near", so this decides what is in front. A model is always completely in front of a picture or completely behind it.');
  const postOptions = () => host.scene().game === 'scn' ? [[0, 'Sorted by distance'], [1, 'In front of everything']] : [[0, 'Sorted by distance'], [1, 'In front of everything'], [-1, 'Right in front of the background']];

  function pictureFields(e) {
    const video = e.tag === 'BINK', frames = e.tag === 'ANIM';
    return [
      section('Basics',
        text(e, 'name', video ? 'Movie name' : frames ? 'Animation name' : 'Image name', video ? { kind: 'movie' } : { kind: frames ? 'frames' : 'image' }),
        note(video ? 'The name of the BIK file in the movies folder, without the extension.' : frames ? `The name in the OMT without the number at the end. The frames must be called ${e.name || 'name'}01, ${e.name || 'name'}02 and so on.` : 'The name of the picture in the OMT, not the name of a file. The game looks in the OMT of this scene first, and then in the shared one.'),
        text(e, 'description', 'Name on hover'), visibleField(e)),
      frames ? animationFields(e) : null,
      section('Position', slide(e, 'x', 'Left / right', { min: -200, max: 640, unit: 'px' }), slide(e, 'y', 'Up / down', { min: -200, max: 480, unit: 'px' }), choose(e, 'post', 'Layer', postOptions()), slide(e, 'z', 'Distance', { min: -2000, max: 5000 }), depthNote()),
      e.tag === 'FORM' ? section('Movement', check(e, 'moving', 'Moves'), count(e, 'edge1', 'First edge', 640, 0, 'px'), count(e, 'edge2', 'Second edge', 640, 0, 'px'), slide(e, 'speed', 'Speed', { max: 20, step: 0.1 })) : null,
      video ? section('Playing', check(e, 'continuous', 'Play all the time'), check(e, 'clickToPlay', 'Play when clicked')) : null,
      clickFields(e), areaFields(e), walkFields(e),
      closed('Sound', text(e, 'sound', 'Sound', soundOptions), frames ? count(e, 'soundFrame', 'Play it on frame', 100) : null, text(e, 'hoverSound', 'Sound on hover', soundOptions), text(e, 'clickSound', 'Sound on click', soundOptions)),
      hoverFields(e), scrollFields(e)
    ];
  }

  const hoverFields = e => 'highlight' in e ? closed('When pointed at',
    text(e, 'highlight', 'Picture to show', { kind: 'image' }), check(e, 'fade', 'Fade the picture in and out'), count(e, 'keyboard', 'Keyboard order', 50), note('The keyboard order decides in which order the arrow keys go through the buttons. 0 leaves it out.')) : null;

  const scrollFields = e => 'sortDepth' in e ? closed('Scrolling and extra settings',
    check(e, 'scroll', 'Moves along when the background scrolls'), check(e, 'tiled', 'Tiled'),
    choose(e, 'skyType', 'Moves like a sky', [[0, 'No'], [4, 'To the left'], [3, 'To the right'], [2, 'Up'], [1, 'Down']]), 'skyType' in e ? slide(e, 'skySpeed', 'Sky speed', { max: 1, step: 0.005 }) : null,
    slide(e, 'sortDepth', 'Sort depth', { max: 1, step: 0.01 })) : null;

  function animationFields(e) {
    const modes = { click: ['clickToPlay', 'When clicked'], step: ['framePerClick', 'One frame for each click'], pause: ['interval', 'Again and again, with a break'], always: ['continuous', 'All the time'] };
    const current = () => Object.keys(modes).find(mode => e[modes[mode][0]]) ?? 'none';
    return section('Animation',
      select('Plays', current, value => {
        Object.values(modes).forEach(([key]) => { if (key in e) e[key] = 0; });
        if (value !== 'none') e[modes[value][0]] = value === 'pause' ? 3 : 1;
        host.rebuild();
      }, [...Object.entries(modes).filter(([, [key]]) => key in e).map(([mode, [, name]]) => [mode, name]), ['none', 'Not by itself']]),
      e.interval ? count(e, 'interval', 'Length of the break', 60, 1, 'sec') : null,
      count(e, 'frames', 'Number of frames', 100, 1), count(e, 'fps', 'Frames per second', 60, 1), count(e, 'loops', 'Times to play', 50),
      check(e, 'reverse', 'Play backwards after the end'), check(e, 'stayLast', 'Stay on the last frame'), check(e, 'toggle', 'Clicking switches it on and off'), check(e, 'startOn', 'Switched on at the start'), check(e, 'playFirst', 'Play the animation before the action'),
      count(e, 'clue', 'Clue number', 60), 'clue' in e ? note('Animations with a clue number are clues the player can find. Use 0 for normal animations.') : null);
  }

  const place = e => [
    note('Drag the element in the viewport to move it along the floor. Hold Shift to move it up or down.'),
    slide(e, 'x', 'Left / right', { min: -1600, max: 1600 }), slide(e, 'z', 'Far / near', { min: -1600, max: 3200 }), slide(e, 'y', 'Up / down', { min: -800, max: 800 })
  ];

  function coverNote(e) {
    if (!('heading' in e)) return null;
    const line = note('');
    sync(() => {
      const names = [...new Set(OMTSceneView.covering(e).map(({ name }) => name || 'No name'))];
      line.textContent = names.length ? `Pictures that can cover this model: ${names.slice(0, 8).join(', ')}${names.length > 8 ? ` and ${names.length - 8} more` : ''}. They have a smaller distance, or a layer in front.` : 'No picture covers this model.';
    });
    return line;
  }

  function placeButtons(e) {
    const floors = OMTSceneFormat.floorsOf(host.scene()), floor = floors[0] ?? host.scene().elements.find(({ tag }) => tag === 'GRID'), player = host.scene().elements.some(other => other !== e && other.tag === 'CHAR' && other.player);
    const act = (name, action) => button(name, () => {
      if (!action()) return host.status('That is not possible for this element.');
      host.changed();
      update();
    });
    return make('div', { className: 'tools' },
      'heading' in e ? act('Face the camera', () => OMTSceneView.face(e, 'camera')) : null,
      'heading' in e && player ? act('Face the player', () => OMTSceneView.face(e, 'player')) : null,
      ...(floors.length > 1 ? floors.map((floor, i) => act(i ? 'Put it on the second floor' : 'Put it on the first floor', () => { e.y = floor.y; return true; }))
        : [floor ? act('Put it on the floor', () => { e.y = floor.y; return true; }) : null]));
  }

  function solidFields(e) {
    const person = e.tag === 'CHAR', scooby = host.scene().game === 'stoo';
    return [
      section('Basics',
        text(e, 'name', 'Model name', { kind: person ? 'person' : 'thing' }),
        'name' in e ? note(`The name of the model in models\\${person ? 'people' : 'items'}, without "_model" and the extension.`) : null,
        text(e, 'description', 'Name on hover'), visibleField(e),
        scooby ? choose(e, 'player', 'Controlled by the player', [[0, 'No'], [1, 'Yes'], [2, 'Second character, follows the player']]) : check(e, 'player', 'The player controls this character'), check(e, 'pickup', 'Can be picked up'), check(e, 'inventory', 'Goes to the inventory')),
      section('Position and size', place(e), coverNote(e), placeButtons(e),
        facing(e), slide(e, 'pitch', 'Tilt', angle(-180)), slide(e, 'roll', 'Lean', angle(-180)), slide(e, 'scale', 'Size', percent()),
        slide(e, 'radius', 'Reach', { max: 500 }), check(e, 'enter', 'The player must enter the reach'), check(e, 'terrain', 'Stays on the walkable floor')),
      clickFields(e), e.tag === 'TRIG' ? section('Door', check(e, 'door', 'This is a door'), text(e, 'doorAnimation', 'Door animation', { kind: 'frames' }), slide(e, 'turnPlayer', 'Player turns to', angle())) : null,
      areaFields(e), itemFields(e), walkFields(e), e.tag === 'ITEM' && host.scene().game === 'scn' ? mixFields(e) : null,
      person ? closed('Behaviour', check(e, 'faceUser', 'Turns to the player when used'), slide(e, 'turnPlayer', 'Player turns to', angle()), text(e, 'idleScript', 'Idle script', { kind: 'script' }), text(e, 'shadow', 'Shadow picture', { kind: 'image' })) : closed('Shadow', text(e, 'shadow', 'Shadow picture', { kind: 'image' })),
      person ? closed('clothing' in e ? 'Clothing' : 'Attached object',
        text(e, 'clothing', 'Clothing'),
        button('Preview clothing', () => SceneMeshes.chooseOutfit(e, e.name, e.clothing)),
        text(e, 'attached', 'Object', { kind: 'thing' }), boneField(e, 'fromBone', 'Bone of the object', 'attached'),
        boneField(e, 'toBone', 'Bone of the character', 'name'), condition(e, 'attachCondition', 'Only if'),
        'attached' in e ? note('The viewport shows the attachment when both models and the specified bones are available. Conditions are not simulated.') : null) : null,
      closed('Sound', text(e, 'sound', 'Sound', soundOptions), text(e, 'walkSound', 'Walking sound', soundOptions), text(e, 'runSound', 'Running sound', soundOptions))
    ];
  }

  function boxFields(e) {
    const guest = 'name' in e, piece = e.tag === 'PIEC' || OMTSceneBFBB.pickups.has(e.tag);
    return [
      section('Basics',
        text(e, 'name', 'Model name', { kind: piece ? 'thing' : 'person' }), text(e, 'folder', 'Model folder'), text(e, 'description', 'Name on hover'), text(e, 'clothing', 'Clothing'),
        check(e, 'usable', 'Can be used'), check(e, 'spin', 'Turns around by itself'), guest ? null : note('The game chooses the model itself.')),
      section('Box on the screen',
        note('The game shows this model in its own box. Drag the box in the viewport. The cube shows which way the model faces, not its exact size.'),
        slide(e, 'x', 'Left / right', { min: -200, max: 640, unit: 'px' }), slide(e, 'y', 'Up / down', { min: -200, max: 480, unit: 'px' }),
        count(e, 'viewW', 'Box width', 640, 1, 'px'), count(e, 'viewH', 'Box height', 480, 1, 'px'), slide(e, 'z', 'Distance', { min: -2000, max: 2000 })),
      section('Model', slide(e, 'scale', 'Size', percent()), facing(e), slide(e, 'pitch', 'Tilt', angle(-180)), slide(e, 'roll', 'Lean', angle(-180)), slide(e, 'distance', 'Camera distance', { min: 50, max: 2000 }), slide(e, 'offsetY', 'Up / down in the box', { min: -300, max: 300 })),
      areaFields(e),
      closed('Shadow', check(e, 'hasShadow', 'Has a shadow'), slide(e, 'shadowDistance', 'Shadow distance', { min: -300, max: 300, whole: true }), slide(e, 'shadowScale', 'Shadow size', percent())),
      'speed' in e ? section('Behaviour', slide(e, 'speed', 'Speed', { max: 20, step: 0.1 }), check(e, 'chase', 'Chases the player'), check(e, 'terrain', 'Stays on the walkable floor'), check(e, 'friend', 'Is a friend'), event(e, 'friendEvent', 'Friend action'), text(e, 'script', 'Script', { kind: 'script' }), text(e, 'soundLoop', 'Repeating sound', soundOptions)) : null,
      gameFields(e)
    ];
  }

  function gameFields(e) {
    const code = OMTSceneGames.gameOf(host.sceneName())?.code, unused = [];
    const spare = (key, name) => unused.push(count(e, key, name, 20));
    let main = null;
    if (e.tag === 'SNAK') {
      main = section('Snack', choose(e, 'param1', 'Kind of snack', [[0, 'Small, 1 point'], [1, 'Big, 5 points']]));
      spare('param2', 'Value 2');
    } else if (e.tag === 'SUBX') {
      main = note('Gives the player 2 health. With full health, the player gets 2 extra health instead.');
      spare('param1', 'Value 1');
      spare('param2', 'Value 2');
    } else if (e.tag === 'PIEC') {
      if (code === 'l6g1') main = section('When it hits the player', choose(e, 'param1', 'What happens', [[0, 'Takes 1 health'], [1, 'Gives 1 health'], [2, 'Gives 5 points']]));
      else if (code === 'l3g1') main = section('Clothes', count(e, 'param1', 'Layer', 9), note('Clothes with a higher number go on top. Putting these on takes off everything on the same or a higher layer.'));
      else spare('param1', 'Value 1');
      spare('param2', 'Value 2');
    } else if (e.tag === 'SQRX') {
      if (code === 'l7g1') main = section('Monster', choose(e, 'param1', 'What appears here', [[-1, 'Nothing'], [0, 'Monster that rises in front'], [1, 'Monster that rises behind'], [2, 'Monster that slides in from the right']]), slide(e, 'param2', 'How far it moves', { max: 300, whole: true, unit: 'px' }));
      else ['param1', 'param2'].forEach((key, i) => spare(key, `Value ${i + 1}`));
    } else {
      main = 'texture' in e ? section('Texture', count(e, 'texture', 'Other texture', 25), host.scene().game === 'scn3' ? null : note('0 is the normal texture. 1 uses the texture with a B at the end of its name, 2 the one with a C, and so on.')) : null;
      spare('minigame', 'Minigame');
      if ('param1' in e) ['param1', 'param2'].forEach((key, i) => spare(key, `Value ${i + 1}`));
    }
    if (host.scene().game === 'scn3') return [main, closed('Minigame numbers', ...unused, note('The code of the minigame decides what these numbers do.'))];
    return [main, closed('Numbers without a known use', ...unused, note('Nothing in the EXE was found that uses these numbers in this scene.'))];
  }

  function areaElement(e) {
    return [
      section('Basics', text(e, 'description', 'Name on hover'), check(e, 'fade', 'Fade the highlight picture in and out'), check(e, 'showText', 'Show a text'), text(e, 'text', 'Text'), condition(e, 'locked', 'Locked when', 'Never')),
      clickFields(e), areaFields(e), walkFields(e),
      e.tag === 'SQRX' ? closed('Point on the screen', slide(e, 'x', 'Left / right', { max: 640, unit: 'px' }), slide(e, 'y', 'Up / down', { max: 480, unit: 'px' })) : null,
      closed('Sound', text(e, 'sound', 'Sound', soundOptions), text(e, 'hoverSound', 'Sound on hover', soundOptions), text(e, 'clickSound', 'Sound on click', soundOptions)),
      'highlight' in e ? closed('When pointed at', text(e, 'highlight', 'Picture to show', { kind: 'image' }), count(e, 'keyboard', 'Keyboard order', 50), note('The keyboard order decides in which order the arrow keys go through the buttons. 0 leaves it out.')) : null,
      e.tag === 'LADD' ? section('Ladder', count(e, 'index', 'Number', 20), count(e, 'color', 'Colour number', 20)) : null,
      closed('Map numbers', count(e, 'worldIndex', 'World', 20, -1), count(e, 'gameIndex', 'Game', 20, -1), 'worldIndex' in e ? note('Use -1 for hotspots that do not belong to a world or a game.') : null),
      e.tag === 'SQRX' ? gameFields(e) : null
    ];
  }

  const needed = e => 'name' in e && host.scene().game !== 'scn3' && (host.scene().game === 'stoo' ? OMTSceneGames : OMTSceneRooms).needs(host.sceneName(), e.name);

  function keepNote(e) {
    if (!('name' in e)) return null;
    const line = note('');
    line.className = 'warning';
    sync(() => { line.textContent = needed(e) ? `The code in the EXE looks for the name "${e.name}" in this scene. Do not rename or remove this tag unless you want to change what the game does here.` : ''; line.hidden = !line.textContent; });
    return line;
  }

  function wantedNames() {
    const wanted = OMTSceneGames.wanted(host.sceneName()), names = host.scene().elements.map(({ name }) => name).filter(Boolean), here = [], away = [];
    if (!wanted.length) return null;
    wanted.forEach(pattern => {
      const found = [...new Set(names.filter(name => OMTSceneGames.fits(pattern, name)))];
      if (found.length) here.push(...found);
      else away.push(pattern.replace('##', '01').replace('#', '1'));
    });
    return closed('Names the minigame looks for', make('div', {}, note(`In this scene: ${here.join(', ') || 'none'}.`), away.length ? note(`Not in this scene: ${away.join(', ')}.`) : null),
      note('The EXE finds these tags by their name. Several minigames share the same code, so it is normal that some are not here. A name with 01 or 1 stands for a row of numbered names.'));
  }

  function builtIn() {
    const lines = OMTSceneRooms.about(host.sceneName());
    return lines.length ? section('Built into the game', make('div', {}, ...lines.map(note)), note('This belongs to the name of the scene, so a duplicate with another name does not do it.')) : null;
  }

  function mixFields(e) {
    const notes = make('div', {});
    sync(() => {
      const lines = OMTSceneRooms.mixes(e.name);
      notes.replaceChildren(...lines.length ? lines.map(note) : [note('The game has no combination with this item.')]);
    });
    return closed('Combining', notes, note('The combinations are stored in the EXE.'), make('button', { type: 'button', textContent: 'Change the combinations', onclick: OMTSceneCombine.open }));
  }

  function bfbbCamera(c) {
    return [
      section('Camera position', slide(c, 'x', 'Left / right', { min: -2000, max: 2000 }), slide(c, 'y', 'Up / down', { min: -1000, max: 2000 }), slide(c, 'z', 'Far / near', { min: -3000, max: 1000 })),
      section('Camera angle', slide(c, 'angleX', 'Look down / up', degrees(-89, 89)), slide(c, 'angleY', 'Turn right / left', degrees(-180, 180)), slide(c, 'angleZ', 'Lean', degrees(-180, 180)), slide(c, 'pov', 'Zoom', { min: 100, max: 2000 })),
      section('Overall light', color(c, 'ambient', 'Light colour', 255)),
      section('When the scene starts', event(c, 'enterEvent', 'Action'), condition(c, 'condition', 'Only if')),
      section('Music and sound', text(c, 'music', 'Music', { kind: 'music' }), text(c, 'ambientSound', 'Background sound', { ...soundOptions, kind: 'background' }), text(c, 'walkSound', 'Walking sound', soundOptions), text(c, 'runSound', 'Running sound', soundOptions), count(c, 'footsteps', 'Footsteps number', 10)),
      closed('Scrolling', count(c, 'scrollType', 'Type', 20), count(c, 'scrollDirection', 'Direction', 20), slide(c, 'scrollSpeed', 'Speed', { min: 0, max: 1, step: 0.005 }), count(c, 'scrollStart', 'Start', 20)),
      closed('2D floor', check(c, 'terrain2d', 'Use a 2D floor'), note(c.terrain?.width ? 'Stored floor: ' + c.terrain.width + ' × ' + c.terrain.height : 'No 2D floor is stored.'))
    ];
  }

  function cameraFields(c) {
    if (host.scene().game === 'scn3') return bfbbCamera(c);
    const scooby = host.scene().game === 'stoo', arrow = (key, name) => text(c, key, name, { kind: 'scene', placeholder: 'None' });
    return [
      section('Camera position', slide(c, 'x', 'Left / right', { min: -2000, max: 2000 }), slide(c, 'y', 'Up / down', { min: -1000, max: 2000 }), slide(c, 'z', 'Forward / back', { min: -3000, max: 1000 })),
      section('Camera angle', slide(c, 'angleX', 'Look down / up', degrees(-89, 89)), slide(c, 'angleY', 'Turn right / left', degrees(-180, 180)), slide(c, 'angleZ', 'Lean left / right', degrees(-180, 180)), slide(c, 'pov', 'Zoom', { min: 100, max: 2000 })),
      section('Overall light', color(c, 'ambient', 'Light colour', 255)),
      section('When the scene starts', event(c, 'enterEvent', 'Action'), condition(c, 'condition', 'Only if')),
      section('Music and sound', text(c, 'music', 'Music', { kind: 'music', placeholder: 'None' }), text(c, 'ambientSound', 'Background sound', { ...soundOptions, kind: 'background' }), text(c, 'walkSound', 'Walking sound', soundOptions), text(c, 'runSound', 'Running sound', soundOptions), count(c, 'footsteps', 'Footsteps number', 10), scooby ? null : note('The songs of a chapter are called c1l1, c1l2 and so on in its music file. The action "skip" plays the next one.'), 'footsteps' in c && !scooby ? note('Footsteps number 2 uses the sounds walk2 and run2. 0 is silent.') : null),
      scooby ? null : section('Exit arrows',
        note('When the player points at something that leads to one of these scenes, the mouse pointer becomes an arrow in that direction. Write the scene the same way as in the action, such as c1l2s6p2. The same scene in two boxes gives a diagonal arrow.'),
        arrow('sceneLeft', 'Arrow to the left'), arrow('sceneRight', 'Arrow to the right'), arrow('sceneBottom', 'Arrow down'), arrow('sceneFar', 'Arrow up'),
        slide(c, 'farDepth', 'Leave when walking past', { min: -1600, max: 3200 }), note('A player who walks further away than this goes to the scene for the arrow up. 0 switches it off.')),
      scooby ? section('Neighbouring scenes', arrow('previousScene', 'Previous scene'), arrow('nextScene', 'Next scene')) : null,
      scooby ? section('Minigame', choose(c, 'gameType', 'Kind of scene', [[0, 'Normal'], [1, 'Minigame menu']]), note(OMTSceneGames.about(host.sceneName()))) : null,
      scooby ? wantedNames() : null,
      scooby ? null : builtIn(),
      'sky' in c ? closed('Sky', count(c, 'sky', 'Sky number', 20), note('The game uses the picture sky01, sky02 and so on from the skies OMT of the chapter, and shows it behind the background. 0 is no sky.'), check(c, 'skyDirection', 'Move the other way'), slide(c, 'skySpeed', 'Speed', { max: 1, step: 0.005 }), count(c, 'skyOffset', 'Up / down', 480, -480, 'px')) : null,
      scooby ? closed('Scrolling background',
        choose(c, 'scrollType', 'Scrolling', [[0, 'Off'], [3, 'Controlled by the minigame'], [4, 'Follows the mouse']]),
        choose(c, 'scrollDirection', 'Direction', [[0, 'Left'], [3, 'Right'], [1, 'Up'], [4, 'Down'], [2, 'Every direction']]), slide(c, 'scrollSpeed', 'Speed', { max: 1, step: 0.005 }),
        choose(c, 'scrollStart', 'Start at', [[0, 'Left or top edge'], [2, 'Middle'], [1, 'Right or bottom edge']]),
        choose(c, 'tile', 'Repeat the background', [[0, 'No'], [2, '2 wide'], [3, '3 wide'], [4, '4 wide'], [-2, '2 tall'], [-3, '3 tall'], [-4, '4 tall'], [99, '3 by 3']])) : null,
      scooby ? closed('2D floor', check(c, 'terrain2d', 'Use a 2D floor'), check(c, 'terrainInvert', 'Swap walkable and blocked'), note(`Some minigames walk on a flat floor that is saved after the camera. ${c.terrain?.width ? `This one is ${c.terrain.width} by ${c.terrain.height}.` : 'This scene has none.'} The editor keeps it, but cannot paint it.`)) : null
    ];
  }

  function lightFields(l) {
    return [
      section('Light', check(l, 'on', 'Switched on'), color(l, 'diffuse', 'Light colour'), color(l, 'specular', 'Shine colour')),
      section('Position', slide(l, 'x', 'Left / right', { min: -1600, max: 1600 }), slide(l, 'z', 'Far / near', { min: -1600, max: 3200 }), slide(l, 'y', 'Up / down', { min: -800, max: 2000 })),
      section('Reach', slide(l, 'radius', 'Reach', { max: 10000 }), slide(l, 'attenuation', 'Dimming', { max: 5, step: 0.01 }))
    ];
  }

  function pointFields(e) {
    const scooby = host.scene().game === 'stoo', { used } = OMTSceneWorld, floors = OMTSceneFormat.floorsOf(host.scene()), floor = floors[0];
    const prefix = scooby ? 'scene NAME' : 'c1l2s3', arrivals = OMTSceneWorld.arrivals(host.scene().game, host.sceneName());
    const from = i => [...new Set(arrivals.filter(({ point }) => (point || (scooby ? 0 : 1)) === i + 1).map(({ name }) => name))], unset = arrivals.filter(({ point }) => point && point <= e.points.length && !used(e.points[point - 1]));
    return [
      note(`Drag the blue circles in the viewport to move them. An action such as "${prefix}p2" arrives at point 2.${scooby ? ' Points 1 to 5 are for the player. Points B1 to B5 are for the second character.' : ''}`),
      ...[...new Set(unset.map(({ name, point }) => `${name} arrives at start point ${point}, but it is not set.`))].map(text => make('small', { className: 'warning', textContent: text })),
      ...e.points.map((point, i) => used(point) ? section(`Start point ${OMTSceneView.pointName(i)}`,
        slide(point, 'x', 'Left / right', { min: -1600, max: 1600 }), slide(point, 'z', 'Far / near', { min: -1600, max: 3200 }), slide(point, 'y', 'Up / down', { min: -800, max: 800 }), facing(point), from(i).length ? note(`The player arrives here from ${from(i).join(', ')}.`) : null,
        make('div', { className: 'tools' }, ...floors.map((floor, i) => button(floors.length < 2 ? 'Put it on the floor' : i ? 'Put it on the second floor' : 'Put it on the first floor', () => { point.y = floor.y; host.changed(); update(); }))),
        button('Remove', () => { Object.assign(point, { x: 0, y: 0, z: 0, heading: 0 }); host.changed(); host.rebuild(); })) : null),
      make('div', { className: 'tools' }, ...e.points.map((point, i) => used(point) ? null : button(`Add start point ${OMTSceneView.pointName(i)}`, () => {
        const near = e.points.find(used) ?? host.scene().elements.find(({ tag, player }) => tag === 'CHAR' && player) ?? floor;
        Object.assign(point, { x: (near?.x ?? 0) + 40, y: near?.y ?? 0, z: near?.z ?? 0, heading: FULL / 4 });
        host.changed();
        host.rebuild();
      })))
    ];
  }

  function resizeFloor(floor, before, half) {
    const from = before.half * 2, size = half * 2, shift = half - before.half, cells = new Uint8Array(size * size).fill(1);
    for (let col = 0; col < from; col++) {
      for (let r = 0; r < from; r++) {
        const x = col + shift, y = r + shift;
        if (x >= 0 && y >= 0 && x < size && y < size) cells[x * size + y] = before.cells[col * from + r];
      }
    }
    Object.assign(floor, { half, cells });
    before.squares.forEach(({ element, x, y }) => Object.assign(element, { gridX: Math.max(1, x + shift), gridY: Math.max(1, y + shift) }));
  }

  function floorPainter(floor, painted) {
    const canvas = make('canvas', { className: 'floor' }), g = canvas.getContext('2d'), scale = 12;
    const mode = make('select', {}, new Option('Paint walkable floor', 0), new Option('Paint blocked floor', 1));
    const brush = make('select', {}, new Option('Small brush', 0), new Option('Medium brush', 1), new Option('Large brush', 3));
    const where = make('p', { textContent: 'Point at the floor to see the number of a square.' });
    let last = null;
    const size = () => floor.half * 2;
    const spots = host.scene().elements.find(({ tag }) => tag === 'GRID') === floor ? host.scene().elements.filter(({ gridX, gridY }) => gridX > 0 && gridY > 0) : [];
    const draw = () => {
      const n = size();
      if (canvas.width !== n * scale) canvas.width = canvas.height = n * scale;
      g.clearRect(0, 0, canvas.width, canvas.height);
      for (let col = 0; col < n; col++) {
        for (let r = 0; r < n; r++) {
          g.fillStyle = floor.cells[col * n + r] ? 'rgb(55 55 55)' : 'rgb(80 170 210)';
          g.fillRect(col * scale, (n - 1 - r) * scale, scale - 1, scale - 1);
        }
      }
      host.scene().elements.filter(({ tag }) => ['CHAR', 'ITEM', 'TRIG'].includes(tag)).forEach(element => {
        g.fillStyle = element.player ? 'rgb(120 220 120)' : 'rgb(255 190 90)';
        g.beginPath();
        g.arc(((element.x - floor.x) / floor.cell + floor.half) * scale, (floor.half - (element.z - floor.z) / floor.cell) * scale, 5, 0, Math.PI * 2);
        g.fill();
      });
      g.strokeStyle = 'rgb(255 230 90)';
      g.lineWidth = 2;
      spots.forEach(({ gridX, gridY }) => g.strokeRect((gridX - 1) * scale + 1, (n - gridY) * scale + 1, scale - 3, scale - 3));
    };
    const cellAt = event => {
      const box = canvas.getBoundingClientRect(), n = size();
      const [col, down] = [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height].map(v => Math.max(0, Math.min(n - 1, Math.floor(v * n))));
      return [col, n - 1 - down];
    };
    const paint = ([col, r]) => {
      const width = Number(brush.value), n = size(), steps = Math.max(1, Math.abs(col - last[0]), Math.abs(r - last[1]));
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(last[0] + (col - last[0]) * s / steps), y = Math.round(last[1] + (r - last[1]) * s / steps);
        for (let dx = -width; dx <= width; dx++) {
          for (let dy = -width; dy <= width; dy++) {
            if (x + dx >= 0 && x + dx < n && y + dy >= 0 && y + dy < n) floor.cells[(x + dx) * n + y + dy] = Number(mode.value);
          }
        }
      }
      last = [col, r];
      painted();
      draw();
      host.changed();
    };
    const fill = value => () => { floor.cells.fill(value); painted(); draw(); host.changed(); };
    canvas.onpointerdown = event => { canvas.setPointerCapture(event.pointerId); last = cellAt(event); paint(last); };
    canvas.onpointermove = event => {
      const cell = cellAt(event);
      const walkers = spots.filter(({ gridX, gridY }) => gridX === cell[0] + 1 && gridY === cell[1] + 1).map(element => nameOf(element) || TYPES[element.tag][0]);
      where.textContent = `Square ${cell[0] + 1}, ${cell[1] + 1}${walkers.length ? `, used by ${walkers.join(', ')}` : ''}`;
      if (last) paint(cell);
    };
    canvas.onpointerup = canvas.onpointercancel = () => { last = null; };
    sync(draw);
    return [
      note('Seen from above, with the far end at the top. Blue is walkable, the green dot is the player and the orange dots are other 3D elements. Yellow squares are where the player walks to for a hotspot or another tag.'),
      row('Tool', mode, brush), canvas, where, make('div', { className: 'tools' }, button('Make everything walkable', fill(0)), button('Block everything', fill(1)))
    ];
  }

  function floorFields(floor) {
    const { game, elements } = host.scene(), { half: limit } = OMTSceneFormat.GAMES[game], first = elements.find(({ tag }) => tag === 'GRID') === floor;
    let before = null;
    const resize = value => {
      before ??= { half: floor.half, cells: floor.cells, squares: first ? elements.filter(({ gridX, gridY }) => gridX > 0 && gridY > 0).map(element => ({ element, x: element.gridX, y: element.gridY })) : [] };
      resizeFloor(floor, before, Math.max(1, Math.min(limit, Math.round(value / 2))));
    };
    const empty = note('The game sees this floor as unused, because it has 4 by 4 squares with size 40 and is at 0, 0, 0. Change one of these to use it.');
    sync(() => { empty.hidden = OMTSceneFormat.isFloor(floor); });
    return [
      first ? null : note('A scene can have a second floor at another height, such as a balcony. The player walks on the floor with exactly the same height as they have.'),
      first ? null : note('To let the player change floors, put a trigger on each floor and give it an action with "up" or "down" in its name, such as a script. The player walks to the nearest one after a click on the other floor.'),
      empty,
      section('Floor', floorPainter(floor, () => { before = null; })),
      section('Size and position',
        slider('Squares on each side', () => floor.half * 2, resize, { min: 2, max: limit * 2, step: 2 }),
        slide(floor, 'cell', 'Size of a square', { min: 5, max: 300 }), slide(floor, 'x', 'Left / right', { min: -1600, max: 1600 }), slide(floor, 'z', 'Far / near', { min: -1600, max: 3200 }), slide(floor, 'y', 'Up / down', { min: -800, max: 800 }),
        note(`The floor always has an even number of squares, and ${limit * 2} is the most this game can use. Squares are added and removed on every side.${first ? ' The squares that hotspots and other tags walk to are updated to stay in the same place.' : ''}`))
    ];
  }

  function oldNote(element) {
    if (!OMTSceneFormat.isOld(element, host.scene().game)) return null;
    return make('div', { className: 'entry' }, note('This tag was saved by an older version of the game\'s editor, so a few of the newest settings are missing.'), button('Add the missing settings', () => {
      OMTSceneFormat.upgrade(element, host.scene().game);
      host.changed();
      host.rebuild();
    }));
  }

  function build(element) {
    syncs = [];
    if (!element) return [note('Choose a tag from the list above, or click something in the viewport.')];
    const { tag } = element, make = { CAMR: cameraFields, LITE: lightFields, STPT: pointFields, GRID: floorFields }[tag]
      ?? (OMTSceneFormat.FLAT.includes(tag) ? pictureFields : OMTSceneFormat.BOXED.includes(tag) ? boxFields : OMTSceneFormat.AREAS.includes(tag) ? areaElement : solidFields);
    return [note(TYPES[tag][1] + '.'), oldNote(element), keepNote(element), ...make(element).flat(2)];
  }

  function nameOf(element) {
    const same = () => host.scene().elements.filter(({ tag }) => tag === element.tag), number = () => same().indexOf(element) + 1;
    if (element.tag === 'LITE') return `${number()}${element.on ? '' : ' (off)'}`;
    if (element.tag === 'GRID') return same()[0] === element || !same().includes(element) ? '' : 'second';
    if (OMTSceneFormat.AREAS.includes(element.tag) || element.tag === 'TRIG') return element.description || element.event || 'No name';
    if (element.tag === 'SNAK' || element.tag === 'SUBX') return `${same().includes(element) ? number() : ''}${element.tag === 'SNAK' && element.param1 === 1 ? ' (big)' : ''}`.trim();
    return 'name' in element ? element.name || 'No name' : '';
  }

  return { init: options => { host = options; }, needed, build, nameOf, sync: update, TYPES };
})();
