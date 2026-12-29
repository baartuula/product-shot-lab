// Opens the picture of the workflow at full size. The browser handles Escape and keeps the focus inside.
for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-enlarge]')) {
  const dialog = link.closest('.workflow-shot')!.querySelector('dialog')!;
  link.addEventListener('click', (event) => {
    // A click that asks for a new tab or window still gets one.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    dialog.showModal();
  });
  // Safari does not focus a link on click, so it would have nowhere to return to.
  dialog.addEventListener('close', () => link.focus({ preventScroll: true }));
}
