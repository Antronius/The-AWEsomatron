// Files, previews and the file chooser of the Level Editor and the Definition Editor.
const LevelFiles = (() => {
  const $ = id => document.getElementById(id);
  let previewing = 0, answer = null, player = null, status = () => {};

  async function scan(dir, path = '', found = []) {
    for await (const entry of dir.values()) {
      if (entry.kind === 'directory') await scan(entry, `${path}${entry.name}/`, found);
      else found.push({ path: path + entry.name, handle: entry });
    }
    return found;
  }

  async function write(handle, bytes) {
    const writable = await handle.createWritable();
    await writable.write(bytes);
    await writable.close();
  }

  // Gives a handle for a new file, or null when there already is one with that path.
  async function create(folder, path) {
    const parts = path.split('/'), name = parts.pop();
    let dir = folder;
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
    const exists = await dir.getFileHandle(name).then(() => true, error => {
      if (error.name === 'NotFoundError') return false;
      throw error;
    });
    return exists ? null : dir.getFileHandle(name, { create: true });
  }

  function download(name, bytes) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' })), link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status(`Exported ${name}`);
  }

  // The light the models are drawn with.
  function light() {
    const lamp = { tag: 'LITE', on: 1, type: 3, dirX: 0.35, dirY: -0.6, dirZ: 1, ambientR: 0, ambientG: 0, ambientB: 0, diffuseR: 0.55, diffuseG: 0.55, diffuseB: 0.55, specularR: 0, specularG: 0, specularB: 0 };
    SceneMeshes.beginFrame(1, 1, { elements: [{ tag: 'CAMR', ambientR: 0.6, ambientG: 0.6, ambientB: 0.6 }, lamp] });
  }

  // Draws a model in the middle of a canvas, turned by this many radians. "size" is what it is made to fit in.
  function drawModel(canvas, model, turn = 0.45, size = SceneMeshes.extent(model)) {
    const context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (!size) return;
    const scale = Math.min(canvas.width / Math.hypot(size.size[0], size.size[2]), canvas.height / size.size[1]) * 0.85, [cx, cy, cz] = size.center, sin = Math.sin(turn), cos = Math.cos(turn);
    SceneMeshes.draw(model, ([x, y, z]) => [(x - cx) * cos + (z - cz) * sin, y - cy, (z - cz) * cos - (x - cx) * sin], ([x, y, z]) => ({ x: canvas.width / 2 + x * scale, y: canvas.height / 2 - y * scale, depth: z }), () => [], context, false, false);
  }

  function drawPicture(canvas, image, most = 2) {
    const scale = Math.min(canvas.width / image.width, canvas.height / image.height, most), context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, (canvas.width - image.width * scale) / 2, (canvas.height - image.height * scale) / 2, image.width * scale, image.height * scale);
  }

  // Waits for a picture of the game. Gives null when it cannot be shown.
  async function picture(path) {
    for (let i = 0; i < 200; i++) {
      const { image, failed } = LevelWorld.picture(path);
      if (image || failed) return image ?? null;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    return null;
  }

  async function preview(canvas, path) {
    const mine = ++previewing;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    const item = LevelWorld.find(path);
    if (!item) return;
    if (/\.gr2$/i.test(path)) {
      const model = await SceneMeshes.ready(item.path);
      if (model && mine === previewing) drawModel(canvas, model);
      return;
    }
    const image = await picture(path);
    if (image && mine === previewing) drawPicture(canvas, image);
  }

  async function show(path) {
    const image = await picture(path);
    if (!image) return status(`${path} cannot be shown.`);
    $('pictureTitle').textContent = path;
    $('pictureInfo').textContent = `${image.width} x ${image.height}`;
    drawPicture($('picture'), image, 4);
    if (!$('pictureDialog').open) $('pictureDialog').showModal();
  }

  async function play(item) {
    const same = player?.path === item.path && !player.sound.paused;
    player?.sound.pause();
    if (same) return status('Stopped');
    const url = URL.createObjectURL(await item.handle.getFile()), sound = new Audio(url);
    sound.onended = sound.onpause = () => URL.revokeObjectURL(url);
    player = { path: item.path, sound };
    try {
      await sound.play();
      status(`Playing ${item.path}. Click Play again to stop.`);
    } catch {
      status(`The browser cannot play ${item.path}. The game may still be able to.`);
    }
  }

  function choose(kind, current) {
    const choices = LevelWorld.list(kind === 'model' ? /_model[^/]*\.gr2$/i : /\.(tga|jpg|png|dds|bmp)$/i), wanted = LevelWorld.tidy(current).replaceAll('/', '\\').toUpperCase();
    const fill = () => {
      $('fileList').replaceChildren(...choices.filter(path => GameFolder.matches(path, $('fileSearch').value)).slice(0, 2000).map(path => new Option(path, path)));
      $('fileList').value = wanted;
      if ($('fileList').selectedIndex < 0) $('fileList').selectedIndex = 0;
      preview($('filePreview'), $('fileList').value);
    };
    $('fileTitle').textContent = kind === 'model' ? 'Choose a model' : 'Choose a picture';
    $('fileSearch').value = '';
    $('fileSearch').oninput = fill;
    fill();
    $('fileDialog').showModal();
    $('fileList').selectedOptions[0]?.scrollIntoView({ block: 'nearest' });
    return new Promise(resolve => { answer = resolve; });
  }

  function close(path) {
    $('fileDialog').close();
    answer?.(path);
    answer = null;
  }

  function init(options) {
    status = options.status;
    $('fileList').onchange = () => preview($('filePreview'), $('fileList').value);
    $('fileList').ondblclick = $('fileUse').onclick = () => close($('fileList').value || null);
    $('fileCancel').onclick = () => close(null);
    $('fileDialog').oncancel = () => close(null);
    $('pictureClose').onclick = () => $('pictureDialog').close();
  }

  return { init, scan, write, create, download, light, drawModel, drawPicture, picture, preview, show, play, choose };
})();
