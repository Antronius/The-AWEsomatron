const SceneFields = (() => {
  const TYPES = {
    SCEN: ['Scene', 'The name of the scene inside the game'],
    CAMR: ['Camera', 'The view, overall light and walkable floor'],
    PCXX: ['Player character', 'The character the player controls'],
    NPCX: ['Character', 'A character the player can meet'],
    ITEM: ['Item', 'A 3D object the player can use'],
    DOOR: ['Door', 'A 3D door that can open and close'],
    INVI: ['Inventory item', 'A 3D object carried by the player'],
    '2DOB': ['2D object', 'A background, cutout or other picture'],
    '2DAN': ['2D animation', 'A picture made of numbered frames'],
    SPOT: ['Hotspot', 'An invisible area the player can click'],
    BINK: ['Video', 'A BIK movie played in the scene'],
    MOVI: ['Film icon', 'A picture of an actor or prop that can be used in the film'],
    LITE: ['Light', 'Lights up the 3D elements'],
    PART: ['Particles', 'Bubbles, steam and other effects'],
    MUSC: ['Music and ambience', 'Sounds that play during the scene'],
    EVNT: ['Scene events', 'Scripts that run when the scene starts'],
    SHOW: ['Interface', 'Whether the player sees the inventory and the menu icons'],
    RAW: ['Unknown data', 'Kept exactly as it was']
  };
  const DEPTHS = [[-10000, 'Sky, furthest back'], [-8000, 'In front of the sky'], [-5000, 'Background'], [0, 'Middle'], [1000, 'In front of the characters'], [5000, 'On top of everything']];
  const FLAGS = [[2, 'Loop forever'], [1, 'Play when triggered'], [4, 'Play again after a break'], [32, 'Play a set number of times'], [64, 'Play forwards, then backwards'], [128, 'Play only once'], [8, 'Pause part-way through'], [16, 'Start hidden'], [256, 'Hide when finished'], [512, 'Stay on the last frame']];
  const DEG = 180 / Math.PI;
  const angle = (low = -180) => ({ min: low, max: low + 360, unit: '°', to: v => ((v * DEG - low) % 360 + 360) % 360 + low, from: v => v / DEG });
  const degrees = (min, max) => ({ min, max, unit: '°', to: v => v * DEG, from: v => v / DEG });
  const percent = (max = 300) => ({ min: 1, max, unit: '%', to: v => v * 100, from: v => v / 100 });
  const seconds = max => ({ min: 0, max, step: 0.05, unit: 'sec' });
  const PHOTO = /^(left|right|up|walk[lr])\s+-?\d+\s+-?\d+$/i;
  const POINTERS = [[0, 'Normal (cursor02)'], [1, 'Talk (talk01)'], [2, 'Move (move01)'], [3, 'Animated (anims01)'], [4, 'Use (use01)'], [5, 'Inventory (inv01)']];
  let host, syncs = [], open = {}, lists = 0;

  function make(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(child => child !== null && child !== undefined));
    return node;
  }

  const button = (text, onclick) => make('button', { type: 'button', textContent: text, onclick });
  const note = text => make('p', { textContent: text });

  function sync(update) {
    syncs.push(update);
    update();
  }

  function row(text, ...controls) {
    const node = make('div', { className: 'row' }, make('span', { textContent: text }), make('div', { className: 'control' }, ...controls));
    controls.forEach(control => { if (control.matches?.('input, select, textarea')) control.ariaLabel = text; });
    return node;
  }

  function section(title, ...children) {
    const content = children.flat().filter(Boolean);
    if (!content.length) return null;
    const node = make('details', { open: open[title] ?? true }, make('summary', { textContent: title }), ...content);
    node.addEventListener('toggle', () => { open[title] = node.open; });
    return node;
  }

  const closed = (title, ...children) => {
    open[title] ??= false;
    return section(title, ...children);
  };

  function slider(text, get, set, options = {}) {
    const { min = 0, max = 100, step = 1, unit = '', to = v => v, from = v => v } = options;
    const range = make('input', { type: 'range', min, max, step });
    const number = make('input', { type: 'number', step: 'any' });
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
      set(from(options.whole ? Math.round(value) : value));
      host.changed();
      syncs.forEach(update => update());
    };
    range.oninput = () => edit(range);
    number.oninput = () => edit(number);
    number.onblur = show;
    sync(show);
    return row(text, range, number, make('span', { className: 'unit', textContent: unit }));
  }

  const slide = (target, key, text, options) => key in target ? slider(text, () => target[key], value => { target[key] = value; }, options) : null;
  const count = (target, key, text, max, min = 0) => slide(target, key, text, { min, max, whole: true, from: v => Math.max(min, Math.min(65535, v)) });

  function check(target, key, text) {
    if (!(key in target)) return null;
    const box = make('input', { type: 'checkbox', onchange: () => { target[key] = box.checked ? 1 : 0; host.changed(); } });
    sync(() => { box.checked = Boolean(target[key]); });
    return make('label', { className: 'check' }, box, text);
  }

  function flags(target) {
    return FLAGS.map(([bit, text]) => {
      const box = make('input', { type: 'checkbox', checked: Boolean(target.flags & bit) });
      box.onchange = () => {
        target.flags = (box.checked ? target.flags | bit : target.flags & ~bit) >>> 0;
        host.changed();
      };
      return make('label', { className: 'check' }, box, text);
    });
  }

  function choose(target, key, text, options, after) {
    if (!(key in target)) return null;
    const select = make('select', { onchange: () => { target[key] = Number(select.value); after?.(); host.changed(); syncs.forEach(update => update()); } });
    sync(() => {
      const known = options.some(([value]) => value === target[key]);
      select.replaceChildren(...options.map(([value, name]) => new Option(name, value)), ...(known ? [] : [new Option('Custom', target[key])]));
      select.value = target[key];
    });
    return row(text, select);
  }

  function color(targets, text) {
    const all = targets.filter(([target, name]) => name + 'R' in target);
    if (!all.length) return null;
    const [source, first] = all[0];
    const input = make('input', { type: 'color' });
    input.oninput = () => {
      ['R', 'G', 'B'].forEach((channel, i) => all.forEach(([target, name]) => {
        target[name + channel] = parseInt(input.value.slice(1 + i * 2, 3 + i * 2), 16) / 255;
      }));
      host.changed();
    };
    sync(() => { input.value = '#' + ['R', 'G', 'B'].map(c => Math.round(Math.max(0, Math.min(1, source[first + c])) * 255).toString(16).padStart(2, '0')).join(''); });
    return row(text, input);
  }

  function words(target, key, options = {}) {
    const { size = 256, kind, long, placeholder = '', mode, known } = options;
    const input = make(long ? 'textarea' : 'input', { value: target[key], maxLength: size - 1, placeholder, spellcheck: false });
    if (long) input.rows = 2;
    else input.type = 'text';
    if (known) {
      const list = make('datalist', { id: `known${++lists}` }, ...known.map(value => new Option(value)));
      input.setAttribute('list', list.id);
      input.append(list);
    }
    input.oninput = () => {
      if (/[\r\n]/.test(input.value)) input.value = input.value.replace(/[\r\n]+/g, ' ');
      target[key] = input.value;
      host.changed(true);
    };
    if (mode) return [input, button(mode === 'script' ? 'Add command' : 'Add condition', async () => {
      const value = await SceneScript.open(mode, input.value, { scene: host.scene(), scenes: host.sceneNames() }, options.still);
      if (value === null) return;
      if (value.length >= size) return host.status(`That is too long. The limit is ${size - 1} characters.`);
      input.value = value;
      input.oninput();
    })];
    if (!kind) return [input];
    if (kind === 'graphic') input.onchange = () => host.imageChosen();
    const play = kind === 'sound' ? [button('Play', () => host.play(input.value))] : [], edit = button('Edit', () => window.open(GameFolder.editorFor(SceneImages.pathOf(input.value))));
    const showEdit = () => {
      const path = input.value && SceneImages.pathOf(input.value);
      edit.hidden = !GameFolder.editorFor(path);
      edit.title = path ? `Opens ${path} in a new tab` : '';
    };
    input.addEventListener('input', showEdit);
    showEdit();
    return [input, ...play, button('Choose', async () => {
      const path = await host.chooseFile(kind, input.value);
      if (!path) return;
      if (path.length >= size) return host.status(`That path is too long. The limit is ${size - 1} characters.`);
      input.value = target[key] = path;
      host.changed(true);
      showEdit();
      if (kind === 'graphic') host.imageChosen();
    }), edit];
  }

  function text(target, key, name, options = {}) {
    if (!(key in target)) return null;
    const controls = words(target, key, options), line = row(name, ...controls);
    if (controls.length > 3) line.querySelector('.control').classList.add('wide');
    if (!options.mode) return line;
    const warning = make('small', { className: 'warning' }), input = controls[0];
    const speech = make('small', { className: 'speech' });
    let exit = null;
    const go = options.mode === 'script' ? button('Go to scene', () => host.openNamed(exit)) : null;
    let script = null;
    const goScript = go ? button('Open script', () => window.open(`ScriptEditor.html${GameFolder.linkTo(script)}`)) : null;
    if (go) line.querySelector('.control').append(go, goScript);
    if (go && !options.still && !SceneWorld.isInventoryScene(host.scene()) && host.scene().elements.some(({ grid }) => grid)) {
      const pick = button('Pick a square', () => host.pickSquare((col, row) => {
        const value = `${input.value.trim() ? `${input.value.trim().replace(/,$/, '')}, ` : ''}walk ${col} ${row}`;
        if (value.length > input.maxLength) return host.status(`That is too long. The limit is ${input.maxLength} characters.`);
        input.value = value;
        input.dispatchEvent(new Event('input'));
      }));
      pick.title = 'Adds a walk to the place you click in the viewport';
      go.before(pick);
      line.querySelector('.control').classList.add('wide');
    }
    const show = () => {
      if (go) {
        exit = host.findNamed(SceneScript.destination(input.value, host.scene()));
        go.hidden = !exit;
        go.title = exit ? `Opens ${exit.path}` : '';
        const [, called] = input.value.match(/(?:^|,)\s*script\s+([^\s,]+)/i) ?? [];
        script = called ? SceneWorld.scriptPath(called) : null;
        goScript.hidden = !script;
        goScript.title = script ? `Opens ${script} in a new tab` : '';
      }
      warning.textContent = SceneScript.check(options.mode, input.value, host.scene());
      speech.textContent = options.mode === 'script' ? [SceneScript.preview(input.value, host.scene()), SceneScript.routes(input.value, host.scene())].filter(Boolean).join('\n') : '';
    };
    input.addEventListener('input', show);
    show();
    return make('div', {}, line, warning, speech);
  }

  function entries(list, columns, addText, create, keep = () => true) {
    if (!list) return null;
    const holder = make('div');
    const draw = () => {
      holder.replaceChildren(...list.filter(keep).map(entry => make('div', { className: 'entry' },
        ...columns.map(([key, name, options]) => text(entry, key, name, options)),
        button('Remove', () => { list.splice(list.indexOf(entry), 1); draw(); host.changed(); }))),
      button(addText, () => {
        if (list.length >= 65535) return;
        list.push(create());
        draw();
        host.changed();
      }));
    };
    draw();
    return holder;
  }

  const WHEN = ['when', 'Only if', { placeholder: 'Always', mode: 'condition' }];
  const pairs = (list, name, addText, options = { long: true, mode: 'script' }, keep) => entries(list, [WHEN, ['then', name, options]], addText, () => ({ when: '', then: '' }), keep);

  function points(walk) {
    const holder = make('div');
    const draw = () => {
      holder.replaceChildren(note('Drag the blue circles in the viewport to move them. "scene NAME 2" in a script arrives at point 2.'),
        ...walk.points.map((point, i) => make('div', { className: 'entry' },
          count(point, 'id', 'Point number', 20),
          slide(point, 'x', 'Left / right', { min: -1600, max: 1600 }),
          slide(point, 'z', 'Far / near', { min: -3200, max: 1600 }),
          slide(point, 'y', 'Up / down', { min: -500, max: 500 }),
          slide(point, 'heading', 'Facing', angle(0)),
          button('Remove', () => { walk.points.splice(i, 1); host.changed(); host.rebuild(); }))),
        button('Add start point', () => {
          const last = walk.points.at(-1) ?? { x: host.selected().x, y: host.selected().y, z: host.selected().z, pitch: 0, heading: 0, roll: 0 };
          walk.points.push({ ...last, id: Math.max(0, ...walk.points.map(({ id }) => id)) + 1 });
          host.changed();
          host.rebuild();
        }));
    };
    draw();
    return holder;
  }

  function floorPainter(c) {
    if (!c.grid) return null;
    const n = c.gridSize, scale = 8;
    const canvas = make('canvas', { className: 'floor', width: n * scale, height: n * scale });
    const g = canvas.getContext('2d');
    const mode = make('select', {}, new Option('Paint walkable floor', 0), new Option('Paint blocked floor', 1));
    const brush = make('select', {}, new Option('Small brush', 0), new Option('Medium brush', 1), new Option('Large brush', 3));
    const where = make('p', { textContent: 'Point at the floor to see the spot for a "walk" command.' });
    let last = null;
    const draw = () => {
      for (let col = 0; col < n; col++) {
        for (let r = 0; r < n; r++) {
          g.fillStyle = c.grid[col * n + r] === 1 ? 'rgb(55 55 55)' : 'rgb(80 170 210)';
          g.fillRect(col * scale, (n - 1 - r) * scale, scale - 1, scale - 1);
        }
      }
      host.scene().elements.filter(({ tag }) => ['PCXX', 'NPCX', 'ITEM', 'DOOR'].includes(tag)).forEach(element => {
        g.fillStyle = element.tag === 'PCXX' ? 'rgb(120 220 120)' : 'rgb(255 190 90)';
        g.beginPath();
        g.arc((element.x / c.cell + n / 2) * scale, (n / 2 + element.z / c.cell) * scale, 5, 0, Math.PI * 2);
        g.fill();
      });
    };
    const cellAt = event => {
      const box = canvas.getBoundingClientRect();
      const [col, down] = [event.clientX - box.left, event.clientY - box.top].map((v, i) => Math.max(0, Math.min(n - 1, Math.floor(v * n / (i ? box.height : box.width)))));
      return [col, n - 1 - down];
    };
    const paint = ([col, r]) => {
      const size = Number(brush.value), steps = Math.max(1, Math.abs(col - last[0]), Math.abs(r - last[1]));
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(last[0] + (col - last[0]) * s / steps), y = Math.round(last[1] + (r - last[1]) * s / steps);
        for (let dx = -size; dx <= size; dx++) {
          for (let dy = -size; dy <= size; dy++) {
            if (x + dx >= 0 && x + dx < n && y + dy >= 0 && y + dy < n) c.grid[(x + dx) * n + y + dy] = Number(mode.value);
          }
        }
      }
      last = [col, r];
      draw();
      host.changed();
    };
    canvas.onpointerdown = event => { canvas.setPointerCapture(event.pointerId); last = cellAt(event); paint(last); };
    canvas.onpointermove = event => {
      const cell = cellAt(event);
      where.textContent = `walk ${cell[0]} ${cell[1]}`;
      if (last) paint(cell);
    };
    canvas.onpointerup = canvas.onpointercancel = () => { last = null; };
    draw();
    return [note('Seen from above, with the far end at the top. Blue is walkable, the green dot is the player and the orange dots are other 3D elements. Tick "Walkable floor" above the viewport to see it in the scene.'), row('Tool', mode, brush), canvas, where];
  }

  function sizeSliders(e, flat) {
    const all = {
      get: () => e.scaleX,
      set: value => {
        const ratio = e.scaleX ? value / e.scaleX : 0;
        if (ratio) { e.scaleY *= ratio; e.scaleZ *= ratio; } else { e.scaleY = value; e.scaleZ = value; }
        e.scaleX = value;
      }
    };
    return [
      slider('Size', all.get, all.set, percent(flat ? 500 : 300)),
      slide(e, 'scaleX', 'Width', percent(flat ? 500 : 300)),
      slide(e, 'scaleY', 'Height', percent(flat ? 500 : 300)),
      flat ? note('The games only resize pictures up to 256 × 256. Bigger pictures always show at their real size.') : slide(e, 'scaleZ', 'Length', percent())
    ];
  }

  function areaSliders(e) {
    const part = (name, low, high, max, position) => slider(name, () => position ? e[low] : e[high] - e[low], value => {
      const size = e[high] - e[low];
      if (position) { e[low] = value; e[high] = value + size; } else e[high] = e[low] + Math.max(0, value);
    }, { min: 0, max, whole: true, unit: 'px' });
    return [
      e.tag === 'SPOT' ? null : note('With a width or height of 0, the player clicks the picture or model itself.'),
      part('Area left', 'left', 'right', 800, true), part('Area top', 'top', 'bottom', 600, true),
      part('Area width', 'left', 'right', 800), part('Area height', 'top', 'bottom', 600),
      e.tag === 'SPOT' ? null : button('Fit the area to this element', () => {
        const box = SceneView.fitOf(e);
        if (!box) return host.status('This element is outside the camera view.');
        Object.assign(e, { left: Math.round(Math.max(0, box.x)), top: Math.round(Math.max(0, box.y)), right: Math.round(Math.min(800, box.x + box.w)), bottom: Math.round(Math.min(600, box.y + box.h)) });
        host.changed();
        syncs.forEach(update => update());
      })
    ];
  }

  function objectFields(e) {
    const carried = SceneWorld.isInventoryScene(host.scene());
    const game = host.scene().game, flat = SceneFormat.FLAT.includes(e.tag), particles = e.tag === 'PART', spot = e.tag === 'SPOT';
    const { SPRT: sprite, '2DSP': animation, HOTS: hot, MODL: model, ANIM: motion, WALK: walk, IDLE: idle, SYST: system, BINK: video, MOVI: film } = e.sub;
    const kind = e.tag === 'BINK' ? 'movie' : flat || particles ? 'graphic' : 'model';
    const fileName = { movie: 'Video file', graphic: e.tag === '2DAN' ? 'First frame' : 'Image file', model: 'Model file' }[kind];
    const tint = game === 'car' ? [[e, 'diffuse'], [e, 'ambient']] : [[e, 'emissive']];
    return [
      section('Basics',
        text(e, 'file', fileName, { kind }),
        e.tag === '2DAN' ? note('The frames must be numbered files, such as name01, name02 and so on. The animation can start at any number, and it ends before the first missing number.' + (game === 'car' ? '' : ' Number 98 is the highest that works.') + ' A name that does not end in two digits shows one still picture.') : null,
        e.tag === '2DAN' && carried ? note('In an inventory scene, every 2D animation is a slot that holds one item. The game puts the slots in a row at the top of the screen, 120 pixels apart, so their position here has no effect.' + (game === 'sb5' ? ' It needs exactly 6 slots.' : ' The first one is also shown in the middle when the inventory is empty. Only 6 slots fit on the screen, so items at both ends are cut off if the player carries more.')) : null,
        e.tag === 'INVI' && carried ? note('The game puts this item in the next free slot, so its position here has no effect. Its size and the way it faces do. "take NAME" finds it by its model file, so the name must be part of the file name, and the item in the normal scene needs it too.') : null,
        text(e, 'label', 'Name on hover'),
        spot && game === 'brt' && PHOTO.test(e.label) ? note('This is a hiding place in the photo game, so the name is an instruction: how the character appears (left, right, up, walkl or walkr), the angle they face, and how far away they start. With walkl and walkr, the click action moves them.') : null,
        text(e, 'condition', 'Only show if', { placeholder: 'Always, or a condition such as !tag awake', mode: 'condition' })),
      wrongSection(e),
      section('Position and size', flat ? [
        ...(carried ? [] : [slide(e, 'x', 'Left / right', { min: -400, max: 1000, unit: 'px' }), slide(e, 'y', 'Up / down', { min: -400, max: 800, unit: 'px' })]),
        choose(e, 'z', 'Layer', DEPTHS),
        slide(e, 'z', 'Exact layer', { min: -11000, max: 6000 }),
        ...(spot ? [] : sizeSliders(e, true))
      ] : [
        ...(carried ? [slide(e, 'z', 'Far / near', { min: -3200, max: 1600 })] : [
          note('Drag the element in the viewport to move it along the floor. Hold Shift to move it up or down.'),
          slide(e, 'x', 'Left / right', { min: -1600, max: 1600 }),
          slide(e, 'z', 'Far / near', { min: -3200, max: 1600 }),
          slide(e, 'y', 'Up / down', { min: -500, max: 1000 }),
          placeButtons(e)
        ]),
        slide(e, 'heading', 'Facing', angle(0)),
        slide(e, 'pitch', 'Tilt', angle()),
        slide(e, 'roll', 'Lean', angle()),
        ...(particles ? [] : sizeSliders(e, false))
      ], check(e, 'locked', 'Lock it in place in the viewport')),
      system && section('Particles',
        color([[system, 'color']], 'Colour'),
        slide(system, 'size', 'Particle size', { max: 600 }),
        count(system, 'amount', 'Amount per burst', 50), slide(system, 'interval', 'Time between bursts', seconds(5)), slide(system, 'life', 'Lifetime', seconds(20)),
        slide(system, 'speedX', 'Sideways spread', { min: -500, max: 500 }), slide(system, 'speedY', 'Upward speed', { min: -1500, max: 1500 }), slide(system, 'speedZ', 'Far / near spread', { min: -500, max: 500 }),
        count(system, 'radius', 'Size of the starting area', 500), slide(system, 'bounce', 'Bounciness', percent(100)), count(system, 'bounces', 'Bounces', 20),
        check(system, 'box', 'Float in place inside a cube'), check(system, 'noFloor', 'Fall through the floor (height 0)'), slide(system, 'gravity', 'Gravity', { min: -20, max: 40, step: 0.1 }), count(system, 'copies', 'Brightness (times drawn)', 10), check(system, 'pulse', 'Switch on and off'),
        slide(system, 'onTime', 'Time on', seconds(20)), slide(system, 'offTime', 'Time off', seconds(20))),
      animation && section('Animation',
        slide(animation, 'fps', 'Frames per second', { min: 0, max: 60 }), flags(animation),
        slide(animation, 'delay', 'Length of the break', seconds(60)), count(animation, 'loops', 'Times to play', 50), count(animation, 'pauseFrames', 'Pause after frame', 100), count(animation, 'startFrame', 'Start on frame', 100), choose(animation, 'soundDirection', 'Play the sound', [[0, 'In both directions'], [1, 'Only when playing forwards'], [2, 'Only when playing backwards']]), e.tag === '2DAN' ? check(e, 'preload', 'Load every frame before the scene starts') : null),
      film && section('Film', text(film, 'castName', 'Actor or prop name'), choose(film, 'castType', 'This is', [[0, 'An actor'], [1, 'A prop']])),
      e.cast && ('role' in e.cast) ? section('Making the film', e.tag === 'NPCX'
        ? [choose(e.cast, 'role', 'Role', [[0, 'None'], ...Object.entries(SceneScript.ROLES).map(([value, name]) => [Number(value), `${value}: ${name}`])]), note('The role this character can be cast in. It also chooses the numbered costume worn in the film.')]
        : [count(e.cast, 'role', 'Prop number', 20), note('Leave this at 0 if the item is not used in the film.')]) : null,
      video && 'endScript' in video && section('Video', text(video, 'endScript', 'Script when finished', { size: 80, mode: 'script' })),
      section(spot ? 'Hotspot area and action' : 'Clicking',
        spot ? note('Drag the area or its corners in the viewport.') : null,
        areaSliders(e),
        choose(e, 'pointer', 'Mouse pointer', POINTERS),
        text(e, 'script', 'When clicked', { long: true, mode: 'script', placeholder: 'walk 31 20, talk a' })),
      hot && section('When pointed at', text(hot, 'hoverObject', 'Object to show', { known: SceneScript.elementNames(host.scene()) }), text(hot, 'hoverSound', 'Hover sound', { kind: 'sound' }), check(hot, 'hoverLoop', 'Repeat the hover sound'), text(hot, 'clickSound', 'Click sound', { kind: 'sound' }), choose(hot, 'shortcut', 'Keyboard shortcut', [[0, 'None'], [1, 'Esc'], [2, 'Enter']]), hot.key === undefined ? null : check(escape(hot), 'on', 'Pressing Esc also clicks this hotspot'), text(hot, 'cursor', 'Mouse cursor', { size: 32, known: SceneScript.CURSORS, placeholder: 'Normal' })),
      takesItems(e) ? itemSection(e) : null,
      closed('Different clicks for different situations', note(`These are used when their condition is true.${takesItems(e) ? ' Actions for inventory items are in the section above.' : ''}`), pairs(e.scripts, 'When clicked', 'Add click action', undefined, entry => !(takesItems(e) && usesItem(entry)) && !(answersWrong(e) && isWrong(entry))), pairs(e.labels, 'Name on hover', 'Add hover name', {})),
      model && section('Model', check(model, 'shadow', 'Cast a shadow'), check(model, 'ownCopy', 'Load its own copy of the model'), slide(model, 'animationSpeed', 'Animation speed', percent()), ['PCXX', 'NPCX'].includes(e.tag) ? slide(e, 'speed', 'Walking speed', { max: 5000 }) : null,
        ['PCXX', 'NPCX'].includes(e.tag) ? button('Preview clothing', () => SceneMeshes.chooseOutfit(e, e.file, '', host.scene())) : null, ...outfits(model, game)),
      motion && closed('Model animations',
        slide(motion, 'blend', 'Blend time', { max: 2, step: 0.01, unit: 'sec' }), slide(motion, 'blinkMin', 'Shortest blink gap', seconds(30)), slide(motion, 'blinkMax', 'Longest blink gap', seconds(30)),
        slide(motion, 'idleMin', 'Shortest idle gap', seconds(60)), slide(motion, 'idleMax', 'Longest idle gap', seconds(60)),
        ...[1, 2, 3].map(i => slide(motion, 'chance' + i, `Chance of idle ${i}`, { max: 100, unit: '%', whole: true, from: v => Math.max(0, Math.min(65535, v)) })),
        motion.version >= 8 ? note('Replaces an animation when the condition is true. Use a sound file, such as Sounds\\woodwalk.wav, to play a sound together with the animation instead.') : null,
        motion.version >= 8 ? entries(motion.swaps, [WHEN, ['animation', 'Animation', { size: 64, known: SceneScript.ANIMATIONS[game] }], ['replacement', 'Replace with', { size: 64, known: SceneScript.ANIMATIONS[game] }]], 'Add animation change', () => ({ when: '', animation: '', replacement: '' })) : null),
      idle && section('Idle behaviour', check(idle, 'walking', 'Start by walking around'), pairs(idle.routines, 'Script', 'Add idle script')),
      walk && section('Start points', points(walk)),
      spot ? null : closed('Colours', flat ? [color(tint, 'Tint')] : [
        color([[e, 'diffuse']], 'Main colour'), color([[e, 'ambient']], 'Colour in shade'), color([[e, 'specular']], 'Shine colour'), color([[e, 'emissive']], 'Glow colour'), slide(e, 'shine', 'Shininess', { max: 100 })
      ], check(e, 'transparent', 'Allow see-through parts'), check(e, 'lit', 'Use lighting')),
      sprite && !spot && closed('Scrolling and smoothing', choose(sprite, 'scroll', 'Scroll', [[0, 'Off'], [1, 'Left'], [2, 'Right'], [3, 'Up'], [4, 'Down']]), slide(sprite, 'scrollSpeed', 'Scroll speed', { max: 5000 }), check(sprite, 'scrollStop', 'Stop at the edge instead of repeating'), choose(sprite, 'filter', 'Edges', [[0, 'Default'], [1, 'Sharp'], [2, 'Smooth']])),
      closed('Sound', text(e, 'sound', 'Sound file', { kind: 'sound' }), check(e, 'soundLoop', 'Repeat the sound'), animation ? count(e, 'soundFrame', 'Play it on frame', 100) : null),
      closed('Extra settings', check(e, 'detail', 'Only show on high detail'), slide(e, 'order', 'Drawing order override', { min: -11000, max: 11000 }), note('Leave the drawing order at 0 to use the normal depth.'))
    ];
  }

  const escape = hot => ({
    get on() { return Number(/VK_ESCAPE/i.test(hot.key)); },
    set on(value) { hot.key = value ? 'VK_ESCAPE' : ''; }
  });

  function outfits(model, game) {
    if (game !== 'brt') return [note('Clothing and other model commands, such as "wear squidhat":'), pairs(model.outfits, 'Command', 'Add model command', { long: true, mode: 'script', still: true })];
    return [
      note('Clothing and other parts, such as models\\cloe\\cloe_upper2.gr2. A character without an upper, lower, feet or hair part gets number 1. After the player has picked an outfit for Cloe, Jade, Sasha or Yasmin, the game uses that instead of these four parts.'),
      pairs(model.outfits, 'Model file', 'Add clothing', { kind: 'model' })
    ];
  }

  function placeButtons(e) {
    const player = host.scene().elements.find(({ tag, y }) => tag === 'PCXX' && y !== undefined);
    const act = (text, action) => button(text, () => {
      if (!action()) return host.status('That is not possible for this element.');
      host.changed();
      syncs.forEach(update => update());
    });
    return make('div', { className: 'tools' },
      e.heading === undefined ? null : act('Face the camera', () => SceneView.face(e, 'camera')),
      e.heading === undefined || !player || player === e ? null : act('Face the player', () => SceneView.face(e, 'player')),
      !player || player === e ? null : act('Stand on the same floor as the player', () => { e.y = player.y; return true; }));
  }

  const isWrong = ({ when }) => /^\s*(use|combine)\s+wrong\s*$/i.test(when);
  const usesItem = entry => /(^|[,|])\s*use(\s+[^,|]*)?(?=[,|]|$)/i.test(entry.when) && !isWrong(entry);
  const answersWrong = e => e.tag === 'INVI' && Boolean(e.scripts) && host.scene().game !== 'car';
  const takesItems = e => host.scene().game !== 'car' && Boolean(e.scripts && e.labels) && (!SceneWorld.isInventoryScene(host.scene()) && e.tag !== 'INVI' || e.scripts.some(usesItem));
  const combineNote = () => note(`Items can only be combined with each other in the pairs that are in the EXE: ${SceneCombine.summary(host.scene().game) || SceneScript.COMBINE[host.scene().game]}. Change them or add new ones with the Combinations button.`);

  function wrongSection(e) {
    if (!answersWrong(e)) return null;
    const field = (event, name) => {
      const find = () => e.scripts.find(entry => isWrong(entry) && entry.when.trim().toLowerCase().startsWith(event));
      const target = {
        get then() { return find()?.then ?? ''; },
        set then(value) {
          const entry = find();
          if (entry && value) entry.then = value;
          else if (entry) e.scripts.splice(e.scripts.indexOf(entry), 1);
          else if (value) e.scripts.push({ when: `${event} wrong`, then: value });
        }
      };
      return text(target, 'then', name, { long: true, mode: 'script', placeholder: 'A random line from the gamegen dialogue' });
    };
    return section('When it does not fit',
      note('What the character says or does when this item is used on the wrong thing, or on an item it cannot be combined with.'),
      field('use', 'Used on the wrong thing'), field('combine', 'Wrong combination'), combineNote());
  }

  function itemFields(entry) {
    const parts = () => entry.when.split(',').map(part => part.trim()).filter(Boolean), isItem = part => /^use(\s+\S+)?$/i.test(part);
    if (entry.when.includes('|') || parts().filter(isItem).length !== 1) return [text(entry, 'when', 'Only if', { mode: 'condition' })];
    const write = (item, rest) => { entry.when = [`use ${item}`.trim(), rest].filter(Boolean).join(', '); };
    const target = {
      get item() { return parts().find(isItem).slice(3).trim(); },
      set item(value) { write(value.replace(/[\s,|]+/g, ''), target.rest); },
      get rest() { return parts().filter((part, i, all) => i !== all.findIndex(isItem)).join(', '); },
      set rest(value) { write(target.item, value.trim().replace(/^,+|,+$/g, '')); }
    };
    const warning = make('small', { className: 'warning' }), line = text(target, 'item', 'Item', { size: 60, known: SceneScript.items(host.scene()), placeholder: 'Name of the item, such as key' });
    const show = () => { warning.textContent = target.item ? '' : 'Fill in the name of the item. It is a part of its model file name.'; };
    line.dataset.item = '';
    line.querySelector('input').addEventListener('input', show);
    show();
    return [line, warning, text(target, 'rest', 'And only if', { size: 180, mode: 'condition', placeholder: 'Always' })];
  }

  function itemSection(e) {
    const actions = e.scripts.filter(usesItem);
    const add = () => {
      e.scripts.unshift({ when: 'use', then: '' });
      if (!e.labels.some(label => /^use\b/i.test(label.when))) {
        const talk = e.label.match(/^talk (to .*)/i);
        e.labels.unshift({ when: 'use', then: talk ? talk[1] : `with ${e.label.replace(/^(look at|walk to|go to|take|enter|use|open)\s+/i, '') || 'this'}` });
      }
      host.changed();
      host.rebuild();
      const input = document.querySelector('#fields [data-item] input');
      input.scrollIntoView({ block: 'nearest' });
      input.focus();
      host.status('Added. Fill in the item and what happens when it is used.');
    };
    const remove = entry => () => {
      e.scripts.splice(e.scripts.indexOf(entry), 1);
      host.changed();
      host.rebuild();
    };
    return closed('Using inventory items here',
      note('What happens when the player uses an item from the inventory on this. Without an action, the character says a random "that does not work" line.'),
      ...actions.map(entry => make('div', { className: 'entry' }, ...itemFields(entry), text(entry, 'then', 'Action', { long: true, mode: 'script' }), button('Remove', remove(entry)))),
      button('Add item action', add), combineNote());
  }

  function roomNote(scene) {
    const { name, number, last, warning } = SceneCheck.room(scene), game = name?.toLowerCase();
    if (!name) return warning ? make('small', { className: 'warning', textContent: warning }) : note('The game loads this scene itself.');
    return [
      note(number === 1 ? `This is the first scene of ${name}. "location ${name} 1 1" opens it.` : `This is scene ${number} of ${name}. "scene ${SceneWorld.roomFile(name, number)} 1 1" opens it, but only from another scene of ${name}.`),
      last ? note(`The mod folder has ${name} scenes from 01 to ${String(last).padStart(2, '0')}. The game loads them in order and stops at the first missing number.`) : null,
      warning ? make('small', { className: 'warning', textContent: warning }) : null,
      SceneCheck.LOOKUPS[game] ? note(`Minigame: ${SceneScript.MINIGAMES[game]}. The game looks for elements in this location with these names, so do not rename or remove them: ${SceneCheck.LOOKUPS[game]}.`) : null
    ];
  }

  function placeNote(scene) {
    if (scene.game === 'car') return roomNote(scene);
    if (SceneWorld.isInventoryScene(scene)) {
      const count = tag => scene.elements.filter(element => element.tag === tag).length;
      return note(`This is an inventory scene with ${count('INVI')} items and ${count('2DAN')} slots. ${scene.game === 'sb5' ? 'Every location shares it. The game shows 6 items at a time, and the arrows show the rest.' : 'The player can carry one item in each slot. The game loads it by itself when a location includes it.'}`);
    }
    const places = SceneWorld.placesOf(scene);
    if (!SceneWorld.locations().length) return note('The game can only open a scene that is listed in a location (LOC file). No location files were found in the mod folder.');
    if (!places.length) return note('No location includes this scene yet, so the game cannot open it. Add it with the Locations button.');
    return note(`Included in: ${places.map(({ name }) => `${name}${SceneWorld.chapterOf(name) ? ` (chapter ${SceneWorld.chapterOf(name)})` : ''}`).join(', ')}.${scene.game === 'sb4' ? ' The chapter decides which items folder is used for clothing and attached objects.' : ''}`);
  }

  function cameraFields(c) {
    const aim = key => value => {
      c[key] = value;
      c.offsetX = 500 * Math.cos(c.pitch) * Math.sin(c.heading);
      c.offsetY = -500 * Math.sin(c.pitch);
      c.offsetZ = 500 * Math.cos(c.pitch) * Math.cos(c.heading);
    };
    return [
      section('Camera position', slide(c, 'x', 'Left / right', { min: -2000, max: 2000 }), slide(c, 'y', 'Up / down', { min: -1000, max: 2000 }), slide(c, 'z', 'Forward / back', { min: -1000, max: 3000 })),
      section('Camera angle', slider('Look down / up', () => c.pitch, aim('pitch'), degrees(-89, 89)), slider('Turn', () => c.heading, aim('heading'), angle()), slide(c, 'roll', 'Lean', angle()), slide(c, 'fov', 'Zoom (field of view)', degrees(10, 120))),
      section('Overall light', color([[c, 'ambient']], 'Light colour')),
      section('Walkable floor', floorPainter(c)),
      closed('View distance', slide(c, 'near', 'Nearest visible', { min: 1, max: 1000 }), slide(c, 'far', 'Furthest visible', { min: 100, max: 20000 }))
    ];
  }

  function lightFields(l) {
    const length = () => Math.hypot(l.dirX, l.dirY, l.dirZ) || 1;
    const turn = () => Math.atan2(l.dirX, l.dirZ), tilt = () => Math.asin(Math.max(-1, Math.min(1, l.dirY / length())));
    const aim = (heading, pitch) => {
      const size = length();
      Object.assign(l, { dirX: size * Math.cos(pitch) * Math.sin(heading), dirY: size * Math.sin(pitch), dirZ: size * Math.cos(pitch) * Math.cos(heading) });
    };
    const typeChanged = () => {
      if (!l.fade0 && !l.fade1 && !l.fade2) Object.assign(l, l.type === 1 ? { fade1: 0.0015 } : l.type === 2 ? { fade0: 1 } : {});
      host.rebuild();
    };
    return [
      section('Light', choose(l, 'type', 'Type', [[1, 'Bulb, shines in all directions'], [2, 'Spotlight, shines in a cone'], [3, 'Sunlight, same everywhere']], typeChanged), text(l, 'label', 'Name'), text(l, 'condition', 'Only if', { placeholder: 'Always', mode: 'condition' }), check(l, 'on', 'Switched on at the start'),
        color([[l, 'diffuse']], 'Light colour'), color([[l, 'ambient']], 'Colour in shade'), color([[l, 'specular']], 'Shine colour')),
      l.type === 3 ? null : section('Position', slide(l, 'x', 'Left / right', { min: -1600, max: 1600 }), slide(l, 'y', 'Up / down', { min: -500, max: 2000 }), slide(l, 'z', 'Far / near', { min: -3200, max: 1600 })),
      l.type === 1 ? null : section('Direction', slider('Turn', turn, v => aim(v, tilt()), angle()), slider('Point down / up', tilt, v => aim(turn(), v), degrees(-89, 89)),
        l.type === 2 ? [slide(l, 'inner', 'Bright centre', degrees(1, 180)), slide(l, 'outer', 'Whole cone', degrees(1, 180))] : null),
      l.type === 3 ? null : section('Reach', slide(l, 'range', 'Reach', { max: 5000 }), slide(l, 'fade0', 'Even dimming', { max: 5, step: 0.01 }), slide(l, 'fade1', 'Dimming with distance', { max: 0.02, step: 0.0001 }), slide(l, 'fade2', 'Strong distance dimming', { max: 0.001, step: 0.00001 })),
      closed('Blinking and flickering', slide(l, 'blink', 'Time between blinks', seconds(10)), slide(l, 'flickerSpeed', 'Flicker speed', { max: 1000 }), slide(l, 'flickerMin', 'Darkest', { max: 255 }), slide(l, 'flickerMax', 'Brightest', { max: 255 }),
        check(l, 'flickerDiffuse', 'Flicker the light colour'), check(l, 'flickerAmbient', 'Flicker the colour in shade'), check(l, 'flickerSpecular', 'Flicker the shine colour'))
    ];
  }

  function build(element) {
    syncs = [];
    if (!element) return [note('Choose a tag from the list above, or click something in the viewport.')];
    const { tag } = element;
    const intro = note(TYPES[tag][1] + '.');
    if (tag === 'RAW') return [note(`${element.bytes.length} bytes the editor does not recognise. They are saved exactly as they were.`)];
    if (tag === 'SCEN') return [intro, section('Scene', text(element, 'path', 'Path in the game'), placeNote(host.scene()))];
    if (tag === 'CAMR') return [intro, ...cameraFields(element)];
    if (tag === 'LITE') return [intro, ...lightFields(element)];
    if (tag === 'SHOW') return [intro, section('Interface', check(element, 'on', 'Show the inventory and the menu icons'), note('Switch this off for cutscenes, menus and minigames. Without this tag, they are shown.'))];
    if (tag === 'MUSC') return [intro, section('Sounds', pairs(element.entries, 'Sound file', 'Add sound', { kind: 'sound' }))];
    if (tag === 'EVNT') return [intro, section('Events', pairs(element.entries, 'Script', 'Add event'))];
    return [intro, ...objectFields(element)];
  }

  function nameOf(element) {
    if (element.tag === 'SHOW') return element.on ? 'Shown' : 'Hidden';
    if (element.tag === 'LITE') return element.label || { 1: 'Bulb', 2: 'Spotlight', 3: 'Sunlight' }[element.type] || '';
    if (element.tag === 'SPOT') return element.label || element.sub.HOTS?.cursor || 'No name';
    if (element.file !== undefined) return SceneView.baseName(element.file).replace(/_model$/i, '') || 'No file';
    return '';
  }

  return { init: options => { host = options; }, build, nameOf, sync: () => syncs.forEach(update => update()), TYPES };
})();
