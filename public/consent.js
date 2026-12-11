// Cookie consent for Google Analytics 4 and the Meta Pixel.
// Neither tracker loads, and no tracking cookie is set, until the visitor clicks Accept.
// Until then gtag()/fbq() calls only queue in memory; the queue is replayed on Accept and dropped otherwise.
// The choice can be changed at any time from any element with [data-consent-open] (PDPL: withdraw as easily as given).
(function () {
  var GA_ID = 'G-9JL230B4E2', PIXEL_ID = '1130033499435832', KEY = 'pdpl-consent', VERSION = 1;

  // Queues so the pages' existing gtag()/fbq() calls work before (and without) consent.
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };
  gtag('js', new Date());
  gtag('config', GA_ID);
  if (!window.fbq) {
    var q = window.fbq = function () { q.callMethod ? q.callMethod.apply(q, arguments) : q.queue.push(arguments); };
    window._fbq = q; q.push = q; q.loaded = true; q.version = '2.0'; q.queue = [];
  }
  fbq('init', PIXEL_ID);
  fbq('track', 'PageView');

  var T = {
    en: {
      text: 'We would like to use Google Analytics and the Meta Pixel to measure visits and the results of our ads. They set cookies and share usage data with Google and Meta. Nothing loads unless you accept, and the site works either way.',
      accept: 'Accept', reject: 'Reject', label: 'Cookie consent'
    },
    ar: {
      text: 'نود استخدام Google Analytics وMeta Pixel لقياس الزيارات ونتائج إعلاناتنا، وهما يضعان ملفات تعريف الارتباط ويشاركان بيانات الاستخدام مع Google وMeta. لن يُحمّل أي منهما إلا بموافقتك، ويعمل الموقع في الحالتين.',
      accept: 'موافق', reject: 'رفض', label: 'الموافقة على ملفات تعريف الارتباط'
    }
  };

  function read() {
    try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.v === VERSION ? s : null; } catch (e) { return null; }
  }
  function write(analytics) {
    try { localStorage.setItem(KEY, JSON.stringify({v: VERSION, analytics: analytics, at: new Date().toISOString()})); } catch (e) {}
  }
  function addScript(src) {
    var s = document.createElement('script'); s.async = true; s.src = src; document.head.appendChild(s);
  }
  var loaded = false;
  function loadTrackers() {
    if (loaded) return; loaded = true;
    addScript('https://www.googletagmanager.com/gtag/js?id=' + GA_ID);
    addScript('https://connect.facebook.net/en_US/fbevents.js');
  }
  // On withdrawal: delete the trackers' first-party cookies, then reload so their scripts are gone from memory.
  function clearTrackerCookies() {
    var host = location.hostname, parts = host.split('.'), domains = ['', host];
    for (var i = 1; i < parts.length - 1; i++) domains.push('.' + parts.slice(i).join('.'));
    document.cookie.split(';').forEach(function (c) {
      var name = c.split('=')[0].trim();
      if (/^(_ga|_gid|_gat|_gcl|_fbp|_fbc)/.test(name)) {
        domains.forEach(function (d) { document.cookie = name + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : ''); });
      }
    });
  }

  var css = '#pdpl-consent{position:fixed;inset-inline:16px;bottom:16px;z-index:1000;max-width:640px;margin-inline:auto;background:#0B1F3A;color:#F3F6FA;' +
    'border-radius:14px;padding:16px 18px;box-shadow:0 10px 30px rgba(0,0,0,.25);font:14px/1.5 "IBM Plex Sans","IBM Plex Sans Arabic",system-ui,sans-serif}' +
    '#pdpl-consent p{margin:0 0 12px}#pdpl-consent .b{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}' +
    '#pdpl-consent button{flex:1 1 120px;max-width:200px;border:1px solid rgba(255,255,255,.55);border-radius:10px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer;background:transparent;color:#fff}' +
    '#pdpl-consent button:hover{background:rgba(255,255,255,.12)}#pdpl-consent button:focus-visible{outline:2px solid #FFB38F;outline-offset:2px}';

  var box = null;
  function lang() { return (document.documentElement.lang || 'en').slice(0, 2) === 'ar' ? 'ar' : 'en'; }
  function render() {
    if (!box) return;
    var t = T[lang()];
    box.setAttribute('aria-label', t.label);
    box.dir = lang() === 'ar' ? 'rtl' : 'ltr';
    // Accept and Reject look the same on purpose: no nudging towards either answer.
    box.innerHTML = '<p>' + t.text + '</p><div class="b"><button type="button" data-c="0">' + t.reject + '</button><button type="button" data-c="1">' + t.accept + '</button></div>';
  }
  function show() {
    if (box) return;
    if (!document.getElementById('pdpl-consent-css')) {
      var st = document.createElement('style'); st.id = 'pdpl-consent-css'; st.textContent = css; document.head.appendChild(st);
    }
    box = document.createElement('div'); box.id = 'pdpl-consent'; box.setAttribute('role', 'region');
    render(); document.body.appendChild(box);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-c]'); if (!b) return;
      var yes = b.getAttribute('data-c') === '1', before = read();
      write(yes); box.remove(); box = null;
      if (yes) loadTrackers();
      else if (before && before.analytics) { clearTrackerCookies(); location.reload(); }
    });
  }

  function init() {
    var s = read();
    if (s && s.analytics) loadTrackers(); else if (!s) show();
    document.addEventListener('click', function (e) {
      var a = e.target.closest('[data-consent-open]'); if (!a) return;
      e.preventDefault(); show();
    });
    // The assessment switches between English and Arabic in place; keep the banner in the page's language.
    new MutationObserver(render).observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
