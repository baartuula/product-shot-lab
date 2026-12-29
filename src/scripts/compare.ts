// The slanted edge between the shop photo and the ad shot.
//
// Everything is measured in the units of the approved 1440 x 900 frame:
//   h - where the edge crosses the height of the handle,
//   k - how slanted it is (1 = like the light on the wall, 0 = vertical).
// CSS turns --h and --k into the edge, so both photos stay aligned at any width.
const FRAME = 1440;
const MIDDLE = 445;
const END = 794; // just behind the bag, before the headline
const SLANT = 254.5; // how far the top of the edge runs ahead of the handle
const FLARE = 220; // near the left end the edge stands up again

const hero = document.querySelector<HTMLElement>('.hero-in')!;
const stage = document.querySelector<HTMLElement>('[data-stage]')!;
const grab = document.querySelector<HTMLElement>('[data-grab]')!;
const input = document.querySelector<HTMLInputElement>('#compare')!;
const root = document.documentElement;

let h = MIDDLE;
let frame = 0;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const unit = () => FRAME / stage.offsetWidth;
// On a phone the stage starts left of the screen, so the left end is further in.
const start = () => (hero.getBoundingClientRect().left - stage.getBoundingClientRect().left) * unit();

const toValue = (x: number) => {
  const from = start();
  return x < MIDDLE ? (50 * (x - from)) / (MIDDLE - from) : 50 + (50 * (x - MIDDLE)) / (END - MIDDLE);
};
const toH = (value: number) => {
  const from = start();
  return value < 50 ? from + ((MIDDLE - from) * value) / 50 : MIDDLE + ((END - MIDDLE) * (value - 50)) / 50;
};

function draw(x: number, k: number) {
  hero.style.setProperty('--h', x.toFixed(2));
  hero.style.setProperty('--k', k.toFixed(4));
}

function moveTo(x: number) {
  h = clamp(x, start(), END);
  draw(h, h < MIDDLE ? Math.min(1, (h - start()) / FLARE) : 1 - (h - MIDDLE) / (END - MIDDLE));
  const value = toValue(h);
  input.setAttribute('aria-valuetext', `${Math.round(value)}% ad shot`);
  return value;
}

function stopIntro() {
  if (!root.classList.contains('intro')) return;
  cancelAnimationFrame(frame);
  root.classList.remove('intro');
  moveTo(MIDDLE);
}

async function playIntro() {
  const photos = [...stage.querySelectorAll('img')].map((img) => img.decode().catch(() => {}));
  await Promise.race([Promise.all(photos), new Promise((done) => setTimeout(done, 2500))]);
  if (!root.classList.contains('intro')) return;
  const from = start() - SLANT;
  const time = 1500;
  let began = 0;
  const step = (now: number) => {
    began ||= now + 200;
    const t = clamp((now - began) / time, 0, 1);
    draw(from + (MIDDLE - from) * (1 - (1 - t) ** 3), 1);
    if (t < 1) frame = requestAnimationFrame(step);
    else stopIntro();
  };
  frame = requestAnimationFrame(step);
}

// Keyboard and screen readers use the real slider.
input.addEventListener('input', () => {
  const value = input.valueAsNumber;
  stopIntro();
  moveTo(toH(value));
});
input.addEventListener('focus', stopIntro);

// Mouse and finger drag from anywhere on the photo. touch-action: pan-y leaves
// vertical moves to the browser, which then sends pointercancel.
let drag: { id: number; x: number; h: number } | null = null;
grab.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 || drag) return;
  stopIntro();
  drag = { id: event.pointerId, x: event.clientX, h };
  grab.setPointerCapture(event.pointerId);
  root.classList.add('dragging');
});
grab.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return;
  input.value = String(moveTo(drag.h + (event.clientX - drag.x) * unit()));
});
const drop = (event: PointerEvent) => {
  if (drag?.id !== event.pointerId) return;
  drag = null;
  root.classList.remove('dragging');
};
grab.addEventListener('pointerup', drop);
grab.addEventListener('pointercancel', drop);

// Keep the same share of the ad shot when the window changes.
let width = innerWidth;
addEventListener('resize', () => {
  if (innerWidth === width || root.classList.contains('intro')) return;
  width = innerWidth;
  moveTo(toH(input.valueAsNumber));
});

input.value = '50'; // browsers restore form values on reload
if (root.classList.contains('intro')) playIntro();
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => event.matches && stopIntro());
