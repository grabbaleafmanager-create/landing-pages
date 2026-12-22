// Video sequence
// open the page with ?frames to step through the video (no breaks, starts at 0)
const FRAME_MODE = new URLSearchParams(location.search).has('frames');
// Open the page with ?hold=presents, ?hold=intro, ?hold=anniversary or ?hold=presale to freeze on that break
// and inspect or restyle it. No timers run; the video stays paused.
const HOLD = ['presents', 'intro', 'anniversary', 'presale'].find((name) => name === new URLSearchParams(location.search).get('hold'));
const FPS = 24;
// Frames to skip: [first frame, last frame]. Playback jumps from the first to just after the last.
const SKIP_FRAMES = [
  [145, 441],
  [625, 810],
];           // frame rate of both MP4s
// Slow motion spots: [first frame, last frame, speed]. Normal speed everywhere else.
// Frame numbers come from ?frames. Speed: 0.5 = half, 0.25 = quarter.
const SLOW_SPOTS = [
  // [115, 122, 0.25],  <- example: remove the // to use it
];
const PRESALE_BLOCK = true;  // false = no final break; the video just stops on STOP_FRAME
const START_AT = FRAME_MODE ? 0 : 15.5 / FPS; // start on frame 15
const PRESENTS_HOLD = 2;  // seconds the "Grabba Leaf presents" screen holds after fading in
const FADE_IN = 1;        // seconds each intro fade takes; keep in step with .reveal in styles.css
const TEXT_DELAY = 2;     // seconds after the logo starts fading in before "is back in 2027" does
const TEXT_OUT = 2;       // seconds after the video starts before the intro logo and text fade out
const FINAL_BREAK_AFTER = 4; // seconds after the anniversary break ends before the final break shows (the video keeps playing)
const STOP2_FRAME = 144;  // the video stops here, fades to black and shows the anniversary break
const STOP2_HOLD = 3;     // seconds the anniversary text holds once faded in
const STOP_FRAME = 919;   // the video freezes here and does not loop
const MAX_LOAD_WAIT = 45; // on a very slow connection, give up waiting and stream instead
const PRESALE_FRAME = 918; // only used by ?hold=presale: the frame it freezes on

// Portrait screens get the vertical cut, everything else gets the wide one.
const video = document.getElementById('hero');
const portrait = window.matchMedia('(orientation: portrait)').matches;
video.muted = true; // required for autoplay; the soundtrack is a separate file
const videoFile = portrait ? 'media/vertical.mp4' : 'media/wide.mp4';

const soundToggle = document.getElementById('soundToggle');
const soundtrack = document.getElementById('soundtrack');
let soundOn = false;
let breakAudio = false; // true while the video is paused on purpose (anniversary break, the end) but the soundtrack plays on

const overlay = document.getElementById('overlay');
const introBg = document.getElementById('introBg'); // the artwork behind the intro
const endBg = document.getElementById('endBg'); // the artwork that fades in when the video ends
// Progress messages, to show where playback stops if it ever stalls.
const log = (...args) => console.log('[420]', ...args);
video.addEventListener('error', () => log('video error:', video.error?.code, video.error?.message));
video.addEventListener('playing', () => log('video playing'));
video.addEventListener('pause', () => log('video paused'));
video.addEventListener('waiting', () => log('video waiting for data'));

const breakIntro = document.getElementById('breakIntro');
const presents = document.getElementById('presents');
const presentsLogo = document.getElementById('presentsLogo');
const presentsText = document.getElementById('presentsText');
const replayButton = document.getElementById('replayButton');
const breakAnniversary = document.getElementById('breakAnniversary');
const anniversaryText = document.getElementById('anniversaryText');
const introLogo = document.getElementById('introLogo');
const introText = document.getElementById('introText');
const ticketsButton = document.getElementById('ticketsButton');
const breakPresale = document.getElementById('breakPresale');
const wait = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

async function resume(hideOverlay = true) {
  if (hideOverlay) overlay.classList.remove('show');
  try {
    await video.play();
  } catch (error) {
    // e.g. iPhone Low Power Mode blocks autoplay: start on the first tap instead
    log('autoplay refused:', error.name);
    document.addEventListener('click', () => video.play(), { once: true });
  }
}

// download the whole video before playing it, showing real progress
const loader = document.getElementById('loader');
const loaderFill = document.getElementById('loaderFill');
const loaderText = document.getElementById('loaderText');
function showLoaded(percent) {
  loaderFill.style.width = `${percent}%`;
  loaderText.textContent = `${percent}% loaded`;
  loader.setAttribute('aria-valuenow', percent);
}
// Used for the percentage when the server compresses the file and so doesn't say
// how big it is. Update these (size in bytes) if you replace a video.
const VIDEO_VERSION = 3;  // bump when you replace a video, so phones don't use the old one
const FILE_SIZES = {
  'media/vertical.mp4': 10591200,
  'media/wide.mp4': 10953605,
};
async function download(file) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), MAX_LOAD_WAIT * 1000);
  try {
    const response = await fetch(`${file}?v=${VIDEO_VERSION}`, { signal: abort.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const compressed = response.headers.get('content-encoding');
    const total = (!compressed && Number(response.headers.get('content-length'))) || FILE_SIZES[file];
    const reader = response.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (total) showLoaded(Math.min(99, Math.floor(received / total * 100)));
    }
    video.src = URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
    showLoaded(100);
    log('fully loaded');
  } catch (error) {
    log('full download failed, streaming instead:', error.name, error.message);
    video.src = `${file}?v=${VIDEO_VERSION}`;
  } finally {
    clearTimeout(timer);
    loader.classList.add('done'); // fade the loading UI out
  }
}

// Phones may not prepare a video until playback is requested, so play it
// briefly behind the black screen, then rewind to the start point.
async function prepare() {
  try {
    await video.play();
    video.pause();
  } catch (error) {
    log('preload play refused:', error.name);
  }
  video.currentTime = START_AT;
}

let introOver = false;
let introRun = 0; // which run of the intro is current; a replay cancels the older one
// ?hold= : freeze on one break, with no timers
async function holdOn(name) {
  log('holding on:', name);
  await download(videoFile);
  if (name === 'presents') { // the presents screen, faded in; nothing else
    presentsLogo.classList.add('in');
    presentsText.classList.add('in');
    return;
  }
  presents.hidden = true;
  if (name === 'intro') { // logo and text, fully faded in, on black
    loader.hidden = true;
    introLogo.classList.add('in');
    introText.classList.add('in');
    return;
  }
  if (name === 'anniversary') { // the anniversary text, faded in, on black
    breakIntro.hidden = true;
    loader.hidden = true;
    breakAnniversary.hidden = false;
    anniversaryText.classList.add('in');
    return;
  }
  if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
    await new Promise((done) => video.addEventListener('loadedmetadata', done, { once: true }));
  }
  video.currentTime = (PRESALE_FRAME + 0.5) / FPS;
  overlay.classList.remove('solid');
  breakIntro.hidden = true;
  loader.hidden = true;
  breakPresale.hidden = false;
  replayButton.hidden = false;
  overlay.classList.add('show');
}

// intro: the logo is on black from page load
if (FRAME_MODE) {
  overlay.classList.remove('show');
  download(videoFile); // the full file is seekable even on servers that can't seek
} else if (HOLD) {
  holdOn(HOLD);
} else {
  playIntro(download(videoFile).then(prepare));
}

// The whole intro: presents screen, the loading bar (only if the video is still downloading),
// the logo, the text, then the video starts. Replay runs it again from the top.
// `loaded` is the promise for the video download; on a replay it is already done.
async function playIntro(loaded) {
  const run = ++introRun;
  let ready = false;
  loaded.then(() => { ready = true; });
  const hold = async (seconds) => { // a newer run (replay) cancels an older one
    await wait(seconds);
    if (run !== introRun) throw new Error('intro cancelled');
  };
  try {
    // "Grabba Leaf presents" first; the download carries on behind it
    presents.hidden = false;
    presentsLogo.classList.add('in');
    presentsText.classList.add('in');
    await hold(FADE_IN + PRESENTS_HOLD);
    presentsLogo.classList.remove('in');
    presentsText.classList.remove('in');
    await hold(FADE_IN);
    presents.hidden = true;
    if (!ready) loader.hidden = false; // still downloading: show the loading bar
    await loaded;
    if (run !== introRun) return;
    introLogo.classList.add('in');
    await hold(TEXT_DELAY);
    introText.classList.add('in');
    await hold(FADE_IN);
    introOver = true;
    log('intro over');
    loader.hidden = true;
    overlay.classList.remove('solid'); // the video shows behind the logo and text
    introBg.classList.remove('show'); // the artwork fades out to the video
    await resume(false);
    await hold(TEXT_OUT);
    introLogo.classList.remove('in');
    introText.classList.remove('in');
    await hold(FADE_IN);
    breakIntro.hidden = true;
    overlay.classList.remove('show');
  } catch (error) {
    if (run === introRun) log('could not start:', error.name, error.message);
  }
}

// Checked on every screen refresh, so slow spots and breaks land on time.
// The final break appears over the playing video. The video only stops on STOP_FRAME,
// and the replay button only shows then.
let finalTimer;
function scheduleFinalBreak(seconds) {
  clearTimeout(finalTimer);
  if (!PRESALE_BLOCK || FRAME_MODE || HOLD) return;
  finalTimer = setTimeout(() => {
    breakIntro.hidden = true;
    breakPresale.hidden = false;
    overlay.classList.add('show');
  }, seconds * 1000);
}
// Stop 2: at STOP2_FRAME the video stops, fades to black and shows the anniversary text.
// The text fades out, the black fades away and the video carries on. The final break
// is timed from here.
let anniversaryShown = false;
async function anniversaryBreak() {
  anniversaryShown = true;
  breakAudio = true; // set first, so the video's pause doesn't stop the soundtrack
  video.pause();
  video.currentTime = (STOP2_FRAME + 0.5) / FPS; // the check can run a frame late, so snap back
  overlay.classList.add('fade-bg');
  breakAnniversary.hidden = false;
  overlay.classList.add('show');   // still see-through at this point
  void overlay.offsetWidth;        // let the browser register that before the next step
  overlay.classList.add('solid');  // the video fades to black
  await wait(FADE_IN);
  anniversaryText.classList.add('in');
  await wait(FADE_IN + STOP2_HOLD);
  anniversaryText.classList.remove('in');
  await wait(FADE_IN);
  breakAnniversary.hidden = true;
  overlay.classList.remove('solid'); // the black fades away as the video carries on
  breakAudio = false;
  await resume(false); // when the video plays, the soundtrack jumps to its position
  await wait(FADE_IN);
  overlay.classList.remove('show', 'fade-bg');
  scheduleFinalBreak(FINAL_BREAK_AFTER);
}
function watch() {
  const frame = Math.floor(video.currentTime * FPS + 0.01);
  if (!FRAME_MODE && !HOLD && !video.paused && breakIntro.hidden && !anniversaryShown && frame >= STOP2_FRAME) {
    anniversaryBreak(); // checked before the skips, which start on the next frame
  }
  const spot = SLOW_SPOTS.find(([first, last]) => frame >= first && frame <= last);
  const rate = spot ? spot[2] : 1;
  if (video.playbackRate !== rate) video.playbackRate = rate;

  const skip = FRAME_MODE || HOLD || video.paused ? null
    : SKIP_FRAMES.find(([first, last]) => frame >= first && frame <= last);
  if (skip) video.currentTime = (skip[1] + 1.5) / FPS; // land mid-frame, just past the skipped section

  if (!FRAME_MODE && !HOLD && !video.paused && frame >= STOP_FRAME) {
    breakAudio = true; // the soundtrack plays on to its end
    video.pause();
    video.currentTime = (STOP_FRAME + 0.5) / FPS; // the check can run a frame late, so snap back
    endBg.classList.add('show');
    replayButton.hidden = false;
    log('stopped on frame', STOP_FRAME);
  }

  // keep the soundtrack on the video's position: after a skipped section the video jumps
  // forward, so the audio jumps with it; slow spots slow the audio down too
  if (soundOn && !soundtrack.paused && !video.paused) {
    if (Math.abs(soundtrack.currentTime - video.currentTime) > 0.15) soundtrack.currentTime = video.currentTime;
    if (soundtrack.playbackRate !== rate) soundtrack.playbackRate = rate;
  }

  requestAnimationFrame(watch);
}
watch();

// replay: put everything back as on first load (black screen, "Grabba Leaf presents",
// the intro, the video, stop 2 and the final break), without downloading the video again
replayButton.addEventListener('click', () => {
  clearTimeout(finalTimer);
  anniversaryShown = false;
  breakAudio = false;
  endBg.classList.remove('show');
  introBg.classList.add('show');
  introOver = false;
  video.pause();
  video.currentTime = START_AT;
  soundtrack.pause();
  replayButton.hidden = true;
  breakPresale.hidden = true;
  breakAnniversary.hidden = true;
  anniversaryText.classList.remove('in');
  loader.hidden = true;
  introLogo.classList.remove('in');
  introText.classList.remove('in');
  presentsLogo.classList.remove('in');
  presentsText.classList.remove('in');
  breakIntro.hidden = false;
  overlay.classList.remove('fade-bg');
  overlay.classList.add('solid', 'show');
  playIntro(Promise.resolve());
});

// both ticket buttons open the Eventbrite checkout pop-up (by clicking its trigger button).
// If Eventbrite's script didn't load, they open the event page in a new tab instead.
const EVENT_URL = 'https://www.eventbrite.com/e/grabba-gang-420-party-2027-tickets-2006449130361';
let checkoutReady = false;
function openTickets() {
  if (checkoutReady) document.getElementById('eventbrite-widget-modal-trigger-2006449130361').click();
  else window.open(EVENT_URL, '_blank', 'noopener');
}
for (const id of ['presaleCta', 'ticketsButton']) {
  document.getElementById(id).addEventListener('click', openTickets);
}

// The speaker button turns the soundtrack on and off. The soundtrack follows the
// video: same position, pausing and resuming with it. The video is never unmuted.
function showSound(on) {
  soundOn = on;
  soundToggle.classList.toggle('is-on', on);
  soundToggle.setAttribute('aria-label', on ? 'Mute' : 'Unmute');
}
async function playSoundtrack() {
  soundtrack.currentTime = video.currentTime;
  try {
    await soundtrack.play();
    // tapped while the video is stopped: the tap unlocked audio, so wait for the video
    if (video.paused && !breakAudio) soundtrack.pause();
  } catch (error) {
    if (error.name === 'AbortError') return; // paused again before it could start
    log('audio failed:', error.name, error.message);
    showSound(false);
  }
}
soundToggle.addEventListener('click', () => {
  showSound(!soundOn);
  if (soundOn) playSoundtrack();
  else soundtrack.pause();
});
video.addEventListener('playing', () => { if (soundOn) playSoundtrack(); });
soundtrack.addEventListener('ended', () => showSound(false)); // finished: the button goes back to "unmute"
for (const type of ['pause', 'waiting', 'ended']) {
  video.addEventListener(type, () => { if (!breakAudio) soundtrack.pause(); });
}

// Newsletter signup: the email goes to subscribe.php, which holds the Mailchimp key
const signup = document.getElementById('signup');
const signupMessage = document.getElementById('signupMessage');
signup.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = signup.querySelector('button');
  button.disabled = true;
  signupMessage.textContent = 'Signing you up…';
  try {
    const response = await fetch(signup.action, { method: 'POST', body: new FormData(signup) });
    const result = await response.json();
    signupMessage.textContent = result.message || 'Something went wrong. Please try again.';
    if (result.ok) signup.reset();
  } catch (error) {
    log('signup failed:', error.name, error.message);
    signupMessage.textContent = 'Something went wrong. Please try again.';
  }
  button.disabled = false;
});

// Eventbrite checkout, as a pop-up opened by the "Buy Tickets" button
var exampleCallback = function() {
  console.log('Order complete!');
};

try {
  window.EBWidgets.createWidget({
    widgetType: 'checkout',
    eventId: '2006449130361',
    modal: true,
    modalTriggerElementId: 'eventbrite-widget-modal-trigger-2006449130361',
    onOrderComplete: exampleCallback  // Method called when an order has successfully completed
  });
  checkoutReady = true;
} catch (error) {
  log('Eventbrite checkout unavailable:', error.name, error.message);
}

// Event name, date and description come from Eventbrite, through eventbrite.php (which
// holds the token). If that fails, the text already in index.html stays.
const KEEP_TAGS = ['P', 'BR', 'H3', 'H4', 'UL', 'OL', 'LI', 'STRONG', 'B', 'EM', 'I', 'U', 'A', 'IMG'];

// Copies only plain formatting, links and pictures from Eventbrite's HTML: no scripts,
// styles or other attributes.
function cleanCopy(from, to) {
  for (const node of from.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      to.append(node.textContent);
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || ['SCRIPT', 'STYLE', 'IFRAME'].includes(node.tagName)) continue;
    const tag = ['H1', 'H2'].includes(node.tagName) ? 'H3' : node.tagName; // the event name is the only h2
    if (!KEEP_TAGS.includes(tag)) { // e.g. div or span: keep what's inside
      cleanCopy(node, to);
      continue;
    }
    const copy = document.createElement(tag);
    const link = node.getAttribute('href') || '';
    if (tag === 'A' && /^(https?:|mailto:)/i.test(link)) {
      copy.href = link;
      copy.target = '_blank';
      copy.rel = 'noopener noreferrer';
    }
    if (tag === 'IMG') {
      const source = node.getAttribute('src') || '';
      if (!/^https:/i.test(source)) continue;
      copy.src = source;
      copy.alt = node.getAttribute('alt') || '';
    }
    cleanCopy(node, copy);
    to.append(copy);
  }
}

// Lightbox for the gallery: click a picture to see it large; arrow buttons and
// the keyboard (Esc, left, right) move through them.
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightboxImg');
let lightboxIndex = 0;
function showLightbox(index) {
  const pictures = [...document.querySelectorAll('#gallery img')];
  if (!pictures.length) return;
  lightboxIndex = (index + pictures.length) % pictures.length;
  lightboxImg.src = pictures[lightboxIndex].src;
  lightboxImg.alt = pictures[lightboxIndex].alt;
  if (!lightbox.open) lightbox.showModal();
}
document.getElementById('gallery').addEventListener('click', (event) => {
  const link = event.target.closest('a');
  if (!link) return;
  event.preventDefault();
  showLightbox([...document.querySelectorAll('#gallery a')].indexOf(link));
});
lightbox.querySelector('.lb-close').addEventListener('click', () => lightbox.close());
lightbox.querySelector('.lb-prev').addEventListener('click', () => showLightbox(lightboxIndex - 1));
lightbox.querySelector('.lb-next').addEventListener('click', () => showLightbox(lightboxIndex + 1));
lightbox.addEventListener('click', (event) => { if (event.target === lightbox) lightbox.close(); }); // the dark backdrop
lightbox.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft') showLightbox(lightboxIndex - 1);
  if (event.key === 'ArrowRight') showLightbox(lightboxIndex + 1);
});

async function showEventDetails() {
  try {
    const response = await fetch('eventbrite.php');
    const details = await response.json();
    if (!details.ok) return;

    document.getElementById('eventName').textContent = details.name;

    const date = /^(\d{4})-(\d{2})-(\d{2})/.exec(details.start);
    if (date) {
      const [, year, month, day] = date.map(Number);
      // "April 20, 2027", the same format as the text already in index.html
      const monthName = new Date(Date.UTC(year, month - 1, day)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
      document.getElementById('eventDate').textContent = `${monthName} ${day}, ${year}`;
      const dayPart = document.createElement('span');
      dayPart.className = 'day';
      dayPart.textContent = day;
      document.getElementById('presaleDate').replaceChildren(`${monthName} `, dayPart, `, ${year}`);
    }

    // venue: name, then the address as a Google Maps link (the text in index.html stays if there's none)
    const venue = details.venue;
    if (venue && Array.isArray(venue.lines) && venue.lines.length) {
      const link = document.createElement('a');
      link.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(venue.map);
      link.target = '_blank';
      link.rel = 'noopener';
      venue.lines.forEach((line, i) => { if (i) link.append(document.createElement('br')); link.append(line); });
      const parts = venue.name ? [venue.name, document.createElement('br'), link] : [link];
      document.getElementById('eventVenue').replaceChildren(...parts);
    }

    const description = document.createDocumentFragment();
    cleanCopy(new DOMParser().parseFromString(details.description, 'text/html').body, description);
    // the pictures go into a masonry gallery under the text instead of sitting inline
    const gallery = document.getElementById('gallery');
    const pictures = [...description.querySelectorAll('img')];
    for (const picture of pictures) {
      const parent = picture.parentElement;
      picture.loading = 'lazy';
      const link = document.createElement('a'); // click to see it full size
      link.href = picture.src;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      picture.replaceWith(link);
      link.append(picture);
      gallery.append(link);
      // drop a wrapper that only held the picture, so it leaves no blank gap
      if (parent && parent !== description && !parent.textContent.trim() && !parent.querySelector('img')) parent.remove();
    }
    gallery.hidden = !pictures.length;
    if (description.textContent.trim()) document.getElementById('eventDescription').replaceChildren(description);
  } catch (error) {
    log('event details unavailable:', error.name, error.message);
  }
}
showEventDetails();
