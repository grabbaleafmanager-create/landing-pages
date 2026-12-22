// Frame stamp for picking break and slow motion points.
// The counter always shows. Set SHOW_STAMP to false to hide it from visitors.
// With ?frames on the URL you also get controls: buttons, or Space = play/pause,
// left/right = step 1 frame, shift + left/right = step 10.
(() => {
  const SHOW_STAMP = false;
  if (!SHOW_STAMP && !FRAME_MODE) return;

  const fps = FPS; // from script.js

  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;left:1rem;top:1rem;z-index:10;padding:.6rem .9rem;'
    + 'font:700 1.1rem ui-monospace,Menlo,monospace;color:#fff;background:#000';
  const stamp = document.createElement('div');
  stamp.style.whiteSpace = 'pre';
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;gap:4px;margin-top:.5rem';
  const note = document.createElement('div');
  note.style.cssText = 'color:#f88;font-size:.8rem;max-width:18rem';
  panel.append(stamp, buttons, note);
  if (!FRAME_MODE) {
    buttons.style.display = 'none';
    panel.style.pointerEvents = 'none';
  }
  document.body.appendChild(panel);

  const pad = (n) => String(n).padStart(2, '0');
  function show(seconds) {
    const frame = Math.floor(seconds * fps + 0.01);
    const whole = Math.floor(frame / fps);
    stamp.textContent = `frame ${frame}\n`
      + `${pad(Math.floor(whole / 60))}:${pad(whole % 60)}:${pad(Math.round(frame - whole * fps))}\n`
      + `${seconds.toFixed(3)}s @ ${fps}fps\n`
      + `speed ${video.playbackRate}x`; // set by the slow spots in script.js
  }

  function poll() {
    show(video.currentTime);
    requestAnimationFrame(poll);
  }
  poll();

  let target = null; // frame we last stepped to
  async function toggle() {
    target = null;
    if (video.paused) await video.play();
    else video.pause();
  }
  async function step(frames) {
    video.pause();
    if (target === null) target = Math.floor(video.currentTime * fps + 0.01);
    target = Math.max(0, target + frames);
    // aim for the middle of the frame so rounding can't land on its neighbor
    video.currentTime = (target + 0.5) / fps;
  }
  function run(action) {
    note.textContent = '';
    action().catch((error) => { note.textContent = `${error.name}: ${error.message}`; });
  }

  for (const [label, action] of [
    ['-10', () => step(-10)],
    ['-1', () => step(-1)],
    ['play/pause', toggle],
    ['+1', () => step(1)],
    ['+10', () => step(10)],
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.style.cssText = 'font:inherit;font-size:.9rem;padding:.4rem .6rem;cursor:pointer';
    // blur so a later Space press doesn't also click the button
    button.addEventListener('click', () => { button.blur(); run(action); });
    buttons.appendChild(button);
  }

  window.addEventListener('keydown', (event) => {
    if (!FRAME_MODE) return; // leave Space and arrows alone for visitors
    const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.code === 'Space') run(toggle);
    else if (direction) run(() => step(direction * (event.shiftKey ? 10 : 1)));
    else return;
    event.preventDefault();
  });
})();
