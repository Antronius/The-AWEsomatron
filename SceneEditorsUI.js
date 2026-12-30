// Shared controls for the two scene editors.
const SceneEditorsUI = (() => {
  const $ = id => document.getElementById(id);
  function bindClear(input, button) {
    const field = $(input), clear = $(button);
    const update = () => { clear.disabled = !field.value; };
    field.addEventListener('input', update);
    field.addEventListener('keydown', event => {
      if (event.key === 'Escape' && field.value) {
        event.preventDefault();
        event.stopPropagation();
        clear.click();
      }
    });
    clear.onclick = () => {
      field.value = '';
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.focus();
    };
    update();
  }
  function count(list, label, total, noun) {
    const shown = $(list).options.length;
    $(label).textContent = total ? `${shown} of ${total} ${noun}` : `No ${noun}`;
  }
  bindClear('fileFilter', 'fileFilterClear');
  bindClear('tagFilter', 'tagFilterClear');
  $('fileFilter').addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    const list = $('files');
    if (!list.options.length) return;
    event.preventDefault();
    list.selectedIndex = 0;
    list.dispatchEvent(new Event('change', { bubbles: true }));
  });
  return { count };
})();
