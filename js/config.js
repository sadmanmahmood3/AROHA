// =====================================================================
//  AROHA — SETTINGS YOU FILL IN
//  Follow README.md. Paste your keys between the quotes below.
//  (These keys are safe to be public — your data is protected by the
//   security rules in supabase/setup.sql.)
// =====================================================================

export const CONFIG = {
  // Supabase → Project Settings → Data API / API Keys
  SUPABASE_URL: 'https://jemszwwmqhyvefxblfqu.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_BBmR3MXX_sTB88CdR4horQ_tRc6yJ-j',  // the "publishable" / "anon public" key — NEVER the secret/service_role key

  // EmailJS → sends you an email for every new order
  EMAILJS_PUBLIC_KEY: 'NBekUtfMMjUgZ4yCB',
  EMAILJS_SERVICE_ID: 'service_sgx1z1e',
  EMAILJS_ADMIN_TEMPLATE_ID: 'template_ascv1e7',
  EMAILJS_CUSTOMER_TEMPLATE_ID: '',             // optional: order confirmation email to the customer

  // Brand + contact info shown on the website
  BRAND: 'AROHA',
  LOGO: 'images/logo.png',   // put your logo file here (transparent PNG works best)
  ADMIN_EMAIL: 'arohagmail@gmail.com',
  CONTACT: {
    email: 'arohagmail@gmail.com',
    phone: '01787456456',
    location: 'Sector 12, Uttara, Dhaka',
  },
  // Seasonal campaign: shows the waving flag strip, the hero flag and the badge on discounted hoodies.
  // Set on: false when the campaign ends (and put prices back in Admin → Products).
  CAMPAIGN: {
    on: true,
    until: '2027-01-01T00:00:00+06:00',   // banner, flag and badges switch off by themselves at this moment (Dhaka time)
    badge: 'Victory Month',
    strip: 'Victory Month sale',   // a live "ends in 6d 20h 57m" countdown is added after this
    stripMore: '· celebrating 55 years of independence',   // hidden on small phones
    notice: 'Offer valid till 31 December 2026, or while stock lasts.',
  },
  SOCIAL: {
    facebook: 'https://www.facebook.com/share/1DfK4zG3Hh/',
    instagram: 'https://www.instagram.com/arohabd',
  },

  // bKash "Send Money" at checkout. Off: the website can't check bKash payments itself.
  // Turn on (true) only if you'll check every bKash payment in your bKash app by hand.
  BKASH_ENABLED: false,
};

// True while the seasonal campaign is switched on and its end date hasn't passed
export function campaignOn() {
  const c = CONFIG.CAMPAIGN;
  return !!c?.on && (!c.until || Date.now() < new Date(c.until).getTime());
}
