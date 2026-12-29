// Films start muted when they are in view. Only one plays at a time.
// With reduced motion nothing loads or moves until someone presses Play.
interface Player {
  box: HTMLElement;
  video: HTMLVideoElement;
  visible: number;
  /** Paused by the visitor, so it must not start again on its own. */
  held: boolean;
  /** Has left the poster. */
  started: boolean;
}

const still = matchMedia('(prefers-reduced-motion: reduce)');
const players: Player[] = [...document.querySelectorAll<HTMLElement>('[data-film]')].map((box) => ({
  box,
  video: box.querySelector('video')!,
  visible: 0,
  held: false,
  started: false,
}));
/** The film the visitor picked with Play or Sound. It wins while it is in view. */
let picked: Player | null = null;
/** The cloud and MacBook pair (steam.ts) is on. Until it stops, no film here may play. */
let pairOn = false;

function load({ video }: Player) {
  if (!video.hasAttribute('src')) video.src = video.dataset.src!;
}

function label({ box, video }: Player) {
  box.querySelector('[data-play-word]')!.textContent = video.paused ? 'Play' : 'Pause';
  box.querySelector('[data-sound-word]')!.textContent = video.muted ? 'off' : 'on';
  box.querySelector('[data-sound]')!.setAttribute('aria-pressed', String(!video.muted));
}

function stop(player: Player) {
  player.video.pause();
  player.video.muted = true;
  label(player); // the events may never come: load() in rewind() cancels them
}

/** Back to the poster, so that a film never waits on a random frame. A film paused by the visitor keeps its frame. */
function rewind(player: Player) {
  if (player.held || !player.started) return;
  player.started = false;
  // The same state as before the first start: the native poster, and nothing to download.
  // With src still there, load() would fetch data in spite of preload="none".
  player.video.removeAttribute('src');
  player.video.load();
}

function refresh() {
  const inView = players.filter((p) => p.visible >= 0.5);
  // A picked film holds on until little more than its buttons is left on the screen.
  if (picked && picked.visible < 0.15) picked = null;
  const best = inView.reduce<Player | null>((a, b) => (a && a.visible >= b.visible ? a : b), null);
  const active = pairOn ? null : (picked ?? (still.matches ? null : best));

  for (const player of players) {
    if (player === active) continue;
    stop(player);
    rewind(player);
  }
  if (!active || active.held) return;
  load(active);
  active.started = true;
  active.video.play().catch(() => label(active));
  label(active);
}

function pick(player: Player) {
  document.dispatchEvent(new Event('film:picked')); // the pair stops first
  player.held = false;
  picked = player;
  refresh();
}

for (const player of players) {
  const { box, video } = player;
  box.querySelector<HTMLElement>('.film-buttons')!.hidden = false;
  for (const event of ['play', 'pause', 'volumechange']) video.addEventListener(event, () => label(player));

  box.querySelector('[data-play]')!.addEventListener('click', () => {
    if (video.paused) {
      pick(player);
    } else {
      player.held = true;
      video.pause();
    }
  });
  box.querySelector('[data-sound]')!.addEventListener('click', () => {
    video.muted = !video.muted;
    if (!video.muted) pick(player);
  });
}

if (players.length) {
  const find = (box: Element) => players.find((p) => p.box === box)!;

  const nearby = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting || still.matches) continue;
        const player = find(entry.target);
        load(player);
        nearby.unobserve(entry.target);
      }
    },
    { rootMargin: '400px 0px' },
  );
  const view = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) find(entry.target).visible = entry.isIntersecting ? entry.intersectionRatio : 0;
      refresh();
    },
    { threshold: [0, 0.15, 0.25, 0.5, 0.6, 0.7, 0.8, 0.9, 1] },
  );
  for (const { box } of players) {
    nearby.observe(box);
    view.observe(box);
  }
  document.addEventListener('pair:start', () => {
    pairOn = true;
    picked = null;
    refresh();
  });
  document.addEventListener('pair:stop', () => {
    pairOn = false;
    refresh();
  });
  still.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', () => (document.hidden ? players.forEach(stop) : refresh()));
}
