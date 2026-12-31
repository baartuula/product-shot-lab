// Films that start only after a press: the ad, the guide next to its result, and the model comparison.
// Only one film plays on the page. The events are shared with films.ts and steam.ts:
// `film:picked` stops the clips and the groups from steam.ts, `pair:start` stops the product films until `pair:stop`.
const START_LIMIT = 20_000;
const WORDS = { still: 'Play', loading: 'Loading', playing: 'Pause' };

for (const box of document.querySelectorAll<HTMLElement>('[data-clip]')) {
  const video = box.querySelector('video')!;
  const button = box.querySelector<HTMLButtonElement>('[data-clip-play]')!;
  const word = box.querySelector<HTMLElement>('[data-clip-word]')!;
  const sound = box.querySelector<HTMLButtonElement>('[data-clip-sound]');
  const message = box.querySelector<HTMLElement>('[role=status]')!;
  const files = [...box.querySelectorAll<HTMLAnchorElement>('[data-file]')];

  let state: keyof typeof WORDS = 'still';
  /** Grows with every start and stop, so that an answer from an older start changes nothing. */
  let run = 0;
  let limit: ReturnType<typeof setTimeout> | undefined;
  /** This clip is sending the events itself. */
  let own = false;
  let loud = !!sound;
  /** Where the loading film has to go on from. Until it knows its length, its own time is 0. */
  let from = 0;

  const set = (next: typeof state) => {
    state = next;
    word.textContent = WORDS[next];
  };
  const picked = () => {
    const id = [...box.querySelectorAll<HTMLInputElement>('input:checked')].map((input) => input.value).join('-');
    return files.find((file) => file.dataset.file === id) ?? files[0]!;
  };

  function stop({ toPoster = false, tell = true } = {}) {
    run += 1;
    clearTimeout(limit);
    const wasOn = state !== 'still';
    set('still');
    video.pause();
    if (toPoster && video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
    if (wasOn && tell) document.dispatchEvent(new Event('pair:stop'));
  }

  function fail() {
    stop({ toPoster: true });
    message.textContent = 'The film did not start. Press Play to try again.';
  }

  /** `at` is the moment to go on from after a change of the file. */
  async function start(at = 0) {
    run += 1;
    from = at;
    const mine = run;
    set('loading');
    message.textContent = '';
    clearTimeout(limit);
    limit = setTimeout(() => mine === run && fail(), START_LIMIT);
    own = true;
    document.dispatchEvent(new Event('film:picked'));
    document.dispatchEvent(new Event('pair:start'));
    own = false;
    video.muted = !loud;
    if (!video.hasAttribute('src')) {
      video.src = picked().href;
      const goOn = () => {
        if (mine !== run) return;
        video.currentTime = at;
        from = 0;
      };
      if (at) video.addEventListener('loadedmetadata', goOn, { once: true });
    }
    try {
      await video.play();
      if (mine !== run) return;
      clearTimeout(limit);
      set('playing');
    } catch {
      if (mine === run) fail(); // Safari may refuse, for example in Low Power Mode
    }
  }

  const toggle = () => (state === 'still' ? start() : stop());

  /** Another format or language: a playing film goes on from the same moment, a still one shows its title frame. */
  function change() {
    const wasOn = state !== 'still';
    const at = from || video.currentTime;
    stop({ toPoster: true, tell: !wasOn });
    video.poster = picked().dataset.poster!;
    message.textContent = '';
    if (wasOn) start(at);
  }

  button.addEventListener('click', toggle);
  video.addEventListener('click', toggle);
  sound?.addEventListener('click', () => {
    loud = !loud;
    video.muted = !loud;
    sound.setAttribute('aria-pressed', String(loud));
    sound.querySelector('[data-clip-sound-word]')!.textContent = loud ? 'on' : 'off';
  });
  for (const input of box.querySelectorAll('input')) input.addEventListener('change', change);
  // On a phone the ad starts in the format that fills its frame. Only the title frame changes, no film is downloaded.
  const narrow = box.querySelector<HTMLInputElement>('[data-narrow]');
  if (narrow && matchMedia('(max-width: 599px)').matches) narrow.checked = true;
  if (files.length > 1) video.poster = picked().dataset.poster!;

  // The end, a media key or a phone call.
  for (const event of ['ended', 'pause']) video.addEventListener(event, () => state === 'playing' && video.paused && stop());
  video.addEventListener('error', () => state === 'playing' && fail());

  document.addEventListener('film:picked', () => !own && state !== 'still' && stop());
  // The steam pair takes over. It holds the product films itself, so nothing is told to them here.
  document.addEventListener('pair:start', () => !own && state !== 'still' && stop({ tell: false }));
  document.addEventListener('visibilitychange', () => document.hidden && state !== 'still' && stop());
  new IntersectionObserver(
    (entries) => {
      if (entries.at(-1)!.intersectionRatio < 0.15 && state !== 'still') stop();
    },
    { threshold: [0, 0.15] },
  ).observe(video);

  // Last, when everything works. Page.astro shows the links to the files while the buttons are hidden.
  box.querySelector<HTMLElement>('.film-buttons')!.hidden = false;
}
