const OMTSceneFormat = (() => {
  const TEXT = 32;
  const T = (...keys) => keys.map(key => [key, 'text']);
  const F = (...keys) => keys.map(key => [key, 'f32']);
  const W = (...keys) => keys.map(key => [key, 's16']);
  const AREA = W('left', 'right', 'top', 'bottom');
  const ACTIONS = [...T('event', 'condition', 'altEvent')];
  const GRID = W('gridX', 'gridY');
  const TAKES = T('accepts', 'itemEvent', 'wrongEvent', 'haveEvent');
  const TURN = W('heading', 'pitch', 'roll');
  const CAMERA = [...F('x', 'y', 'z'), ...W('angleX', 'angleY', 'angleZ'), ...F('pov'), ...W('ambientR', 'ambientG', 'ambientB')];
  const LIGHT = [...W('on'), ...F('x', 'y', 'z', 'radius', 'attenuation', 'diffuseR', 'diffuseG', 'diffuseB', 'specularR', 'specularG', 'specularB')];
  const PICTURE = [...F('x', 'y', 'z'), ...W('post'), ...ACTIONS, ...T('description'), ...AREA];
  const PLAY = W('frames', 'fps', 'clickToPlay', 'interval', 'continuous', 'loops', 'reverse');
  const ANIMATION = [...T('name'), ...PICTURE, ...PLAY, ...T('sound'), ...W('soundFrame', 'framePerClick'), ...T('visible'), ...W('stayLast', 'toggle', 'startOn', 'playFirst')];
  const SPOT = [...F('x', 'y'), ...ACTIONS, ...T('description'), ...AREA];
  const CHARACTER = [...T('name'), ...F('x', 'y', 'z'), ...W('heading'), ...F('scale'), ...W('player', 'terrain'), ...F('radius'), ...ACTIONS, ...T('shadow', 'description'), ...AREA, ...W('faceUser'), ...TAKES, ...T('visible'), ...W('clickable')];
  const TRIGGER = conditional => [...F('x', 'y', 'z', 'radius'), ...W('enter'), ...ACTIONS, ...T('description'), ...AREA, ...W('turnPlayer'), ...T('sound'), ...W('door'), ...TAKES, ...W(conditional), ...T('doorAnimation'), ...GRID, ...T('visible')];
  const BOX = [...TURN, ...W('viewW', 'viewH'), ...F('distance', 'offsetY')];
  const SHADOW = [...W('hasShadow', 'shadowDistance'), ...F('shadowScale')];
  const GUEST = [...T('name'), ...F('scale', 'x', 'y', 'z'), ...BOX, ...T('clothing'), ...AREA, ...W('minigame')];
  const PRIZE = [...F('scale', 'x', 'y', 'z'), ...BOX, ...AREA, ...SHADOW, ...W('param1', 'param2', 'spin')];

  const GAMES = {
    scn: {
      name: 'SpongeBob SquarePants: Employee of the Month', extension: 'scn', half: 15, terrain: false,
      tags: ['CHAR', 'ITEM', 'TRIG', '2DOB', 'ANIM', 'SPOT'],
      fields: {
        CAMR: [...CAMERA, ...T('sceneLeft', 'sceneRight', 'sceneBottom', 'sceneFar'), ...F('farDepth'), ...T('music'), ...W('sky', 'skyDirection'), ...F('skySpeed'), ...W('skyOffset'), ...T('enterEvent', 'condition'), ...W('footsteps')],
        LITE: LIGHT,
        '2DOB': [...T('name'), ...PICTURE, ...T('visible', 'sound'), ...GRID],
        ANIM: ANIMATION,
        SPOT: [...SPOT, ...W('hoverCondition'), ...T('sound'), ...GRID],
        ITEM: [...T('name'), ...F('x', 'y', 'z'), ...W('heading'), ...F('scale'), ...W('pickup', 'inventory'), ...F('radius'), ...ACTIONS, ...T('shadow', 'description'), ...AREA, ...W('pitch', 'roll'), ...T('visible'), ...GRID, ...W('clickable')],
        CHAR: [...CHARACTER, ...T('attached'), ...GRID, ...T('fromBone', 'toBone', 'attachCondition'), ...W('turnPlayer')],
        TRIG: TRIGGER('hoverCondition')
      }
    },
    stoo: {
      name: 'Scooby-Doo 2: Monsters Unleashed', extension: 'stoo', half: 32, terrain: true,
      tags: ['CHAR', 'NPCX', 'PCXX', 'TRIG', '2DOB', 'ANIM', 'SPOT', 'BINK', 'PIEC', 'SNAK', 'SUBX', 'SQRX'],
      fields: {
        CAMR: [...CAMERA, ...T('ambientSound', 'walkSound', 'runSound', 'nextScene'), ...F('gameType'), ...T('music'), ...W('scrollType', 'scrollDirection'), ...F('scrollSpeed'), ...W('scrollStart'), ...T('enterEvent', 'condition'), ...W('footsteps', 'terrain2d', 'terrainInvert', 'tile'), ...T('previousScene')],
        LITE: LIGHT,
        '2DOB': [...T('name'), ...PICTURE, ...T('visible', 'sound'), ...GRID, ...T('highlight', 'hoverSound', 'clickSound'), ...F('sortDepth'), ...W('tiled', 'skyType'), ...F('skySpeed'), ...W('scroll', 'keyboard')],
        ANIM: [...ANIMATION.map(([key, type]) => [key === 'playFirst' ? 'clue' : key, type]), ...F('sortDepth'), ...W('tiled', 'scroll')],
        SPOT: [...SPOT, ...W('fade'), ...T('sound'), ...GRID, ...W('showText'), ...T('text', 'locked'), ...W('worldIndex', 'gameIndex'), ...T('highlight', 'hoverSound', 'clickSound'), ...W('keyboard')],
        BINK: [...T('name'), ...PICTURE, ...T('visible', 'sound'), ...GRID, ...W('continuous', 'clickToPlay')],
        NPCX: [...GUEST, ...F('speed'), ...W('param1', 'param2', 'texture'), ...T('script'), ...SHADOW, ...W('friend'), ...T('friendEvent'), ...W('chase', 'terrain'), ...T('soundLoop')],
        PCXX: [...GUEST, ...SHADOW],
        CHAR: [...CHARACTER, ...T('clothing'), ...GRID, ...T('idleScript', 'walkSound', 'runSound')],
        PIEC: [...T('name'), ...F('scale', 'x', 'y', 'z'), ...BOX, ...AREA, ...T('folder'), ...SHADOW, ...W('param1', 'param2'), ...T('description'), ...W('spin', 'usable')],
        SNAK: PRIZE,
        SUBX: PRIZE,
        SQRX: [...SPOT, ...W('param1', 'param2', 'once'), ...T('sound')],
        TRIG: TRIGGER('obsolete')
      }
    }
  };

  const HEADER = ['CAMR', 'LITE', 'STPT', 'GRID'];
  const FLAT = ['2DOB', 'ANIM', 'BINK'];
  const BOXED = ['NPCX', 'PCXX', 'PIEC', 'SNAK', 'SUBX'];
  const AREAS = ['SPOT', 'SQRX'];
  const LIGHTS = 5, POINTS = 10;
  const DEFAULTS = {
    CAMR: { z: -600, pov: 600, ambientR: 255, ambientG: 255, ambientB: 255, skySpeed: 0.025, scrollSpeed: 0.025 },
    LITE: { z: -300, radius: 5000, attenuation: 0.5, diffuseR: 1, diffuseG: 1, diffuseB: 1 },
    '2DOB': { x: 270, y: 190, sortDepth: 0.5, skySpeed: 0.025, scroll: 1 },
    ANIM: { x: 270, y: 190, frames: 1, fps: 10, continuous: 1, loops: 1, startOn: 1, sortDepth: 0.5, scroll: 1 },
    SPOT: { x: 320, y: 240, left: 270, right: 370, top: 190, bottom: 290, worldIndex: -1, gameIndex: -1 },
    SQRX: { x: 320, y: 240, left: 270, right: 370, top: 190, bottom: 290 },
    BINK: { post: -1, continuous: 1 },
    ITEM: { scale: 1, radius: 50, clickable: 1 },
    CHAR: { scale: 1, heading: 4096, radius: 50, terrain: 1, clickable: 1, shadow: 'shadow' },
    TRIG: { radius: 50 },
    NPCX: { scale: 1, x: 220, y: 140, viewW: 200, viewH: 200, distance: 550, shadowDistance: -50, shadowScale: 0.5 },
    PCXX: { scale: 1, x: 220, y: 140, viewW: 200, viewH: 200, distance: 550, shadowDistance: -50, shadowScale: 0.5 },
    PIEC: { scale: 1, x: 280, y: 200, viewW: 80, viewH: 80, distance: 550, shadowDistance: -50, shadowScale: 0.5 },
    SNAK: { scale: 1, x: 280, y: 210, z: -450, heading: 2048, viewW: 80, viewH: 60, distance: 550, offsetY: -25, shadowDistance: -50, shadowScale: 0.5, spin: 1 },
    SUBX: { scale: 1, x: 280, y: 210, z: -450, heading: 2048, viewW: 80, viewH: 60, distance: 750, offsetY: -10, shadowDistance: -75, shadowScale: 0.75, spin: 1 }
  };

  const gameOf = path => GAMES[path.split('.').pop().toLowerCase()] ? path.split('.').pop().toLowerCase() : null;
  const fieldsOf = (tag, game) => GAMES[game].fields[tag];
  const sizeOf = { text: TEXT, f32: 4, s16: 2 };
  const clean = value => value.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/[–—]/g, '-').replace(/[^\x01-\xff]/g, '?');
  const reversed = tag => Array.from(tag, letter => letter.charCodeAt(0)).reverse();

  function reader(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    const take = size => {
      if (at + size > bytes.length) throw new Error('The scene file ends too early. It may be damaged.');
      at += size;
      return at - size;
    };
    return {
      get at() { return at; },
      left: () => bytes.length - at,
      peek: () => at + 4 > bytes.length ? '' : String.fromCharCode(...bytes.subarray(at, at + 4)).split('').reverse().join(''),
      skip: size => { take(size); },
      u16: () => view.getUint16(take(2), true),
      s16: () => view.getInt16(take(2), true),
      f32: () => view.getFloat32(take(4), true),
      raw: size => { const from = take(size); return bytes.slice(from, from + size); }
    };
  }

  function readText(raw) {
    const end = raw.indexOf(0);
    return String.fromCharCode(...raw.subarray(0, end < 0 ? TEXT : end));
  }

  function textBytes(value) {
    const out = new Uint8Array(TEXT);
    out.set(Array.from(value, letter => letter.charCodeAt(0)));
    return out;
  }

  const numberBytes = (value, type) => {
    const out = new Uint8Array(sizeOf[type]), view = new DataView(out.buffer);
    if (type === 'f32') view.setFloat32(0, value, true);
    else view.setInt16(0, value, true);
    return out;
  };

  const encode = (value, type) => type === 'text' ? textBytes(value) : numberBytes(value, type);
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  function readTag(source, game) {
    const tag = source.peek(), fields = fieldsOf(tag, game);
    if (!fields) throw new Error(`Unknown tag "${tag.replace(/[^\x20-\x7e]/g, '?')}" at byte ${source.at}. This does not look like a scene from ${GAMES[game].name}.`);
    source.skip(4);
    const version = source.u16();
    if (version > fields.length) throw new Error(`${tag} has version ${version}, but the game only knows version ${fields.length}.`);
    const element = { tag, version, $kept: {} };
    fields.slice(0, version).forEach(([key, type]) => {
      const raw = source.raw(sizeOf[type]), view = new DataView(raw.buffer);
      element[key] = type === 'text' ? readText(raw) : type === 'f32' ? view.getFloat32(0, true) : view.getInt16(0, true);
      if (type === 'text' && !raw.includes(0) || !same(raw, encode(element[key], type))) element.$kept[key] = { value: element[key], raw };
    });
    return element;
  }

  function parse(bytes, path) {
    const game = gameOf(path);
    if (!game) throw new Error('This is not a SCN or STOO scene.');
    const source = reader(bytes), elements = [];
    if (source.peek() !== 'CAMR') throw new Error('This does not look like a scene. It must start with a camera.');
    const camera = readTag(source, game);
    if (GAMES[game].terrain && camera.terrain2d) {
      const width = source.u16(), height = source.u16();
      camera.terrain = { width, height, cells: width && height ? source.raw(width * height) : new Uint8Array(0) };
    }
    elements.push(camera);
    for (let i = 0; i < LIGHTS; i++) {
      if (source.peek() !== 'LITE') throw new Error(`The scene must have ${LIGHTS} lights after the camera.`);
      elements.push(readTag(source, game));
    }
    if (source.peek() === 'STPT') {
      source.skip(4);
      elements.push({ tag: 'STPT', points: Array.from({ length: POINTS }, () => ({ x: source.f32(), y: source.f32(), z: source.f32(), heading: source.s16(), spare: source.u16() })) });
    }
    for (let i = 0; i < 2 && source.peek() === 'GRID'; i++) {
      source.skip(4);
      const [half, cell, x, y, z] = Array.from({ length: 5 }, source.f32), size = Math.trunc(half * 2);
      if (!(size >= 0 && size <= 256)) throw new Error('The walkable floor has a size the game cannot use.');
      elements.push({ tag: 'GRID', half, cell, x, y, z, cells: source.raw(size * size) });
    }
    while (source.left()) elements.push(readTag(source, game));
    return { game, elements };
  }

  function build(scene) {
    const parts = [], add = bytes => { parts.push(Uint8Array.from(bytes)); };
    const u16 = value => add([value & 255, value >> 8 & 255]);
    const f32 = value => add(numberBytes(value, 'f32'));
    for (const element of scene.elements) {
      add(reversed(element.tag));
      if (element.tag === 'STPT') {
        element.points.forEach(({ x, y, z, heading, spare }) => { [x, y, z].forEach(f32); u16(heading); u16(spare); });
      } else if (element.tag === 'GRID') {
        ['half', 'cell', 'x', 'y', 'z'].forEach(key => f32(element[key]));
        add(element.cells);
      } else {
        u16(element.version);
        fieldsOf(element.tag, scene.game).slice(0, element.version).forEach(([key, type]) => {
          const kept = element.$kept?.[key], value = element[key];
          if (kept && Object.is(kept.value, value)) return add(kept.raw);
          if (type === 'text') {
            const text = clean(value);
            if (text.length >= TEXT) throw new Error(`"${text}" is too long. The limit is ${TEXT - 1} characters.`);
            return add(textBytes(text));
          }
          if (!Number.isFinite(value)) throw new Error(`${element.tag} has a value that is not a number.`);
          add(numberBytes(type === 's16' ? Math.max(-32768, Math.min(32767, Math.round(value))) : value, type));
        });
        if (element.tag === 'CAMR' && GAMES[scene.game].terrain && element.terrain2d) {
          const { width, height, cells } = element.terrain ?? { width: 0, height: 0, cells: [] };
          u16(width);
          u16(height);
          add(cells);
        }
      }
    }
    const out = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
    let at = 0;
    parts.forEach(part => { out.set(part, at); at += part.length; });
    return out;
  }

  const isFloor = ({ tag, half, cell, x, y, z }) => tag === 'GRID' && !(half === 2 && cell === 40 && !x && !y && !z);
  const floorsOf = scene => scene.elements.filter(isFloor);
  const isStairs = ({ tag, event }) => tag === 'TRIG' && /up|down/.test(event ?? '');

  const emptyGrid = () => ({ tag: 'GRID', half: 2, cell: 40, x: 0, y: 0, z: 0, cells: new Uint8Array(16) });

  function create(tag, game) {
    if (tag === 'STPT') return { tag, points: Array.from({ length: POINTS }, () => ({ x: 0, y: 0, z: 0, heading: 0, spare: 0 })) };
    if (tag === 'GRID') return emptyGrid();
    const element = { tag, version: 0, $kept: {} };
    return upgrade(element, game);
  }

  function upgrade(element, game) {
    const fields = fieldsOf(element.tag, game);
    fields.slice(element.version).forEach(([key, type]) => { element[key] = DEFAULTS[element.tag]?.[key] ?? (type === 'text' ? '' : 0); });
    element.version = fields.length;
    return element;
  }

  const isOld = (element, game) => element.version !== undefined && element.version < fieldsOf(element.tag, game).length;

  const headerEnd = elements => {
    const at = elements.findIndex(({ tag }) => !HEADER.includes(tag));
    return at < 0 ? elements.length : at;
  };

  function insert(scene, element) {
    const { elements } = scene;
    if (element.tag === 'STPT') elements.splice(1 + LIGHTS, 0, element);
    else if (element.tag === 'GRID') elements.splice(headerEnd(elements), 0, element);
    else elements.push(element);
    return element;
  }

  const allowed = scene => [
    ...GAMES[scene.game].tags,
    ...(scene.elements.some(({ tag }) => tag === 'STPT') ? [] : ['STPT']),
    ...(scene.elements.filter(({ tag }) => tag === 'GRID').length < 2 ? ['GRID'] : [])
  ];

  return { isFloor, floorsOf, isStairs, parse, build, create, insert, upgrade, isOld, allowed, clean, gameOf, fieldsOf, GAMES, DEFAULTS, HEADER, FLAT, BOXED, AREAS, LIMIT: TEXT - 1 };
})();
