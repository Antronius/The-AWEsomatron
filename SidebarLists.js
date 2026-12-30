document.querySelectorAll('[data-clear-sidebar]').forEach(button => {
  button.addEventListener('click', () => {
    const input = document.getElementById(button.dataset.clearSidebar);
    if (!input) return;
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  });
});
