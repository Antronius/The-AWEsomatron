const OMTScenePlaces = (() => {
  const $ = id => document.getElementById(id);
  let host = null, game = 'scn', groups = [], out = new Map();

  const same = (a, b) => a.toLowerCase() === b.toLowerCase();

  function groupOf(name) {
    if (game === 'scn3') return name.length >= 2 ? 'Area ' + name.slice(0, 2).toUpperCase() : 'Other scenes';
    const sponge = game === 'scn' && name.match(/^c(\d)l(\d)s/i), scooby = game === 'stoo' && name.match(/^l(\d)([a-z])(\d)s/i);
    if (sponge) return `Chapter ${sponge[1]}, level ${sponge[2]}`;
    if (!scooby) return 'Other scenes';
    const minigame = OMTSceneGames.titleOf(name);
    return `${name.slice(0, 4).toLowerCase()}${minigame ? `, ${minigame}` : ''}`;
  }

  function firstScene() {
    const [, name, point] = OMTSceneProgram.values().start.match(/^(.*?)(?:p(\d+))?$/i);
    return { name, point: Number(point ?? 1) };
  }

  const waysOut = name => out.get(name.toLowerCase()) ?? [];
  const waysIn = name => OMTSceneWorld.list('scene', game).flatMap(from => same(from, name) ? [] : waysOut(from).filter(way => same(way.name, name)).map(way => ({ ...way, name: from })));
  const starts = name => game === 'scn' && same(name, firstScene().name);

  function builtIn(name) {
    if (game === 'scn3') return '';
    if (starts(name)) return 'A new game starts here.';
    return game === 'scn' ? OMTSceneRooms.entrance(name) : OMTSceneGames.entrance(name);
  }

  function chosen() {
    return $('placeScenes').value;
  }

  function ways(list, node, empty, arriving) {
    const seen = new Map(list.map(way => [`${way.name.toLowerCase()} ${way.point} ${way.script ?? ''}`, way]));
    node.replaceChildren(...[...seen.values()].map(({ name, point, script }) => {
      const item = host.find(name, game), button = Object.assign(document.createElement('button'), { type: 'button', textContent: `${name}${point ? arriving ? `, arrives at start point ${point}` : `, start point ${point}` : ''}${script ? `, by the script ${script}` : ''}${item ? '' : ' (not in the mod folder)'}`, disabled: !item });
      button.onclick = () => look(name);
      return button;
    }));
    if (!seen.size) node.textContent = empty;
  }

  function show() {
    const name = chosen();
    $('placeOpen').disabled = !name || !host.find(name, game);
    $('placeStart').hidden = $('placePointLabel').hidden = game !== 'scn';
    $('placeStart').disabled = $('placePoint').disabled = !name || !OMTSceneProgram.current()?.handle || !/^c\dl\ds\d$/i.test(name);
    $('placeWarning').textContent = '';
    if (!name) return [$('placeIn'), $('placeOut')].forEach(node => { node.textContent = 'No scene is chosen.'; });
    const into = waysIn(name), special = builtIn(name), points = OMTSceneWorld.room(game, name)?.points;
    ways(into, $('placeIn'), special ? '' : 'No other scene in the mod folder leads here.', true);
    if (special) $('placeIn').prepend(Object.assign(document.createElement('p'), { textContent: special }));
    ways(waysOut(name).filter(way => !same(way.name, name)), $('placeOut'), 'This scene does not lead to another scene.', false);
    const absent = into.find(({ point }) => point && points && !points.has(point));
    if (absent) $('placeWarning').textContent = `${absent.name} uses start point ${absent.point} here, but it is not set.`;
    const first = firstScene();
    $('placePoint').replaceChildren(...Array.from({ length: 10 }, (_, i) => new Option(`${i + 1}${points && !points.has(i + 1) ? ' (not set)' : ''}`, i + 1)));
    $('placePoint').value = starts(name) ? first.point : [...points ?? []][0] ?? 1;
  }

  function listScenes(name) {
    const group = groups[Number($('placeList').value)];
    $('placeScenes').replaceChildren(...(group?.names ?? []).map(scene => new Option(`${scene}${starts(scene) ? ' (a new game starts here)' : !waysIn(scene).length && !builtIn(scene) ? ' (no way in found)' : ''}`, scene)));
    $('placeScenes').selectedIndex = Math.max(0, group?.names.findIndex(scene => same(scene, name ?? '')) ?? 0);
    show();
  }

  function look(name) {
    const at = groups.findIndex(({ names }) => names.some(scene => same(scene, name)));
    $('placeList').value = Math.max(0, at);
    listScenes(name);
  }

  function fill(name) {
    const found = new Map();
    out = new Map(OMTSceneWorld.list('scene', game).map(scene => [scene.toLowerCase(), OMTSceneWorld.exits(game, scene)]));
    OMTSceneWorld.list('scene', game).forEach(scene => {
      const title = groupOf(scene);
      found.set(title, [...found.get(title) ?? [], scene]);
    });
    groups = [...found].map(([title, names]) => ({ title, names }));
    $('placeList').replaceChildren(...groups.map(({ title, names }, i) => new Option(`${title} (${names.length})`, i)));
    $('placeInfo').textContent = game === 'scn3' ? 'Scene links include actions and SB3 scripts found in the mod folder.' : game === 'scn' ? `The level is part of the name of a scene, and the game can open every scene by its name. ${OMTSceneProgram.current() ? `A new game starts in ${OMTSceneProgram.values().start}, which is stored in ${OMTSceneProgram.current().path}.` : 'Put sb2.exe in the mod folder to choose where a new game starts.'}` : 'The level is part of the name of a scene, and the game can open every scene by its name. The order of the minigames is built into the EXE.';
    look(name);
  }

  function open() {
    const kinds = ['scn', 'stoo', 'scn3'].filter(kind => OMTSceneWorld.list('scene', kind).length);
    game = host.scene()?.game ?? kinds[0] ?? 'scn';
    $('placeGame').replaceChildren(...kinds.map(kind => new Option(OMTSceneFormat.GAMES[kind].name, kind)));
    $('placeGame').hidden = kinds.length < 2;
    $('placeGame').value = game;
    fill(host.sceneName());
    $('placeDialog').showModal();
  }

  async function start() {
    const name = chosen(), first = `${name}p${$('placePoint').value}`, { path } = OMTSceneProgram.current(), usual = OMTSceneProgram.originals().start;
    if (same(first, OMTSceneProgram.values().start)) return;
    if (!confirm(`Start a new game in ${first}? This changes ${path}, and the editor keeps a backup of it. The original game starts in ${usual}.`)) return;
    try {
      const message = await OMTSceneProgram.save({ ...OMTSceneProgram.values(), start: first });
      fill(name);
      host.changed();
      $('placeWarning').textContent = message;
    } catch (error) {
      alert(`Save failed: ${error.message}`);
    }
  }

  async function openScene() {
    if (await host.open(host.find(chosen(), game))) $('placeDialog').close();
  }

  function init(options) {
    host = options;
    $('placeGame').onchange = () => { game = $('placeGame').value; fill(''); };
    $('placeList').onchange = () => listScenes();
    $('placeScenes').onchange = show;
    $('placeScenes').ondblclick = openScene;
    $('placeOpen').onclick = openScene;
    $('placeStart').onclick = start;
    $('placeClose').onclick = () => $('placeDialog').close();
  }

  return { init, open };
})();
