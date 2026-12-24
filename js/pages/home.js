import { renderLayout, openBag } from '../layout.js';
import { listProducts } from '../api.js';
import { productCard, emptyState, skeletonGrid, flagHTML, timeLeft } from '../components.js';
import { CONFIG, campaignOn } from '../config.js';
import { $, $$, esc, fitText, money, toast } from '../utils.js';
import { addToCart, comboDiscount, bundlePercent, nextBundle } from '../cart.js';

// Big AROHA: about half the width on computers, most of the width on phones
// Campaign look: flag-green hero and a red "O" like the flag's disc
if (campaignOn()) {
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
// Computers get the sharper (bigger) file; phones keep the lighter one already in the page
if (window.matchMedia('(min-width: 801px)').matches) film.src = film.dataset.hq;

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

if (campaignOn()) {
  $('#heroFlag').innerHTML = `${flagHTML(120)}<p>${esc(CONFIG.CAMPAIGN.badge)}</p>`;
  $('#heroFlag').hidden = false;
}

// Bundle offer ("buy more, save more"): shown only while it is switched on in the database (site_settings.combo_tiers)
const tiers = settings.combo_tiers;
if (tiers && Object.keys(tiers).length) {
  const steps = Object.keys(tiers).map(Number).sort((a, b) => a - b);
  $('#bundleTiers').innerHTML = steps.map((n, i) => `
    <li><b>${tiers[n]}% off</b><span>${n}${i === steps.length - 1 ? '+' : ''} hoodies</span></li>`).join('');
  $('#comboNote').innerHTML = steps.map((n, i) => `${n}${i === steps.length - 1 ? '+' : ''} hoodies = <b>${tiers[n]}% off</b>`).join(' · ')
    + '. Mix any colours: black, off-white, or both.';
  if (campaignOn() && CONFIG.CAMPAIGN.notice) $('#comboNotice').textContent = CONFIG.CAMPAIGN.notice;
  if (campaignOn() && CONFIG.CAMPAIGN.until) {
    const box = $('#countdown');
    box.hidden = false;
    const pad = (n) => String(n).padStart(2, '0');
    const tick = () => {
      const t = timeLeft(CONFIG.CAMPAIGN.until);
      if (t.done) { box.hidden = true; $('#comboNotice').textContent = ''; clearInterval(timer); return; }
      box.querySelector('[data-cd="d"]').textContent = t.d;
      box.querySelector('[data-cd="h"]').textContent = pad(t.h);
      box.querySelector('[data-cd="m"]').textContent = pad(t.m);
      box.querySelector('[data-cd="s"]').textContent = pad(t.s);
    };
    const timer = setInterval(tick, 1000);
    tick();
  }
  $('#combo').hidden = false;
  setupBundlePicker(steps[0]);
}

// "Build your bundle": pick hoodies one by one (any colour + size), add more for a bigger discount
function setupBundlePicker(minPieces) {
  const MAX = 6;
  const modal = $('#comboModal');
  let picks = [];
  const inStock = (p) => p.sizes.filter((s) => s.in_stock).map((s) => s.size);

  const render = () => {
    $('#comboSlots').innerHTML = picks.map((pick, n) => `
      <div class="combo-slot" data-slot="${n}">
        <div class="combo-slot-head">
          <p class="combo-slot-label">Hoodie ${n + 1}</p>
          ${n >= minPieces ? `<button type="button" class="combo-remove" data-remove aria-label="Remove hoodie ${n + 1}">Remove</button>` : ''}
        </div>
        <div class="combo-options">
          ${dropProducts.map((p) => `
            <button type="button" class="combo-opt ${pick.id === p.id ? 'active' : ''}" data-pick="${p.id}" aria-pressed="${pick.id === p.id}" ${p.sold_out ? 'disabled' : ''}>
              <img src="${esc(p.images?.[0] || '')}" alt="">
              <span>${esc(p.color || p.name)}${p.sold_out ? ' · sold out' : ''}</span>
              <i class="combo-check" aria-hidden="true">✓</i>
            </button>`).join('')}
        </div>
        <div class="size-grid">
          ${(dropProducts.find((p) => p.id === pick.id)?.sizes || []).map((s) => `
            <button type="button" class="size-btn ${pick.size === s.size ? 'selected' : ''}" data-size="${esc(s.size)}" ${s.in_stock ? '' : 'disabled'}>${esc(s.size)}</button>`).join('')}
        </div>
      </div>`).join('') + (picks.length < MAX ? `
      <button type="button" class="combo-more" data-more>+ Add another hoodie${(() => {
        const next = nextBundle(picks.length, tiers);
        return next && next.more === 1 ? ` <b>(${next.percent}% off)</b>` : '';
      })()}</button>` : '');

    const chosen = picks.map((pick) => dropProducts.find((p) => p.id === pick.id)).filter(Boolean);
    const items = chosen.map((p) => ({ price: p.price, quantity: 1 }));
    const sub = chosen.reduce((n, p) => n + p.price, 0);
    const off = comboDiscount(items, tiers);
    const pct = bundlePercent(chosen.length, tiers);
    $('#comboTotal').innerHTML = `<span class="combo-pct">${chosen.length} hoodies · ${pct}% off</span>
      <s>${money(sub)}</s> <b>${money(sub - off)}</b> <span>you save ${money(off)}</span>`;
    $('#comboAdd').textContent = `Add ${chosen.length} to bag`;
  };

  const open = () => {
    const available = dropProducts.filter((p) => !p.sold_out);
    if (!available.length) { toast('The hoodies are sold out right now.', 'error'); return; }
    // Start with one of each colour if there are two, so the choice is obvious
    picks = Array.from({ length: minPieces }, (_, n) => ({ id: (available[n] || available[0]).id, size: '' }));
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
    if (e.target.closest('[data-more]')) {
      const available = dropProducts.filter((p) => !p.sold_out);
      picks.push({ id: available[picks.length % available.length].id, size: '' });
      render();
      $('#comboSlots').lastElementChild?.previousElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    const slot = e.target.closest('[data-slot]');
    if (!slot) return;
    const n = Number(slot.dataset.slot);
    if (e.target.closest('[data-remove]')) { picks.splice(n, 1); render(); return; }
    const pick = picks[n];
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
