// Tells the styles that the visitor uses the keyboard: <html data-keys>.
// In WebKit the arrow keys moved the focus to the next radio button, but `label:has(:focus-visible)` drew no frame.
// The product pickers therefore also use `[data-keys] label:focus-within`. A mouse or a finger takes the mark away.
document.addEventListener(
  'keydown',
  (event) => {
    if (!event.metaKey && !event.ctrlKey && !event.altKey) document.documentElement.dataset.keys = '';
  },
  true,
);
document.addEventListener('pointerdown', () => delete document.documentElement.dataset.keys, true);
