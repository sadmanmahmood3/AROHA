import { renderLayout } from '../layout.js';
import { sizeGuideTable } from '../components.js';
import { CONFIG } from '../config.js';
import { $, $$, money } from '../utils.js';

const settings = await renderLayout({ active: 'help' });
const { email } = CONFIG.CONTACT;

$('#sizeHoodie').innerHTML = sizeGuideTable('hoodie');
$$('[data-fee="inside"]').forEach((el) => (el.textContent = money(settings.delivery_inside)));
$$('[data-fee="outside"]').forEach((el) => (el.textContent = money(settings.delivery_outside)));
$$('[data-bkash]').forEach((el) => (el.textContent = settings.bkash_number));

$('#cEmail').href = `mailto:${email}`;
$('#cEmail span').textContent = email;

if (window.location.hash) document.querySelector(window.location.hash)?.scrollIntoView();
