// Shared behaviour of the file lists and the name of the open file.
(() => {
  const list = document.getElementById('files'), name = document.getElementById('filename');
  document.querySelectorAll('[data-clear-sidebar]').forEach(button => {
    const input = document.getElementById(button.dataset.clearSidebar);
    if (!input) return;
    button.addEventListener('click', () => {
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    });
    input.addEventListener('keydown', event => {
      if (event.key === 'Escape' && input.value) {
        event.preventDefault();
        event.stopPropagation();
        button.click();
      } else if (event.key === 'Enter' && list.options.length) {
        event.preventDefault();
        if (list.selectedIndex === 0) return;
        list.selectedIndex = 0;
        list.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  });
  document.querySelector('main > aside input[type="search"]').addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' || !list.options.length) return;
    event.preventDefault();
    list.focus();
  });
  // The address holds the path of the open file.
  const path = () => decodeURIComponent(location.hash.slice(1));
  name.addEventListener('mouseenter', () => { name.title = path() && `${path()}\nClick to copy the path`; });
  name.addEventListener('click', async () => {
    if (!path()) return;
    const text = path(), status = document.getElementById('status');
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = `Copied ${text}`;
    } catch {
      status.textContent = 'The path could not be copied.';
    }
  });
})();
