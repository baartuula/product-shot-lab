// The straight edge between the cloud photo and the MacBook photo of one product.
for (const pair of document.querySelectorAll<HTMLElement>('.local-pair')) {
  const input = pair.querySelector<HTMLInputElement>('input')!;
  const pull = pair.querySelector<HTMLElement>('.local-pull')!;

  let at = 50;

  const show = (value: number) => {
    at = Math.min(100, Math.max(0, value));
    pair.style.setProperty('--at', `${at.toFixed(2)}%`);
    input.setAttribute('aria-valuetext', `${Math.round(at)}% cloud, ${100 - Math.round(at)}% MacBook`);
    return at;
  };

  // Keyboard and screen readers use the real slider.
  input.addEventListener('input', () => show(input.valueAsNumber));

  // Mouse and finger drag from anywhere on the photo. touch-action: pan-y leaves vertical moves to the browser.
  let drag: { id: number; x: number; at: number } | null = null;
  pull.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    drag = { id: event.pointerId, x: event.clientX, at };
    pull.setPointerCapture(event.pointerId);
  });
  pull.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    input.value = String(show(drag.at + ((event.clientX - drag.x) / pair.offsetWidth) * 100));
  });
  const drop = (event: PointerEvent) => {
    if (drag?.id === event.pointerId) drag = null;
  };
  pull.addEventListener('pointerup', drop);
  pull.addEventListener('pointercancel', drop);

  input.value = '50'; // browsers restore form values on reload
}
