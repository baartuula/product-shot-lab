// The cloud film and the MacBook film: one button, both start together, nothing moves on its own.
// Only one film plays on the page: `pair:start` stops the others (films.ts), `film:picked` stops this pair.
const box = document.querySelector<HTMLElement>('[data-steam]');

if (box) {
  const videos = [...box.querySelectorAll('video')];
  const button = box.querySelector('button')!;
  const word = box.querySelector<HTMLElement>('[data-steam-word]')!;
  const message = box.querySelector<HTMLElement>('[role=status]')!;
  const WORDS = { still: 'Play', loading: 'Loading', playing: 'Pause' };
  /** The time for a whole start, from the press to both films playing. Long enough for 1.6 MB on a slow link. */
  const START_LIMIT = 20_000;

  let state: keyof typeof WORDS = 'still';
  /** Grows with every start and stop, so that an answer from an older start changes nothing. */
  let run = 0;
  let limit: ReturnType<typeof setTimeout> | undefined;

  const set = (next: typeof state) => {
    state = next;
    word.textContent = WORDS[next];
  };

  /** Both films stop. They keep their frame, or go back to the posters. */
  function stop(toPosters: boolean) {
    run += 1;
    clearTimeout(limit);
    const wasOn = state !== 'still';
    set('still');
    for (const video of videos) {
      video.pause();
      if (!toPosters || !video.hasAttribute('src')) continue;
      video.removeAttribute('src');
      video.load();
    }
    if (wasOn) document.dispatchEvent(new Event('pair:stop'));
  }

  function fail() {
    stop(true);
    message.textContent = 'The films did not start. Press Play to try again.';
  }

  const ready = (video: HTMLVideoElement) => video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA;
  const untilReady = (video: HTMLVideoElement) =>
    ready(video) || new Promise((done) => video.addEventListener('canplay', done, { once: true }));

  /** Safari may refuse play(), for example in Low Power Mode. Then the button says Play again. */
  async function playBoth(mine: number) {
    try {
      await Promise.all(videos.map((video) => video.play()));
      if (mine !== run) return;
      clearTimeout(limit);
      set('playing');
    } catch {
      if (mine === run) fail();
    }
  }

  async function start() {
    run += 1;
    const mine = run;
    set('loading');
    message.textContent = '';
    clearTimeout(limit);
    limit = setTimeout(() => mine === run && fail(), START_LIMIT);
    document.dispatchEvent(new Event('pair:start'));
    for (const video of videos) {
      video.muted = true;
      video.preload = 'auto';
      if (video.hasAttribute('src')) continue;
      video.src = video.dataset.src!;
      video.load(); // called in the press itself: an iPhone may otherwise load only the metadata, and `canplay` never comes
    }
    // No waiting when both are ready: play() then still counts as an answer to the press.
    if (!videos.every(ready)) {
      await Promise.all(videos.map(untilReady));
      if (mine !== run) return;
    }
    // After a pause both go on from the same moment.
    const at = videos.some((video) => video.ended) ? 0 : Math.min(...videos.map((video) => video.currentTime));
    for (const video of videos) if (video.currentTime !== at) video.currentTime = at;
    await playBoth(mine);
  }

  button.hidden = false;
  button.addEventListener('click', () => (state === 'still' ? start() : stop(false)));
  document.addEventListener('film:picked', () => stop(false));

  for (const video of videos) {
    video.addEventListener('error', () => state !== 'still' && fail());
    // Stopped by the browser or the system, not by its end: the other one must not go on alone.
    video.addEventListener('pause', () => state === 'playing' && video.paused && !video.ended && stop(false));
    // The lengths differ by about 0.02 s, so the loop waits for both and starts them together.
    video.addEventListener('ended', () => {
      if (state !== 'playing' || !videos.every((v) => v.ended)) return;
      for (const v of videos) v.currentTime = 0;
      playBoth(run);
    });
  }

  // Off the screen a playing pair goes back to its posters. A pair paused by the visitor keeps its frame.
  new IntersectionObserver(
    (entries) => {
      if (entries.at(-1)!.intersectionRatio < 0.15 && state !== 'still') stop(true);
    },
    { threshold: [0, 0.15] },
  ).observe(box.querySelector('.steam-pair')!);
  document.addEventListener('visibilitychange', () => document.hidden && state !== 'still' && stop(false));
}
