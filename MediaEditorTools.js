const MediaEditorTools = (() => {
  function choosePath(root, initial, extension) {
    if (!root) return Promise.resolve(null);
    return new Promise(resolve => {
      const dialog = document.createElement('dialog');
      dialog.className = 'mediaPathChooser';
      dialog.setAttribute('aria-label', 'Choose save path');
      dialog.innerHTML = `
        <h1>Choose save path</h1>
        <label>Path inside the mod folder <input class="pathInput" type="text"></label>
        <div class="tools">
          <button type="button" class="up">Up</button>
          <button type="button" class="newFolder">New folder</button>
        </div>
        <div class="findList"></div>
        <p class="message" aria-live="polite"></p>
        <div class="tools">
          <button type="button" class="use">Use this path</button>
          <button type="button" class="cancel">Cancel</button>
        </div>`;
      const find = selector => dialog.querySelector(selector);
      const input = find('.pathInput'), list = find('.findList'), message = find('.message');
      input.value = initial;
      let parts = initial.split('/').slice(0, -1), current = root, version = 0, result = null;
      const valid = part => part && part !== '.' && part !== '..' && !/[\\/:*?"<>|\x00-\x1f]/.test(part);
      async function browse() {
        const request = ++version;
        list.replaceChildren();
        find('.up').disabled = !parts.length;
        message.textContent = 'Loading folders...';
        try {
          let dir = root;
          for (const part of parts) dir = await dir.getDirectoryHandle(part);
          const folders = [];
          for await (const entry of dir.values()) if (entry.kind === 'directory') folders.push(entry.name);
          if (request !== version) return;
          current = dir;
          message.textContent = parts.length ? parts.join('/') : root.name;
          folders.sort((a, b) => a.localeCompare(b)).forEach(name => {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = name;
            button.onclick = () => {
              const filename = input.value.split('/').pop() || 'newfile.' + extension;
              parts.push(name);
              input.value = [...parts, filename].join('/');
              browse();
            };
            list.append(button);
          });
        } catch (error) {
          if (request === version) message.textContent = error.name === 'NotFoundError' ? `${parts.join('/')} does not exist yet. It is made when you save.` : error.message;
        }
      }
      find('.up').onclick = () => {
        parts.pop();
        input.value = [...parts, input.value.split('/').pop()].join('/');
        browse();
      };
      find('.newFolder').onclick = async () => {
        const name = prompt('Folder name:')?.trim();
        if (!name) return;
        if (!valid(name)) { message.textContent = 'Enter a single folder name.'; return; }
        try {
          await current.getDirectoryHandle(name, { create: true });
          parts.push(name);
          input.value = [...parts, input.value.split('/').pop()].join('/');
          browse();
        } catch (error) { message.textContent = error.message; }
      };
      find('.use').onclick = () => {
        let path = input.value.trim().replace(/\\/g, '/');
        if (!path || !path.split('/').every(valid)) {
          message.textContent = 'Enter a relative path with a filename.';
          return;
        }
        if (!path.toLowerCase().endsWith('.' + extension)) path += '.' + extension;
        result = path;
        dialog.close();
      };
      find('.cancel').onclick = () => dialog.close();
      input.onkeydown = event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        find('.use').click();
      };
      dialog.addEventListener('close', () => { version++; dialog.remove(); resolve(result); }, { once: true });
      document.body.append(dialog);
      dialog.showModal();
      browse();
    });
  }

  function removeEntry(omt, type, entry) {
    const group = omt.groups.find(g => g.type === type && g.entries.includes(entry));
    if (!group || type === '0HDR' || type === 'mCTy') throw new Error('This entry cannot be removed.');
    const metadata = omt.groups.find(g => g.type === 'mCTy')?.entries[0];
    if (metadata) {
      const data = Array.from(metadata.data);
      const tag = Array.from(type, c => c.charCodeAt(0));
      const at = data.findIndex((_, i) => tag.every((c, j) => data[i + j] === c));
      if (at >= 0) {
        const view = new DataView(metadata.data.buffer, metadata.data.byteOffset, metadata.data.byteLength);
        if (at + 12 > data.length) throw new Error('Unrecognized OMT entry metadata.');
        const count = view.getUint32(at + 8);
        const end = at + 12 + count * 9;
        if (end > data.length) throw new Error('Unrecognized OMT entry metadata.');
        let found = -1;
        for (let p = at + 12; p < end; p += 9) {
          if (view.getUint32(p) === (entry.id >>> 0)) { found = p; break; }
        }
        if (found < 0) throw new Error('Entry is missing from the OMT metadata.');
        data.splice(found, 9);
        const updated = Uint8Array.from(data);
        new DataView(updated.buffer).setUint32(at + 8, count - 1);
        metadata.data = updated;
      }
    }
    group.entries.splice(group.entries.indexOf(entry), 1);
  }

  // Asks for the name of an entry. "others" are the entries of the same type it must not clash with.
  function askName(initial, others) {
    const name = prompt('Name inside the OMT:', initial)?.trim();
    if (!name) return null;
    if (name.length > 255 || Array.from(name).some(c => c.charCodeAt(0) > 255)) {
      throw new Error('Use up to 255 characters supported by the OMT name format.');
    }
    if (others.some(other => other.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already in this OMT.`);
    return name;
  }

  function renameEntry(entry, others) {
    const name = askName(entry.name, others.filter(other => other !== entry));
    if (!name || name === entry.name) return false;
    entry.name = name;
    return true;
  }

  async function saveCopy(root, initial, extension, bytes, validate = () => true) {
    const path = await choosePath(root, initial, extension);
    if (!path || !validate(path)) return null;
    const parts = path.split('/');
    const name = parts.pop();
    let dir = root;
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
    const exists = await dir.getFileHandle(name).then(() => true, error => {
      if (error.name === 'NotFoundError') return false;
      throw error;
    });
    if (exists && !confirm('Replace the existing ' + name + '?')) return null;
    const handle = await dir.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(bytes);
    await writable.close();
    return { path, name, handle, time: await GameFolder.changedAt(handle) };
  }

  function zipFiles(files) {
    const encoder = new TextEncoder();
    const table = Uint32Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
    const crc32 = bytes => {
      let c = 0xffffffff;
      for (const byte of bytes) c = table[(c ^ byte) & 255] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const local = [], central = [], used = new Set();
    let offset = 0, centralSize = 0;
    for (const file of files) {
      const clean = file.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '_') || 'entry';
      let name = clean, suffix = 2;
      const dot = clean.lastIndexOf('.');
      while (used.has(name.toLowerCase())) {
        name = dot > 0 ? clean.slice(0, dot) + ' (' + suffix++ + ')' + clean.slice(dot) : clean + ' (' + suffix++ + ')';
      }
      used.add(name.toLowerCase());
      const encoded = encoder.encode(name), bytes = file.bytes, crc = crc32(bytes);
      if (encoded.length > 65535 || bytes.length > 0xffffffff || offset > 0xffffffff || files.length > 65535) {
        throw new Error('These tabs exceed the ZIP size limit.');
      }
      const header = new Uint8Array(30 + encoded.length);
      const h = new DataView(header.buffer);
      h.setUint32(0, 0x04034b50, true);
      h.setUint16(4, 20, true);
      h.setUint16(6, 0x800, true);
      h.setUint16(12, 0x21, true);
      h.setUint32(14, crc, true);
      h.setUint32(18, bytes.length, true);
      h.setUint32(22, bytes.length, true);
      h.setUint16(26, encoded.length, true);
      header.set(encoded, 30);
      const record = new Uint8Array(46 + encoded.length);
      const r = new DataView(record.buffer);
      r.setUint32(0, 0x02014b50, true);
      r.setUint16(4, 20, true);
      r.setUint16(6, 20, true);
      r.setUint16(8, 0x800, true);
      r.setUint16(14, 0x21, true);
      r.setUint32(16, crc, true);
      r.setUint32(20, bytes.length, true);
      r.setUint32(24, bytes.length, true);
      r.setUint16(28, encoded.length, true);
      r.setUint32(42, offset, true);
      record.set(encoded, 46);
      local.push(header, bytes);
      central.push(record);
      offset += header.length + bytes.length;
      centralSize += record.length;
    }
    if (offset + centralSize > 0xffffffff) throw new Error('These tabs exceed the ZIP size limit.');
    const end = new Uint8Array(22), e = new DataView(end.buffer);
    e.setUint32(0, 0x06054b50, true);
    e.setUint16(8, files.length, true);
    e.setUint16(10, files.length, true);
    e.setUint32(12, centralSize, true);
    e.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], { type: 'application/zip' });
  }

  // Undo for the Graphic and Audio Editors. An open file keeps a copy of its content after every change, and the data itself is shared because it is never changed in place.
  const copyOf = ({ omt, bytes }) => omt
    ? { omt: { tail: omt.tail, groups: omt.groups.map(group => ({ ...group, entries: group.entries.map(entry => ({ ...entry })) })) } }
    : { bytes };

  function track(file) {
    const now = copyOf(file);
    return Object.assign(file, { past: [], future: [], now, saved: file.handle ? now : null });
  }

  function keepChange(file) {
    file.past.push(file.now);
    if (file.past.length > 50) file.past.shift();
    file.future = [];
    file.now = copyOf(file);
  }

  function step(file, redo) {
    const [from, to] = redo ? [file.future, file.past] : [file.past, file.future];
    if (!from.length) return false;
    to.push(file.now);
    file.now = from.pop();
    Object.assign(file, copyOf(file.now));
    return true;
  }

  // Files dropped on "zone" go to "use". Dropped anywhere else they do nothing, because the browser would leave the page to show them.
  function takeDrops(zone, use) {
    document.addEventListener('dragover', event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = zone.contains(event.target) ? 'copy' : 'none';
    });
    document.addEventListener('drop', event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      const [source] = event.dataTransfer.files;
      if (source && zone.contains(event.target) && !document.querySelector('dialog[open]')) use(source);
    });
  }

  const extensionOf = name => name.split('.').pop().toLowerCase();

  // The list of kinds that a file can be imported as. The last choice is kept for the next time.
  function listImports(select, kinds, setting) {
    select.replaceChildren(...kinds.map(kind => new Option(kind.toUpperCase(), kind)));
    try {
      const last = localStorage.getItem(setting);
      if (kinds.includes(last)) select.value = last;
    } catch { /* The browser does not keep settings. */ }
    select.addEventListener('change', () => {
      try { localStorage.setItem(setting, select.value); } catch { /* As above. */ }
    });
  }

  // The kinds of files in the list, to show only one of them.
  function listKinds(select, files) {
    const counts = new Map(), before = select.value;
    for (const { path } of files) counts.set(extensionOf(path), (counts.get(extensionOf(path)) ?? 0) + 1);
    select.replaceChildren(new Option('Every kind', ''), ...[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([kind, count]) => new Option(`${kind.toUpperCase()} (${count})`, kind)));
    select.value = counts.has(before) ? before : '';
  }

  const isKind = (select, path) => !select.value || extensionOf(path) === select.value;

  return { listImports, listKinds, isKind, choosePath, removeEntry, renameEntry, saveCopy, zipFiles, askName, track, keepChange, step, takeDrops };
})();
