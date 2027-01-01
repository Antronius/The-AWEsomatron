const OMTSceneWorld = (() => {
  let lists = {}, sounds = new Map(), rooms = new Map(), scripts = new Map(), live = () => null;

  const KINDS = [
    ['scene', /\.(scn|stoo|scn3)$/i], ['sound', /(^|\/)(sounds|music)\/.*\.omt$/i], ['art', /\.omt$/i], ['model', /\.(grn|gr2)$/i],
    ['movie', /\.bik$/i], ['program', /\.exe$/i], ['script', /(^|\/)scripts\/.*\.(sb2|sb3|sd2|txt)$/i], ['dialogue', /(^|\/)dialogue\/.*\.(sb2|sb3|txt)$/i],
    ['dialogue', /(^|\/)text\/.*\.sb3$/i]
  ];
  const kindOf = path => KINDS.find(([, test]) => test.test(path))?.[0] ?? null;
  const fileName = path => path.split('/').pop().replace(/\.[^.]+$/, '');
  const unique = list => [...new Map(list.map(value => [value.toLowerCase(), value])).values()].sort((a, b) => a.localeCompare(b));

  async function setFiles(found, read) {
    lists = found;
    sounds = new Map();
    rooms = new Map();
    await Promise.all(found.sound.map(async item => {
      try {
        const index = await OMTSceneImages.readIndex(item.handle), music = /(^|\/)music\//i.test(item.path);
        index.entries.filter(({ type, name }) => type === 'Wave' && name).forEach(entry => sounds.set(`${music ? 'music' : 'sound'} ${entry.name.toLowerCase()}`, { index, entry, music, path: item.path }));
      } catch {
        return;
      }
    }));
    scripts = new Map();
    await Promise.all(found.script.map(async ({ path, handle }) => {
      try {
        scripts.set(`/${path.toLowerCase()}`, OMTSceneText.table(await read(handle), path));
      } catch {
        return;
      }
    }));
    await OMTSceneText.setFiles(found.dialogue, read);
    const facts = await Promise.all(found.scene.map(({ path, handle }) => factsIn(path, read, handle)));
    found.scene.forEach(({ path }, i) => remember(path, facts[i]));
  }

  const used = ({ x, y, z, heading }) => Boolean(x || y || z || heading);

  const LEADS = ['event', 'altEvent', 'itemEvent', 'wrongEvent', 'haveEvent', 'friendEvent', 'enterEvent'], NEIGHBOURS = ['previousScene', 'nextScene'];

  function factsOf(scene) {
    return {
      points: new Set((scene.elements.find(({ tag }) => tag === 'STPT')?.points ?? []).flatMap((point, i) => used(point) ? [i + 1] : [])),
      leads: scene.elements.flatMap(element => [...LEADS.map(key => element[key]), ...NEIGHBOURS.map(key => element[key] && `scene ${element[key]}`), element.farDepth ? element.sceneFar : '']).filter(Boolean)
    };
  }

  const factsIn = (path, read, handle) => read(handle).then(bytes => factsOf(OMTSceneFormat.parse(bytes, path))).catch(() => ({ points: null, leads: [] }));
  const remember = (path, facts) => rooms.set(`${OMTSceneFormat.gameOf(path)} ${fileName(path).toLowerCase()}`, { name: fileName(path), ...facts });

  async function learn(path, read, handle) {
    remember(path, await factsIn(path, read, handle));
  }

  function room(game, name) {
    const known = rooms.get(`${game} ${name.toLowerCase()}`) ?? null, now = known && live();
    return now?.scene.game === game && now.name.toLowerCase() === name.toLowerCase() ? { ...known, ...factsOf(now.scene) } : known;
  }

  function scriptKey(name, game, place) {
    const file = name.toLowerCase(), chapter = place.match(/^c(\d)/i)?.[1];
    const places = game === 'scn3' ? [`${file}.sb3`, `${file}.txt`] : game === 'scn' ? [`c${chapter}/${file}.sb2`, `c${chapter}/${file}.txt`, `${file}.txt`] : [`${file}.sd2`, `${file}.txt`];
    return places.map(end => [...scripts.keys()].find(key => key.endsWith(`/scripts/${end}`))).find(Boolean) ?? null;
  }

  const scriptLines = (name, game, place) => scripts.get(scriptKey(name, game, place)) ?? [];

  function scriptPath(name, game, place) {
    const key = scriptKey(name, game, place);
    return key && (lists.script.find(({ path }) => `/${path.toLowerCase()}` === key)?.path ?? null);
  }

  function scriptExits(name, game, place, seen = new Set()) {
    if (seen.has(name.toLowerCase())) return [];
    seen.add(name.toLowerCase());
    return scriptLines(name, game, place).flatMap(([command = '', value = '']) => {
      const action = command.toLowerCase();
      if (action === 'script') return scriptExits(value, game, place, seen);
      if (!value || action !== 'movie' && action !== (game === 'scn' ? 'switch' : 'scene')) return [];
      const target = OMTSceneScript.destination(game === 'scn' ? value : `${action} ${value}`, game);
      return target && !/^next$/i.test(target.name) ? [target] : [];
    });
  }

  function exits(game, name) {
    return (room(game, name)?.leads ?? []).flatMap(text => {
      const target = OMTSceneScript.destination(text, game), script = OMTSceneScript.scriptOf(text, game);
      return [...target ? [target] : [], ...script ? scriptExits(script, game, name).map(way => ({ ...way, script })) : []];
    });
  }

  const arrivals = (game, name) => list('scene', game).flatMap(from => from.toLowerCase() === name.toLowerCase() ? [] : exits(game, from).filter(way => way.name.toLowerCase() === name.toLowerCase()).map(way => ({ ...way, name: from })));

  function modelName(path, people) {
    if (!new RegExp(`(^|/)${people ? 'people' : 'items'}/`, 'i').test(path)) return null;
    return fileName(path).match(/^(.+?)_model/i)?.[1] ?? null;
  }

  function list(kind, game) {
    const extension = game === 'scn3' ? /\.(sb3|txt)$/i : game === 'scn' ? /\.(sb2|txt)$/i : /\.(sd2|txt)$/i;
    switch (kind) {
      case 'person': return unique((lists.model ?? []).map(({ path }) => modelName(path, true)).filter(Boolean));
      case 'thing': return unique((lists.model ?? []).map(({ path }) => modelName(path, false)).filter(Boolean));
      case 'movie': return unique((lists.movie ?? []).map(({ path }) => fileName(path)));
      case 'script': return unique((lists.script ?? []).filter(({ path }) => extension.test(path)).map(({ path }) => fileName(path)));
      case 'sound': return unique([...sounds.values()].filter(({ music }) => !music).map(({ entry }) => entry.name));
      // Background sounds are stored with the music.
      case 'background': return unique([...sounds.values()].map(({ entry }) => entry.name));
      case 'music': return unique([...sounds.values()].filter(({ music }) => music).map(({ entry }) => entry.name));
      case 'scene': return unique([...rooms].filter(([key]) => key.startsWith(`${game} `)).map(([, { name }]) => name));
      default: return [];
    }
  }

  function doubles(kind, game) {
    const endings = new Map();
    (lists[kind] ?? []).forEach(({ path }) => {
      const key = path.replace(/\.[^.]+$/, '').toLowerCase();
      endings.set(key, [...endings.get(key) ?? [], path.split('.').pop().toLowerCase()]);
    });
    return [...endings].filter(([, found]) => found.includes('txt') && found.includes(game === 'scn3' ? 'sb3' : game === 'scn' ? 'sb2' : 'sd2')).map(([key]) => fileName(key));
  }

  const has = (kind, name, game) => list(kind, game).some(value => value.toLowerCase() === name.toLowerCase());
  const scriptFile = name => (lists.script ?? []).find(({ path }) => /\.sb3$/i.test(path) && fileName(path).toLowerCase() === name.toLowerCase()) ?? null;

  function soundOf(kind, name) {
    const key = name.toLowerCase();
    return kind === 'background' ? sounds.get(`music ${key}`) ?? sounds.get(`sound ${key}`) : sounds.get(`${kind} ${key}`);
  }
  // The OMT file with a sound, and the name of the sound in it.
  function soundPlace(kind, name) {
    const found = soundOf(kind, name);
    return found ? { path: found.path, entry: found.entry.name } : null;
  }

  async function soundBytes(kind, name) {
    const found = soundOf(kind, name);
    return found ? OMTSceneImages.readEntry(found.index, found.entry) : null;
  }

  return { kindOf, fileName, setFiles, learn, exits, arrivals, scriptLines, scriptPath, scriptFile, scriptExits, watch: now => { live = now; }, doubles, list, has, soundBytes, soundPlace, used, room };
})();
