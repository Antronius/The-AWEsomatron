// The window where the outline of a letter is changed. FontOutline.open gives the new glyph, or null when nothing was changed.
const FontOutline = (() => {
  const PAGE = `
    <header><h1></h1><span class="outlinePlace"></span></header>
    <div class="tools">
      <button type="button" name="undo" title="Ctrl+Z">Undo</button><button type="button" name="redo" title="Ctrl+Y">Redo</button>
      <button type="button" name="all" title="Ctrl+A">Select all</button>
      <button type="button" name="bend" title="Makes the lines after the selected points straight or round">Straight / round</button>
      <button type="button" name="remove" title="Delete">Delete points</button>
      <button type="button" name="removeShape">Delete shape</button>
      <select name="add" aria-label="Add a shape"><option value="">Add a shape...</option><option value="box">Box</option><option value="circle">Circle</option><option value="boxHole">Box as a hole</option><option value="circleHole">Circle as a hole</option></select>
      <button type="button" name="flipX">Mirror</button><button type="button" name="flipY">Upside down</button>
      <button type="button" name="hole" title="Changes the direction of the shape, which decides if it is a hole">Hole / solid</button>
      <label>Turn <input type="number" name="turn" min="-360" max="360" value="15"></label><button type="button" name="turnUse">Turn</button>
      <label>Size % <input type="number" name="scale" min="5" max="1000" value="110"></label><button type="button" name="scaleUse">Resize</button>
      <label>Width <input type="number" name="advance" min="0" max="20000"></label>
      <label><input type="checkbox" name="snap"> Snap to 10</label>
    </div>
    <canvas tabindex="0" aria-label="Outline of the letter"></canvas>
    <p>Drag the points, or drag in an empty place to select several. Shift adds to the selection. Double-click a line for a new point. Round points bend the line. The arrow keys move the selected points, and the mouse wheel zooms. The blue line on the right is where the next letter starts.</p>
    <div class="tools"><button type="button" name="use">Use this letter</button><button type="button" name="cancel">Cancel</button></div>`;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const at = (contour, i) => contour[(i + contour.length) % contour.length];
  // The bending points between the point on the line at "i" and the next one.
  function bendsAfter(contour, i) {
    const list = [];
    for (let k = 1; k < contour.length && !at(contour, i + k).on; k++) list.push((i + k) % contour.length);
    return list;
  }
  const mix = (a, b, part) => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part });

  function pointOn(points, t) {
    while (points.length > 1) points = points.slice(1).map((point, i) => mix(points[i], point, t));
    return points[0];
  }

  // Splits the piece after point "i" at "t" into two that have the same shape.
  function split(contour, i, t) {
    const bends = bendsAfter(contour, i), points = [contour[i], ...bends.map(k => contour[k]), at(contour, i + bends.length + 1)], left = [], right = [];
    for (let list = points; list.length; list = list.slice(1).map((point, k) => mix(list[k], point, t))) {
      left.push(list[0]);
      right.unshift(list.at(-1));
    }
    const fresh = [...left.slice(1, -1).map(p => ({ x: p.x, y: p.y, on: false })), { ...left.at(-1), on: true }, ...right.slice(1, -1).map(p => ({ x: p.x, y: p.y, on: false }))];
    const keep = contour.filter((_, k) => !bends.includes(k)), place = keep.indexOf(contour[i]);
    return [...keep.slice(0, place + 1), ...fresh, ...keep.slice(place + 1)];
  }

  // Takes away points. Without its bending points a line is straight, and without a point on the line its two pieces become one.
  function without(contour, gone, isCubic) {
    let list = contour;
    for (const point of gone.filter(({ on }) => !on)) {
      const i = list.indexOf(point);
      if (i < 0) continue;
      let start = i;
      while (!at(list, start).on) start--;
      const bends = bendsAfter(list, (start + list.length) % list.length);
      list = list.filter((_, k) => !bends.includes(k));
    }
    for (const point of gone.filter(({ on }) => on)) {
      const i = list.indexOf(point);
      if (i < 0) continue;
      let before = i - 1;
      while (before > i - list.length && !at(list, before).on) before--;
      const from = (before + list.length) % list.length, first = bendsAfter(list, from).map(k => list[k]), second = bendsAfter(list, i).map(k => list[k]), kept = !first.length ? second : !second.length ? first : isCubic ? [first[0], second[1]] : [first[0]];
      list = list.filter(item => item !== point && (kept.includes(item) || !first.includes(item) && !second.includes(item)));
    }
    const firstOn = list.findIndex(({ on }) => on);
    return list.filter(({ on }) => on).length < 2 ? [] : [...list.slice(firstOn), ...list.slice(0, firstOn)];
  }

  function shape(kind, isCubic, [left, bottom, right, top]) {
    const cx = (left + right) / 2, cy = (bottom + top) / 2, rx = (right - left) / 2, ry = (top - bottom) / 2, on = (x, y) => ({ x, y, on: true }), off = (x, y) => ({ x, y, on: false });
    if (kind === 'box') return [on(left, bottom), on(left, top), on(right, top), on(right, bottom)];
    const parts = isCubic ? 4 : 8, step = Math.PI * 2 / parts, far = isCubic ? 0.5523 : 1 / Math.cos(step / 2), out = [];
    for (let i = 0; i < parts; i++) {
      const a = Math.PI / 2 - i * step, b = a - step, place = (angle, length) => [cx + Math.cos(angle) * rx * length, cy + Math.sin(angle) * ry * length];
      out.push(on(...place(a, 1)));
      if (isCubic) out.push(off(cx + (Math.cos(a) + Math.sin(a) * far) * rx, cy + (Math.sin(a) - Math.cos(a) * far) * ry), off(cx + (Math.cos(b) - Math.sin(b) * far) * rx, cy + (Math.sin(b) + Math.cos(b) * far) * ry));
      else out.push(off(...place(a - step / 2, far)));
    }
    return out;
  }

  // "font" has { em, ascent, descent, cubic }.
  function open(glyph, font, title) {
    const dialog = document.createElement('dialog');
    dialog.className = 'outlineDialog';
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = PAGE;
    const find = name => dialog.querySelector(`[name="${name}"]`), canvas = dialog.querySelector('canvas'), context = canvas.getContext('2d');
    dialog.querySelector('h1').textContent = title;
    let now = glyph, chosen = new Set(), past = [], future = [], view = null, drag = null, result = null, moving = null;
    const keyOf = (c, i) => `${c},${i}`, isChosen = (c, i) => chosen.has(keyOf(c, i));
    const toScreen = ({ x, y }) => [view.x + x * view.scale, view.y - y * view.scale], toFont = (x, y) => ({ x: (x - view.x) / view.scale, y: (view.y - y) / view.scale });
    const round = value => find('snap').checked ? Math.round(value / 10) * 10 : Math.round(value);

    function fit() {
      const tall = font.ascent + font.descent, wide = Math.max(now.advance, font.em * 0.5), scale = Math.min(canvas.width / (wide * 1.5), canvas.height / (tall * 1.15));
      view = { scale, x: (canvas.width - now.advance * scale) / 2, y: canvas.height / 2 + (font.ascent - font.descent) / 2 * scale };
    }

    function keep(next) {
      if (same(next, now)) return draw();
      past = [...past.slice(-99), now];
      future = [];
      now = next;
      draw();
    }

    function step(from, to) {
      if (!from.length || drag) return;
      to.push(now);
      now = from.pop();
      chosen.clear();
      draw();
    }

    function draw() {
      const { width, height } = canvas, shown = moving ?? now;
      context.fillStyle = 'rgb(24, 24, 24)';
      context.fillRect(0, 0, width, height);
      const line = (x1, y1, x2, y2, colour) => {
        context.strokeStyle = colour;
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.stroke();
      };
      for (const [y, colour] of [[font.ascent, 'rgb(70, 70, 70)'], [-font.descent, 'rgb(70, 70, 70)'], [0, 'rgb(130, 130, 130)']]) line(0, toScreen({ x: 0, y })[1], width, toScreen({ x: 0, y })[1], colour);
      for (const [x, colour] of [[0, 'rgb(130, 130, 130)'], [shown.advance, 'rgb(90, 150, 255)']]) line(toScreen({ x, y: 0 })[0], 0, toScreen({ x, y: 0 })[0], height, colour);
      const path = FontMake.trace(new Path2D(), shown, font.cubic, view.x, view.y, view.scale);
      context.fillStyle = 'rgba(230, 230, 230, 0.35)';
      context.fill(path);
      context.strokeStyle = 'white';
      context.stroke(path);
      shown.contours.forEach((contour, c) => contour.forEach((point, i) => {
        const [x, y] = toScreen(point);
        if (!point.on) for (const other of [at(contour, i - 1), at(contour, i + 1)]) if (other.on || !font.cubic) line(x, y, ...toScreen(other), 'rgb(110, 110, 110)');
      }));
      shown.contours.forEach((contour, c) => contour.forEach((point, i) => {
        const [x, y] = toScreen(point);
        context.fillStyle = isChosen(c, i) ? 'rgb(255, 180, 60)' : point.on ? 'rgb(120, 200, 255)' : 'rgb(190, 140, 255)';
        context.beginPath();
        if (point.on) context.rect(x - 4, y - 4, 8, 8);
        else context.arc(x, y, 4, 0, Math.PI * 2);
        context.fill();
      }));
      if (drag?.box) {
        context.strokeStyle = 'rgb(255, 180, 60)';
        context.strokeRect(drag.from.x, drag.from.y, drag.to.x - drag.from.x, drag.to.y - drag.from.y);
      }
      find('undo').disabled = !past.length;
      find('redo').disabled = !future.length;
      for (const name of ['bend', 'remove', 'removeShape', 'hole']) find(name).disabled = !chosen.size;
      if (document.activeElement !== find('advance')) find('advance').value = Math.round(shown.advance);
      const only = chosen.size === 1 ? [...chosen][0].split(',') : null, point = only && shown.contours[only[0]]?.[only[1]];
      dialog.querySelector('.outlinePlace').textContent = point ? `${Math.round(point.x)}, ${Math.round(point.y)}` : chosen.size ? `${chosen.size} points selected` : '';
    }

    const mouse = event => {
      const box = canvas.getBoundingClientRect();
      return { x: (event.clientX - box.left) * canvas.width / box.width, y: (event.clientY - box.top) * canvas.height / box.height };
    };
    function pointAt({ x, y }) {
      let best = null, near = 9;
      now.contours.forEach((contour, c) => contour.forEach((point, i) => {
        const [px, py] = toScreen(point), far = Math.hypot(px - x, py - y) - (isChosen(c, i) ? 2 : 0);
        if (far < near) [near, best] = [far, keyOf(c, i)];
      }));
      return best;
    }
    const chosenIn = c => now.contours[c].filter((_, i) => isChosen(c, i)), chosenShapes = () => new Set([...chosen].map(key => Number(key.split(',')[0])));
    // The selected points, or all of them when none are.
    const changePoints = change => ({ ...now, contours: now.contours.map((contour, c) => contour.map((point, i) => !chosen.size || isChosen(c, i) ? { ...point, ...change(point) } : point)) });
    const middle = () => {
      const points = now.contours.flatMap((contour, c) => contour.filter((_, i) => !chosen.size || isChosen(c, i))), box = points.length ? FontFile.boxOf([points]) : [0, 0, 0, 0];
      return { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 };
    };

    canvas.onpointerdown = event => {
      if (event.button === 1 || event.button === 2) {
        drag = { pan: true, from: mouse(event), view };
        canvas.setPointerCapture(event.pointerId);
        return event.preventDefault();
      }
      const from = mouse(event), key = pointAt(from);
      canvas.focus();
      canvas.setPointerCapture(event.pointerId);
      if (key) {
        if (event.shiftKey) chosen.has(key) ? chosen.delete(key) : chosen.add(key);
        else if (!chosen.has(key)) chosen = new Set([key]);
        drag = { from, points: true };
      } else if (Math.abs(from.x - toScreen({ x: now.advance, y: 0 })[0]) < 6) drag = { from, advance: true };
      else {
        if (!event.shiftKey) chosen.clear();
        drag = { from, to: from, box: true, before: new Set(chosen) };
      }
      draw();
    };
    canvas.onpointermove = event => {
      const to = mouse(event);
      if (!drag) return;
      if (drag.pan) view = { ...drag.view, x: drag.view.x + to.x - drag.from.x, y: drag.view.y + to.y - drag.from.y };
      else if (drag.box) {
        drag.to = to;
        chosen = new Set(drag.before);
        const [x1, x2] = [drag.from.x, to.x].sort((a, b) => a - b), [y1, y2] = [drag.from.y, to.y].sort((a, b) => a - b);
        now.contours.forEach((contour, c) => contour.forEach((point, i) => {
          const [x, y] = toScreen(point);
          if (x >= x1 && x <= x2 && y >= y1 && y <= y2) chosen.add(keyOf(c, i));
        }));
      } else if (Math.hypot(to.x - drag.from.x, to.y - drag.from.y) > 2 || moving) {
        let dx = (to.x - drag.from.x) / view.scale, dy = (drag.from.y - to.y) / view.scale;
        if (event.shiftKey && drag.points) Math.abs(dx) > Math.abs(dy) ? dy = 0 : dx = 0;
        moving = drag.advance ? { ...now, advance: Math.max(0, round(now.advance + dx)) } : chosen.size ? changePoints(({ x, y }) => ({ x: round(x + dx), y: round(y + dy) })) : now;
      }
      draw();
    };
    canvas.onpointerup = canvas.onpointercancel = () => {
      const next = moving;
      drag = moving = null;
      if (next) keep(next);
      else draw();
    };
    canvas.oncontextmenu = event => event.preventDefault();
    canvas.ondblclick = event => {
      const place = mouse(event);
      if (pointAt(place)) return;
      let best = null, near = 12;
      now.contours.forEach((contour, c) => contour.forEach((point, i) => {
        if (!point.on) return;
        const bends = bendsAfter(contour, i), points = [point, ...bends.map(k => contour[k]), at(contour, i + bends.length + 1)];
        for (let k = 1; k < 40; k++) {
          const [x, y] = toScreen(pointOn(points, k / 40)), far = Math.hypot(x - place.x, y - place.y);
          if (far < near) [near, best] = [far, { c, i, t: k / 40 }];
        }
      }));
      if (!best) return;
      const contours = now.contours.map((contour, c) => c === best.c ? split(contour, best.i, best.t) : contour);
      chosen.clear();
      keep({ ...now, contours });
    };
    canvas.addEventListener('wheel', event => {
      event.preventDefault();
      const { x, y } = mouse(event), place = toFont(x, y), scale = Math.max(0.02, Math.min(20, view.scale * (event.deltaY < 0 ? 1.2 : 1 / 1.2)));
      view = { scale, x: x - place.x * scale, y: y + place.y * scale };
      draw();
    }, { passive: false });

    function remove(whole) {
      const contours = now.contours.map((contour, c) => whole ? chosenShapes().has(c) ? [] : contour : chosenIn(c).length ? without(contour, chosenIn(c), font.cubic) : contour).filter(({ length }) => length);
      chosen.clear();
      keep({ ...now, contours });
    }

    function bend() {
      const contours = now.contours.map((contour, c) => {
        const starts = contour.filter((point, i) => point.on && isChosen(c, i));
        let list = contour;
        for (const point of starts) {
          const i = list.indexOf(point), bends = bendsAfter(list, i);
          if (bends.length) {
            list = list.filter((_, k) => !bends.includes(k));
            continue;
          }
          const next = at(list, i + 1), out = { x: (next.y - point.y) * -0.2, y: (next.x - point.x) * 0.2 }, fresh = (font.cubic ? [1 / 3, 2 / 3] : [0.5]).map(part => ({ x: Math.round(mix(point, next, part).x + out.x), y: Math.round(mix(point, next, part).y + out.y), on: false }));
          list = [...list.slice(0, i + 1), ...fresh, ...list.slice(i + 1)];
        }
        return list;
      });
      chosen.clear();
      keep({ ...now, contours });
    }

    function selectAll() {
      now.contours.forEach((contour, c) => contour.forEach((_, i) => chosen.add(keyOf(c, i))));
      draw();
    }

    const turnContours = () => keep({ ...now, contours: now.contours.map((contour, c) => chosenShapes().has(c) ? FontFile.turned(contour) : contour) });
    // A mirror image goes around the other way, which matters for holes when only a part is mirrored.
    function flip(change) {
      const shapes = chosenShapes(), flipped = changePoints(change);
      keep({ ...flipped, contours: flipped.contours.map((contour, c) => !chosen.size || shapes.has(c) && contour.every((_, i) => isChosen(c, i)) ? FontFile.turned(contour) : contour) });
      chosen.clear();
      draw();
    }

    find('undo').onclick = () => step(past, future);
    find('redo').onclick = () => step(future, past);
    find('all').onclick = selectAll;
    find('bend').onclick = bend;
    find('remove').onclick = () => remove(false);
    find('removeShape').onclick = () => remove(true);
    find('hole').onclick = turnContours;
    find('flipX').onclick = () => { const { x: m } = middle(); flip(({ x }) => ({ x: Math.round(m * 2 - x) })); };
    find('flipY').onclick = () => { const { y: m } = middle(); flip(({ y }) => ({ y: Math.round(m * 2 - y) })); };
    find('turnUse').onclick = () => {
      const m = middle(), angle = -(Number(find('turn').value) || 0) * Math.PI / 180, [cos, sin] = [Math.cos(angle), Math.sin(angle)];
      keep(changePoints(({ x, y }) => ({ x: Math.round(m.x + (x - m.x) * cos - (y - m.y) * sin), y: Math.round(m.y + (x - m.x) * sin + (y - m.y) * cos) })));
    };
    find('scaleUse').onclick = () => {
      const m = middle(), size = Math.max(0.05, Math.min(10, (Number(find('scale').value) || 100) / 100));
      keep(changePoints(({ x, y }) => ({ x: Math.round(m.x + (x - m.x) * size), y: Math.round(m.y + (y - m.y) * size) })));
    };
    find('add').onchange = () => {
      const kind = find('add').value, size = font.em * 0.15, m = { x: now.advance / 2, y: font.ascent * 0.35 };
      find('add').value = '';
      if (!kind) return;
      // New shapes go around the same way as the solid ones that are there.
      const isLeft = now.contours.length ? FontFile.areaOf(now.contours) > 0 : font.cubic, fresh = shape(kind.replace('Hole', ''), font.cubic, [m.x - size, m.y - size, m.x + size, m.y + size]).map(point => ({ ...point, x: Math.round(point.x), y: Math.round(point.y) })), c = now.contours.length;
      const made = (FontFile.areaOf([fresh]) > 0) === (isLeft !== kind.endsWith('Hole')) ? fresh : FontFile.turned(fresh);
      chosen = new Set(made.map((_, i) => keyOf(c, i)));
      keep({ ...now, contours: [...now.contours, made] });
    };
    find('advance').onchange = () => {
      const value = Number(find('advance').value);
      if (Number.isFinite(value) && value >= 0) keep({ ...now, advance: Math.round(value) });
    };
    find('use').onclick = () => {
      result = same(now, glyph) ? null : now;
      dialog.close();
    };
    find('cancel').onclick = () => dialog.close();
    dialog.addEventListener('cancel', event => {
      if (!same(now, glyph) && !confirm('Close without using the changes?')) event.preventDefault();
    });
    dialog.onkeydown = event => {
      const key = event.key.toLowerCase(), control = event.ctrlKey || event.metaKey, act = action => {
        event.preventDefault();
        action();
      };
      if (event.target.matches('input, select')) return;
      const size = event.shiftKey ? 10 : 1, move = { arrowleft: [-size, 0], arrowright: [size, 0], arrowup: [0, size], arrowdown: [0, -size] }[key];
      if (control && key === 'z') act(() => event.shiftKey ? step(future, past) : step(past, future));
      else if (control && key === 'y') act(() => step(future, past));
      else if (control && key === 'a') act(selectAll);
      else if ((key === 'delete' || key === 'backspace') && chosen.size) act(() => remove(false));
      else if (move && chosen.size) act(() => keep(changePoints(({ x, y }) => ({ x: x + move[0], y: y + move[1] }))));
      else if (key === '0') act(() => { fit(); draw(); });
    };
    return new Promise(resolve => {
      dialog.addEventListener('close', () => {
        dialog.remove();
        resolve(result);
      }, { once: true });
      document.body.append(dialog);
      dialog.showModal();
      canvas.width = Math.max(300, canvas.clientWidth);
      canvas.height = Math.max(300, canvas.clientHeight);
      fit();
      draw();
    });
  }

  return { open, split, without, shape };
})();
