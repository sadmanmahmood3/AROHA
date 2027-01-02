// Builds the parts shared by every page: announcement bar, header, bag drawer, footer.
import { CONFIG, campaignOn } from './config.js';
import { isConfigured } from './supabase.js';
import { getSettings } from './api.js';
import { getCart, setQty, removeItem, cartCount, cartSubtotal, comboDiscount, bundlePercent, nextBundle } from './cart.js';
import { $, esc, money } from './utils.js';

let comboTiers = null; // bundle offer tiers, filled in once the shop settings load
import { placeholderHTML, flagHTML, timeLeft } from './components.js';

export async function renderLayout({ active = '' } = {}) {
  // Influencer links like arohabd.com/?promo=RAFI10 — remember the code for checkout
  try {
    const code = new URLSearchParams(location.search).get('promo');
    if (code && /^[A-Za-z0-9_-]{3,30}$/.test(code)) localStorage.setItem('aroha_promo', code.toUpperCase());
  } catch {}
  const { email } = CONFIG.CONTACT;
  const social = Object.entries(CONFIG.SOCIAL).filter(([, url]) => url);

  const top = document.createElement('div');
  top.innerHTML = `
    ${!isConfigured ? `<div class="setup-banner">Preview mode — the website isn't connected to the database yet. Follow <b>README.md</b> to finish setup.</div>` : ''}
    <header class="site-header" id="siteHeader">
      <div class="header-inner">
        <button class="icon-btn menu-toggle" id="menuToggle" aria-label="Open menu" aria-expanded="false">
          <span></span><span></span>
        </button>
        <nav class="main-nav" aria-label="Main">
          <a href="shop.html" class="${active === 'shop' ? 'active' : ''}">Shop</a>
          <a href="index.html#lookbook">Lookbook</a>
          <a href="info.html" class="${active === 'help' ? 'active' : ''}">Help</a>
        </nav>
        <a href="index.html" class="logo" aria-label="${CONFIG.BRAND} home">${logoHTML()}</a>
        <div class="header-actions">
          <a href="account.html" class="hide-sm ${active === 'account' ? 'active' : ''}">Account</a>
          <button class="bag-btn" id="bagBtn" aria-label="Open bag">Bag (<span id="bagCount">0</span>)</button>
        </div>
      </div>
      <div class="mobile-menu" id="mobileMenu">
        <a href="shop.html">Shop</a>
        <a href="index.html#lookbook">Lookbook</a>
        <a href="account.html">Account</a>
        <a href="info.html#contact">Contact</a>
      </div>
    </header>`;
  document.body.prepend(...top.children);
  // The monogram is the "A", so the text reads "ROHA". If the picture is missing, show the full name.
  document.querySelectorAll('.logo-img').forEach((img) => {
    const hide = () => {
      const text = img.parentElement?.querySelector('.logo-text');
      if (text) text.textContent = CONFIG.BRAND;
      img.remove();
    };
    if (img.complete && !img.naturalWidth) hide(); else img.addEventListener('error', hide);
  });

  const bottom = document.createElement('div');
  bottom.innerHTML = `
    <footer class="site-footer">
      <div class="footer-grid">
        <div>
          <p class="footer-head">Shop</p>
          <a href="shop.html">Hoodies</a>
          <a href="index.html#lookbook">Lookbook</a>
        </div>
        <div>
          <p class="footer-head">Help</p>
          <a href="info.html#shipping">Shipping</a>
          <a href="info.html#returns">Returns</a>
          <a href="privacy.html">Privacy</a>
        </div>
        <div>
          <p class="footer-head">Contact</p>
          <a href="mailto:${email}" title="${email}">Email</a>
          ${social.map(([name, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${name[0].toUpperCase() + name.slice(1)}</a>`).join('')}
        </div>
      </div>
      <div class="footer-bottom">
        <span>© ${new Date().getFullYear()} ${CONFIG.BRAND}. All rights reserved.</span>
        <span>Designed in Dhaka</span>
      </div>
    </footer>

    <div class="drawer-overlay" id="drawerOverlay"></div>
    <aside class="drawer" id="bagDrawer" aria-label="Shopping bag" aria-hidden="true">
      <div class="drawer-head">
        <p class="drawer-title">Bag (<span id="drawerCount">0</span>)</p>
        <button class="icon-btn close-btn" id="bagClose" aria-label="Close bag">✕</button>
      </div>
      <div class="drawer-body" id="bagItems"></div>
      <div class="drawer-foot" id="bagFoot"></div>
    </aside>
    <div class="toast" id="toast" role="status"></div>`;
  document.body.append(...bottom.children);

  // Mobile menu
  const toggle = $('#menuToggle');
  toggle.addEventListener('click', () => {
    const open = document.body.classList.toggle('menu-open');
    toggle.setAttribute('aria-expanded', open);
  });

  // Header shadow on scroll
  const header = $('#siteHeader');
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Bag drawer
  $('#bagBtn').addEventListener('click', openBag);
  $('#bagClose').addEventListener('click', closeBag);
  $('#drawerOverlay').addEventListener('click', closeBag);
  document.addEventListener('keydown', (e) => e.key === 'Escape' && closeBag());
  $('#bagItems').addEventListener('click', onBagClick);
  window.addEventListener('cart:change', renderBag);
  window.addEventListener('storage', renderBag); // bag changed in another tab
  renderBag();

  // Settings come from the database; the page is already drawn, so a slow database can't block it
  const settings = await getSettings();
  comboTiers = settings.combo_tiers || null;
  renderBag();
  if (campaignOn()) {
    const bar = document.createElement('div');
    bar.className = 'announce campaign-strip';
    bar.innerHTML = `${flagHTML(30)}<span><span class="strip-long">${esc(CONFIG.CAMPAIGN.strip)}${CONFIG.CAMPAIGN.until ? ' · ' : ''}</span>${CONFIG.CAMPAIGN.until ? '<span class="strip-short">Sale </span>ends in <b class="strip-count" id="stripCount"></b>' : ''} <span class="more">${esc(CONFIG.CAMPAIGN.stripMore || '')}</span></span>`;
    // Live countdown in the strip, updated every second; the strip disappears when time runs out
    if (CONFIG.CAMPAIGN.until) {
      const tick = () => {
        const t = timeLeft(CONFIG.CAMPAIGN.until);
        if (t.done) { bar.remove(); clearInterval(timer); return; }
        const el = bar.querySelector('#stripCount');
        if (el) el.textContent = `${t.d}d ${t.h}h ${t.m}m ${String(t.s).padStart(2, '0')}s`;
      };
      const timer = setInterval(tick, 1000);
      tick();
    }
    header.before(bar);
  } else if (settings.announcement) {
    const bar = document.createElement('div');
    bar.className = 'announce';
    bar.innerHTML = `<span>${esc(settings.announcement)}</span>`;
    header.before(bar);
  }
  return settings;
}

export function logoHTML() {
  return `<img class="logo-img" src="${CONFIG.LOGO}" alt=""><span class="logo-text">${CONFIG.BRAND.slice(1)}</span>`;
}

export function openBag() {
  document.body.classList.add('bag-open');
  $('#bagDrawer').setAttribute('aria-hidden', 'false');
}

export function closeBag() {
  document.body.classList.remove('bag-open');
  $('#bagDrawer')?.setAttribute('aria-hidden', 'true');
}

function onBagClick(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const { id, size, act } = btn.dataset;
  const item = getCart().find((i) => i.product_id === id && i.size === size);
  if (!item) return;
  if (act === 'inc') setQty(id, size, item.quantity + 1);
  if (act === 'dec') setQty(id, size, item.quantity - 1);
  if (act === 'remove') removeItem(id, size);
}

function renderBag() {
  const items = getCart();
  const count = cartCount();
  $('#bagCount').textContent = count;
  $('#drawerCount').textContent = count;

  if (!items.length) {
    $('#bagItems').innerHTML = `
      <div class="bag-empty">
        <p>Your bag is empty.</p>
        <a href="shop.html" class="btn btn-dark">Shop now</a>
      </div>`;
    $('#bagFoot').innerHTML = '';
    return;
  }

  $('#bagItems').innerHTML = items.map((i) => `
    <div class="bag-item">
      <a href="product.html?id=${i.product_id}" class="bag-img">
        ${i.image ? `<img src="${esc(i.image)}" alt="">` : placeholderHTML('A')}
      </a>
      <div class="bag-info">
        <a href="product.html?id=${i.product_id}" class="bag-name">${esc(i.name)}</a>
        <p class="muted small">${i.color ? esc(i.color) + ' · ' : ''}Size ${esc(i.size)}</p>
        <div class="qty qty-sm">
          <button data-act="dec" data-id="${i.product_id}" data-size="${esc(i.size)}" aria-label="Decrease">−</button>
          <span>${i.quantity}</span>
          <button data-act="inc" data-id="${i.product_id}" data-size="${esc(i.size)}" aria-label="Increase">+</button>
        </div>
      </div>
      <div class="bag-right">
        <p>${money(i.price * i.quantity)}</p>
        <button class="link-btn" data-act="remove" data-id="${i.product_id}" data-size="${esc(i.size)}">Remove</button>
      </div>
    </div>`).join('');

  const sub = cartSubtotal();
  const off = comboDiscount(items, comboTiers);
  const pct = bundlePercent(count, comboTiers);
  const next = nextBundle(count, comboTiers);
  const comboHint = next
    ? `<p class="combo-hint">Add ${next.more} more hoodie${next.more > 1 ? 's' : ''} and get ${next.percent}% off everything</p>` : '';
  $('#bagFoot').innerHTML = `
    ${off ? `<div class="row-between"><span>Subtotal</span><span>${money(sub)}</span></div>
    <div class="row-between combo-line"><span>Bundle ${pct}% off</span><span>−${money(off)}</span></div>` : ''}
    <div class="row-between"><span>${off ? 'Total' : 'Subtotal'}</span><strong>${money(sub - off)}</strong></div>
    ${comboHint}
    <p class="muted small">Delivery charge is added at checkout.</p>
    <a href="checkout.html" class="btn btn-dark btn-block">Checkout</a>`;
}
