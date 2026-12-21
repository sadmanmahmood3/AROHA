import { renderLayout, openBag } from '../layout.js';
import { listProducts } from '../api.js';
import { productCard, emptyState, skeletonGrid, flagHTML } from '../components.js';
import { CONFIG } from '../config.js';
import { $, $$, esc, fitText, money, toast } from '../utils.js';
import { addToCart, comboDiscount } from '../cart.js';

// Big AROHA: about half the width on computers, most of the width on phones
// Campaign look: flag-green hero and a red "O" like the flag's disc
if (CONFIG.CAMPAIGN?.on) {
  $('#hero').classList.add('campaign');
  $('.hero-word').innerHTML = 'AR<span class="hero-o">O</span>HA';
}
fitText($('.hero-word'), (w) => (w < 800 ? 0.85 : 0.5));

// Scrolling text strip
const words = ['New drop', 'Oversized hoodies', 'Designed in Dhaka', 'Cash on delivery', 'Heavyweight fabric', 'AROHA'];
const line = words.map((w) => `<span>${w} —</span>`).join('');
$('#marquee').innerHTML = line + line;

// Fabric hunt film: full-width, plays silently while on screen; pause and sound buttons in the corner
const filmBox = $('#film');
const film = $('#filmVideo');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// Pick the video that fits the screen: landscape promo on wide screens, vertical film on phones
const wideScreen = window.matchMedia('(min-width: 801px)');
const pickFilm = () => {
  const wide = wideScreen.matches;
  const src = wide ? film.dataset.wide : film.dataset.tall;
  if (film.getAttribute('src') === src) return;
  const wasPlaying = !film.paused;
  filmBox.classList.toggle('wide', wide);
  film.poster = wide ? film.dataset.widePoster : film.dataset.tallPoster;
  film.src = src;
  if (wasPlaying) film.play().catch(() => {});
};
pickFilm();
wideScreen.addEventListener('change', pickFilm);
let userPaused = calm; // people who ask for less motion start paused
const showState = () => {
  filmBox.classList.toggle('is-paused', film.paused);
  filmBox.classList.toggle('has-sound', !film.muted);
  $('#filmPlay').setAttribute('aria-label', film.paused ? 'Play video' : 'Pause video');
  $('#filmSound').setAttribute('aria-label', film.muted ? 'Turn sound on' : 'Turn sound off');
  $('#filmSound').setAttribute('aria-pressed', String(!film.muted));
};
const playFilm = () => film.play().catch(() => {}).finally(showState);
['play', 'pause', 'volumechange'].forEach((ev) => film.addEventListener(ev, showState));
// Blurred copy that fills the sides on wide screens: follows the main video
const filmBg = $('#filmBg');
const bgShown = () => getComputedStyle(filmBg).display !== 'none';
film.addEventListener('play', () => {
  if (!bgShown()) return;
  filmBg.currentTime = film.currentTime;
  filmBg.play().catch(() => {});
});
film.addEventListener('pause', () => filmBg.pause());
film.addEventListener('timeupdate', () => {
  if (bgShown() && Math.abs(filmBg.currentTime - film.currentTime) > 0.4) filmBg.currentTime = film.currentTime;
});
new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && !userPaused) playFilm();
  else film.pause();
}, { threshold: 0.3 }).observe(film);
$('#filmPlay').addEventListener('click', () => {
  userPaused = !film.paused;
  if (userPaused) film.pause(); else playFilm();
});
$('#filmSound').addEventListener('click', () => {
  film.muted = !film.muted;
  if (!film.muted) { userPaused = false; playFilm(); }
});
showState();

// The new drop: featured hoodies (or the newest ones)
const drop = $('#dropGrid');
let dropProducts = [];
drop.innerHTML = skeletonGrid(2);
loadDrop();

const settings = await renderLayout();

if (CONFIG.CAMPAIGN?.on) {
  $('#heroFlag').innerHTML = `${flagHTML(120)}<p>${esc(CONFIG.CAMPAIGN.badge)}</p>`;
  $('#heroFlag').hidden = false;
}

// Combo offer: shown only while it is switched on in the database (site_settings.combo_percent)
if (settings.combo_percent) {
  $('#comboPct').textContent = settings.combo_percent;
  $$('.comboPctText').forEach((el) => { el.textContent = settings.combo_percent; });
  $('#combo').hidden = false;
  setupComboPicker(settings.combo_percent);
}

// "Shop the combo": choose 2 hoodies (any colours) and a size for each, then add both to the bag
function setupComboPicker(percent) {
  const modal = $('#comboModal');
  let picks = [];
  const inStock = (p) => p.sizes.filter((s) => s.in_stock).map((s) => s.size);

  const render = () => {
    $('#comboSlots').innerHTML = picks.map((pick, n) => `
      <div class="combo-slot" data-slot="${n}">
        <p class="combo-slot-label">Hoodie ${n + 1}</p>
        <div class="combo-options">
          ${dropProducts.map((p) => `
            <button type="button" class="combo-opt ${pick.id === p.id ? 'active' : ''}" data-pick="${p.id}" ${p.sold_out ? 'disabled' : ''}>
              <img src="${esc(p.images?.[0] || '')}" alt="">
              <span>${esc(p.color || p.name)}${p.sold_out ? ' · sold out' : ''}</span>
            </button>`).join('')}
        </div>
        <div class="size-grid">
          ${(dropProducts.find((p) => p.id === pick.id)?.sizes || []).map((s) => `
            <button type="button" class="size-btn ${pick.size === s.size ? 'selected' : ''}" data-size="${esc(s.size)}" ${s.in_stock ? '' : 'disabled'}>${esc(s.size)}</button>`).join('')}
        </div>
      </div>`).join('');
    const chosen = picks.map((pick) => dropProducts.find((p) => p.id === pick.id)).filter(Boolean);
    const sub = chosen.reduce((n, p) => n + p.price, 0);
    const off = comboDiscount(chosen.map((p) => ({ price: p.price, quantity: 1 })), percent);
    $('#comboTotal').innerHTML = chosen.length === 2
      ? `<s>${money(sub)}</s> <b>${money(sub - off)}</b> <span>you save ${money(off)}</span>` : '';
  };

  const open = () => {
    const available = dropProducts.filter((p) => !p.sold_out);
    if (!available.length) { toast('The hoodies are sold out right now.', 'error'); return; }
    // Start with one of each colour if there are two, so the choice is obvious
    picks = [0, 1].map((n) => ({ id: (available[n] || available[0]).id, size: '' }));
    render();
    modal.hidden = false;
    document.body.classList.add('panel-open');
  };
  const close = () => { modal.hidden = true; document.body.classList.remove('panel-open'); };

  $('#comboBtn').addEventListener('click', (e) => {
    if (!dropProducts.length) return; // products not loaded: just scroll to the drop
    e.preventDefault();
    open();
  });
  $('#comboClose').addEventListener('click', close);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !modal.hidden) close(); });

  $('#comboSlots').addEventListener('click', (e) => {
    const slot = e.target.closest('[data-slot]');
    if (!slot) return;
    const pick = picks[slot.dataset.slot];
    const opt = e.target.closest('[data-pick]');
    const size = e.target.closest('[data-size]');
    if (opt) {
      pick.id = opt.dataset.pick;
      const p = dropProducts.find((x) => x.id === pick.id);
      if (!inStock(p).includes(pick.size)) pick.size = '';
    }
    if (size) pick.size = size.dataset.size;
    render();
  });

  $('#comboAdd').addEventListener('click', () => {
    const missing = picks.findIndex((pick) => !pick.size);
    if (missing !== -1) { toast(`Choose a size for hoodie ${missing + 1}.`, 'error'); return; }
    picks.forEach((pick) => addToCart(dropProducts.find((p) => p.id === pick.id), pick.size, 1));
    close();
    openBag();
  });
}

// Big banner photo behind the hero (admin → Settings)
if (settings.hero_image) $('#heroBg').innerHTML = `<img src="${esc(settings.hero_image)}" alt="">`;

// Lookbook: photos uploaded in admin → Settings → Lookbook come first, then the Drop 01 shoot bundled with the site
const SHOOT = ['01-stairs', '02-white-duo', '03-rooftop-v2', '04-all-play-v2', '05-rooftop-talk', '06-all-play-back']
  .map((name) => `images/lookbook/${name}.jpg`);
const uploaded = Array.isArray(settings.lookbook_images) ? settings.lookbook_images.filter(Boolean) : [];
const looks = [...uploaded, ...SHOOT];
if (looks.length) {
  $('#lookbookGrid').innerHTML = looks.map((src, i) => `
    <figure class="lb-item ${looks.length % 2 === 1 && i === 0 ? 'wide' : ''}">
      <img src="${esc(src)}" alt="AROHA lookbook photo ${i + 1}" loading="${i < 2 ? 'eager' : 'lazy'}">
    </figure>`).join('');
  $('#lookbook').hidden = false;

  // Full-screen viewer: arrows, keyboard and swipe to go photo by photo
  const lb = $('#lightbox');
  const lbImg = lb.querySelector('img');
  let at = 0;
  const show = (i) => {
    at = (i + looks.length) % looks.length;
    lbImg.src = looks[at];
    lb.querySelector('.lb-count').textContent = `${at + 1} / ${looks.length}`;
  };
  const close = () => lb.classList.remove('open');
  $$('.lb-item img').forEach((img, i) => img.addEventListener('click', () => { show(i); lb.classList.add('open'); }));
  lb.querySelector('.lb-prev').addEventListener('click', () => show(at - 1));
  lb.querySelector('.lb-next').addEventListener('click', () => show(at + 1));
  lb.querySelector('.lb-close').addEventListener('click', close);
  lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'ArrowLeft') show(at - 1);
    if (e.key === 'ArrowRight') show(at + 1);
    if (e.key === 'Escape') close();
  });
  let x0 = null;
  lb.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 40) show(at + (dx < 0 ? 1 : -1));
    x0 = null;
  });
}

async function loadDrop() {
  try {
    let products = await listProducts({ category: 'hoodie', featured: true, limit: 4 });
    if (!products.length) products = await listProducts({ category: 'hoodie', limit: 2 });
    dropProducts = products;
    drop.innerHTML = products.length
      ? products.map(productCard).join('')
      : emptyState('First drop coming soon', 'Our new hoodies are almost here. Check back very soon.');
  } catch (err) {
    console.error(err);
    drop.innerHTML = emptyState('Could not load the drop', 'Please refresh the page in a moment.');
  }
}
