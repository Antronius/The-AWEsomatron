const GameFolder = (() => {
  const DB_NAME = 'modtool', STORE = 'handles', KEY = 'gameFolder';

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function save(handle) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(handle, KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function load() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function pick() {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' });
    await save(handle);
    return handle;
  }

  async function get() {
    const handle = await load();
    if (!handle) return { handle: null, granted: false };
    const granted = (await handle.queryPermission({ mode: 'readwrite' })) === 'granted';
    return { handle, granted };
  }

  async function reconnect(handle) {
    return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted';
  }

  return { pick, get, reconnect };
})();