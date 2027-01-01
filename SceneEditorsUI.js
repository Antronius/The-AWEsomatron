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
  // A number for every element that has the same tag and name as another one, such as " (2)".
  function numbers(elements, nameOf) {
    const same = new Map();
    elements.forEach(element => {
      const key = `${element.tag} ${nameOf(element).toLowerCase()}`;
      if (!same.has(key)) same.set(key, []);
      same.get(key).push(element);
    });
    return new Map([...same.values()].flatMap(list => list.map((element, i) => [element, list.length > 1 ? ` (${i + 1})` : ''])));
  }
  // Shares the copied tag with the other open tabs of the same editor. "take" gets what was copied there. Gives a function that tells them about a new copy.
  function shareCopies(name, take) {
    if (!window.BroadcastChannel) return () => {};
    const channel = new BroadcastChannel(name);
    let last = null;
    channel.onmessage = ({ data }) => {
      if (data !== 'ask') take(last = data);
      else if (last) channel.postMessage(last);
    };
    channel.postMessage('ask');
    return copied => channel.postMessage(last = copied);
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
  return { count, numbers, shareCopies };
})();
