// The window where a picture is painted. PicturePaint.open gives the new picture, or null when nothing was changed. PaintTools changes the pixels.
const PicturePaint = (() => {
  const MOST = 8192, SPACE = 2 ** 28, EDGE = 9;
  const TOOLS = [
    ['brush', 'Brush', 'b'], ['eraser', 'Eraser', 'e'], ['fill', 'Fill', 'g'], ['pick', 'Pick a colour', 'i'], ['line', 'Line', 'l'], ['rectangle', 'Rectangle', 'r'], ['ellipse', 'Ellipse', 'o'],
    ['text', 'Text', 't'], ['clone', 'Copy brush', 'k'], ['select', 'Select a box', 's'], ['wand', 'Select a colour', 'w']
  ];
  // Which settings each tool uses.
  const USES = {
    brush: ['colour', 'size', 'edge', 'strength', 'mirror'], eraser: ['size', 'edge', 'strength', 'mirror'], fill: ['colour', 'strength', 'likeness', 'everywhere'], pick: ['colour'], line: ['colour', 'size', 'edge', 'strength'],
    rectangle: ['colour', 'size', 'edge', 'strength', 'filled'], ellipse: ['colour', 'size', 'edge', 'strength', 'filled'], text: ['colour', 'edge', 'text'], clone: ['size', 'edge', 'strength'], select: [], wand: ['likeness', 'everywhere']
  };
  const HINTS = {
    brush: 'Drag to paint. Hold Shift and click for a straight line from the last place.', eraser: 'Drag to erase. Hold Shift and click for a straight line from the last place.', fill: 'Click to fill everything around with nearly the same colour.', pick: 'Click to take a colour from the picture. Alt does this with every tool.',
    line: 'Drag to draw a line. Hold Shift for straight and diagonal lines.', rectangle: 'Drag to draw. Hold Shift for a square.', ellipse: 'Drag to draw. Hold Shift for a circle.', text: 'Type the text and click in the picture. You can drag it to its place after that.',
    clone: 'Hold Ctrl and click on what you want to copy, and then paint it somewhere else.', select: 'Drag to select a part. Drag the selected part to move it, or hold Ctrl to leave a copy behind.', wand: 'Click to select everything around with nearly the same colour. Hold Shift to add to the selection.'
  };
  const PAGE = `
    <header><h1></h1><span class="paintSize"></span><span class="paintNote"></span></header>
    <div class="paintBody">
      <div class="paintSide">
        <div class="paintTools" role="toolbar" aria-label="Tools"></div>
        <fieldset data-use="colour"><legend>Colour</legend>
          <label>Now <input type="color" name="colour" value="#ffffff"> <input type="text" name="code" maxlength="7" spellcheck="false" aria-label="Code of the colour" title="The code of the colour, such as #ff8000"></label>
          <div class="paintColours" aria-label="Colours in the picture"></div>
        </fieldset>
        <fieldset data-use="size"><label>Size <output></output><input type="range" name="size" min="1" max="100" value="4"></label></fieldset>
        <fieldset data-use="edge"><label>Edge <select name="edge"><option value="sharp">Sharp</option><option value="smooth" selected>Smooth</option><option value="soft">Soft</option></select></label></fieldset>
        <fieldset data-use="strength"><label>Strength <output></output><input type="range" name="strength" min="1" max="100" value="100"></label></fieldset>
        <fieldset data-use="mirror"><label class="check" title="Everything is also painted on the other side of the picture"><input type="checkbox" name="mirror"> Mirror left / right</label></fieldset>
        <fieldset data-use="likeness"><label>Also other shades <output></output><input type="range" name="likeness" min="0" max="100" value="5"></label></fieldset>
        <fieldset data-use="everywhere"><label class="check"><input type="checkbox" name="everywhere"> Everywhere in the picture</label></fieldset>
        <fieldset data-use="filled"><label class="check"><input type="checkbox" name="filled"> Filled</label></fieldset>
        <fieldset data-use="text">
          <label>Text <textarea name="text" rows="2">Text</textarea></label>
          <label>Font <select name="font"></select></label>
          <label>Height <input type="number" name="letters" min="4" max="400" value="32"></label>
          <label class="check"><input type="checkbox" name="bold"> Bold</label>
        </fieldset>
        <p class="paintHint"></p>
      </div>
      <div class="paintMain">
        <div class="tools">
          <button type="button" data-do="undo" title="Ctrl+Z">Undo</button><button type="button" data-do="redo" title="Ctrl+Y">Redo</button>
          <button type="button" data-do="all" title="Ctrl+A">Select all</button><button type="button" data-do="none" title="Esc">Select nothing</button>
          <button type="button" data-do="cut" title="Ctrl+X">Cut</button><button type="button" data-do="copy" title="Ctrl+C">Copy</button><button type="button" data-do="paste" title="Ctrl+V. Pictures from other programs can be pasted too.">Paste</button>
          <button type="button" data-do="clear" title="Delete">Clear</button><button type="button" data-do="crop" title="Removes everything around the selection">Crop to the selection</button>
        </div>
        <div class="tools">
          <button type="button" data-do="flip">Flip left / right</button><button type="button" data-do="flop">Flip up / down</button><button type="button" data-do="left">Turn left</button><button type="button" data-do="right">Turn right</button>
          <button type="button" data-do="scale" title="Changes the size of the selected part">Size of the part</button><button type="button" data-do="canvas" title="Adds space around the picture or cuts it off. The picture itself keeps its size.">Space around</button>
          <button type="button" data-do="adjust">Adjust colours</button><button type="button" data-do="swap" title="Changes one colour to another one">Change a colour</button><button type="button" data-do="palette" aria-pressed="false" title="P. All colours of the picture, which can be changed here">Palette</button>
          <select name="effect" aria-label="Effects"><option value="">Effects</option><option value="blur">Blur</option><option value="sharpen">Sharpen</option><option value="grey">Grey</option><option value="invert">Opposite colours</option></select>
        </div>
        <form class="paintPanel tools" hidden novalidate></form>
        <canvas class="paintView" tabindex="0" aria-label="Picture"></canvas>
        <div class="tools">
          <button type="button" data-do="fit">Show all</button><button type="button" data-do="out" aria-label="Zoom out">-</button><span class="paintZoom"></span><button type="button" data-do="in" aria-label="Zoom in">+</button>
          <label class="check"><input type="checkbox" name="grid" checked> Lines between large pixels</label><span class="paintPlace"></span>
        </div>
      </div>
      <div class="paintPalette" hidden>
        <p class="paletteCount"></p>
        <div class="paletteGrid" role="group" aria-label="Palette"></div>
        <p class="paletteAbout"></p>
        <label>Change to <input type="color" name="entry" aria-label="New colour"> <input type="text" name="entryCode" maxlength="7" spellcheck="false" aria-label="Code of the new colour"></label>
        <button type="button" data-do="shades" title="Changes the brightness, contrast and hue of the selected colours, or of all when one is selected">Adjust the colours</button>
        <button type="button" data-do="steps" title="Makes even steps from the first to the last selected colour">Even steps between</button>
        <button type="button" data-do="pixels" title="Selects everything in the picture that has the selected colours">Select the pixels</button>
        <button type="button" data-do="fewer" title="Chooses the best colours when there may only be this many">Use fewer colours</button>
        <div class="tools"><button type="button" data-do="loadPalette" title="From a PAL, GPL, ACT, HEX or PCX file">Load</button><button type="button" data-do="savePalette" title="As a PAL file, which most paint programs can read">Save</button></div>
        <label class="check" title="What you paint gets the nearest colour of the palette"><input type="checkbox" name="strict"> Only paint with these colours</label>
      </div>
    </div>
    <footer class="tools"><button type="button" data-do="use" title="Ctrl+Enter">Use the picture</button><button type="button" data-do="cancel">Cancel</button><span class="paintStatus" role="status"></span></footer>`;

  // What was copied stays until the page is closed, also for the next picture.
  let clipboard = null, settings = null, showsPalette = false;
  const hex = colour => `#${colour.slice(0, 3).map(value => value.toString(16).padStart(2, '0')).join('')}`;
  const rgb = text => [1, 3, 5].map(at => parseInt(text.slice(at, at + 2), 16));
  const codeOf = text => /^#?[0-9a-f]{6}$/i.test(text.trim()) ? `#${text.trim().replace('#', '').toLowerCase()}` : null;
  const toCanvas = ({ width, height, data }) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
    return canvas;
  };

  // "ground": the colour of erased pixels, for files that cannot be see-through. "note": a line about the kind of file.
  // A PCX gives its own colours as "image.palette", and gets them back in the new picture after they were changed. Every new picture has "recolours", the colours that were changed in the palette as [old, new].
  // "palette": a list of [red, green, blue], the only colours that may be used. Each one can have a "title".
  function open({ image, title, note = '', ground = null, palette = null }) {
    return new Promise(resolve => {
      const dialog = Object.assign(document.createElement('dialog'), { className: 'paintDialog', innerHTML: PAGE }), find = selector => dialog.querySelector(selector), field = name => find(`[name="${name}"]`), button = name => find(`[data-do="${name}"]`);
      const canvas = find('.paintView'), g = canvas.getContext('2d'), panel = find('.paintPanel');
      let picture = PaintTools.copy(image), buffer = toCanvas(picture), past = [], future = [], tool = 'brush', area = null, outline = null, float = null, drag = null, last = null, source = null, hover = null, camera = { x: 0, y: 0, zoom: 1 }, queued = false, preview = null, result = null;
      // The palette is never changed in place. "base" are the colours from the start, as long as every colour is still at its number.
      // Only a PCX has one from the start, where a pink colour 0 is for see-through pixels. In other pictures it is a list of the colours that are there.
      const isIndexed = Boolean(image.palette) && !palette, first = isIndexed && ImageTools.isPink(image.palette) ? 1 : 0, ALL = 256;
      let table = null, counts = new Map(), chosen = new Set(), lead = first, live = null, surveying = 0;
      const listTable = list => ({ list, base: list });
      if (isIndexed) table = listTable(Array.from({ length: ALL }, (_, i) => [...image.palette.subarray(i * 3, i * 3 + 3)]));
      const isStrict = () => showsPalette && !palette && Boolean(table) && field('strict').checked;
      const status = text => { find('.paintStatus').textContent = text; }, size = ({ width, height }) => `${width} × ${height}`, isBusy = () => Boolean(drag || preview);
      const colour = () => rgb(field('colour').value), edge = () => palette ? 'sharp' : field('edge').value, strength = () => palette ? 1 : field('strength').value / 100;

      // Drawing
      function refresh() {
        if (queued) return;
        queued = true;
        requestAnimationFrame(draw);
      }

      function show(box) {
        if (PaintTools.isEmpty(box)) return refresh();
        if (buffer.width !== picture.width || buffer.height !== picture.height) buffer = toCanvas(picture);
        else buffer.getContext('2d').putImageData(new ImageData(picture.data, picture.width, picture.height), 0, 0, box.x, box.y, box.width, box.height);
        refresh();
      }

      const toScreen = (x, y) => [(x - camera.x) * camera.zoom, (y - camera.y) * camera.zoom];
      const box = ({ x, y, width, height }) => [...toScreen(x, y), width * camera.zoom, height * camera.zoom];

      // The lines around the selected pixels, in pixels of the picture.
      function outlineOf({ x, y, width, height, mask }) {
        let path = new Path2D(), count = 0;
        if (!mask) path.rect(x, y, width, height);
        else {
          const on = (px, py) => px >= 0 && py >= 0 && px < width && py < height && mask[py * width + px] > 0;
          const run = (count, test, add) => {
            for (let i = 0, from = -1; i <= count; i++) {
              const has = i < count && test(i);
              if (has && from < 0) from = i;
              if (!has && from >= 0) {
                add(from, i);
                from = -1;
              }
            }
          };
          for (let row = 0; row <= height; row++) run(width, px => on(px, row) !== on(px, row - 1), (from, to) => { count++; path.moveTo(x + from, y + row); path.lineTo(x + to, y + row); });
          for (let column = 0; column <= width; column++) run(height, py => on(column, py) !== on(column - 1, py), (from, to) => { count++; path.moveTo(x + column, y + from); path.lineTo(x + column, y + to); });
        }
        // So many small parts take long to draw every time.
        if (count > 40000) {
          path = new Path2D();
          path.rect(x, y, width, height);
        }
        return path;
      }

      function dashes(path) {
        for (const [style, dash, offset] of [['white', [], 0], ['black', [4, 4], 0]]) {
          g.save();
          g.translate(-camera.x * camera.zoom, -camera.y * camera.zoom);
          g.scale(camera.zoom, camera.zoom);
          g.lineWidth = 1.5 / camera.zoom;
          g.strokeStyle = style;
          g.setLineDash(dash.map(value => value / camera.zoom));
          g.lineDashOffset = offset;
          g.stroke(path);
          g.restore();
        }
      }

      function draw() {
        queued = false;
        const width = Math.max(1, canvas.clientWidth), height = Math.max(1, canvas.clientHeight), { zoom } = camera;
        if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
        g.clearRect(0, 0, width, height);
        g.imageSmoothingEnabled = zoom < 1;
        const [left, top, wide, high] = box(PaintTools.whole(picture));
        g.save();
        g.beginPath();
        g.rect(left, top, wide, high);
        g.clip();
        g.fillStyle = 'rgb(75, 75, 75)';
        g.fillRect(0, 0, width, height);
        g.fillStyle = 'rgb(55, 55, 55)';
        for (let y = 0; y < height; y += 10) for (let x = y / 10 % 2 * 10; x < width; x += 20) g.fillRect(x, y, 10, 10);
        g.drawImage(buffer, left, top, wide, high);
        if (float) g.drawImage(float.canvas, ...box(float));
        if (zoom >= 8 && field('grid').checked) {
          g.strokeStyle = 'rgb(128 128 128 / 0.45)';
          g.lineWidth = 1;
          g.beginPath();
          for (let x = Math.max(0, Math.floor(camera.x)); x <= picture.width && (x - camera.x) * zoom < width; x++) { const at = Math.round((x - camera.x) * zoom) + 0.5; g.moveTo(at, 0); g.lineTo(at, height); }
          for (let y = Math.max(0, Math.floor(camera.y)); y <= picture.height && (y - camera.y) * zoom < height; y++) { const at = Math.round((y - camera.y) * zoom) + 0.5; g.moveTo(0, at); g.lineTo(width, at); }
          g.stroke();
        }
        g.restore();
        if (float) dashes(outlineOf({ x: float.x, y: float.y, width: float.width, height: float.height }));
        else if (area) dashes(outline ??= outlineOf(area));
        if (drag?.kind === 'select') dashes(outlineOf(drag.box));
        const brush = Number(field('size').value);
        if (hover && !float && ['brush', 'eraser', 'clone', 'line'].includes(tool)) {
          const middle = brush % 2 ? hover.map(value => Math.floor(value) + 0.5) : hover.map(Math.round);
          ring(middle, brush, 'white');
          if (tool === 'clone' && source) ring(source.offset ? middle.map((value, i) => value + source.offset[i]) : source.at, brush, 'rgb(120, 200, 255)');
        }
        find('.paintZoom').textContent = `${Math.round(zoom * 100)}%`;
        find('.paintSize').textContent = size(picture);
      }

      function ring(middle, brush, style) {
        const [x, y] = toScreen(...middle), radius = Math.max(2, brush * camera.zoom / 2);
        for (const [line, colour] of [[3, 'rgb(0 0 0 / 0.6)'], [1, style]]) {
          g.strokeStyle = colour;
          g.lineWidth = line;
          g.beginPath();
          g.arc(x, y, radius, 0, Math.PI * 2);
          g.stroke();
        }
      }

      function fit() {
        const width = canvas.clientWidth || 600, height = canvas.clientHeight || 400, zoom = Math.min(16, (width - 20) / picture.width, (height - 20) / picture.height);
        camera = { zoom, x: (picture.width - width / zoom) / 2, y: (picture.height - height / zoom) / 2 };
        refresh();
      }

      function zoomBy(times, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
        const zoom = Math.max(0.05, Math.min(64, camera.zoom * times)), at = [camera.x + x / camera.zoom, camera.y + y / camera.zoom];
        camera = { zoom, x: at[0] - x / zoom, y: at[1] - y / zoom };
        refresh();
      }

      // Undo. A step keeps only the box that was changed, or the whole picture when its size changed.
      function trim() {
        let sum = 0;
        for (let i = past.length - 1; i >= 0; i--) {
          sum += past[i].before.data.length + past[i].after.data.length;
          if (sum > SPACE && i < past.length - 1) return past.splice(0, i + 1);
        }
      }

      // "old" is the palette from before, when that was changed.
      function keep(before, changed, areaBefore = area, old = table) {
        const same = before.width === picture.width && before.height === picture.height, recoloured = old !== table && (old.list.length !== table.list.length || old.list.some((colour, i) => PaintTools.keyOf(colour) !== PaintTools.keyOf(table.list[i])));
        if (!recoloured && isStrict() && !PaintTools.isEmpty(changed)) {
          PaintTools.snap(picture, table.list, first, changed);
          show(changed);
        }
        if (same && PaintTools.isEmpty(changed)) return;
        const [from, now] = same ? [before, picture].map(all => PaintTools.cut(all, changed)) : [before, PaintTools.copy(picture)];
        if (same && !recoloured && now.data.every((value, i) => value === from.data[i])) return;
        past.push({ whole: !same, x: changed.x, y: changed.y, before: from, after: now, areas: [areaBefore, area], tables: recoloured ? [old, table] : null });
        future = [];
        trim();
        update();
        survey();
        if (recoloured) showCommon();
      }

      // Puts a changed picture in the place of the old one. The size may be another one.
      function replace(next, changed = PaintTools.whole(next)) {
        const before = picture;
        picture = next;
        if (before.width !== next.width || before.height !== next.height) {
          const old = area;
          choose(null);
          keep(before, changed, old);
          show(changed);
          return fit();
        }
        keep(before, changed);
        show(changed);
      }

      function step(back) {
        if (isBusy()) return;
        if (float) {
          const { before, piece, isNew } = float;
          if (back) {
            picture = before;
            float = null;
            show(PaintTools.whole(picture));
            status(isNew ? 'Removed what was not in its place yet' : 'Put back where it was');
            return update();
          }
          return piece;
        }
        const [from, to] = back ? [past, future] : [future, past], change = from.pop();
        if (!change) return;
        to.push(change);
        const part = back ? change.before : change.after;
        if (change.whole) {
          picture = PaintTools.copy(part);
          show(PaintTools.whole(picture));
          fit();
        } else show(PaintTools.put(picture, part, change.x, change.y));
        if (change.tables) {
          table = change.tables[back ? 0 : 1];
          showPalette();
          showCommon();
        }
        survey();
        choose(change.areas[back ? 0 : 1]);
        status(back ? 'Undone' : 'Redone');
      }

      // Selecting
      function choose(next) {
        area = PaintTools.isEmpty(next) ? null : next;
        outline = null;
        update();
        refresh();
      }

      // Takes the selected pixels out of the picture, so they can be moved. "before" is the picture that Undo goes back to.
      function lift(copy = false) {
        const box = area ?? PaintTools.whole(picture), piece = pieceOf(box), before = PaintTools.copy(picture);
        if (!copy) erase(box);
        float = { ...box, mask: null, piece, first: piece, canvas: toCanvas(piece), before, hole: copy ? null : box };
        area = outline = null;
        show(box);
        update();
      }

      function pieceOf(box) {
        const piece = PaintTools.cut(picture, box);
        if (box.mask) for (let i = 0; i < box.mask.length; i++) if (!box.mask[i]) piece.data[i * 4 + 3] = 0;
        return piece;
      }

      function erase(box) {
        for (let y = box.y; y < box.y + box.height; y++) for (let x = box.x; x < box.x + box.width; x++) if (PaintTools.isIn(box, x, y)) picture.data.set(ground ?? [0, 0, 0, 0], (y * picture.width + x) * 4);
      }

      function add(piece, x, y) {
        settle();
        float = { x: Math.round(x), y: Math.round(y), width: piece.width, height: piece.height, piece, first: piece, canvas: toCanvas(piece), before: PaintTools.copy(picture), hole: null, isNew: true };
        area = outline = null;
        setTool('select');
        update();
        refresh();
      }

      function setPiece(piece) {
        const middle = [float.x + float.width / 2, float.y + float.height / 2];
        Object.assign(float, { piece, canvas: toCanvas(piece), width: piece.width, height: piece.height, x: Math.round(middle[0] - piece.width / 2), y: Math.round(middle[1] - piece.height / 2) });
        refresh();
      }

      // Puts the moved part in the picture.
      function settle() {
        if (!float) return;
        const { before, hole, piece, x, y } = float, changed = PaintTools.join(PaintTools.lay(picture, piece, x, y), hole);
        float = null;
        const inside = changed ? PaintTools.meet(PaintTools.whole(picture), changed) : null;
        keep(before, inside);
        show(inside);
        update();
      }

      // The palette
      const isFree = i => i < first, ownerOf = () => PaintTools.owners(table.list, first), isUsed = (i, numbers) => counts.has(PaintTools.keyOf(table.list[i])) && numbers.get(PaintTools.keyOf(table.list[i])) === i;

      // Counts the colours of the picture, a moment after the last change because large pictures take a while. New colours go to the end of the list, so the others keep their places.
      function survey(now = false) {
        clearTimeout(surveying);
        if (!showsPalette || palette) return;
        surveying = setTimeout(() => {
          if (isBusy()) return survey();
          counts = PaintTools.tally(picture);
          const byCount = keys => keys.sort((a, b) => counts.get(b) - counts.get(a)).map(key => [key >> 16, key >> 8 & 255, key & 255]);
          if (!table) table = listTable(PaintTools.inOrder(byCount([...counts.keys()]).slice(0, ALL)));
          else if (!isIndexed && table.list.length < ALL) {
            const known = ownerOf(), fresh = byCount([...counts.keys()].filter(key => !known.has(key))).slice(0, ALL - table.list.length);
            if (fresh.length) table = { ...table, list: [...table.list, ...fresh] };
          }
          showPalette();
        }, now ? 0 : 150);
      }

      function showPalette() {
        if (!showsPalette || !table) return;
        const { list } = table, grid = find('.paletteGrid'), numbers = ownerOf(), known = [...counts.keys()].filter(key => numbers.has(key)).length, others = counts.size - known;
        if (lead >= list.length) lead = Math.max(first, list.length - 1);
        chosen = new Set([...chosen].filter(i => i < list.length));
        while (grid.children.length > list.length) grid.lastChild.remove();
        while (grid.children.length < list.length) {
          const item = Object.assign(document.createElement('button'), { type: 'button' });
          item.dataset.number = grid.children.length;
          grid.append(item);
        }
        list.forEach((colour, i) => {
          const item = grid.children[i], free = isFree(i), text = free ? `${i}: see-through` : `${i}: ${colour.join(', ')}${isUsed(i, numbers) ? '' : ' (not used)'}`;
          item.style.backgroundColor = free ? '' : hex(colour);
          item.className = free ? 'free' : isUsed(i, numbers) ? '' : 'unused';
          if (item.title !== text) item.title = item.ariaLabel = text;
          item.setAttribute('aria-pressed', String(i === lead || chosen.has(i)));
        });
        const room = list.length - first - known;
        find('.paletteCount').textContent = isIndexed ? `The picture uses ${known} of its ${list.length - first} colours.${others ? others <= room ? ` ${others} new ${others === 1 ? 'colour gets a place that is' : 'colours get places that are'} not used.` : ` There are ${others} new colours and only ${room} places, so all colours will be chosen again.` : ''}`
          : others ? `The picture has ${counts.size} colours. These are the ${list.length} most common ones.` : `The picture has ${counts.size} ${counts.size === 1 ? 'colour' : 'colours'}.`;
        const colour = list[lead], many = chosen.size > 1, none = !colour || isFree(lead);
        find('.paletteAbout').textContent = !colour ? 'There are no colours yet.' : many ? `${chosen.size} colours selected` : isFree(lead) ? 'Colour 0 is for see-through pixels and cannot be changed.' : `Colour ${lead}: ${isUsed(lead, numbers) ? `${counts.get(PaintTools.keyOf(colour))} pixels` : 'not used'}`;
        field('entry').disabled = field('entryCode').disabled = none || many || Boolean(preview && !live);
        if (!none) {
          if (!live) field('entry').value = hex(colour);
          field('entryCode').value = hex(colour);
        }
        button('steps').disabled = Boolean(preview) || chosen.size < 3;
        ['shades', 'fewer', 'savePalette', 'pixels'].forEach(name => { button(name).disabled = Boolean(preview) || !colour; });
      }

      function pickEntry(event) {
        const item = event.target.closest('[data-number]');
        if (!item || preview) return;
        const i = Number(item.dataset.number);
        if (event.shiftKey) chosen = new Set(Array.from({ length: Math.abs(i - lead) + 1 }, (_, k) => Math.min(i, lead) + k).filter(k => !isFree(k)));
        else if (event.ctrlKey || event.metaKey) {
          if (!chosen.size && !isFree(lead)) chosen.add(lead);
          if (!isFree(i) && !chosen.delete(i)) chosen.add(i);
        } else {
          chosen = new Set();
          lead = i;
          if (!isFree(i)) setColour(table.list[i]);
        }
        showPalette();
      }

      // Gives the palette other colours, and the pixels too.
      function recolour(list) {
        // Pink as colour 0 would make these pixels see-through in the game.
        if (isIndexed && !first && ImageTools.isPink(list[0])) list = [[239, list[0][1], 239], ...list.slice(1)];
        const changes = PaintTools.changesOf(table.list, list, first), next = new Map(changes.map(colours => colours.map(PaintTools.keyOf))), moved = new Map();
        PaintTools.recolour(picture, changes);
        table = { ...table, list };
        counts.forEach((count, key) => moved.set(next.get(key) ?? key, (moved.get(next.get(key) ?? key) ?? 0) + count));
        counts = moved;
      }

      // Does something with the palette as one step for Undo.
      function paletteStep(action) {
        settle();
        const before = PaintTools.copy(picture), old = table;
        action();
        keep(before, PaintTools.whole(picture), area, old);
        show(PaintTools.whole(picture));
        survey(true);
      }

      // The colour field gives many colours while the mouse moves, and all of them are one step.
      function changeEntry(isLast) {
        if (!live) {
          if (isBusy() || !table.list[lead] || isFree(lead)) return;
          settle();
          live = { before: PaintTools.copy(picture), table, counts, waiting: 0 };
          preview = {};
          update();
        }
        const run = () => {
          live.waiting = 0;
          picture = PaintTools.copy(live.before);
          ({ table, counts } = live);
          const next = rgb(field('entry').value);
          recolour(table.list.map((colour, i) => i === lead ? next : colour));
          show(PaintTools.whole(picture));
          showPalette();
        };
        if (!isLast) {
          live.waiting ||= setTimeout(run, 40);
          return;
        }
        clearTimeout(live.waiting);
        run();
        const { before, table: old } = live, key = PaintTools.keyOf(table.list[lead]), same = table.list.findIndex((colour, i) => i >= first && i !== lead && PaintTools.keyOf(colour) === key);
        preview = live = null;
        keep(before, PaintTools.whole(picture), area, old);
        setColour(table.list[lead]);
        if (same >= 0) status(`Colour ${same} is the same now, so their pixels can no longer be told apart. Undo takes it back.`);
        update();
        survey(true);
      }

      // Puts colours from elsewhere at the places of the palette. In a PCX the places that are left get a colour that is already there.
      function placed(colours) {
        if (!isIndexed) return colours;
        const own = colours.length === ALL ? colours.slice(first) : colours.slice(0, ALL - first);
        return [...table.list.slice(0, first), ...own, ...Array.from({ length: ALL - first - own.length }, () => own.at(-1))];
      }

      function snapTo(colours, mix) {
        paletteStep(() => {
          table = { list: placed(colours), base: null };
          PaintTools.snap(picture, table.list, first, undefined, mix);
        });
        chosen = new Set();
      }

      async function loadPalette(file) {
        try {
          const colours = ImageTools.readPalette(new Uint8Array(await file.arrayBuffer()));
          if (isBusy() || !dialog.open) return;
          settle();
          ask([{ key: 'way', label: `${file.name} has ${colours.length} colours.`, choices: [['near', 'Every pixel gets the nearest one'], ['number', 'Each one takes the place of the colour with the same number']] }, { key: 'mix', label: 'Mix pixels for shades between', type: 'checkbox' }], ({ way, mix }) => {
            if (way === 'near') return void snapTo(colours, mix);
            const next = placed(colours);
            // A short file only changes the first colours.
            paletteStep(() => recolour(table.list.map((colour, i) => i < first || i >= first + colours.length ? colour : next[i])));
          });
        } catch (error) {
          status(error.message);
        }
      }

      function showCommon() {
        find('.paintColours').replaceChildren(...(palette ?? PaintTools.common(picture, 40)).map(item => {
          const swatch = Object.assign(document.createElement('button'), { type: 'button', title: item.title ?? item.join(', '), ariaLabel: item.title ?? item.join(', '), onclick: () => setColour(item) });
          swatch.dataset.colour = swatch.style.backgroundColor = hex(item);
          return swatch;
        }));
      }

      // Painting
      function begin(kind, at) {
        drag = { kind, at, last: at, before: PaintTools.copy(picture), layer: { width: picture.width, height: picture.height, mask: new Uint8Array(picture.width * picture.height) }, changed: null };
      }

      const paintWith = () => ({ colour: tool === 'eraser' ? null : colour(), strength: strength(), area, ground });

      function put(box) {
        if (tool !== 'clone') PaintTools.paint(picture, drag.before, drag.layer.mask, box, paintWith());
        else copyFrom(box);
        drag.changed = PaintTools.join(drag.changed, box);
        show(box);
      }

      // The copy brush paints what is at the same distance from the first place in the picture as it was before.
      function copyFrom(box) {
        const { before, layer: { mask } } = drag, [dx, dy] = source.offset, { width, height, data } = picture;
        for (let y = box.y; y < box.y + box.height; y++) for (let x = box.x; x < box.x + box.width; x++) {
          const at = y * width + x, sx = x + dx, sy = y + dy;
          for (let k = 0; k < 4; k++) data[at * 4 + k] = before.data[at * 4 + k];
          if (!mask[at] || !PaintTools.isIn(area, x, y) || sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
          const much = mask[at] / 255 * strength(), from = (sy * width + sx) * 4;
          for (let k = 0; k < 4; k++) data[at * 4 + k] = before.data[at * 4 + k] * (1 - much) + before.data[from + k] * much;
        }
      }

      function brushTo(from, to) {
        const draw = (a, b) => put(PaintTools.line(drag.layer, a, b, Number(field('size').value), edge()));
        draw(from, to);
        if (field('mirror').checked && USES[tool].includes('mirror')) draw(...[from, to].map(([x, y]) => [picture.width - x, y]));
      }

      function straight([ax, ay], [bx, by], isBox) {
        const dx = bx - ax, dy = by - ay;
        if (isBox) {
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          return [ax + side * (Math.sign(dx) || 1), ay + side * (Math.sign(dy) || 1)];
        }
        const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4, far = Math.max(Math.abs(dx), Math.abs(dy)), cos = Math.round(Math.cos(angle) * 2) / 2, sin = Math.round(Math.sin(angle) * 2) / 2;
        return [ax + Math.sign(cos) * far, ay + Math.sign(sin) * far];
      }

      // Shapes are drawn again from the start for every place of the mouse.
      function shapeTo(at, isStraight) {
        const to = isStraight ? straight(drag.at, at, tool !== 'line') : at, old = drag.now;
        drag.layer.mask.fill(0);
        drag.now = tool === 'line' ? PaintTools.line(drag.layer, drag.at, to, Number(field('size').value), edge()) : PaintTools.shape(drag.layer, tool, PaintTools.boxBetween(drag.at, to), field('filled').checked ? 0 : Number(field('size').value), edge());
        put(old ? PaintTools.join(old, drag.now) : drag.now);
      }

      function fill([x, y]) {
        const { mask, box } = PaintTools.similar(picture, x, y, Number(field('likeness').value), field('everywhere').checked, area), before = PaintTools.copy(picture);
        PaintTools.paint(picture, before, mask, box, paintWith());
        keep(before, box);
        show(box);
      }

      function wand([x, y], isMore) {
        const { mask, box } = PaintTools.similar(picture, x, y, Number(field('likeness').value), field('everywhere').checked), all = isMore ? PaintTools.join(area, box) : box, both = new Uint8Array(all.width * all.height);
        for (let row = 0, i = 0; row < all.height; row++) for (let column = 0; column < all.width; column++, i++) both[i] = mask[(row + all.y) * picture.width + column + all.x] || isMore && area && PaintTools.isIn(area, column + all.x, row + all.y) ? 255 : 0;
        choose({ ...all, mask: both });
      }

      function takeColour([x, y]) {
        const i = (y * picture.width + x) * 4, { data } = picture;
        if (!data[i + 3]) return status('This pixel is see-through');
        setColour([data[i], data[i + 1], data[i + 2]]);
      }

      function setColour(next) {
        if (isStrict()) next = PaintTools.nearestIn(table.list, first)(...next);
        field('colour').value = field('code').value = hex(next);
        dialog.querySelectorAll('.paintColours button').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.colour === field('colour').value)));
        const known = palette?.find(item => hex(item) === field('colour').value);
        status(known?.title ?? '');
      }

      function writeText([x, y]) {
        const lines = field('text').value.split('\n'), letters = Math.max(4, Math.min(400, Number(field('letters').value) || 32)), pad = Math.ceil(letters / 3), font = `${field('bold').checked ? 'bold ' : ''}${letters}px ${field('font').value}`;
        if (!field('text').value.trim()) return status('Type the text first.');
        const measure = document.createElement('canvas').getContext('2d');
        measure.font = font;
        const width = Math.min(MOST, Math.ceil(Math.max(...lines.map(line => measure.measureText(line).width))) + pad * 2), height = Math.min(MOST, Math.ceil(lines.length * letters * 1.2) + pad), sheet = Object.assign(document.createElement('canvas'), { width, height }), pen = sheet.getContext('2d');
        pen.font = font;
        pen.textBaseline = 'top';
        lines.forEach((line, i) => pen.fillText(line, pad, pad / 2 + i * letters * 1.2));
        const { data } = pen.getImageData(0, 0, width, height), [red, green, blue] = colour();
        for (let i = 0; i < data.length; i += 4) data.set([red, green, blue, edge() === 'sharp' ? data[i + 3] > 110 ? 255 : 0 : data[i + 3]], i);
        add({ width, height, data }, x - pad, y - height / 2);
        status('Drag the text to its place. Click outside of it to keep it there.');
      }

      // The mouse
      const placeOf = event => {
        const { left, top } = canvas.getBoundingClientRect();
        return [camera.x + (event.clientX - left) / camera.zoom, camera.y + (event.clientY - top) / camera.zoom];
      };
      const inPicture = ([x, y]) => x >= 0 && y >= 0 && x < picture.width && y < picture.height;

      function press(event) {
        if (preview || drag) return;
        event.preventDefault();
        canvas.focus({ preventScroll: true });
        canvas.setPointerCapture(event.pointerId);
        const at = placeOf(event), pixel = at.map(Math.floor);
        if (event.button) {
          drag = { kind: 'pan', x: event.clientX, y: event.clientY, from: { ...camera } };
          return;
        }
        if (float) {
          if (PaintTools.isIn({ x: float.x, y: float.y, width: float.width, height: float.height }, ...pixel)) {
            drag = { kind: 'move', at, from: [float.x, float.y] };
            return;
          }
          settle();
          if (tool === 'select' || tool === 'text') return;
        }
        if (event.altKey || tool === 'pick') return inPicture(at) && takeColour(pixel);
        if (tool === 'select') {
          if (area && PaintTools.isIn(area, ...pixel)) {
            lift(event.ctrlKey);
            drag = { kind: 'move', at, from: [float.x, float.y] };
          } else {
            choose(null);
            drag = { kind: 'select', at, box: { x: 0, y: 0, width: 0, height: 0 } };
          }
          return;
        }
        if (tool === 'text') return writeText(at);
        if (['fill', 'wand'].includes(tool)) {
          if (!inPicture(at)) return tool === 'wand' && choose(null);
          return tool === 'fill' ? fill(pixel) : wand(pixel, event.shiftKey);
        }
        if (tool === 'clone') {
          if (event.ctrlKey) {
            source = { at };
            status('Now paint where the copy should be.');
            return refresh();
          }
          if (!source) return status('Hold Ctrl and click on what you want to copy first.');
          source.offset ??= source.at.map((value, i) => Math.floor(value) - pixel[i]);
        }
        const isShape = ['line', 'rectangle', 'ellipse'].includes(tool);
        begin(isShape ? 'shape' : 'stroke', at);
        if (isShape) shapeTo(at, false);
        else brushTo(event.shiftKey && last ? last : at, at);
        last = at;
      }

      function move(event) {
        const at = hover = placeOf(event), pixel = at.map(Math.floor);
        find('.paintPlace').textContent = inPicture(at) ? placeText(pixel) : '';
        if (!drag) {
          canvas.style.cursor = float && PaintTools.isIn({ x: float.x, y: float.y, width: float.width, height: float.height }, ...pixel) || tool === 'select' && area && PaintTools.isIn(area, ...pixel) ? 'move' : 'crosshair';
          return refresh();
        }
        if (drag.kind === 'pan') Object.assign(camera, { x: drag.from.x - (event.clientX - drag.x) / camera.zoom, y: drag.from.y - (event.clientY - drag.y) / camera.zoom });
        else if (drag.kind === 'move') Object.assign(float, { x: Math.round(drag.from[0] + at[0] - drag.at[0]), y: Math.round(drag.from[1] + at[1] - drag.at[1]) });
        else if (drag.kind === 'select') drag.box = Math.hypot(at[0] - drag.at[0], at[1] - drag.at[1]) * camera.zoom < 3 ? { x: 0, y: 0, width: 0, height: 0 } : PaintTools.meet(PaintTools.whole(picture), PaintTools.boxBetween(drag.at, event.shiftKey ? straight(drag.at, at, true) : at));
        else if (drag.kind === 'shape') shapeTo(at, event.shiftKey);
        else {
          brushTo(drag.last, at);
          drag.last = last = at;
        }
        refresh();
      }

      function release() {
        if (!drag) return;
        const { kind, before, changed, box } = drag;
        drag = null;
        if (kind === 'select') choose(box);
        else if (changed) keep(before, changed);
        refresh();
      }

      // Lets go without keeping what was drawn.
      function drop() {
        const { kind, before, from } = drag;
        drag = null;
        if (kind === 'move') [float.x, float.y] = from;
        if (before) {
          picture = before;
          show(PaintTools.whole(picture));
        }
        refresh();
      }

      function placeText([x, y]) {
        const i = (y * picture.width + x) * 4, [red, green, blue, alpha] = picture.data.subarray(i, i + 4), text = `${x}, ${y} · ${alpha ? `${red}, ${green}, ${blue}` : 'see-through'}${alpha && alpha < 255 ? `, ${Math.round(alpha / 2.55)}% solid` : ''}`;
        const known = palette?.find(item => item[0] === red && item[1] === green && item[2] === blue);
        if (known?.title) return `${text} · ${known.title}`;
        const number = isIndexed && alpha ? ownerOf().get(red << 16 | green << 8 | blue) : undefined;
        return number === undefined ? text : `${text} · colour ${number}`;
      }

      // Settings under the buttons for one change, such as adjusting colours. "apply" gets the values, and with "live" it also shows them at once.
      function ask(fields, apply, { live = false, done = 'Use' } = {}) {
        closePanel();
        const inputs = {}, back = PaintTools.copy(picture), backTable = table, backCounts = counts, values = () => Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.type === 'checkbox' ? input.checked : input.type === 'range' || input.type === 'number' ? Number(input.value) : input.value]));
        let waiting = 0;
        const run = () => {
          clearTimeout(waiting);
          waiting = 0;
          picture = PaintTools.copy(back);
          table = backTable;
          counts = backCounts;
          apply(values());
          show(PaintTools.whole(picture));
          if (table !== backTable) showPalette();
        };
        panel.replaceChildren(...fields.map(({ key, label, choices, ...options }) => {
          const line = document.createElement('label'), input = inputs[key] = document.createElement(choices ? 'select' : 'input');
          if (choices) input.append(...choices.map(([value, text]) => new Option(text, value)));
          Object.assign(input, options);
          line.append(...input.type === 'checkbox' ? [input, ` ${label}`] : [`${label} `, input]);
          if (input.type === 'range') {
            const value = document.createElement('output');
            line.append(value);
            input.addEventListener('input', () => { value.textContent = input.value; });
            value.textContent = input.value;
          }
          if (live) input.addEventListener('input', () => { waiting ||= setTimeout(run, 40); });
          return line;
        }), Object.assign(document.createElement('button'), { type: 'submit', textContent: done }), Object.assign(document.createElement('button'), { type: 'button', textContent: 'Cancel', onclick: () => closePanel() }));
        preview = { back: live ? back : null, table: backTable, counts: backCounts, stop: () => clearTimeout(waiting) };
        panel.onsubmit = event => {
          event.preventDefault();
          if (live) {
            run();
            const next = picture, nextTable = table;
            preview = null;
            picture = back;
            table = backTable;
            counts = backCounts;
            closePanel();
            if (nextTable !== backTable) paletteStep(() => { picture = next; table = nextTable; });
            else if (!next.data.every((value, i) => value === back.data[i])) replace(next, area ?? undefined);
          } else if (apply(values()) !== false) closePanel();
        };
        panel.hidden = false;
        update();
        panel.querySelector('input, select')?.focus();
        refresh();
      }

      function closePanel() {
        if (preview?.back) {
          preview.stop();
          picture = preview.back;
          ({ table, counts } = preview);
          show(PaintTools.whole(picture));
        }
        preview = null;
        panel.hidden = true;
        panel.replaceChildren();
        update();
        refresh();
      }

      // Changes only the selected pixels, or everything without a selection.
      function changeColours(change) {
        const box = area ?? PaintTools.whole(picture), next = change(PaintTools.cut(picture, box));
        for (let y = 0, i = 0; y < box.height; y++) for (let x = 0; x < box.width; x++, i += 4) if (PaintTools.isIn(area, box.x + x, box.y + y)) picture.data.set(next.data.subarray(i, i + 4), ((box.y + y) * picture.width + box.x + x) * 4);
        return box;
      }

      // Flips and turns the moved part, the selection, or else the whole picture.
      function rearrange(change) {
        if (!float && !area) return replace(change(picture));
        if (!float) lift();
        setPiece(change(float.piece));
        float.first = float.piece;
      }

      function copyPart() {
        const piece = float ? float.piece : pieceOf(area ?? PaintTools.whole(picture));
        clipboard = { piece: PaintTools.copy(piece), x: float?.x ?? area?.x ?? 0, y: float?.y ?? area?.y ?? 0 };
        // Other programs get it as PNG, when the browser allows that.
        toCanvas(piece).toBlob(blob => { try { navigator.clipboard?.write([new ClipboardItem({ 'image/png': blob })]).catch(() => {}); } catch { /* This browser cannot copy pictures. */ } });
        update();
        status(`Copied ${size(piece)}`);
      }

      function clearPart() {
        if (float) {
          const { before, hole } = float;
          float = null;
          keep(before, hole);
          update();
          return refresh();
        }
        if (!area) return status('Select a part first.');
        const before = PaintTools.copy(picture);
        erase(area);
        keep(before, area);
        show(area);
      }

      function pastePiece(piece = clipboard?.piece, at = clipboard) {
        if (!piece) return status('Nothing was copied yet.');
        const seen = { x: Math.max(0, camera.x), y: Math.max(0, camera.y) }, isSeen = at && at.x < picture.width && at.y < picture.height && at.x >= seen.x - 1 && at.y >= seen.y - 1;
        add(PaintTools.copy(piece), isSeen ? at.x : seen.x, isSeen ? at.y : seen.y);
        status(`Drag it to its place. Click outside of it to keep it there.${piece.width > picture.width || piece.height > picture.height ? ' It is larger than the picture.' : ''}`);
      }

      // Ctrl+V brings what any program copied. A picture from this window is taken from here, because it is exact.
      async function pasteEvent(event) {
        if (event.target.matches('input, textarea') || isBusy()) return;
        event.preventDefault();
        const data = [...event.clipboardData.files].find(({ type }) => type.startsWith('image/'));
        if (!data) return pastePiece();
        try {
          const bitmap = await createImageBitmap(data, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), sheet = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
          if (clipboard?.piece.width === bitmap.width && clipboard.piece.height === bitmap.height) return pastePiece();
          sheet.drawImage(bitmap, 0, 0);
          pastePiece(sheet.getImageData(0, 0, bitmap.width, bitmap.height), null);
        } catch (error) {
          status(`It could not be pasted. ${error.message}`);
        }
      }

      function scalePart() {
        if (!float) lift();
        const { first } = float;
        ask([{ key: 'width', label: 'Width', type: 'number', min: 1, max: MOST, value: float.width }, { key: 'height', label: 'Height', type: 'number', min: 1, max: MOST, value: float.height }, { key: 'even', label: 'Keep the proportions', type: 'checkbox', checked: true }, { key: 'smooth', label: 'Smooth', type: 'checkbox', checked: !palette, disabled: Boolean(palette) }], ({ width, height, smooth }) => {
          if (![width, height].every(side => Number.isInteger(side) && side > 0 && side <= MOST)) return status(`Width and height must be whole numbers from 1 to ${MOST}.`), false;
          setPiece(ImageTools.resize(first, width, height, smooth));
        });
        const [width, height, even] = panel.querySelectorAll('input'), follow = (from, to, times) => () => { if (even.checked && from.value > 0) to.value = Math.max(1, Math.round(from.value * times)); };
        width.addEventListener('input', follow(width, height, first.height / first.width));
        height.addEventListener('input', follow(height, width, first.width / first.height));
      }

      const DO = {
        undo: () => step(true), redo: () => step(false), fit, in: () => zoomBy(1.5), out: () => zoomBy(1 / 1.5),
        all: () => { settle(); setTool('select'); choose(PaintTools.whole(picture)); }, none: () => { settle(); choose(null); },
        copy: copyPart, cut: () => { copyPart(); if (float || area) clearPart(); else { choose(PaintTools.whole(picture)); clearPart(); } }, paste: () => pastePiece(), clear: clearPart,
        crop: () => { settle(); if (area) replace(PaintTools.cut(picture, area)); },
        flip: () => rearrange(part => PaintTools.flip(part)), flop: () => rearrange(part => PaintTools.flip(part, true)), left: () => rearrange(part => PaintTools.turn(part, true)), right: () => rearrange(part => PaintTools.turn(part)),
        scale: scalePart,
        canvas: () => {
          settle();
          ask([['left', 'Left'], ['right', 'Right'], ['top', 'Top'], ['bottom', 'Bottom']].map(([key, label]) => ({ key, label, type: 'number', step: 1, value: 0, title: 'Pixels. A number below 0 cuts off.' })), ({ left, right, top, bottom }) => {
            const box = { x: -left, y: -top, width: picture.width + left + right, height: picture.height + top + bottom };
            if (![left, right, top, bottom].every(Number.isInteger) || Math.min(box.width, box.height) < 1 || Math.max(box.width, box.height) > MOST) return status(`Use whole numbers. The picture must be from 1 to ${MOST} pixels wide and high.`), false;
            if (left || right || top || bottom) replace(PaintTools.cut(picture, box, ground ?? undefined));
          });
        },
        adjust: () => {
          settle();
          ask([['brightness', 'Brightness', 100], ['contrast', 'Contrast', 100], ['saturation', 'Colour', 100], ['hue', 'Hue', 180]].map(([key, label, most]) => ({ key, label, type: 'range', min: -most, max: most, value: 0 })), values => changeColours(part => PaintTools.adjust(part, values)), { live: true });
        },
        swap: () => {
          settle();
          ask([{ key: 'from', label: 'From', type: 'color', value: field('colour').value }, { key: 'to', label: 'To', type: 'color', value: field('colour').value }, ...ground ? [] : [{ key: 'clear', label: 'Make it see-through', type: 'checkbox' }], { key: 'likeness', label: 'Also other shades', type: 'range', min: 0, max: 100, value: palette ? 0 : 10 }], ({ from, to, clear, likeness }) => changeColours(part => {
            const old = rgb(from), next = rgb(to), most = likeness * 2.55, { data } = part;
            for (let i = 0; i < data.length; i += 4) {
              if (!data[i + 3] || old.some((value, k) => Math.abs(data[i + k] - value) > most)) continue;
              if (clear) data[i + 3] = 0;
              // Darker and lighter shades of the old colour stay darker and lighter.
              else next.forEach((value, k) => { data[i + k] = palette ? value : value + data[i + k] - old[k]; });
            }
            return part;
          }), { live: true });
        },
        palette: () => {
          // The panel takes room from the picture. When all of it could be seen, that stays so.
          const [left, top, wide, high] = box(PaintTools.whole(picture)), isWhole = left >= 0 && top >= 0 && left + wide <= canvas.clientWidth + 1 && top + high <= canvas.clientHeight + 1;
          showsPalette = !showsPalette;
          find('.paintPalette').hidden = !showsPalette;
          button('palette').setAttribute('aria-pressed', String(showsPalette));
          showPalette();
          survey(true);
          if (isWhole) fit();
          else refresh();
        },
        shades: () => {
          settle();
          const picked = chosen.size > 1 ? [...chosen] : table.list.map((_, i) => i).filter(i => !isFree(i)), old = table.list;
          status(chosen.size > 1 ? `Changes the ${chosen.size} selected colours` : 'Changes all colours. Hold Shift or Ctrl and click in the palette to select only some.');
          ask([['brightness', 'Brightness', 100], ['contrast', 'Contrast', 100], ['saturation', 'Colour', 100], ['hue', 'Hue', 180]].map(([key, label, most]) => ({ key, label, type: 'range', min: -most, max: most, value: 0 })), values => {
            const { data } = PaintTools.adjust({ width: picked.length, height: 1, data: Uint8ClampedArray.from(picked.flatMap(i => [...old[i], 255])) }, values), list = old.slice();
            picked.forEach((i, k) => { list[i] = [...data.subarray(k * 4, k * 4 + 3)]; });
            recolour(list);
          }, { live: true });
        },
        steps: () => {
          const picked = [...chosen].sort((a, b) => a - b), [from, to] = [table.list[picked[0]], table.list[picked.at(-1)]], list = table.list.slice();
          picked.forEach((i, k) => { list[i] = from.map((value, c) => Math.round(value + (to[c] - value) * k / (picked.length - 1))); });
          paletteStep(() => recolour(list));
        },
        pixels: () => {
          settle();
          const found = PaintTools.withColours(picture, (chosen.size ? [...chosen] : [lead]).filter(i => !isFree(i)).map(i => table.list[i]));
          if (!found) return status('No pixel has this colour.');
          setTool('select');
          choose(found);
        },
        fewer: () => {
          settle();
          const most = ALL - first;
          ask([{ key: 'count', label: 'Number of colours', type: 'number', min: 2, max: most, value: Math.min(most, Math.max(2, Math.ceil(counts.size / 2))) }, { key: 'mix', label: 'Mix pixels for shades between', type: 'checkbox' }], ({ count, mix }) => {
            if (!Number.isInteger(count) || count < 2 || count > most) return status(`Use a whole number from 2 to ${most}.`), false;
            const colours = ImageTools.reduce(picture, count);
            if (!colours.length) return status('The picture is empty.'), false;
            snapTo(PaintTools.inOrder(colours), mix);
          });
        },
        loadPalette: () => {
          const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.pal,.gpl,.act,.hex,.txt,.pcx' });
          input.onchange = () => input.files[0] && loadPalette(input.files[0]);
          input.click();
        },
        savePalette: () => {
          const url = URL.createObjectURL(new Blob([ImageTools.writePalette(table.list)])), link = Object.assign(document.createElement('a'), { href: url, download: `${title.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_')}.pal` });
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          status(`Saved ${link.download}`);
        },
        use: () => {
          if (preview) return status('Finish the change above the picture first.');
          settle();
          result = past.length ? { ...picture, ...isIndexed ? { palette: Uint8Array.from(table.list.flat()) } : {}, recolours: table?.base ? PaintTools.changesOf(table.base, table.list, first) : [] } : null;
          dialog.close();
        },
        cancel: () => { if (!past.length && !float || confirm('Close without using your changes?')) dialog.close(); }
      };

      function setTool(next) {
        tool = next;
        dialog.querySelectorAll('.paintTools button').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.tool === next)));
        dialog.querySelectorAll('[data-use]').forEach(item => { item.hidden = !USES[next].includes(item.dataset.use) || palette && ['edge', 'strength'].includes(item.dataset.use); });
        find('.paintHint').textContent = HINTS[next];
        refresh();
      }

      function chooseTool(next) {
        if (isBusy()) return;
        if (next !== 'select') settle();
        setTool(next);
        canvas.focus({ preventScroll: true });
      }

      function update() {
        const waits = Boolean(preview);
        dialog.querySelectorAll('.paintMain [data-do], .paintTools button, .paintPalette [data-do]').forEach(item => { item.disabled = waits && !['fit', 'in', 'out'].includes(item.dataset.do); });
        field('effect').disabled = waits || Boolean(palette);
        showPalette();
        if (waits) return;
        button('undo').disabled = !past.length && !float;
        button('redo').disabled = !future.length || Boolean(float);
        button('none').disabled = !area && !float;
        button('clear').disabled = !area && !float;
        button('crop').disabled = !area;
        button('paste').disabled = !clipboard;
        button('adjust').disabled = Boolean(palette);
      }

      function pressKey(event) {
        event.stopPropagation();
        const key = event.key.toLowerCase(), command = event.ctrlKey || event.metaKey, isTyping = event.target.matches('textarea, select, input:not([type="range"], [type="checkbox"], [type="color"])');
        const run = action => { event.preventDefault(); if (!isBusy()) DO[action](); };
        if (key === 'escape') {
          event.preventDefault();
          if (drag) return drop();
          if (preview) return closePanel();
          if (float || area) return DO.none();
          return DO.cancel();
        }
        if (command && key === 'enter') return run('use');
        if (isTyping) return;
        if (command) {
          const action = { z: event.shiftKey ? 'redo' : 'undo', y: 'redo', a: 'all', c: 'copy', x: 'cut' }[key];
          if (action) run(action);
          else if (['s', 'f', 'd'].includes(key)) event.preventDefault();
          return;
        }
        if (event.altKey) return;
        if (key === 'delete' || key === 'backspace') return run('clear');
        if (key === 'enter' && float) {
          event.preventDefault();
          return isBusy() || settle();
        }
        const way = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[key];
        if (way && event.target === canvas && !isBusy()) {
          event.preventDefault();
          if (!float && !area) return;
          if (!float) lift();
          float.x += way[0] * (event.shiftKey ? 10 : 1);
          float.y += way[1] * (event.shiftKey ? 10 : 1);
          return refresh();
        }
        if (key === '+' || key === '-') return run(key === '+' ? 'in' : 'out');
        if (key === '[' || key === ']') {
          field('size').value = Number(field('size').value) + (key === '[' ? -1 : 1);
          return showValues();
        }
        if (key === 'p' && !palette) return run('palette');
        const next = TOOLS.find(([, , letter]) => letter === key);
        if (next) chooseTool(next[0]);
      }

      function showValues() {
        dialog.querySelectorAll('.paintSide input[type="range"]').forEach(input => { input.parentElement.querySelector('output').textContent = input.name === 'size' ? input.value : `${input.value}%`; });
        refresh();
      }

      // Starting
      find('h1').textContent = `Edit ${title}`;
      find('.paintNote').textContent = note;
      find('.paintTools').append(...TOOLS.map(([name, text, letter]) => {
        const item = Object.assign(document.createElement('button'), { type: 'button', textContent: text, title: letter.toUpperCase(), onclick: () => chooseTool(name) });
        item.dataset.tool = name;
        return item;
      }));
      field('font').append(...['Trebuchet MS', 'Arial', 'Arial Black', 'Comic Sans MS', 'Courier New', 'Georgia', 'Impact', 'Times New Roman', 'Verdana'].map(name => new Option(name, `"${name}"`)));
      showCommon();
      if (settings) Object.entries(settings).forEach(([name, value]) => { field(name)[typeof value === 'boolean' ? 'checked' : 'value'] = value; });
      if (palette) {
        field('colour').disabled = field('code').disabled = true;
        setColour(palette[0]);
        button('swap').hidden = button('adjust').hidden = button('palette').hidden = field('effect').hidden = true;
      } else if (showsPalette) {
        find('.paintPalette').hidden = false;
        button('palette').setAttribute('aria-pressed', 'true');
        survey(true);
      }
      field('code').value = field('colour').value;
      dialog.addEventListener('click', event => {
        const name = event.target.closest('[data-do]')?.dataset.do;
        if (name) DO[name]();
      });
      field('effect').onchange = () => {
        const name = field('effect').value;
        field('effect').value = '';
        settle();
        const before = PaintTools.copy(picture), box = changeColours(PaintTools[name]);
        keep(before, box);
        show(box);
      };
      dialog.querySelectorAll('.paintSide input[type="range"]').forEach(input => input.addEventListener('input', showValues));
      field('colour').addEventListener('input', () => setColour(rgb(field('colour').value)));
      field('code').addEventListener('change', () => {
        const code = codeOf(field('code').value);
        if (code) setColour(rgb(code));
        else field('code').value = field('colour').value;
      });
      find('.paletteGrid').addEventListener('click', pickEntry);
      field('entry').addEventListener('input', () => changeEntry(false));
      field('entry').addEventListener('change', () => changeEntry(true));
      field('entryCode').addEventListener('change', () => {
        const code = codeOf(field('entryCode').value);
        if (!code) return showPalette();
        field('entry').value = code;
        changeEntry(true);
      });
      field('strict').onchange = () => setColour(colour());
      field('grid').onchange = refresh;
      canvas.addEventListener('pointerdown', press);
      canvas.addEventListener('pointermove', move);
      canvas.addEventListener('pointerup', release);
      canvas.addEventListener('pointercancel', () => drag && drop());
      canvas.addEventListener('pointerleave', () => { hover = null; find('.paintPlace').textContent = ''; refresh(); });
      canvas.addEventListener('contextmenu', event => event.preventDefault());
      canvas.addEventListener('wheel', event => {
        event.preventDefault();
        const { left, top } = canvas.getBoundingClientRect();
        zoomBy(Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) / 300), event.clientX - left, event.clientY - top);
      }, { passive: false });
      dialog.addEventListener('keydown', pressKey);
      dialog.addEventListener('cancel', event => event.preventDefault());
      document.addEventListener('paste', pasteEvent);
      const watch = new ResizeObserver(refresh);
      watch.observe(canvas);
      dialog.addEventListener('close', () => {
        document.removeEventListener('paste', pasteEvent);
        watch.disconnect();
        clearTimeout(surveying);
        settings = Object.fromEntries(['size', 'edge', 'strength', 'likeness', 'everywhere', 'filled', 'mirror', 'font', 'letters', 'bold'].map(name => [name, field(name).type === 'checkbox' ? field(name).checked : field(name).value]));
        dialog.remove();
        resolve(result);
      }, { once: true });
      document.body.append(dialog);
      dialog.showModal();
      setTool('brush');
      showValues();
      update();
      fit();
      canvas.focus({ preventScroll: true });
    });
  }

  return { open };
})();
