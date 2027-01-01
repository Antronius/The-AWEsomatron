// The panel with the icon of an EXE. Every size of an icon is a picture of its own.
const InfoIcon = (() => {
  const $ = id => document.getElementById(id);
  const USUAL = [16, 24, 32, 48, 64, 256], SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
  // "shown" are the sizes with their pixels, "target" is the size that a chosen file is for, or null for the whole icon.
  let host = {}, shown = [], target = null, showing = 0;

  const canvasOf = ({ width, height, data }) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    return canvas;
  };
  const toPNG = picture => new Promise((resolve, reject) => canvasOf(picture).toBlob(blob => blob ? blob.arrayBuffer().then(buffer => resolve(new Uint8Array(buffer)), reject) : reject(new Error('The picture could not be made.')), 'image/png'));

  async function readPicture(blob) {
    const bitmap = await createImageBitmap(blob).catch(() => { throw new Error('This picture cannot be read.'); });
    const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height }), g = canvas.getContext('2d');
    g.drawImage(bitmap, 0, 0);
    bitmap.close();
    return g.getImageData(0, 0, canvas.width, canvas.height);
  }
  const decode = async image => InfoProgram.decodeImage(image) ?? readPicture(new Blob([image.data], { type: 'image/png' }));
  // Windows expects the largest size as a PNG and the others as bitmaps.
  const encode = async picture => picture.width < 256 ? InfoProgram.encodeImage(picture) : { width: picture.width, height: picture.height, bits: 32, data: await toPNG(picture) };

  // An icon is square, so what is missing becomes see-through.
  function fit(picture, side) {
    const { width, height } = picture, most = Math.max(width, height);
    let square = picture;
    if (width !== height) {
      square = { width: most, height: most, data: new Uint8ClampedArray(most * most * 4) };
      PaintTools.put(square, picture, most - width >> 1, most - height >> 1);
    }
    return most === side ? square : ImageTools.resize(square, side, side, side < most || side % most > 0);
  }

  async function fromFile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.ico$/i.test(file.name)) return { images: InfoProgram.readICO(bytes) };
    return { picture: /\.pcx$/i.test(file.name) ? ImageTools.readPCX(bytes) : await readPicture(file) };
  }

  const bySize = images => [...images].sort((a, b) => a.width - b.width);
  const change = images => host.change(bySize(images));

  async function use(file, side) {
    const { images, picture } = await fromFile(file);
    if (side === null) {
      if (images) {
        // A wrong picture should be found now, and not when Windows shows it.
        for (const image of images) await decode(image);
        return change(images);
      }
      const most = Math.max(48, picture.width, picture.height), made = [];
      for (const size of USUAL) if (size <= most) made.push(await encode(fit(picture, size)));
      return change(made);
    }
    const best = images && (images.find(({ width }) => width === shown[side].width) ?? images.reduce((a, b) => b.width > a.width ? b : a)), { width } = shown[side];
    const next = await encode(fit(picture ?? await decode(best), width));
    change(shown.map(({ image }, i) => i === side ? next : image));
  }

  // Changes take a moment. When another EXE was opened in between, they are not for that one.
  async function attempt(action) {
    const mine = showing;
    try {
      await action(() => mine === showing);
    } catch (error) {
      host.status(error.message);
    }
  }

  function choose(side) {
    target = side;
    $('pictureFile').value = '';
    $('pictureFile').click();
  }

  const paint = index => attempt(async isSame => {
    const { picture } = shown[index], next = await PicturePaint.open({ image: picture, title: `Icon ${picture.width} × ${picture.height}`, note: 'Only this size of the icon changes.' });
    if (!next || !isSame()) return;
    const image = await encode(next.width === picture.width && next.height === picture.height ? next : fit(next, picture.width));
    if (isSame()) change(shown.map((item, i) => i === index ? image : item.image));
  });

  const COLOURS = { 1: '2 colours', 4: '16 colours', 8: '256 colours' };
  const button = (text, action, title = '') => Object.assign(document.createElement('button'), { type: 'button', textContent: text, onclick: action, title });

  function row({ picture, image }, index) {
    const box = document.createElement('div'), side = document.createElement('div'), about = document.createElement('span'), tools = document.createElement('div');
    box.className = 'size';
    tools.className = 'tools';
    about.textContent = `${picture.width} × ${picture.height}, ${COLOURS[image.bits] ?? 'every colour'}`;
    tools.append(button('Replace', () => choose(index), 'Only this size'), button('Paint', () => paint(index)), button('Save as PNG', () => attempt(async () => LevelFiles.download(`${host.name()} ${picture.width}.png`, await toPNG(picture)))), button('Remove', () => change(shown.filter((_, i) => i !== index).map(({ image }) => image))));
    side.append(about, tools);
    box.append(canvasOf(picture), side);
    return box;
  }

  // Draws the size that Windows would take: the smallest one that is large enough.
  function draw(canvas) {
    const g = canvas.getContext('2d'), best = shown.find(({ picture }) => picture.width >= canvas.width) ?? shown.at(-1);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.imageSmoothingQuality = 'high';
    if (best) g.drawImage(canvasOf(best.picture), 0, 0, canvas.width, canvas.height);
  }

  async function show(images) {
    const mine = ++showing, next = [], broken = [];
    for (const image of images ?? []) {
      try {
        next.push({ image, picture: await decode(image) });
      } catch (error) {
        broken.push(error.message);
      }
    }
    if (mine !== showing) return;
    shown = next.sort((a, b) => a.picture.width - b.picture.width);
    $('sizes').replaceChildren(...shown.map(row));
    draw($('barIcon'));
    draw($('bigIcon'));
    const sizes = SIZES.filter(size => !shown.some(({ picture }) => picture.width === size));
    $('newSize').replaceChildren(...sizes.map(size => new Option(`${size} × ${size}`, size)));
    $('newSize').value = sizes.includes(48) ? 48 : sizes[0] ?? '';
    for (const id of ['saveIcon', 'addSize', 'newSize']) $(id).disabled = !shown.length;
    $('replaceIcon').disabled = !images;
    $('iconNote').textContent = broken[0] ?? (images && !shown.length ? 'This program has no icon. Use Replace icon to add one.' : images ? 'Windows picks the size that fits best. It can keep showing the old icon in folders for a while after you save.' : '');
  }

  function init(options) {
    host = options;
    $('replaceIcon').onclick = () => choose(null);
    $('pictureFile').onchange = () => { if ($('pictureFile').files.length) attempt(() => use($('pictureFile').files[0], target)); };
    $('saveIcon').onclick = () => LevelFiles.download(`${host.name()}.ico`, InfoProgram.writeICO(shown.map(({ image }) => image)));
    $('addSize').onclick = () => attempt(async isSame => {
      const image = await encode(fit(shown.at(-1).picture, Number($('newSize').value)));
      if (isSame()) change([...shown.map(({ image }) => image), image]);
    });
    MediaEditorTools.takeDrops($('iconBox'), file => { if (!$('replaceIcon').disabled) attempt(() => use(file, null)); });
  }

  return { init, show };
})();
