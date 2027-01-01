const GameFolder = (() => {
  const DB_NAME = 'modtool', STORE = 'handles', KEY = 'gameFolder', RECENT = 'recentFiles';
  let folderName = '', noted = '';

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function save(handle, key = KEY) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(handle, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function load(key = KEY) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function pick() {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await save(handle);
    folderName = handle.name;
    return handle;
  }

  async function get() {
    const handle = await load();
    if (!handle) return { handle: null, granted: false };
    folderName = handle.name;
    const granted = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
    return { handle, granted };
  }

  async function reconnect(handle) {
    return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted';
  }

  // Gives the mod folder to "use", after a click when the browser wants one before it allows access again.
  async function connect({ handle, granted }, status, use) {
    if (!handle) return status('Choose a mod folder on the main page first.');
    if (granted) return use(handle);
    const wait = text => {
      status(text);
      document.addEventListener('click', ask, { once: true });
    };
    const ask = async () => {
      try {
        if (!await reconnect(handle)) return wait('Access was not allowed. Click anywhere to try again.');
      } catch (error) {
        return wait(error.message);
      }
      await Promise.resolve(use(handle)).catch(error => status(error.message));
    };
    wait(`Click anywhere to allow access to "${handle.name}".`);
  }

  // Another folder than the mod folder, such as the pictures of a game CD. It is kept under its own name, and is only read unless "mode" says more.
  async function pickExtra(key, mode = 'read') {
    const handle = await window.showDirectoryPicker({ id: key.replace(/\W/g, '').slice(0, 32), mode });
    await save(handle, key);
    return handle;
  }

  async function getExtra(key, mode = 'read') {
    const handle = await load(key);
    return { handle, granted: Boolean(handle) && (await handle.queryPermission({ mode })) === 'granted' };
  }

  const reconnectExtra = async (handle, mode = 'read') => (await handle.requestPermission({ mode })) === 'granted';

  // Adds the folder to files that share their name with another file in the list.
  function labels(files) {
    const counts = new Map();
    files.forEach(({ handle }) => counts.set(handle.name.toLowerCase(), (counts.get(handle.name.toLowerCase()) ?? 0) + 1));
    return files.map(({ handle, path }) => counts.get(handle.name.toLowerCase()) > 1 ? `${handle.name} (${path.split('/').slice(0, -1).join('/') || 'main folder'})` : handle.name);
  }

  // Whether a path has every word of a search in it, in any order.
  const matches = (path, search) => search.toLowerCase().split(/\s+/).every(word => path.toLowerCase().includes(word));

  // Sets a list of kinds to the one that most of the files have, until the user chooses another.
  function suggestKind(select, files) {
    if (select.dataset.chosen) return;
    const counts = [...select.options].map(({ value }) => files.filter(({ path }) => path.toLowerCase().endsWith(`.${value}`)).length), most = Math.max(...counts);
    if (most) select.selectedIndex = counts.indexOf(most);
    select.onchange = () => { select.dataset.chosen = 'yes'; };
  }

  function everyRecent() {
    try {
      const list = JSON.parse(localStorage.getItem(RECENT));
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  // The files opened last in the current mod folder, as { page, path, folder }.
  const recent = () => everyRecent().filter(({ folder }) => folder === folderName);

  function note(path) {
    const page = location.pathname.split('/').pop();
    if (path === noted || !folderName) return;
    noted = path;
    try {
      localStorage.setItem(RECENT, JSON.stringify([{ page, path, folder: folderName }, ...everyRecent().filter(item => item.page !== page || item.path !== path || item.folder !== folderName)].slice(0, 30)));
    } catch {
      // The list is only a convenience, so a full storage must not stop the editor.
    }
  }

  // The address of an editor holds the path of the open file, so reloading the page or following a link opens it again.
  const pageTitle = document.title;
  let wanted = '';
  try {
    wanted = decodeURIComponent(location.hash.slice(1));
  } catch {
    wanted = '';
  }

  const linkTo = path => `#${path.split('/').map(encodeURIComponent).join('/')}`;

  // The address where a picture, sound or model is edited, or nothing for other files. "entry" is the name of a picture or sound in an OMT.
  const EDITORS = [[/\.(png|jpg|tga|bmp|pcx|sbg|sba|raa|rag|caa|cag)$/i, 'GraphicEditor.html'], [/\.(wav|rav|sbv|cav)$/i, 'AudioEditor.html'], [/\.(gr2|grn|pro)$/i, 'ModelEditor.html'], [/\.(ttf|pfb)$/i, 'FontEditor.html']];
  const editorFor = path => {
    const page = path && EDITORS.find(([test]) => test.test(path))?.[1];
    return page ? page + linkTo(path) : '';
  };
  const entryLink = (page, path, entry) => `${page}?entry=${encodeURIComponent(entry)}${linkTo(path)}`;
  const askedEntry = () => new URLSearchParams(location.search).get('entry')?.toLowerCase() ?? '';

  // "saved" tells whether the file is in the mod folder.
  function opened(path, dirty = false, saved = true) {
    if (path && saved) note(path);
    document.title = path ? `${dirty ? '* ' : ''}${path.split('/').pop()} - ${pageTitle}` : pageTitle;
    if (!path && wanted) return;
    const next = path ? linkTo(path) : '';
    if (location.hash !== next) window.history.replaceState(null, '', next || location.pathname + location.search);
  }

  // Calls "open" with the index of the file the page was opened for. Only the first call does anything.
  async function openLinked(files, open) {
    const path = wanted.toLowerCase(), index = path ? files.findIndex(item => item.path.toLowerCase() === path) : -1;
    const missing = wanted;
    wanted = '';
    if (index >= 0) await open(index);
    else if (missing) {
      opened('');
      document.getElementById('status').textContent = `${missing} is not in the mod folder.`;
    }
  }

  const changedAt = async handle => (await handle.getFile()).lastModified;

  // Asks before saving over a file that was changed elsewhere since it was opened. "time" is when it was changed last as far as the editor knows.
  async function mayReplace({ handle, time, path }) {
    const now = handle && time ? await changedAt(handle).catch(() => null) : null;
    return !now || now === time || confirm(`${path} was changed by another program after you opened it. Save anyway and lose those changes?`);
  }

  // Tells the other open tabs with the same mod folder that a file was saved.
  const channel = window.BroadcastChannel ? new BroadcastChannel('savedFiles') : null;
  const tellSaved = path => channel?.postMessage({ folder: folderName, path });

  // Calls "use" with the path when another tab saved a file that fits "test". A tab that is not seen waits until it is, and "canUse" can make it wait longer.
  function whenSaved(test, canUse, use) {
    let path = '', timer = 0;
    const check = () => {
      clearTimeout(timer);
      if (!path || document.hidden) return;
      if (!canUse() || document.querySelector('dialog[open]')) return void (timer = setTimeout(check, 1000));
      const saved = path;
      path = '';
      use(saved);
    };
    document.addEventListener('visibilitychange', check);
    channel?.addEventListener('message', ({ data }) => {
      if (data.folder !== folderName || !test.test(data.path)) return;
      path = data.path;
      // Several files are often saved right after each other.
      clearTimeout(timer);
      timer = setTimeout(check, 300);
    });
  }

  // Asks for the name of a new file until it is one that Windows allows. Gives nothing if the user cancels.
  function askName(question, initial) {
    let name = initial, note = '';
    while (true) {
      name = prompt(note + question, name)?.trim();
      if (!name) return '';
      if (!/[\\/:*?"<>|\x00-\x1f]|\.$/.test(name)) return name;
      note = 'A file name cannot have any of \\ / : * ? " < > | or end with a dot.\n\n';
    }
  }

  return { pick, get, reconnect, connect, pickExtra, getExtra, reconnectExtra, keep: (key, value) => save(value, key), kept: load, changedAt, tellSaved, whenSaved, mayReplace, askName, labels, matches, suggestKind, recent, linkTo, editorFor, entryLink, askedEntry, opened, openLinked };
})();