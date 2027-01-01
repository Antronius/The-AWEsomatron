// Draws letters: outlines on a canvas, and the window that makes the letters of a game font from another font. Knows nothing about files.
const FontMake = (() => {
  const TRY = 'Hamburgefonstiv 0123456789';
  const PAGE = `
    <h1></h1>
    <p class="makeNote"></p>
    <div class="tools">
      <label>Font on this computer <input type="text" name="family" list="makeFamilies" value="Comic Sans MS" spellcheck="false"></label><datalist id="makeFamilies"></datalist>
      <button type="button" name="list" title="The browser asks for permission first">List my fonts</button>
      <button type="button" name="file">Use a font file</button>
      <input type="file" accept=".ttf,.otf,.woff,.woff2,.pfb" hidden>
    </div>
    <div class="makeRows">
      <label>Size <input type="number" name="size" min="4" max="400" step="0.5"></label>
      <label>Up <input type="number" name="up" min="-200" max="200" step="0.5" value="0"></label>
      <label data-only="picture">Space left and right <input type="number" name="side" min="-20" max="40" value="0"></label>
      <label data-only="outline">Space left and right <input type="number" name="room" min="-500" max="500" value="0"></label>
      <label data-only="outline">Thicker <input type="number" name="thick" min="-100" max="100" value="0"></label>
      <label data-only="picture"><input type="checkbox" name="bold"> Bold</label>
      <label data-only="picture"><input type="checkbox" name="italic"> Italic</label>
      <label data-only="picture"><input type="checkbox" name="smooth" checked> Smooth edges</label>
      <label data-only="picture">Colour at the top <input type="color" name="top" value="#ffffff"></label>
      <label data-only="picture">at the bottom <input type="color" name="bottom" value="#ffffff"></label>
      <label data-only="picture">Outline <input type="number" name="border" min="0" max="12" step="0.5" value="0"></label>
      <label data-only="picture"><input type="color" name="edge" value="#000000" aria-label="Colour of the outline"></label>
      <label>Letters <select name="which"><option value="all">Every letter</option><option value="chosen">Only the selected ones</option><option value="missing">Only the missing ones</option></select></label>
    </div>
    <label>Preview <input type="text" name="sample" value="${TRY}"></label>
    <div class="makeView"><canvas></canvas></div>
    <p class="makeStatus" aria-live="polite"></p>
    <div class="tools"><button type="button" name="use">Make the letters</button><button type="button" name="cancel">Cancel</button></div>`;

  // Adds the outline of a glyph to a canvas path. "scale" is pixels for each unit, and y goes up in fonts.
  function trace(path, { contours }, isCubic, x, y, scale) {
    const to = point => [x + point.x * scale, y - point.y * scale];
    for (const contour of contours) {
      if (!contour.length) continue;
      const at = i => contour[i % contour.length];
      path.moveTo(...to(contour[0]));
      for (let i = 1; i <= contour.length; i++) {
        if (at(i).on) path.lineTo(...to(at(i)));
        else if (isCubic) {
          path.bezierCurveTo(...to(at(i)), ...to(at(i + 1)), ...to(at(i + 2)));
          i += 2;
        } else {
          path.quadraticCurveTo(...to(at(i)), ...to(at(i + 1)));
          i++;
        }
      }
      path.closePath();
    }
    return path;
  }

  const contextOf = (width, height) => new OffscreenCanvas(Math.max(1, width), Math.max(1, height)).getContext('2d', { willReadFrequently: true });
  const isSeen = ({ data }, i) => data[i * 4 + 3] > 127;

  // The first and last row and column that are not see-through.
  function boxOf(image) {
    const box = [image.width, image.height, -1, -1];
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) if (isSeen(image, y * image.width + x)) {
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x);
      box[3] = Math.max(box[3], y);
    }
    return box[2] < 0 ? null : box;
  }

  // What the letters of a font look like now: where they stand, how tall a capital is, and the colours inside and at the edge.
  function looksOf(images) {
    const sample = images.get('H') ?? images.get('E') ?? images.get('A') ?? [...images.values()][0], box = sample && boxOf(sample);
    if (!box) return null;
    const inside = new Map(), edge = new Map(), add = (map, key) => map.set(key, (map.get(key) ?? 0) + 1), { width, height, data } = sample;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!isSeen(sample, i)) continue;
      const isEdge = !x || !y || x === width - 1 || y === height - 1 || [i - 1, i + 1, i - width, i + width].some(k => !isSeen(sample, k));
      add(isEdge ? edge : inside, `#${[0, 1, 2].map(k => data[i * 4 + k].toString(16).padStart(2, '0')).join('')}`);
    }
    const most = map => [...map].sort((a, b) => b[1] - a[1])[0]?.[0], colour = most(inside) ?? most(edge), border = most(edge) ?? colour;
    const light = code => [1, 3, 5].reduce((sum, at) => sum + parseInt(code.slice(at, at + 2), 16), 0);
    return { tall: box[3] - box[1] + 1, base: box[3] + 1, colour, border, hasBorder: Math.abs(light(colour) - light(border)) > 150 };
  }

  // Draws one character as a picture of this height. "width" is for fonts where every picture has the same width.
  function drawLetter(char, { family, size, up, side, bold, italic, smooth, top, bottom, border, edge, base, height, width, tall }) {
    const font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px ${family}`, measure = contextOf(1, 1);
    measure.font = font;
    const { width: advance, actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxDescent: below } = measure.measureText(char), own = Math.ceil(Math.max(advance, right + Math.max(0, left)) + border * 2), wide = width ?? Math.max(1, own + side * 2);
    // Letters such as g get a taller picture, as in the games. Where every picture has the same size they move up instead.
    const low = base - up, end = Math.ceil(low + below + border), high = width ? height : Math.max(height, end), y = width ? low - Math.max(0, end - height) : low, context = contextOf(wide, high);
    context.font = font;
    context.lineJoin = 'round';
    const squeeze = width && own > width ? width / own : 1, x = width ? (width - own * squeeze) / 2 / squeeze + border + Math.max(0, left) : side + border + Math.max(0, left);
    context.scale(squeeze, 1);
    if (border) {
      context.strokeStyle = edge;
      context.lineWidth = border * 2;
      context.strokeText(char, x, y);
    }
    const fill = context.createLinearGradient(0, y - tall, 0, y);
    fill.addColorStop(0, top);
    fill.addColorStop(1, bottom);
    context.fillStyle = fill;
    context.fillText(char, x, y);
    const image = context.getImageData(0, 0, wide, high);
    if (!smooth) for (let i = 3; i < image.data.length; i += 4) image.data[i] = image.data[i] > 110 ? 255 : 0;
    return image;
  }

  // Canvases and PCX files have pixels that are see-through or not, and nothing between. Pixels at the edge become solid in the colour of the edge.
  function solid(image, limit = 110) {
    const out = new ImageData(image.data.slice(), image.width, image.height);
    for (let i = 3; i < out.data.length; i += 4) out.data[i] = out.data[i] > limit ? 255 : 0;
    return out;
  }

  // Turns the colours around the circle, and makes them stronger or lighter. "only" gives every colour this hue, such as [r, g, b], and keeps what is dark and light.
  function recolour(image, { hue = 0, strength = 1, light = 0, only = null }) {
    const data = image.data.slice(), angle = hue * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle), grey = [0.213, 0.715, 0.072];
    const turn = [[0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928], [0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.14, 0.072 - cos * 0.072 - sin * 0.283], [0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072]];
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) continue;
      let colour = [data[i], data[i + 1], data[i + 2]];
      if (only) {
        const level = Math.max(...colour) / 255;
        colour = only.map(value => value * level);
      } else colour = turn.map(row => row[0] * colour[0] + row[1] * colour[1] + row[2] * colour[2]);
      const even = grey[0] * colour[0] + grey[1] * colour[1] + grey[2] * colour[2];
      colour.forEach((value, k) => {
        const strong = even + (value - even) * strength;
        data[i + k] = light > 0 ? strong + (255 - strong) * light : strong * (1 + light);
      });
    }
    return new ImageData(data, image.width, image.height);
  }

  const quoted = name => `"${name.replace(/["\\]/g, '')}"`;

  // Gives the new letters as a Map, or null. "font" has { kind, chars, chosen, missing, images, height, width, isSolid } for pictures and { kind, chars, chosen, missing, font, glyphs } for outlines.
  function open(font) {
    const isOutline = font.kind === 'outline', dialog = document.createElement('dialog'), looks = isOutline ? null : looksOf(font.images);
    dialog.className = 'makeDialog';
    dialog.setAttribute('aria-label', 'Make letters from another font');
    dialog.innerHTML = PAGE;
    const find = name => dialog.querySelector(`[name="${name}"]`), number = name => Number(find(name).value) || 0, canvas = dialog.querySelector('canvas'), note = text => { dialog.querySelector('.makeStatus').textContent = text; };
    dialog.querySelector('h1').textContent = 'Make letters from another font';
    dialog.querySelector('.makeNote').textContent = isOutline ? 'The outlines are put into this font, which keeps its name, so the game still finds it. This needs a TTF or PFB font.' : 'The size, place and colours start as they are in the letters now.';
    dialog.querySelectorAll('[data-only]').forEach(item => { item.hidden = item.dataset.only !== (isOutline ? 'outline' : 'picture'); });
    if (!font.chosen.length) find('which').options[1].disabled = true;
    if (!font.missing.length) find('which').options[2].disabled = true;
    const height = isOutline ? 90 : font.height;
    let family = quoted(find('family').value), source = null, loaded = null, turn = 0, result = null, face = null;

    function charsNow() {
      return { all: font.chars, chosen: font.chosen, missing: font.missing }[find('which').value];
    }

    // The size where a capital is as tall as before.
    function suggest() {
      if (isOutline) {
        const tallOf = (glyphs, char) => glyphs.get(char)?.contours.length ? FontFile.boxOf(glyphs.get(char).contours)[3] : 0, now = tallOf(font.glyphs, 'H'), other = source ? tallOf(source.glyphs, 'H') : 0;
        find('size').value = now && other ? Math.round(now / other * source.em / font.font.em * 1000) / 10 : 100;
        return;
      }
      const context = contextOf(1, 1);
      context.font = `100px ${family}`;
      const tall = context.measureText('H').actualBoundingBoxAscent || 70, border = number('border');
      find('size').value = Math.max(4, Math.round(((looks?.tall ?? height * 0.7) - border * 2) / tall * 200) / 2);
    }

    const settings = () => ({
      family, size: Math.max(1, number('size')), up: number('up') + number('border'), side: number('side'), bold: find('bold').checked, italic: find('italic').checked, smooth: find('smooth').checked, top: find('top').value, bottom: find('bottom').value,
      border: number('border'), edge: find('edge').value, base: looks?.base ?? Math.round(height * 0.78), tall: looks?.tall ?? Math.round(height * 0.7), height, width: font.width
    });

    function glyphFor(char) {
      const from = source?.glyphs.get(char);
      if (!from) return null;
      const scaled = FontFile.convert(from, source.cubic, font.font.cubic, font.font.em / source.em * number('size') / 100), thick = number('thick') ? FontFile.thicken(scaled, number('thick')) : scaled, up = number('up') * font.font.em / 100, room = number('room');
      return FontFile.mapPoints(thick, ({ x, y }) => ({ x: x + room, y: y + up }), Math.max(0, thick.advance + room * 2));
    }

    function draw() {
      const text = find('sample').value || TRY, context = canvas.getContext('2d');
      if (isOutline) {
        const scale = 64 / font.font.em, glyphs = [...text].map(char => glyphFor(char) ?? font.glyphs.get(char)).filter(Boolean);
        canvas.width = Math.max(1, Math.min(4000, Math.ceil(glyphs.reduce((sum, { advance }) => sum + advance * scale, 0)) + 20));
        canvas.height = height;
        context.fillStyle = 'white';
        let x = 10;
        for (const glyph of glyphs) {
          context.fill(trace(new Path2D(), glyph, font.font.cubic, x, 66, scale));
          x += glyph.advance * scale;
        }
        find('use').disabled = !source;
        return;
      }
      const images = [...text.slice(0, 200)].map(char => char === ' ' ? null : finish(drawLetter(char, settings()))), step = image => image ? image.width : 6;
      canvas.width = Math.max(1, Math.min(4000, images.reduce((sum, image) => sum + step(image), 0)));
      canvas.height = Math.max(height, ...images.map(image => image?.height ?? 0));
      let x = 0;
      for (const image of images) {
        if (image) context.putImageData(image, x, 0);
        x += step(image);
      }
      canvas.style.width = `${canvas.width * 2}px`;
    }
    const finish = image => font.isSolid ? solid(image) : image;

    async function useFont(load, name) {
      const mine = ++turn;
      try {
        const bytes = await load(), next = bytes && isOutline ? FontFile.read(bytes) : null;
        let drawn = quoted(name);
        if (bytes && !isOutline) {
          let data = bytes;
          // Browsers do not read PFB, so its outlines are put into a TTF.
          if (bytes[0] === 0x80) throw new Error('A PFB font can only be used for a font with outlines. Use a TTF or OTF.');
          const fresh = await new FontFace(`made${mine}`, data).load();
          if (face) document.fonts.delete(face);
          document.fonts.add(face = fresh);
          drawn = `made${mine}`;
        }
        if (mine !== turn) return;
        family = drawn;
        source = next;
        loaded = name;
        suggest();
        draw();
        note(isOutline && !source ? 'Choose a font from "List my fonts" or use a font file, because the outlines are needed.' : bytes ? `Using ${name}` : '');
      } catch (error) {
        if (mine === turn) note(error.message);
      }
    }

    let fonts = [];
    const local = () => fonts.find(item => item.fullName.toLowerCase() === find('family').value.trim().toLowerCase()) ?? fonts.find(item => item.family.toLowerCase() === find('family').value.trim().toLowerCase());
    find('family').onchange = () => {
      const item = local();
      if (isOutline && !item) return note(fonts.length ? 'This font is not on this computer.' : 'Click "List my fonts" first, or use a font file.');
      useFont(async () => item && isOutline ? new Uint8Array(await (await item.blob()).arrayBuffer()) : null, item && !isOutline ? item.fullName : find('family').value.trim());
    };
    find('list').onclick = async () => {
      if (!window.queryLocalFonts) return note('This browser cannot list the fonts. Type the name of one, or use a font file.');
      try {
        fonts = await window.queryLocalFonts();
        dialog.querySelector('datalist').replaceChildren(...[...new Set(fonts.map(({ fullName }) => fullName))].map(name => Object.assign(document.createElement('option'), { value: name })));
        note(fonts.length ? `${fonts.length} fonts. Type a part of the name in the field to find one.` : 'The browser did not allow it. Use a font file instead.');
        if (fonts.length && isOutline && local()) find('family').onchange();
      } catch (error) {
        note(error.message);
      }
    };
    const input = dialog.querySelector('input[type="file"]');
    find('file').onclick = () => input.click();
    input.onchange = () => {
      const [file] = input.files;
      input.value = '';
      if (file) useFont(async () => new Uint8Array(await file.arrayBuffer()), file.name);
    };
    for (const name of ['size', 'up', 'side', 'room', 'thick', 'bold', 'italic', 'smooth', 'top', 'bottom', 'edge', 'sample']) find(name).oninput = draw;
    find('border').oninput = () => {
      suggest();
      draw();
    };
    find('use').onclick = () => {
      const chars = charsNow(), made = new Map(), without = [];
      for (const char of chars) {
        if (isOutline && !source) return;
        const letter = isOutline ? glyphFor(char) : finish(drawLetter(char, settings()));
        if (letter) made.set(char, letter);
        else without.push(char);
      }
      result = { letters: made, without, name: loaded ?? find('family').value.trim() };
      dialog.close();
    };
    find('cancel').onclick = () => dialog.close();
    if (looks) {
      find('top').value = find('bottom').value = looks.colour;
      if (looks.hasBorder) {
        find('border').value = 1;
        find('edge').value = looks.border;
      }
    }
    if (font.isSolid) find('smooth').closest('label').hidden = true;
    return new Promise(resolve => {
      dialog.addEventListener('close', () => {
        turn++;
        if (face) document.fonts.delete(face);
        dialog.remove();
        resolve(result);
      }, { once: true });
      document.body.append(dialog);
      dialog.showModal();
      suggest();
      draw();
      if (isOutline) note('Click "List my fonts" and choose one, or use a font file.');
    });
  }

  return { trace, boxOf, looksOf, drawLetter, solid, recolour, open };
})();
