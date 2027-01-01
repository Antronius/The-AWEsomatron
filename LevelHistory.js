// Undo and redo for the Level Editor. Objects and grids are never changed in place, so a step only keeps references.
const LevelHistory = (() => {
  const LIMIT = 200, PAUSE = 700;
  let host = null, undos = [], redos = [], saved = null, now = null, label = '', time = 0;

  function reset(isSaved) {
    undos = [];
    redos = [];
    now = host.state();
    saved = isSaved ? now : null;
    label = '';
  }

  // Changes with the same name that follow quickly are one step. A drag is always one step, until "settle".
  function touch(name = '') {
    const joined = name && name === label && (name === 'drag' || Date.now() - time < PAUSE);
    if (!joined) {
      undos.push(now);
      if (undos.length > LIMIT) undos.shift();
    }
    redos = [];
    label = name;
    time = Date.now();
    now = host.state();
  }

  // Keeps what is selected with the current step, so undo selects it again.
  const note = () => { if (now) now = Object.assign(now, { selection: host.state().selection }); };

  function step(from, to) {
    if (!from.length) return;
    to.push(now);
    now = from.pop();
    label = '';
    host.restore(now);
  }

  // Takes back a drag that is still going on. Gives false when it changed nothing.
  function cancel() {
    if (label !== 'drag') return false;
    step(undos, []);
    return true;
  }

  return {
    cancel,
    init: options => { host = options; }, reset, touch, note, settle: () => { label = ''; },
    markSaved: () => { saved = now; label = ''; }, isSaved: () => now === saved,
    undo: () => step(undos, redos), redo: () => step(redos, undos), canUndo: () => undos.length > 0, canRedo: () => redos.length > 0
  };
})();
