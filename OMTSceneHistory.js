const OMTSceneHistory = (() => {
  const LIMIT = 60, PAUSE = 400;
  let host = null, before = null, saved = null, undos = [], redos = [], timer = 0;

  const snapshot = () => ({ elements: structuredClone(host.scene().elements), index: host.scene().elements.indexOf(host.selected()) });

  function settle() {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    before = snapshot();
    host.update();
  }

  // Everything that happens in one drag is one step.
  function wait() {
    timer = setTimeout(() => host.dragging() ? wait() : settle(), PAUSE);
  }

  function touch() {
    if (!timer) {
      undos.push(before);
      if (undos.length > LIMIT) undos.shift();
      redos = [];
    }
    clearTimeout(timer);
    wait();
    host.update();
  }

  function reset(isSaved) {
    clearTimeout(timer);
    timer = 0;
    undos = [];
    redos = [];
    before = host.scene() ? snapshot() : null;
    saved = isSaved ? before : null;
    host.update();
  }

  function markSaved(isSaved = true) {
    settle();
    saved = isSaved ? before : null;
  }

  function step(from, to) {
    settle();
    if (!from.length) return;
    const left = before;
    to.push(left);
    before = from.pop();
    const elements = structuredClone(before.elements);
    host.restore(elements, elements[left.index] ?? elements[before.index] ?? elements[0], before !== saved);
    host.update();
  }

  return {
    init: options => { host = options; }, touch, reset, markSaved, settle,
    undo: () => step(undos, redos), redo: () => step(redos, undos),
    canUndo: () => undos.length > 0, canRedo: () => redos.length > 0
  };
})();
