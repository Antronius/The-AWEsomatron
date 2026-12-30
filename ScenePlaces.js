const ScenePlaces = (() => {
  const $ = id => document.getElementById(id);
  const { isInventory } = SceneWorld;
  let host = null, place = null, scenes = [], edited = false;

  function warning() {
    if (place?.error) return place.error;
    const playable = scenes.filter(({ path }) => !isInventory(path));
    for (const [i, { path }] of playable.entries()) {
      const name = SceneWorld.fileName(path), earlier = playable.slice(0, i).find(other => SceneWorld.contains(other.path, name));
      if (earlier) return `"scene ${name}" opens "${SceneWorld.fileName(earlier.path)}" instead, because that name also contains "${name}" and comes first. Move ${name} above it.`;
    }
    return '';
  }

  function show(index = $('placeScenes').selectedIndex) {
    const start = scenes.findLast(scene => scene.start) ?? scenes.find(({ path }) => !isInventory(path));
    $('placeScenes').replaceChildren(...scenes.map((scene, i) => new Option(scene.path + (isInventory(scene.path) ? ' (inventory)' : scene === start ? ' (starts here)' : ''), i)));
    $('placeScenes').selectedIndex = Math.min(index, scenes.length - 1);
    $('placeWarning').textContent = warning();
    const usable = place && !place.error, chosen = $('placeScenes').selectedIndex, inventory = chosen >= 0 && isInventory(scenes[chosen].path);
    $('placeAdd').disabled = !usable;
    $('placeStart').disabled = chosen < 0 || inventory;
    $('placeUp').disabled = chosen < 1;
    $('placeDown').disabled = chosen < 0 || chosen === scenes.length - 1;
    $('placeRemove').disabled = chosen < 0;
    $('placeSave').disabled = !usable || !edited;
  }

  function use(next) {
    place = next ?? null;
    scenes = (place?.scenes ?? []).map(scene => ({ ...scene }));
    edited = false;
    $('placeList').value = SceneWorld.locations().indexOf(place);
    show(-1);
  }

  function listPlaces(chosen) {
    $('placeList').replaceChildren(...SceneWorld.locations().map(({ name, path }, i) => Object.assign(new Option(name, i), { title: path })));
    use(chosen);
  }

  const canLeave = () => !edited || confirm('Discard the changes to this location?');

  function open() {
    listPlaces(SceneWorld.placesOf(host.scene())[0] ?? SceneWorld.locations()[0]);
    $('placeDialog').showModal();
  }

  function change(action, index) {
    action();
    edited = true;
    show(index);
  }

  function add() {
    const inside = SceneImages.gamePath(host.path());
    const path = /^scenes\\/i.test(inside) ? inside : host.scene().elements.find(({ tag }) => tag === 'SCEN').path;
    const at = scenes.findIndex(scene => scene.path.toLowerCase() === path.toLowerCase());
    if (at >= 0) return show(at);
    change(() => scenes.push({ start: 0, path }), scenes.length);
  }

  function start() {
    const index = $('placeScenes').selectedIndex;
    change(() => scenes.forEach((scene, i) => { scene.start = i === index ? 1 : 0; }), index);
  }

  function move(step) {
    const index = $('placeScenes').selectedIndex;
    change(() => scenes.splice(index + step, 0, ...scenes.splice(index, 1)), index + step);
  }

  function remove() {
    const index = $('placeScenes').selectedIndex;
    change(() => scenes.splice(index, 1), index);
  }

  async function store(path, handle, content) {
    try {
      const bytes = SceneWorld.buildLocation(content), target = handle ?? await host.targetHandle(path);
      if (!target) return;
      await host.writeBytes(target, bytes);
      await host.listFiles();
      listPlaces(SceneWorld.locations().find(item => item.path.toLowerCase() === path.toLowerCase()));
      host.rebuild();
      host.status(`Saved ${path}`);
    } catch (error) {
      alert(`Save failed: ${error.message}`);
    }
  }

  async function create() {
    if (!canLeave()) return;
    const [question, example] = host.scene().game !== 'sb4' ? ['Name of the new location:', 'locationNew'] : ['Name of the new location. Put "Chapter" and a number from 1 to 9 in the name to choose the items folder:', 'Chapter1New'];
    const name = prompt(question, example)?.trim().replace(/\.loc$/i, '');
    if (!name) return;
    if (!/^[\w-]+$/.test(name)) return alert('Use only letters, numbers, "-" and "_".');
    const path = host.path(), root = path.match(/^(.*?\/)?scenes\//i)?.[0] ?? 'scenes/';
    await store(`${root}${name}.loc`, null, { scenes: [], tail: new Uint8Array() });
  }

  function init(options) {
    host = options;
    $('placeList').onchange = () => canLeave() ? use(SceneWorld.locations()[Number($('placeList').value)]) : listPlacesValue();
    $('placeScenes').onchange = () => show();
    $('placeNew').onclick = create;
    $('placeAdd').onclick = add;
    $('placeStart').onclick = start;
    $('placeUp').onclick = () => move(-1);
    $('placeDown').onclick = () => move(1);
    $('placeRemove').onclick = remove;
    $('placeSave').onclick = () => store(place.path, place.handle, { scenes, tail: place.tail });
    $('placeClose').onclick = () => { if (canLeave()) $('placeDialog').close(); };
    $('placeDialog').addEventListener('cancel', event => { if (!canLeave()) event.preventDefault(); });
  }

  const listPlacesValue = () => { $('placeList').value = SceneWorld.locations().indexOf(place); };

  return { init, open };
})();
