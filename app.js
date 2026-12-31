/* JVG Attendance – app (runs on the GitHub page; talks to the attendance sheet's script with fetch) */
(function () {
'use strict';
var API = window.JVG_API, S = { token: null, me: null, data: null, tab: 'home', boot: null, month: null, admin: 'today' };
var $ = function (s, r) { return (r || document).querySelector(s); }, view = $('#view');
var esc = function (s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var store = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) { } } };
var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
var rupee = function (n) { return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN'); };
var fmtD = function (k) { if (!k) return ''; var p = String(k).split('-'); return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1].slice(0, 3) + ' ' + p[0]; };
var ymd = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
var TYPE = { 'IN': '✅ Checked in', 'OUT': '🔴 Checked out', 'OD-IN': '🚗 OD started', 'OD-PING': '📍 OD location', 'OD-OUT': '🏁 OD ended', 'LOC': '📍 Location' };

/* ---------------- server */
function api(action, data) {
  var body = Object.assign({}, data || {}, { action: action, token: S.token });
  if (!API || /PASTE_/.test(API)) return Promise.reject(new Error('The app is not connected yet (config.js).'));
  return fetch(API, { method: 'POST', body: JSON.stringify(body), redirect: 'follow' })
    .then(function (r) { if (!r.ok) throw new Error('Server error ' + r.status); return r.json(); })
    .catch(function (e) { if (e && /Failed to fetch|NetworkError|Load failed/i.test(e.message)) throw new Error('No internet connection. Please try again.'); throw e; })
    .then(function (j) {
      if (j && j.auth === false) { signOut(true); throw new Error(j.msg || 'Please sign in again.'); }
      if (j && j.waiting && !j.ok) { renderPending(); throw new Error(j.msg); }
      if (!j || !j.ok) throw new Error((j && j.msg) || 'Something went wrong.');
      return j;
    });
}
/* 31-Dec-26 speed: show the last copy of a screen at once (same day), fetch the fresh one quietly and redraw only if it changed */
function swrKey(key) { return 'swr_' + String(S.token || '').slice(-10) + '_' + key; }
function swrGet(key) { var k = swrKey(key); if (S.swr && S.swr[k]) return S.swr[k]; try { var o = JSON.parse(store.get(k) || 'null'); return o && o.d === ymd(new Date()) ? o.j : null; } catch (e) { return null; } }
function swrPut(key, j) { var k = swrKey(key); (S.swr = S.swr || {})[k] = j; store.set(k, JSON.stringify({ d: ymd(new Date()), j: j })); }
function swr(key, action, data, draw, onErr) {
  var first = swrGet(key), firstTxt = first ? JSON.stringify(first) : '';
  if (first) draw(first, true);
  return api(action, data).then(function (j) { var c = j.cached; delete j.cached; swrPut(key, j); if (JSON.stringify(j) !== firstTxt) draw(j, false); return j; })
    .catch(function (e) { if (!first) onErr(e); });
}
function prefetch() {   // right after the home screen: get this month's calendar (and the admins' Today) ready in the background
  if (!S.me || !S.data || S.data.waiting || S._pf === ymd(new Date())) return; S._pf = ymd(new Date());
  setTimeout(function () {
    var m = S.data.month && S.data.month.month; if (m && !swrGet('cal_' + m)) api('month', { month: m }).then(function (j) { delete j.cached; swrPut('cal_' + m, j); }).catch(function () { });
    if (S.me.admin && !swrGet('adToday')) api('admToday').then(function (j) { delete j.cached; swrPut('adToday', j); }).catch(function () { });
  }, 1200);
}
function toast(m, ms) { var t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, ms || 3200); }
function busy(btn, on, txt) { if (!btn) return; if (on) { btn._t = btn.innerHTML; btn.disabled = true; btn.innerHTML = txt || 'Please wait…'; } else { btn.disabled = false; if (btn._t) btn.innerHTML = btn._t; } }
function sheet(html) { var s = $('#sheet'); $('#sheetBody').innerHTML = html; s.hidden = false; $('#tabs').style.visibility = 'hidden'; s.onclick = function (e) { if (e.target === s) closeSheet(); }; }
function closeSheet() { $('#sheet').hidden = true; $('#tabs').style.visibility = ''; }
function device() { var u = navigator.userAgent; var m = /\(([^)]+)\)/.exec(u); return (m ? m[1] : u).slice(0, 100); }
function hideSplash(msg) { var s = $('#splash'); if (msg) { $('#splashMsg').textContent = msg; return; } s.style.opacity = 0; setTimeout(function () { s.style.display = 'none'; }, 300); }
function setAccent(c) { document.documentElement.style.setProperty('--acc', c || '#00058A'); document.documentElement.style.setProperty('--acc2', (c || '#00058A') + '18'); var m = $('meta[name=theme-color]'); if (m) m.content = c || '#00058A'; }

/* ---------------- install as an app (home-screen icon) – the bar shows whenever the page is opened in a browser */
var deferredInstall = null, UA = navigator.userAgent, isIOS = /iphone|ipad|ipod/i.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1),
  isAndroid = /android/i.test(UA), inApp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|GSA\/|; wv\)|LinkedInApp|Snapchat/i.test(UA),
  standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; showInstallBar(true); });
window.addEventListener('appinstalled', function () { deferredInstall = null; var b = $('#instBar'); if (b) b.remove(); toast('✔ JVG Attendance added to your home screen'); });
function installBtn() { return !standalone; }
function doInstall() {
  if (deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.then(function (c) { if (c && c.outcome === 'accepted') { var b = $('#instBar'); if (b) b.remove(); } deferredInstall = null; }); return; }
  var steps = inApp ? '<li>This page is open inside another app (WhatsApp, Gmail…). Tap <b>⋮</b> or <b>⋯</b> and choose <b>Open in Chrome</b>' + (isIOS ? ' / <b>Open in Safari</b>' : '') + '.</li><li>Then follow the steps shown there.</li>'
    : isIOS ? '<li>Open this page in <b>Safari</b>.</li><li>Tap the <b>Share</b> button ⬆ at the bottom.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>'
    : isAndroid ? '<li>Open this page in <b>Chrome</b> (not incognito).</li><li>Tap the menu <b>⋮</b> at the top right.</li><li>Tap <b>Install app</b> or <b>Add to Home screen</b>, then <b>Install</b>.</li>'
    : '<li>Use <b>Chrome</b> or <b>Edge</b> in a normal window (not incognito).</li><li>Click the <b>install icon</b> ⊕ at the right end of the address bar – or menu <b>⋮</b> → <b>Cast, save and share</b> → <b>Install page as app</b>.</li><li>Click <b>Install</b>.</li>';
  sheet('<h3>📲 Add JVG Attendance to your ' + (isIOS || isAndroid ? 'home screen' : 'computer') + '</h3><ol style="line-height:1.9;padding-left:20px">' + steps + '</ol><p class="muted">The JVG icon with the green tick then opens the app directly.</p><button class="btn" style="width:100%" id="iOk">OK</button>');
  $('#iOk').onclick = closeSheet;
}
function showInstallBar(force) {
  if (standalone) return;
  var until = Number(store.get('jvgNoInstUntil') || 0); if (!force && until > Date.now()) return;
  var b = $('#instBar');
  if (!b) { b = document.createElement('div'); b.id = 'instBar'; document.body.appendChild(b); }
  b.innerHTML = '<img src="icon-192.png" alt=""><div><b>Get the JVG Attendance app</b><span>' + (inApp ? 'Open in Chrome / Safari to install' : 'Add the icon to your ' + (isIOS || isAndroid ? 'home screen' : 'computer')) + '</span></div><button id="instGo">Install</button><button id="instX" aria-label="Close">✕</button>';
  $('#instGo').onclick = doInstall; $('#instX').onclick = function () { store.set('jvgNoInstUntil', String(Date.now() + 2 * 86400000)); b.remove(); };
}

/* ---------------- start */
function start() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').then(function (r) { try { r.update(); } catch (e) { } }).catch(function () { });
    // 26-Dec-26: a new version of the app was just installed → reload once at start, so the update shows at once (not on the next opening)
    var t0 = Date.now(), had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (had && Date.now() - t0 < 20000 && !window._jvgRl) { window._jvgRl = 1; if (S.punching) S.reloadAfter = true; else location.reload(); } });   // 29-Dec-26: never reload in the middle of a punch
  }
  setTimeout(function () { showInstallBar(false); }, 1500);
  var q = new URLSearchParams(location.search);
  if (q.get('d')) return renderDecision(q.get('d'), q.get('a'));
  S.token = store.get('jvgTok');
  if (!S.token) { hideSplash(); return renderLogin(); }
  // 26-Dec-26 speed: show today's screen at once from the copy kept on this phone, then refresh it from the server in the background
  var c = null; try { c = JSON.parse(store.get('jvgMe') || 'null'); } catch (e) { }
  if (c && c.u === S.token.slice(-10) && c.j && c.j.me && !c.j.waiting) {
    if (c.d !== ymd(new Date())) c.j.today = { state: 'none', log: [], in: '', out: '', odSince: '', odPings: [] };   // a new day: punches come from the server
    S.stale = true; applyMe(c.j); hideSplash();
    loadMe().catch(function (e) { S.stale = false; if (S.tab === 'home' && $('#sheet').hidden) go('home'); toast('⚠ ' + e.message + ' – showing the last saved view', 5000); });
    return;
  }
  loadMe().then(function () { hideSplash(); }).catch(function (e) { hideSplash(); if (!S.token) return; view.innerHTML = '<div class="card"><p>' + esc(e.message) + '</p><button class="btn" id="retry">Try again</button></div>'; $('#retry').onclick = function () { location.reload(); }; });
}
function loadMe() {
  var wasShown = !!S.data && !!S.me;
  return api('me').then(function (j) {
    var stale = S.stale; S.stale = false;
    if (S.punching && !S.punchDone) { S.me = j.me; S.data = j; return; }   // 29-Dec-26: a punch is running – do not redraw the button under the person's finger
    if (!j.waiting) store.set('jvgMe', JSON.stringify({ d: ymd(new Date()), u: String(S.token || '').slice(-10), j: j }));
    // a background refresh must not wipe a form someone is filling: only the Home screen is redrawn then
    if (stale && wasShown && (S.tab !== 'home' || !$('#sheet').hidden)) { S.me = j.me; S.data = j; shell(); Array.prototype.forEach.call($('#tabs').children, function (b) { b.classList.toggle('on', b.dataset.t === S.tab); }); return; }
    applyMe(j);
  });
}
function applyMe(j) {
  S.me = j.me; S.data = j;
  if (j.waiting) return renderPending();
  setAccent(S.me.prefs && S.me.prefs.accent);
  shell(); go(S.tab || 'home');
  if (S.me.needPhone && !S.stale) askPhone();
  prefetch();
}
function shell() {
  $('#top').hidden = false; $('#tabs').hidden = false;
  var nm = (S.me.prefs && S.me.prefs.nick) || S.me.name.split(' ')[0], h = new Date().getHours();
  $('#hello').textContent = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + ', ' + nm;
  $('#today').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#avatar').textContent = S.me.name.split(' ').map(function (x) { return x[0]; }).slice(0, 2).join('').toUpperCase();
  $('#avatar').onclick = function () { go('profile'); };
  var lg = $('#top .logo'); if (lg && !standalone) { lg.title = 'Install the app'; lg.style.cursor = 'pointer'; lg.onclick = doInstall;
    if (!$('#instChip')) { var wrap = document.createElement('div'); wrap.style.display = 'flex'; wrap.style.alignItems = 'center'; lg.parentNode.insertBefore(wrap, lg);
      var ch = document.createElement('button'); ch.id = 'instChip'; ch.textContent = '📲 Install'; ch.onclick = doInstall; wrap.appendChild(ch); wrap.appendChild(lg); } }
  var tabs = [['home', '🏠', 'Home'], ['cal', '📅', 'Calendar'], ['leave', '📝', 'Leave'], ['pay', '₹', 'Pay']];
  if (S.data.approvals || S.data.advQueue || S.me.admin || S.me.role === 'Manager') tabs.push(['appr', '✅', 'Approvals']);
  if (S.me.admin) tabs.push(['admin', '🛠', 'Admin']);
  $('#tabs').innerHTML = tabs.map(function (t) { return '<button data-t="' + t[0] + '"><span class="i">' + t[1] + '</span>' + t[2] + (t[0] === 'appr' && (S.data.approvals || S.data.advQueue) ? '<span class="dot">' + ((S.data.approvals || 0) + (S.data.advQueue || 0)) + '</span>' : '') + '</button>'; }).join('');
  Array.prototype.forEach.call($('#tabs').children, function (b) { b.onclick = function () { go(b.dataset.t); }; });
}
function go(t) {
  if (t !== 'home') gpsStop();
  S.tab = t; window.scrollTo(0, 0); view.classList.toggle('wide', t === 'admin');
  Array.prototype.forEach.call($('#tabs').children, function (b) { b.classList.toggle('on', b.dataset.t === t); });
  ({ home: renderHome, cal: renderCal, leave: renderLeave, pay: renderPay, appr: renderAppr, admin: renderAdmin, profile: renderProfile }[t] || renderHome)();
}
function signOut(silent) {
  stopLoc(true); var t = S.token; S.token = null; store.set('jvgTok', null); store.set('jvgMe', null);
  if (t && !silent) fetch(API, { method: 'POST', body: JSON.stringify({ action: 'logout', token: t }) }).catch(function () { });
  $('#top').hidden = true; $('#tabs').hidden = true; setAccent(); renderLogin();
}

/* ---------------- sign in / register */
function renderLogin(mode) {
  $('#top').hidden = true; $('#tabs').hidden = true;
  var reg = mode === 'register';
  view.innerHTML = '<div class="login"><img src="icon-192.png" alt=""><h2>JVG Attendance</h2><p class="muted">' + (reg ? 'Great careers are built one great day at a time. Welcome aboard!' : 'Show up, shine, and make every day count.') + '</p>' +
    '<div class="card" id="lf">' + (reg ?
      '<label>Full name *</label><input id="fName" autocomplete="name">' +
      '<label>E-mail * (official or personal – this will be your login)</label><input id="fEmail" type="email" autocomplete="email" inputmode="email">' +
      '<label>Mobile number *</label><input id="fPhone" type="tel" inputmode="numeric" maxlength="10" placeholder="10 digits">' +
      '<label>Employee ID (optional)</label><input id="fId" placeholder="e.g. JVG0012">' +
      '<label>Team</label><select id="fTeam"></select>' +
      '<label>Reporting manager</label><select id="fMgr"><option value="">Not sure – the admin will set it</option></select>' +
      '<label>Designation (optional)</label><input id="fDesig">'
      : '<label>Your e-mail</label><input id="fEmail" type="email" autocomplete="email" inputmode="email" placeholder="name@company.com">') +
    '<div class="err" id="lErr"></div><button class="btn" style="width:100%;margin-top:6px" id="lSend">Send me a code</button>' +
    '<div id="lCode" hidden><label>Enter the 6-digit code from your e-mail</label><input id="fCode" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6">' +
    '<button class="btn ok" style="width:100%;margin-top:10px" id="lVerify">' + (reg ? 'Verify & register' : 'Sign in') + '</button><p class="muted" id="lSent"></p></div></div>' +
    '<p><a href="#" class="lnk" id="lSwitch">' + (reg ? 'Already registered? Sign in' : 'New here? Register') + '</a></p>' + (standalone ? '' : '<p><a href="#" class="lnk" id="lInst">📲 Install the app on this phone</a></p>') + '</div>';
  $('#lSwitch').onclick = function (e) { e.preventDefault(); renderLogin(reg ? '' : 'register'); };
  if ($('#lInst')) $('#lInst').onclick = function (e) { e.preventDefault(); doInstall(); };
  if (reg) {
    var fill = function (b) { $('#fTeam').innerHTML = (b.teams || []).map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('');
      $('#fMgr').innerHTML += (b.managers || []).map(function (m) { return '<option value="' + esc(m.email) + '">' + esc(m.name) + '</option>'; }).join(''); };
    if (S.boot) fill(S.boot); else api('boot').then(function (b) { S.boot = b; fill(b); if (!b.selfReg) $('#lErr').textContent = 'Registration is closed – please ask the admin to add you.'; }).catch(function (e) { $('#lErr').textContent = e.message; });
  }
  var email = function () { return $('#fEmail').value.trim().toLowerCase(); };
  $('#lSend').onclick = function () {
    var b = this, d = { email: email(), purpose: reg ? 'register' : 'login' }; $('#lErr').textContent = '';
    if (reg) { d.name = $('#fName').value; d.phone = $('#fPhone').value; d.empId = $('#fId').value; d.team = $('#fTeam').value; d.mgr = $('#fMgr').value; d.desig = $('#fDesig').value; }
    busy(b, true, 'Sending…');
    api('otp', d).then(function (j) { busy(b, false); b.textContent = 'Send the code again'; $('#lCode').hidden = false; $('#lSent').textContent = 'Code sent to ' + j.sentTo + '. Check spam too.'; $('#fCode').focus(); })
      .catch(function (e) { busy(b, false); $('#lErr').textContent = e.message; if (/not registered/i.test(e.message) && !reg) $('#lErr').innerHTML += ' <a href="#" class="lnk" id="goReg">Register</a>'; var g = $('#goReg'); if (g) g.onclick = function (ev) { ev.preventDefault(); renderLogin('register'); }; });
  };
  $('#lVerify').onclick = function () {
    var b = this; busy(b, true, 'Checking…'); $('#lErr').textContent = '';
    api('verify', { email: email(), code: $('#fCode').value, device: device() }).then(function (j) {
      S.token = j.token; store.set('jvgTok', j.token); S.me = j.me;
      if (j.me.status === 'Pending') return renderPending();
      loadMe();
    }).catch(function (e) { busy(b, false); $('#lErr').textContent = e.message; });
  };
}
function askPhone() {
  sheet('<h3>One last step</h3><p class="muted">Add your mobile number – one number belongs to one person.</p><label>Mobile number</label><input id="apPh" type="tel" inputmode="numeric" maxlength="10" placeholder="10 digits"><div class="err" id="apErr"></div><button class="btn" style="width:100%;margin-top:8px" id="apGo">Save</button>');
  $('#apGo').onclick = function () { var b = this; busy(b, true); api('setPhone', { phone: $('#apPh').value }).then(function () { closeSheet(); toast('Saved'); S.me.needPhone = false; }).catch(function (e) { busy(b, false); $('#apErr').textContent = e.message; }); };
}
function renderPending() {
  $('#top').hidden = true; $('#tabs').hidden = true;
  view.innerHTML = '<div class="login"><img src="icon-192.png" alt=""><h2>Almost there</h2><div class="card"><p>Your registration is <b>waiting for admin approval</b>. You will get an e-mail when it is approved – then open the app again.</p>' +
    '<button class="btn" id="pRe" style="width:100%">Check again</button><p style="text-align:center"><a href="#" class="lnk" id="pOut">Sign out</a></p></div></div>';
  $('#pRe').onclick = function () { location.reload(); };
  $('#pOut').onclick = function (e) { e.preventDefault(); signOut(); };
}

/* ---------------- home: check-in / check-out / OD */
/* 28-Dec-26: the GPS is started as soon as the home screen opens, so a fix is ready when Check in is tapped (no more 2–3 taps) */
var FIX = { p: null, id: null, err: 0 };
function noTrack() { return !!(S.data && S.data.noTrack); }   // 31-Dec-26: the MD – location never asked for or sent
function gpsWarm() {
  if (!navigator.geolocation || FIX.id !== null || noTrack()) return;
  try {
    FIX.id = navigator.geolocation.watchPosition(function (p) {
      var c = p.coords, f = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, t: Date.now() };
      if (!FIX.p || f.acc <= FIX.p.acc + 15 || Date.now() - FIX.p.t > 20000) FIX.p = f;   // keep the better fix, refresh old ones
      FIX.err = 0; zoneLine();
    }, function (e) { FIX.err = e.code || 2; zoneLine(); }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  } catch (e) { }
}
function gpsStop() { if (FIX.id !== null) { try { navigator.geolocation.clearWatch(FIX.id); } catch (e) { } FIX.id = null; } }
document.addEventListener('visibilitychange', function () { if (document.hidden) { if (!S.punching) gpsStop(); } else if (S.tab === 'home' && S.data) gpsWarm(); });
function distM(a, b, c, d) { var R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r, h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2); return 2 * R * Math.asin(Math.sqrt(h)); }
function zoneInfo() {   // null = no zone rule for this person
  var z = S.data && S.data.rules && S.data.rules.zone; if (!z || !z.on || z.lat === null || z.lng === null || !z.r || S.data.zoneFree) return null;
  if (!FIX.p) return { z: z, wait: true };
  var dm = distM(FIX.p.lat, FIX.p.lng, z.lat, z.lng); return { z: z, dm: dm, inside: dm - Math.min(FIX.p.acc || 0, z.tol || 30) <= z.r };
}
function zoneLine() {
  var el = $('#zoneLine'); if (!el) return; var t = S.data.today, zi = zoneInfo();
  if (!zi || t.state === 'od' || t.state === 'out') { el.innerHTML = ''; return; }
  if (FIX.err === 1) { el.innerHTML = '<span class="chip warn">📍 Location is blocked – allow it for this app in phone settings</span>'; return; }
  if (zi.wait) { el.innerHTML = '<span class="muted">📍 Finding your location…</span>'; return; }
  el.innerHTML = zi.inside ? '<span class="chip ok">📍 Inside the office attendance zone</span>'
    : '<span class="chip warn">📍 Outside the office attendance zone · about ' + Math.round(zi.dm) + ' m away</span>';
}
function where(btn) {
  return new Promise(function (ok) {
    if (!navigator.geolocation || noTrack()) return ok({});
    var zoned = !!zoneInfo(), good = zoned ? 40 : 60, maxWait = zoned ? 20000 : 10000, t0 = Date.now();
    var pick = function () { return FIX.p ? { lat: FIX.p.lat, lng: FIX.p.lng, acc: FIX.p.acc } : null; };
    var fresh = function () { return FIX.p && Date.now() - FIX.p.t < 60000 && FIX.p.acc <= good; };
    if (fresh()) return ok(pick());
    gpsWarm();
    var done = false, finish = function (v) { if (done) return; done = true; clearInterval(tk); ok(v); };
    navigator.geolocation.getCurrentPosition(function (p) {
      var f = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() };
      if (!FIX.p || f.acc <= FIX.p.acc || Date.now() - FIX.p.t > 20000) FIX.p = f;
    }, function (e) {
      if (e.code === 1) { toast('📍 Location is blocked – allow location for this app in your phone settings.', 6000); finish({}); }
    }, { enableHighAccuracy: true, timeout: maxWait, maximumAge: 15000 });
    if (!zoned) navigator.geolocation.getCurrentPosition(function (p) { if (!FIX.p) FIX.p = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() }; }, function () { }, { enableHighAccuracy: false, timeout: 6000, maximumAge: 120000 });   // quick network fix
    var tk = setInterval(function () {   // check every ½ s: send as soon as the fix is good, or the best one when time is up
      if (fresh()) return finish(pick());
      var el = Date.now() - t0;
      if (btn && btn.disabled) btn.innerHTML = '📍 Getting location…<small>' + (FIX.p ? 'accuracy ±' + Math.round(FIX.p.acc) + ' m · ' : '') + Math.max(0, Math.ceil((maxWait - el) / 1000)) + ' s</small>';
      if (el >= maxWait) finish(pick() || {});
    }, 500);
  });
}
function doPunch(kind, extra, btn) {
  if (S.punching) return Promise.resolve();   // 29-Dec-26: one punch at a time (no double taps)
  S.punching = true; S.punchDone = false;
  busy(btn, true, kind === 'OUT' ? 'Checking out…' : '📍 Getting location…');
  var end = function () { S.punching = false; if (S.reloadAfter) { S.reloadAfter = false; setTimeout(function () { location.reload(); }, 1500); } };
  return where(btn).then(function (loc) {
    if (btn) btn.innerHTML = kind === 'OUT' ? 'Checking out…' : 'Saving…';
    return api('punch', Object.assign({ kind: kind, device: device() }, loc, extra || {}));
  }).then(function (j) {
    S.punchDone = true; S.data.today = j.today; toast((TYPE[kind] || kind) + ' at ' + j.punch.time + (j.punch.far ? ' · ' + j.punch.far : ''), 4000);
    if (navigator.vibrate) navigator.vibrate(60);
    if (kind === 'OD-IN') askNotify();
    if (S.tab === 'home') renderHome();   // show "Checked in" at once, then refresh the rest
    return loadMe().catch(function () { });
  }).then(end, function (e) {
    end(); busy(btn, false);
    var m = String(e && e.message || e);
    if (/already checked in|already checked out/i.test(m)) { loadMe().catch(function () { }); return toast('✅ ' + m, 4000); }   // the earlier tap got through
    toast(m, 7000);
  });
}
function renderHome() {
  var d = S.data, t = d.today, m = d.month.t, lv = d.leave, r = d.rules, big = '', sub = '';
  var lateNow = !d.flex && t.in && toMin(t.in) > toMin(r.start) + (r.grace || 0);
  var todayPerm = lateNow && ((d.month && d.month.days) || []).some(function (x) { return x.t && x.pm; });
  if (t.state === 'none') { big = '<button class="bigbtn in" id="bIn">Check in<small>' + nowHM() + '</small></button>'; sub = '<button class="btn gold" style="width:100%;font-size:15px" id="bOd">🚗 On Duty (OD) instead</button>'; }
  else if (t.state === 'in') { big = '<button class="bigbtn out" id="bOut">Check out<small>in since ' + t.in + '</small></button>'; sub = '<button class="btn gold" style="width:100%;font-size:15px" id="bOd">🚗 Go on OD now <small style="font-weight:500">(client visit, site, bank… any time of the day)</small></button>'; }
  else if (t.state === 'od') {
    var due = nextDue(t);
    big = '<button class="bigbtn od" id="bPing">📍 Punch location<small>' + (due.over ? 'due now' : 'next by ' + due.at) + '</small></button>';
    sub = '<button class="btn sec small" id="bOdOut">🏁 End OD for today</button>';
  } else { big = '<button class="bigbtn done" disabled>Done for today<small>' + (t.in || t.odSince) + ' – ' + (t.out || '') + '</small></button>'; sub = '<button class="btn gold" style="width:100%;font-size:15px;margin-bottom:8px" id="bOd">🚗 Go on OD now</button><button class="btn sec small" id="bIn2">Check in again</button>'; }
  if (t.state === 'none' || t.state === 'in') gpsWarm();
  var status = t.state === 'none' ? 'Office starts at <b>' + esc(r.start) + '</b>' + (r.grace ? ' (+' + r.grace + ' min grace)' : '') :
    t.state === 'od' ? '<b>On duty</b> since ' + t.odSince + ' · punch your location every ' + r.odEvery + ' h' :
    'Checked in <b>' + t.in + '</b>' + (lateNow ? (todayPerm ? ' <span class="chip ok">Late permission</span>' : ' <span class="chip warn">Late</span>') : ' <span class="chip ok">On time</span>') + (t.out ? ' · out <b>' + t.out + '</b>' : '');
  var odBanner = t.state === 'od' && nextDue(t).over ? '<div class="banner bad">📍 Your OD location punch is due – tap the yellow button.</div>' : '';
  if (S.stale) { big = big.replace('<button class="bigbtn', '<button disabled class="bigbtn').replace(/<small>[^<]*<\/small>/, '<small>⟳ updating…</small>'); sub = ''; }
  var endT = new Date().getDay() === 6 && r.endSat ? r.endSat : r.end;
  if (t.state === 'none' && endT) status += ' · ends <b>' + esc(endT) + '</b>' + (new Date().getDay() === 6 ? ' (Saturday)' : '');
  var fix = d.month.days.filter(function (x) { return x.fix && !x.t; }).slice(-5);
  var pay = d.pay, est = pay ? calcSalary(pay, pay.projected).net : 0;
  var working = t.state === 'in' || t.state === 'od', noLoc = t.log.some(function (x) { return (x.type === 'IN' || x.type === 'OD-IN') && !x.map; });
  var locBox = working && !noTrack() ? '<div class="locbox' + (LOC.on ? ' on' : '') + '">' + (LOC.on ? '<span class="dotlive"></span><span>Location sharing is <b>on</b>' + (LOC.last ? ' · last ' + LOC.last : '') + '</span>'
      : '<span>' + (noLoc ? '⚠ Your check-in has <b>no location</b>.' : 'Share your location while you are checked in.') + '</span><button class="btn small" id="bLoc">📍 Share location</button>') + '</div>' : '';
  view.innerHTML = odBanner + proofBanner(d.proofs) +
    (d.myOpen ? '<div class="banner">⏳ You have ' + d.myOpen + ' request(s) waiting for approval.</div>' : '') +
    '<div class="card quote">“' + esc(d.quote) + '”</div>' +
    '<div class="card punch"><div class="status">' + status + '</div><div id="zoneLine" style="margin:-4px 0 8px;font-size:13px"></div>' + big + '<div class="sp"></div>' + locBox + sub +
    (t.log.length ? '<ul class="log" style="text-align:left;margin-top:12px">' + t.log.map(logLi).join('') + '</ul>' : '') + '</div>' +
    '<div class="card"><h3>' + esc(d.month.label) + ' <small>so far</small></h3><div class="tiles">' +
      tile('Present', m.present, (m.half ? m.half + ' half day(s)' : '') + (m.od ? (m.half ? ' · ' : '') + m.od + ' on OD' : '')) +
      tile('Late', m.lates, (r.freeLates - m.lates > 0 ? (r.freeLates - m.lates) + ' free left' : m.lateCut ? fmtN(m.lateCut) + ' day adjusted' : 'next lates cost ½ day')) +
      (m.permN ? tile('Late permission', (m.perms || 0) + ' / ' + m.permN, Math.max(0, m.permN - (m.perms || 0)) + ' left · up to ' + (r.permMax || 90) + ' min') : '') +
      tile('Leave balance', fmtN(lv.left), (lv.co && lv.co.left ? '+ ' + fmtN(lv.co.left) + ' comp-off · ' : '') + (lv.probation ? 'probation' : (lv.add ? '+' + lv.add + ' credited this month' : 'carried forward'))) +
      tile('Absent / LOP', fmtN(m.absent + m.lop), m.lop ? fmtN(m.lop) + ' unpaid leave' : '') + '</div>' +
      (pay ? '<p class="muted" style="margin:10px 0 0">Estimated take-home this month: <b style="color:var(--ink)">' + rupee(est) + '</b> (if you attend every remaining working day) · <a href="#" class="lnk" id="hPay">calculator</a></p>' : '') + '</div>' +
    (fix.length ? '<div class="card"><h3>Needs attention</h3><div class="list">' + fix.map(function (x) {
      return '<div class="item"><div class="top"><span><b>' + fmtD(x.d) + '</b> · ' + codeLabel(x) + (x.note ? ' · <span class="muted">' + esc(x.note) + '</span>' : '') + '</span><button class="btn small sec" data-fix="' + x.d + '">Regularise</button></div></div>'; }).join('') + '</div></div>' : '');
  var on = function (id, fn) { var b = $('#' + id); if (b) b.onclick = fn; };
  on('bIn', function () { doPunch('IN', {}, this); }); on('bIn2', function () { doPunch('IN', {}, this); });
  on('bOut', function () { var b = this; if (confirm('Check out now (' + nowHM() + ')?')) doPunch('OUT', {}, b); });
  on('bPing', function () { doPunch('OD-PING', {}, this); });
  on('bOdOut', function () { var b = this; if (confirm('End your OD for today?')) doPunch('OD-OUT', {}, b); });
  on('bOd', odForm); on('hPay', function (e) { e.preventDefault(); go('pay'); });
  on('bLoc', function () { startLoc(this); });
  zoneLine();
  if (!working && LOC.on) stopLoc(false);
  if (noTrack() && LOC.on) stopLoc(true);
  if (working && !LOC.on && !noTrack() && store.get('jvgLocOn') === '1') startLoc(null, true);
  Array.prototype.forEach.call(view.querySelectorAll('[data-fix]'), function (b) { b.onclick = function () { regForm(b.dataset.fix); }; });
  Array.prototype.forEach.call(view.querySelectorAll('[data-proof]'), function (b) { b.onclick = function () { proofForm(b.dataset.proof); }; });
}
/* ---------------- absence proof: absent more than the limit → medical certificate / valid proof, else LOP */
function proofBanner(list) {
  return (list || []).map(function (x) {
    var when = fmtD(x.from) + (x.to !== x.from ? ' – ' + fmtD(x.to) : '') + ' · ' + x.days + ' working days';
    if (x.status === 'Awaiting proof' || x.status === 'Rejected') return '<div class="banner bad">📄 <b>Proof needed</b> for your absence ' + esc(when) + '.<br>' +
      (x.status === 'Rejected' ? 'Your proof was not accepted' + (x.comment ? ': <b>' + esc(x.comment) + '</b>' : '') + '. ' : '') +
      'Upload a medical certificate or valid proof ' + (x.due ? 'by <b>' + fmtD(x.due) + '</b>' : 'within 2 days of coming back') + ' – otherwise these days become <b>LOP</b>.' +
      (x.canUpload ? '<div style="margin-top:8px"><button class="btn small" data-proof="' + esc(x.id) + '">📄 Upload proof</button></div>' : '') + '</div>';
    if (x.status === 'Submitted') return '<div class="banner">📄 Proof for ' + esc(when) + ' sent ' + esc(x.submitted) + ' – the admin is checking it.' + (x.canUpload ? ' <a href="#" class="lnk" data-proof="' + esc(x.id) + '">send another</a>' : '') + '</div>';
    if (/^LOP/.test(x.status)) return '<div class="banner bad">⛔ Absence ' + esc(when) + ': <b>converted to LOP</b> (no valid proof). Talk to the admin if you have one.</div>';
    return '';
  }).join('');
}
function shrink(file) {   // photos are made small (max 1600 px, JPEG) so they upload fast on mobile data
  return new Promise(function (ok, no) {
    var rd = new FileReader(); rd.onerror = function () { no(new Error('Could not read the file.')); };
    if (!/^image\//.test(file.type) || /gif/.test(file.type)) { rd.onload = function () { ok({ b64: String(rd.result).split(',')[1], mime: file.type || 'application/pdf' }); }; rd.readAsDataURL(file); return; }
    rd.onload = function () {
      var img = new Image(); img.onerror = function () { ok({ b64: String(rd.result).split(',')[1], mime: file.type }); };
      img.onload = function () { var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok({ b64: c.toDataURL('image/jpeg', 0.82).split(',')[1], mime: 'image/jpeg' }); };
      img.src = rd.result;
    };
    rd.readAsDataURL(file);
  });
}
function proofForm(id) {
  var x = ((S.data && S.data.proofs) || []).filter(function (o) { return o.id === id; })[0]; if (!x) return;
  sheet('<h3>📄 Proof for your absence</h3><p class="muted">' + fmtD(x.from) + (x.to !== x.from ? ' – ' + fmtD(x.to) : '') + ' · ' + x.days + ' working days' + (x.due ? ' · last day <b>' + fmtD(x.due) + '</b>' : '') + '</p>' +
    '<label>Medical certificate or valid proof (photo or PDF)</label><input type="file" id="pfFile" accept="image/*,application/pdf">' +
    '<label>Note (optional)</label><input id="pfNote" placeholder="e.g. fever – certificate from Dr. …">' +
    '<div class="err" id="pfErr"></div><div class="row"><button class="btn sec" id="pfNo">Cancel</button><button class="btn" id="pfGo">Send</button></div>');
  $('#pfNo').onclick = closeSheet;
  $('#pfGo').onclick = function () {
    var b = this, f = $('#pfFile').files[0]; if (!f) { $('#pfErr').textContent = 'Choose the photo or PDF first.'; return; }
    if (f.size > 10 * 1024 * 1024 && !/^image\//.test(f.type)) { $('#pfErr').textContent = 'The PDF is over 10 MB – take a photo instead.'; return; }
    busy(b, true, 'Sending…');
    shrink(f).then(function (o) { return api('proofUpload', { id: id, b64: o.b64, mime: o.mime, note: $('#pfNote').value }); })
      .then(function (j) { closeSheet(); toast('✔ ' + j.msg, 4000); loadMe(); }).catch(function (e) { busy(b, false); $('#pfErr').textContent = e.message; });
  };
}
/* ---------------- share location while checked in (only while the app is open – phones do not allow web apps to track in the background) */
var LOC = { on: false, id: null, last: '', sentAt: 0, lat: null, lng: null, busy: false };
function distM(a, b, c, d) { var R = 6371000, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r, h = Math.sin(x / 2) * Math.sin(x / 2) + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) * Math.sin(y / 2); return 2 * R * Math.asin(Math.sqrt(h)); }
function sendLoc(p, force) {
  var c = p.coords, now = Date.now(), moved = LOC.lat === null ? Infinity : distM(LOC.lat, LOC.lng, c.latitude, c.longitude);
  if (!force && now - LOC.sentAt < 30 * 60000 && moved < 150) return;          // every 30 min, or sooner when moved 150 m+
  if (LOC.busy) return; LOC.busy = true;
  api('location', { lat: c.latitude, lng: c.longitude, acc: c.accuracy, device: device() }).then(function (j) {
    LOC.busy = false; LOC.sentAt = now; LOC.lat = c.latitude; LOC.lng = c.longitude; LOC.last = j.time || nowHM();
    if (j.skipped) { stopLoc(false); return; }
    if (j.fixed) toast('📍 Location added to your check-in');
    if (j.today) S.data.today = j.today; if (S.tab === 'home') renderHome();
  }).catch(function () { LOC.busy = false; });
}
function startLoc(btn, silent) {
  if (noTrack()) { if (btn) toast('Location is not recorded for you.'); return; }
  if (!navigator.geolocation) { toast('This browser cannot share location.'); return; }
  if (btn) busy(btn, true, 'Asking permission…');
  navigator.geolocation.getCurrentPosition(function (p) {
    LOC.on = true; store.set('jvgLocOn', '1'); sendLoc(p, true);
    if (LOC.id === null) LOC.id = navigator.geolocation.watchPosition(function (q) { sendLoc(q, false); }, function () { }, { enableHighAccuracy: true, maximumAge: 60000, timeout: 30000 });
    if (S.tab === 'home') renderHome();
  }, function (e) {
    if (btn) busy(btn, false);
    if (silent) return;
    sheet('<h3>📍 Location is blocked</h3><p>Please allow location for JVG Attendance:</p><ol style="line-height:1.9;padding-left:20px">' +
      (isIOS ? '<li>iPhone <b>Settings → Privacy & Security → Location Services</b> → on.</li><li>Find <b>Safari Websites</b> (or the JVG app) → <b>While Using</b>.</li>'
             : '<li>Switch on <b>Location</b> in your phone\'s quick settings.</li><li>In Chrome tap the <b>🔒 / ⓘ</b> next to the address → <b>Permissions → Location → Allow</b>.</li>') +
      '<li>Come back and tap <b>📍 Share location</b> again.</li></ol><button class="btn" style="width:100%" id="lOk">OK</button>');
    $('#lOk').onclick = closeSheet;
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}
function stopLoc(byUser) { if (LOC.id !== null) navigator.geolocation.clearWatch(LOC.id); LOC.id = null; LOC.on = false; if (byUser) store.set('jvgLocOn', null); }
function odForm() {
  var mid = S.data.today.state === 'in', after = S.data.today.state === 'out';
  sheet('<h3>🚗 ' + (mid ? 'Leaving the office on duty' : 'Start On Duty (OD)') + '</h3><p class="muted">' + (mid ? 'You checked in at ' + S.data.today.in + '. Use this when you go out for office work (client visit, site, bank…). Do not check out – tap <b>End OD</b> when the work is done, or check in again if you come back. ' : 'Use this when you work outside the office (client visit, joining formalities…). ') + 'Your manager approves it within ' + S.data.rules.odWithin + ' hours. While on OD, punch your location every ' + S.data.rules.odEvery + ' hours.</p>' +
    '<label>Where are you going? *</label><input id="odPlace" placeholder="Client / site / city"><label>Purpose *</label><input id="odWhy" placeholder="e.g. Joining formalities for 3 candidates">' +
    '<div class="err" id="odErr"></div><div class="row" style="margin-top:10px"><button class="btn sec" id="odNo">Cancel</button><button class="btn gold" id="odGo">' + (mid ? 'Leave on OD now' : 'Start OD') + '</button></div>');
  $('#odNo').onclick = closeSheet;
  $('#odGo').onclick = function () {
    var p = $('#odPlace').value.trim(), w = $('#odWhy').value.trim(); if (!p || !w) { $('#odErr').textContent = 'Fill both fields.'; return; }
    closeSheet(); doPunch('OD-IN', { place: p, purpose: w }, null);
  };
}
function logLi(x) { return '<li><span class="t">' + esc(x.time) + '</span><span class="k">' + (TYPE[x.type] || esc(x.type)) + (x.note ? '<br><span class="muted">' + esc(x.note) + '</span>' : '') + (x.far ? '<br><span class="chip warn">' + esc(x.far) + '</span>' : '') + '</span>' + (x.map ? '<a href="' + esc(x.map) + '" target="_blank" rel="noopener">Map ↗</a>' : '') + '</li>'; }
function tile(l, v, s) { return '<div class="tile"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + (s || '&nbsp;') + '</div></div>'; }
function fmtN(n) { n = Math.round(n * 10) / 10; return String(n).replace(/\.5$/, '½').replace(/^0½$/, '½'); }
function toMin(t) { var m = /(\d+):(\d+)/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : 0; }
function nowHM() { var d = new Date(); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
function nextDue(t) {
  var last = toMin(t.lastOdPing || t.odSince), due = last + (t.odEvery || 2) * 60, now = toMin(nowHM());
  return { over: now >= due, at: ('0' + Math.floor(due / 60) % 24).slice(-2) + ':' + ('0' + due % 60).slice(-2) };
}
/* OD reminder while the app is open (phones do not let web apps run in the background) */
function askNotify() { try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch (e) { } }
setInterval(function () {
  if (!S.data || !S.data.today || S.data.today.state !== 'od') return;
  var d = nextDue(S.data.today); if (!d.over) return;
  var k = 'odn_' + S.data.today.date + '_' + d.at; if (store.get(k)) return; store.set(k, '1');
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  try { if (window.Notification && Notification.permission === 'granted') new Notification('JVG Attendance', { body: 'OD: please punch your location now.', icon: 'icon-192.png' }); } catch (e) { }
  if (S.tab === 'home') renderHome(); toast('📍 OD: please punch your location now.', 6000);
}, 60000);
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && !S.punching && S.token && S.me && S.tab === 'home' && S.data && !S.data.waiting) loadMe().catch(function () { }); });

/* ---------------- calendar */
var CODE = { 'P': 'Present', 'P/A': 'Half day', 'A': 'Absent', 'L': 'Paid leave', 'L/LOP': 'Leave – part unpaid', 'LOP': 'Unpaid leave', 'WO': 'Weekly off', 'H': 'Holiday', 'OD': 'On duty', 'CO': 'Comp-off', '-': 'Not employed' };
function codeCls(c) { return c === 'P/A' ? 'c-half' : c === 'L/LOP' ? 'c-LOP' : c ? 'c-' + c : 'c-none'; }
function codeLabel(x) { return (CODE[x.c] || (x.t ? 'Today' : '—')) + (x.l ? ' · late' : '') + (x.pm ? ' · late permission' : ''); }
function renderCal(month) {
  month = month || S.month || S.data.month.month; S.month = month;
  if (!swrGet('cal_' + month)) view.innerHTML = '<div class="card"><p class="muted">Loading ' + esc(month) + '…</p></div>';
  swr('cal_' + month, 'month', { month: month }, function (j) { if (S.tab !== 'cal' || S.month !== month || !$('#sheet').hidden) return; S.cal = j; drawCal(j); },
    function (e) { if (S.tab === 'cal' && S.month === month) view.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
}
function shiftMonth(m, n) { var p = m.split('-').map(Number), d = new Date(p[0], p[1] - 1 + n, 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
function drawCal(j) {
  var M = j.month, first = M.days[0].w, t = M.t, cells = '';
  for (var i = 0; i < first; i++) cells += '<div></div>';
  M.days.forEach(function (x) { cells += '<div class="d ' + codeCls(x.c) + (x.t ? ' t' : '') + (x.l ? ' late' : '') + (x.pm ? ' perm' : '') + '" data-d="' + x.d + '">' + x.n + '<b>' + esc(x.c || '') + '</b></div>'; });
  view.innerHTML = '<div class="card"><div class="row" style="align-items:center"><button class="btn sec small" id="cPrev" style="flex:0">‹</button><h3 style="text-align:center;margin:0">' + esc(M.label) + '</h3><button class="btn sec small" id="cNext" style="flex:0">›</button></div><div class="sp"></div>' +
    '<div class="cal">' + DOW.map(function (d) { return '<div class="h">' + d[0] + '</div>'; }).join('') + cells + '</div>' +
    '<div class="legend">' + [['P', 'Present'], ['half', '½ day'], ['A', 'Absent'], ['L', 'Paid leave'], ['LOP', 'Unpaid'], ['OD', 'On duty'], ['CO', 'Comp-off'], ['WO', 'Off / holiday']].map(function (l) { return '<span class="c-' + l[0] + '">' + l[1] + '</span>'; }).join('') + '<span style="color:var(--warn)">● late</span><span style="color:#2563EB">● late permission</span></div></div>' +
    '<div class="card"><h3>Month summary</h3><div class="tiles">' + tile('Present', t.present, t.half ? '+ ' + t.half + ' half day(s)' : '') + tile('Late', t.lates, t.lateCut ? fmtN(t.lateCut) + ' day adjusted' : (S.data.rules.freeLates + ' free / month')) +
      (t.permN ? tile('Late permission', (t.perms || 0) + ' / ' + t.permN, 'up to ' + (S.data.rules.permMax || 90) + ' min · no request needed') : '') +
    tile('Paid leave', fmtN(t.paidLeave), t.lop ? fmtN(t.lop) + ' unpaid' : '') + tile('Absent', fmtN(t.absent), t.missingOut ? t.missingOut + ' without check-out' : '') + '</div>' +
    '<p class="muted" style="margin:10px 0 0">Pay days so far: <b style="color:var(--ink)">' + fmtN(t.paidDays) + '</b> of ' + M.days.length + ' · leave balance <b style="color:var(--ink)">' + fmtN(t.leaveClose) + '</b>. Weekly offs and holidays are paid; a half day (P/A) takes the other half from the leave balance.</p></div>';
  $('#cPrev').onclick = function () { renderCal(shiftMonth(M.month, -1)); };
  $('#cNext').onclick = function () { renderCal(shiftMonth(M.month, 1)); };
  Array.prototype.forEach.call(view.querySelectorAll('.cal .d'), function (c) { c.onclick = function () { dayDetail(c.dataset.d); }; });
}
function dayDetail(k) {
  var x = S.cal.month.days.filter(function (d) { return d.d === k; })[0], log = (S.cal.log || []).filter(function (l) { return l.d === k; });
  sheet('<h3>' + fmtD(k) + ' · ' + DOW[x.w] + '</h3><p><span class="chip ' + (x.c === 'P' || x.c === 'OD' || x.c === 'CO' ? 'ok' : x.c === 'A' || /LOP/.test(x.c) ? 'bad' : 'acc') + '">' + esc(codeLabel(x)) + '</span>' +
    (x.note ? ' <span class="muted">' + esc(x.note) + '</span>' : '') + '</p>' + (x.i ? '<p>In <b>' + esc(x.i) + '</b>' + (x.o ? ' · Out <b>' + esc(x.o) + '</b>' : '') + (x.h ? ' · ' + esc(x.h) + ' h' : '') + '</p>' : '') +
    (log.length ? '<ul class="log">' + log.map(logLi).join('') + '</ul>' : '<p class="muted">No punches this day.</p>') +
    '<div class="row" style="margin-top:12px">' + (x.fix ? '<button class="btn" id="dFix">Regularise this day</button>' : '') + '<button class="btn sec" id="dClose">Close</button></div>');
  $('#dClose').onclick = closeSheet; var f = $('#dFix'); if (f) f.onclick = function () { closeSheet(); regForm(k); };
}

/* ---------------- leave, regularisation, planned OD */
function renderLeave() {
  var l = S.data.leave, r = S.data.rules;
  view.innerHTML = '<div class="card"><h3>Leave balance · ' + esc(l.label) + '</h3><div class="tiles">' + tile('Opening', fmtN(l.op), 'carried forward') + tile('Credited', fmtN(l.add), l.probation ? 'probation' : 'this month') +
    tile('Availed', fmtN(l.used), (l.lateFromLeave ? fmtN(l.lateFromLeave) + ' for lates · ' : '') + (l.pending ? fmtN(l.pending) + ' pending' : '')) + tile('Balance', fmtN(l.left), l.lop ? fmtN(l.lop) + ' unpaid this month' : '') + '</div>' +
    '<p class="muted" style="margin:10px 0 0">' + (l.probation ? '🕒 Probation' + (l.probationEnds ? ' until <b>' + fmtD(l.probationEnds) + '</b>' : '') + ' – no leave credit yet; leave without balance is unpaid. ' + l.perQuarter + ' leaves are credited every quarter from <b>' + fmtD(l.nextCredit) + '</b>.' :
      l.perQuarter + ' paid leaves are credited every quarter (Jan, Apr, Jul, Oct)' + (l.carry ? ' and the balance carries forward' : '; unused leave lapses at quarter end') + '. Late deductions and half days are adjusted from the balance first. No leave encashment.') + '</p></div>' + coCard(l.co) +
    '<div class="card"><h3>Apply</h3><div class="seg wrap" id="lType">' + ['Leave', 'Emergency leave', 'Comp-off leave', 'Regularise', 'OD', 'Comp-off'].map(function (t, i) { return '<button data-v="' + t + '"' + (i ? '' : ' class="on"') + '>' + ({ 'OD': 'On duty', 'Comp-off': 'Claim comp-off', 'Comp-off leave': 'Use comp-off' }[t] || t) + '</button>'; }).join('') + '</div><div id="lForm"></div></div>' +
    '<div class="card"><h3>My requests</h3><div class="list" id="myReq"><p class="muted">Loading…</p></div></div>';
  var type = 'Leave';
  Array.prototype.forEach.call($('#lType').children, function (b) { b.onclick = function () { Array.prototype.forEach.call($('#lType').children, function (x) { x.classList.toggle('on', x === b); }); type = b.dataset.v; form(); }; });
  function form() {
    var today = ymd(new Date()), f = $('#lForm');
    if (type === 'Regularise') { f.innerHTML = regFields(today); }
    else if (type === 'Comp-off') f.innerHTML = '<label>Day you worked (weekly off / holiday)</label><input type="date" id="coDate" max="' + today + '">' +
      '<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="rHalf" style="width:auto"> I worked only half the day</label>' +
      '<label>How do you want to use it?</label><div class="seg wrap" id="coUse"><button data-v="bal" class="on">Add to my comp-off balance</button><button data-v="day">Take a day off</button></div>' +
      '<div id="coDayBox" hidden><label>Day off on</label><input type="date" id="coDay" min="' + today + '"></div>' +
      '<label>What work did you do? *</label><textarea id="rWhy" placeholder="e.g. Client visit on Sunday / urgent joining work"></textarea>' +
      '<p class="muted">Goes to your reporting manager (or the MD). Once approved: added to your comp-off balance (use it later with “Use comp-off”), or the chosen day is a paid comp-off. Your paid-leave balance is not touched.</p>';
    else f.innerHTML = '<div class="row"><div><label>From</label><input type="date" id="rFrom" value="' + today + '"></div><div><label>To</label><input type="date" id="rTo" value="' + today + '"></div></div>' +
      (type === 'OD' ? '<label>Start time (optional)</label><input type="time" id="rIn">' : '<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="rHalf" style="width:auto"> Half day (only when From = To)</label>') +
      '<label>' + (type === 'OD' ? 'Where and why *' : 'Reason *') + '</label><textarea id="rWhy"></textarea>' +
      '<p class="muted">' + (type === 'Leave' ? 'Planned leave – apply before the day.' : type === 'Emergency leave' ? 'For sudden leave – can be applied up to 7 days back.' : type === 'Comp-off leave' ? 'Paid day(s) off from your comp-off balance – <b>' + fmtN(((S.data.leave || {}).co || {}).free || 0) + ' day(s) available</b>. Can be applied up to 7 days back. Your paid-leave balance is not used.' : 'Planned OD for a future day, or a past day you forgot to mark (up to 7 days).') + '</p>';
    f.innerHTML += '<div class="err" id="rErr"></div><button class="btn" style="width:100%" id="rGo">Send for approval</button>';
    var coUse = 'bal';
    if ($('#coUse')) Array.prototype.forEach.call($('#coUse').children, function (b) { b.onclick = function () { Array.prototype.forEach.call($('#coUse').children, function (x) { x.classList.toggle('on', x === b); }); coUse = b.dataset.v; $('#coDayBox').hidden = coUse !== 'day'; }; });
    $('#rGo').onclick = function () {
      var b = this, d = { type: type, reason: ($('#rWhy') || {}).value };
      if (type === 'Regularise') { d.from = $('#rgDate').value; d.inTime = $('#rgIn').value; d.outTime = $('#rgOut').value; }
      else if (type === 'Comp-off') { d.from = $('#coDate').value; d.half = $('#rHalf').checked; d.use = coUse; d.useDate = $('#coDay').value; }
      else { d.from = $('#rFrom').value; d.to = $('#rTo').value; d.half = $('#rHalf') && $('#rHalf').checked; d.inTime = $('#rIn') && $('#rIn').value; }
      busy(b, true, 'Sending…');
      api('request', d).then(function (j) { busy(b, false); toast('✔ ' + j.msg, 4000); loadMe().then(function () { go('leave'); }); }).catch(function (e) { busy(b, false); $('#rErr').textContent = e.message; });
    };
  }
  form(); myRequests();
}
function endFor(k) { var r = S.data.rules, p = String(k || '').split('-').map(Number); return p.length === 3 && new Date(p[0], p[1] - 1, p[2]).getDay() === 6 && r.endSat ? r.endSat : r.end; }
document.addEventListener('input', function (e) { if (e.target && e.target.id === 'rgOut') e.target.dataset.touched = '1'; });
document.addEventListener('change', function (e) {   // Saturday ends earlier – the default out time follows the chosen date
  if (!e.target || e.target.id !== 'rgDate') return; var o = $('#rgOut'); if (o && !o.dataset.touched) o.value = endFor(e.target.value);
});
function regFields(k) {
  return '<label>Date</label><input type="date" id="rgDate" value="' + k + '" max="' + ymd(new Date()) + '"><div class="row"><div><label>Actual in time</label><input type="time" id="rgIn" value="' + esc(S.data.rules.start) + '"></div><div><label>Actual out time</label><input type="time" id="rgOut" value="' + esc(endFor(k)) + '"></div></div>' +
    '<label>Reason *</label><textarea id="rWhy" placeholder="e.g. Forgot to check out / network problem / was at a client"></textarea><p class="muted">Goes to your reporting manager (or the MD). Once approved, the day counts with these times.</p>';
}
function regForm(k) {
  sheet('<h3>Regularise ' + fmtD(k) + '</h3>' + regFields(k) + '<div class="err" id="rErr"></div><div class="row"><button class="btn sec" id="rgNo">Cancel</button><button class="btn" id="rgGo">Send for approval</button></div>');
  $('#rgNo').onclick = closeSheet;
  $('#rgGo').onclick = function () { var b = this; busy(b, true);
    api('request', { type: 'Regularise', from: $('#rgDate').value, inTime: $('#rgIn').value, outTime: $('#rgOut').value, reason: $('#rWhy').value })
      .then(function (j) { closeSheet(); toast('✔ ' + j.msg, 4000); loadMe(); }).catch(function (e) { busy(b, false); $('#rErr').textContent = e.message; }); };
}
function coCard(c) {   // 30-Dec-26: comp-off balance, shown like the paid-leave balance
  c = c || { earned: 0, used: 0, pending: 0, pendingEarn: 0, left: 0 };
  return '<div class="card"><h3>Comp-off balance</h3><div class="tiles">' + tile('Earned', fmtN(c.earned), c.pendingEarn ? fmtN(c.pendingEarn) + ' awaiting approval' : 'worked on off days') +
    tile('Availed', fmtN(c.used), c.pending ? fmtN(c.pending) + ' pending' : '') + tile('Balance', fmtN(c.left), c.left ? 'use with “Use comp-off”' : '') + '</div>' +
    '<p class="muted" style="margin:10px 0 0">Worked on a Sunday or holiday? Claim it with “Claim comp-off”. Once approved it is added here, and you can take it later as a paid day off with “Use comp-off”.</p></div>';
}
function stChip(s) { return '<span class="chip ' + (s === 'Approved' ? 'ok' : s === 'Rejected' ? 'bad' : s === 'Pending' ? 'warn' : '') + '">' + esc(s) + '</span>'; }
function reqLine(x) {
  if (x.type === 'Comp-off') return '<b>Comp-off</b> · worked ' + fmtD(x.from) + (x.half ? ' (½)' : '') + ' → ' + (x.coUse && x.coUse !== 'Balance' ? 'day off ' + fmtD(x.coUse) : 'comp-off balance');
  return '<b>' + esc(x.type) + '</b> · ' + fmtD(x.from) + (x.to && x.to !== x.from ? ' – ' + fmtD(x.to) : '') + (x.half ? ' (½)' : '') + (x.type === 'Regularise' ? ' · ' + esc(x.inTime) + '–' + esc(x.outTime) : x.days ? ' · ' + fmtN(x.days) + ' day(s)' : ''); }
function myRequests() {
  api('myRequests').then(function (j) {
    $('#myReq').innerHTML = j.list.length ? j.list.map(function (x) {
      return '<div class="item"><div class="top"><span>' + reqLine(x) + '</span>' + stChip(x.status) + '</div><div class="muted">' + esc(x.reason) + (x.decidedBy ? ' · ' + esc(x.decidedBy) + ' ' + esc(x.decidedOn) : '') + (x.comment ? ' · “' + esc(x.comment) + '”' : '') + '</div>' +
        (x.status === 'Pending' ? '<button class="btn small sec" data-cancel="' + esc(x.id) + '" style="margin-top:6px">Cancel request</button>' : '') + '</div>';
    }).join('') : '<p class="muted">No requests yet.</p>';
    Array.prototype.forEach.call(view.querySelectorAll('[data-cancel]'), function (b) { b.onclick = function () { if (!confirm('Cancel this request?')) return; api('cancel', { id: b.dataset.cancel }).then(function () { toast('Cancelled'); loadMe().then(function () { go('leave'); }); }).catch(function (e) { toast(e.message); }); }; });
  }).catch(function (e) { $('#myReq').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
}

/* ---------------- pay: salary calculator + payslip (same maths as the JVG salary sheet) */
function ptOf(slabs, g) { var L = String(slabs || '').split(',').map(function (x) { var p = x.split(':'); return [/above/i.test(p[0]) ? Infinity : Number(p[0]), Number(p[1])]; }); for (var i = 0; i < L.length; i++) if (g <= L[i][0]) return L[i][1]; return 0; }
function calcSalary(p, payDays, fixedOverride) {
  var f = fixedOverride || p.fixed, e = function (v) { return Math.round(v / p.dim * payDays); }, b = e(f.basic), g = b + e(f.hra) + e(f.conv) + e(f.med) + e(f.spl);
  var epf = p.epfOn ? Math.round(b >= p.epfCapAt ? p.epfCap : b * p.epfPct / 100) : 0, esi = p.esiOn && f.basic <= p.esiLimit ? Math.ceil(Math.round(b * p.esiPct * 10) / 1000) : 0;
  var pt = g > 0 && !p.stipend ? ptOf(p.pt, g) : 0;
  return { gross: g, epf: epf, esi: esi, pt: pt, ded: epf + esi + pt, net: g - epf - esi - pt };
}
function renderPay() {
  var p = S.data.pay, months = [], d = new Date(); d.setDate(1);
  for (var i = 0; i < 12; i++) { var k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); if (!S.me.doj || k >= S.me.doj.slice(0, 7)) months.push(k); d.setMonth(d.getMonth() - 1); }
  view.innerHTML = advCard() + '<div class="card"><h3>₹ Salary calculator <small>– this month</small></h3>' + (p ? '<p class="muted">Fixed monthly salary <b style="color:var(--ink)">' + rupee(p.fixed.gross) + '</b>. Try what changes if you take leave, miss days or come late.</p>' :
      '<p class="muted">' + (S.me.prefs && S.me.prefs.hideSalary ? 'Salary figures are hidden (Profile → show salary).' : 'Your salary details are not set up yet – the admin will add them. You can still try the calculator with any amount.') + '</p><label>Monthly salary (₹)</label><input id="kCtc" type="number" inputmode="numeric">') +
    '<div class="row"><div><label>Extra leave</label><input id="kLv" type="number" min="0" step="0.5" value="0"></div><div><label>Extra absent</label><input id="kAb" type="number" min="0" step="0.5" value="0"></div><div><label>Extra lates</label><input id="kLt" type="number" min="0" value="0"></div></div>' +
    '<div id="kOut" style="margin-top:12px"></div><p class="muted">An estimate for the full month, assuming you attend every remaining working day. The final amount follows the month-end attendance, approvals, TDS, incentive and any advance recovery.</p></div>' +
    '<div class="card"><h3>🧾 Payslip</h3><p class="muted">For your security, a one-time code goes to the Admin head and the MD. Ask them for it and enter it here.</p>' +
    '<label>Month</label><select id="psM">' + months.map(function (k) { var x = k.split('-'); return '<option value="' + k + '">' + MONTHS[x[1] - 1] + ' ' + x[0] + '</option>'; }).join('') + '</select>' +
    '<button class="btn" style="width:100%;margin-top:10px" id="psAsk">Ask for the code</button><div id="psCode" hidden><label>Code from the Admin head / MD</label><input id="psC" class="code" inputmode="numeric" maxlength="6"><button class="btn ok" style="width:100%;margin-top:10px" id="psGo">Show payslip</button></div><div class="err" id="psErr"></div><div id="psOut"></div></div>';
  advWire();
  var calc = function () {
    var lv = Number($('#kLv').value) || 0, ab = Number($('#kAb').value) || 0, lt = Number($('#kLt').value) || 0;
    var base = p || { dim: 30, projected: 30, lateCut: 0, lateToPay: 0, lates: 0, balAfter: 0, freeLates: S.data.rules.freeLates, perCut: S.data.rules.perCut, epfOn: true, esiOn: true, epfPct: 12, epfCapAt: 25001, epfCap: 3000, esiPct: 0.75, esiLimit: 21000, pt: '15000:0, 20000:150, above:200' };
    var fixed = p ? null : (function () { var g = Number($('#kCtc').value) || 0, b = Math.round(g / 2), h = Math.round(b / 2), c = Math.min(1600, Math.max(0, g - b - h)), m = Math.min(1500, Math.max(0, g - b - h - c)); return { basic: b, hra: h, conv: c, med: m, spl: g - b - h - c - m, gross: g }; })();
    var bal = Math.max(0, base.balAfter), fromBal = Math.min(bal, lv), lop = lv - fromBal; bal -= fromBal;
    var lates = base.lates + lt, cut = lates > base.freeLates ? Math.floor((lates - base.freeLates) / base.perCut) * 0.5 : 0, extraCut = Math.max(0, cut - base.lateCut), cutPay = Math.max(0, extraCut - bal);
    var pd = Math.max(0, base.projected - ab - lop - cutPay), s = calcSalary(base, pd, fixed);
    $('#kOut').innerHTML = '<div class="tiles">' + tile('Pay days', fmtN(pd), 'of ' + base.dim) + tile('Gross earned', rupee(s.gross), '') + tile('EPF + ESIC + PT', rupee(s.ded), cut ? fmtN(cut) + ' day late adjustment' : '') + tile('Take home', rupee(s.net), lop ? fmtN(lop) + ' day(s) unpaid leave' : '') + '</div>';
  };
  ['kCtc', 'kLv', 'kAb', 'kLt'].forEach(function (id) { var x = $('#' + id); if (x) x.oninput = calc; }); calc();
  $('#psAsk').onclick = function () { var b = this; busy(b, true, 'Sending…'); $('#psErr').textContent = '';
    api('payslipCode', { month: $('#psM').value }).then(function (j) { busy(b, false); b.textContent = 'Send the code again'; $('#psCode').hidden = false; toast(j.msg, 5000); }).catch(function (e) { busy(b, false); $('#psErr').textContent = e.message; }); };
  $('#psGo').onclick = function () { var b = this; busy(b, true); $('#psErr').textContent = '';
    api('payslip', { month: $('#psM').value, code: $('#psC').value }).then(function (j) { busy(b, false); showSlip(j.slip); }).catch(function (e) { busy(b, false); $('#psErr').textContent = e.message; }); };
}
/** payslip – the JVG layout (company header, employee details, earnings fixed / earned, deductions, net pay in words), tidied */
function slipHtml(s) {
  var a = s.att, p = s.pay, f = p.fixed, x = p.earned, n = function (v) { return Math.round(v || 0).toLocaleString('en-IN'); }, dash = function (v) { return v ? n(v) : '–'; };
  var it = function (k, v) { return '<div><span>' + k + '</span><b>' + esc(v === 0 ? '0' : (v || '–')) + '</b></div>'; };
  var ear = [['Basic pay', f.basic, x.basic], ['House rent allowance', f.hra, x.hra], ['Conveyance', f.conv, x.conv], ['Medical', f.med, x.med], ['Special allowance', f.spl, x.spl]];
  if (p.incentive) ear.push(['Incentive', '', p.incentive]);
  var ded = (p.stipend ? [] : [['Employee EPF', p.epf], ['ESIC', p.esi], ['Professional tax', p.pt]]).concat([['TDS', p.tds], ['Advance recovery', p.advance], ['Other deductions', p.other]]);
  return '<div class="slip2"><div class="hd"><img src="icon-192.png" alt=""><div><b>' + esc(String(s.company).toUpperCase()) + '</b><small>' + esc(s.address || '') + '</small></div></div>' +
    '<div class="ttl">' + (p.stipend ? 'STIPEND' : 'PAY') + ' SLIP · ' + esc(String(s.month).toUpperCase()) + (s.provisional ? ' (PROVISIONAL)' : '') + '</div>' +
    '<div class="dg">' + it('Employee name', s.name) + it('Employee code', s.id) + it('Designation', s.desig) + it('Department', s.team) + it('Date of joining', s.doj) + it('Location', s.loc) +
      it('PAN', s.pan) + it('UAN', s.uan) + it('ESIC IP', s.esic) + it('Days in month', a.dim) + it('Pay days', fmtN(a.payDays)) + it('LOP days', fmtN(a.ncp)) +
      it('Leave balance', fmtN(s.leave.close)) + (a.unauth ? it('Unauthorised absence', a.unauth + ' day(s) · ' + fmtN(a.unauth + a.penalty) + ' days of pay cut') : '') +
      (s.advance && (s.advance.balance || s.advance.recovered || s.advance.paidThisMonth) ? it('Advance', (s.advance.paidThisMonth ? 'paid ₹' + n(s.advance.paidThisMonth) + ' · ' : '') + 'balance ₹' + n(s.advance.balance)) : '') + it('Late days', a.lates + ((a.lateFromLeave || a.lateToPay) ? ' · ' + fmtN((a.lateFromLeave || 0) + (a.lateToPay || 0)) + ' day adj.' : '')) + '</div>' +
    '<div class="mt"><table><tr><th>Earnings</th><th class="r">Fixed</th><th class="r">Earned</th></tr>' + ear.map(function (e) { return '<tr><td>' + e[0] + '</td><td class="r">' + dash(e[1]) + '</td><td class="r">' + dash(e[2]) + '</td></tr>'; }).join('') +
      '<tr class="tot"><td>Total earnings</td><td class="r">' + n(f.gross) + '</td><td class="r">' + n(p.gross + (p.incentive || 0)) + '</td></tr></table>' +
    '<table><tr><th>Deductions</th><th class="r">Amount</th></tr>' + ded.map(function (d) { return '<tr><td>' + d[0] + '</td><td class="r">' + dash(d[1]) + '</td></tr>'; }).join('') +
      '<tr class="tot"><td>Total deductions</td><td class="r">' + n(p.deductions) + '</td></tr></table></div>' +
    '<div class="net"><span>NET PAY (₹)</span><b>₹ ' + n(p.net) + '</b></div><div class="wd">' + esc(s.words) + '</div>' +
    '<div class="ft">' + esc(s.note) + '<br>Generated ' + esc(s.generated) + ' · amounts in ₹</div></div>';
}
function showSlip(s) {
  $('#psOut').innerHTML = '<div class="sp"></div>' + slipHtml(s) + '<button class="btn" style="width:100%;margin-top:10px" id="psPrint">⬇ Save as PDF / print</button>';
  $('#psPrint').onclick = function () { var pa = $('#printArea'); pa.innerHTML = slipHtml(s); var t = document.title; document.title = 'Payslip ' + s.month + ' ' + s.name; window.print(); document.title = t; };
}

/* ---------------- approvals (reporting manager / MD) */
function renderAppr(hist) {
  view.innerHTML = '<div class="seg"><button id="aP" class="' + (hist ? '' : 'on') + '">To decide</button><button id="aH" class="' + (hist ? 'on' : '') + '">Decided</button></div><div class="card"><div class="list" id="aList"><p class="muted">Loading…</p></div></div>';
  $('#aP').onclick = function () { renderAppr(false); }; $('#aH').onclick = function () { renderAppr(true); };
  if (!hist) advQueueInto(view);
  api('approvals', { history: hist ? 1 : 0 }).then(function (j) {
    var list = hist ? j.history : j.pending;
    $('#aList').innerHTML = list.length ? list.map(function (x) {
      return '<div class="item"><div class="top"><span><b>' + esc(x.name) + '</b></span>' + stChip(x.status) + '</div><div>' + reqLine(x) + '</div><div class="muted">' + esc(x.reason) + ' · asked ' + esc(x.raised) + '</div>' +
        (x.balance ? '<div class="muted">Leave balance: <b>' + fmtN(x.balance.left) + '</b>' + (x.balance.probation ? ' (probation)' : '') + ' – days beyond the balance are unpaid</div>' : '') +
        (hist ? '<div class="muted">' + esc(x.decidedBy) + ' ' + esc(x.decidedOn) + (x.comment ? ' · “' + esc(x.comment) + '”' : '') + '</div>' :
          '<input placeholder="Comment (optional)" data-c="' + esc(x.id) + '" style="margin-top:6px"><div class="row" style="margin-top:6px"><button class="btn bad small" data-no="' + esc(x.id) + '">✖ Reject</button><button class="btn ok small" data-yes="' + esc(x.id) + '">✔ Approve</button></div>') + '</div>';
    }).join('') : '<p class="muted">' + (hist ? 'Nothing decided yet.' : 'Nothing waiting for you. 🎉') + '</p>';
    var act = function (b, dec) { var id = b.dataset.yes || b.dataset.no, c = view.querySelector('[data-c="' + id + '"]'); busy(b, true);
      api('decide', { id: id, decision: dec, comment: c ? c.value : '' }).then(function (r) { toast(r.status); loadMe().then(function () { go('appr'); }); }).catch(function (e) { busy(b, false); toast(e.message, 5000); }); };
    Array.prototype.forEach.call(view.querySelectorAll('[data-yes]'), function (b) { b.onclick = function () { act(b, 'approve'); }; });
    Array.prototype.forEach.call(view.querySelectorAll('[data-no]'), function (b) { b.onclick = function () { act(b, 'reject'); }; });
  }).catch(function (e) { $('#aList').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
}
/* ---------------- advance requests: employee → recommenders (Approval Chain) → admin eligibility → MD → admin pays */
function advSteps(x) { return '<div class="muted" style="margin-top:4px">' + x.steps.map(function (s) { return (s.done ? '✔ ' : s.now ? '➜ <b>' : '○ ') + esc(s.label) + (s.now ? '</b>' : ''); }).join(' &nbsp;·&nbsp; ') + '</div>'; }
function advCard() {
  var mine = S.data.advReqs || [], open = mine.filter(function (x) { return !/^(Rejected|Disbursed|Withdrawn)/.test(x.status); })[0];
  return '<div class="card"><h3>₹ Advance request</h3>' + (open ? '<p>Your request <b>' + rupee(open.amount) + '</b> – ' + esc(open.reason) + '</p>' + advSteps(open) + '<p class="muted">Now: <b>' + esc(open.status) + '</b></p><button class="btn sec small" id="avWd" data-id="' + esc(open.id) + '">Withdraw</button>'
    : '<p class="muted">Ask for a salary advance. It goes to the people who recommend for you (in order), then the admin checks eligibility, the MD approves and the admin pays it. It is recovered from your salary as you choose.</p>' +
      '<div class="row"><div><label>Amount (₹)</label><input id="aqA" type="number" inputmode="numeric" min="1"></div><div><label>Recover in</label><select id="aqM"><option value="1">Next month (full)</option><option value="2">2 months</option><option value="3">3 months</option><option value="4">4 months</option><option value="6">6 months</option><option value="10">10 months</option><option value="12">12 months</option></select></div></div>' +
      '<div class="row"><div><label>Needed by</label><input id="aqD" type="date"></div></div><label>Reason</label><input id="aqR" placeholder="e.g. medical expense at home"><div class="err" id="aqE"></div><button class="btn" style="width:100%" id="aqGo">Send the request</button>') +
    (mine.filter(function (x) { return x !== open; }).length ? '<details style="margin-top:10px"><summary class="muted">Earlier requests</summary>' + mine.filter(function (x) { return x !== open; }).map(function (x) { return '<div class="muted">' + esc(x.on) + ' · ' + rupee(x.amount) + ' · <b>' + esc(x.status) + '</b></div>'; }).join('') + '</details>' : '') + '</div>';
}
function advWire() {
  var g = $('#aqGo'); if (g) g.onclick = function () { var b = this; busy(b, true, 'Sending…');
    api('advRequest', { amount: $('#aqA').value, months: $('#aqM').value, needBy: $('#aqD').value, reason: $('#aqR').value }).then(function (j) { toast('✔ ' + j.msg, 4500); loadMe().then(function () { go('pay'); }); }).catch(function (e) { busy(b, false); $('#aqE').textContent = e.message; }); };
  var w = $('#avWd'); if (w) w.onclick = function () { if (!confirm('Withdraw this advance request?')) return; api('advAct', { id: w.dataset.id, act: 'withdraw' }).then(function () { toast('Withdrawn'); loadMe().then(function () { go('pay'); }); }).catch(function (e) { toast(e.message, 4000); }); };
}
function advItem(x, admin) {
  var e = x.elig, lbl = { REC: '✔ Recommend', ADMIN: '✔ Eligible – send to MD', MD: '✔ Approve', PAY: '₹ Mark paid' }[x.canAct] || '', act = { REC: 'recommend', ADMIN: 'eligible', MD: 'approve', PAY: 'pay' }[x.canAct];
  return '<div class="item"><div class="top"><span><b>' + esc(x.name) + '</b> · ' + rupee(x.amount) + (x.approved && x.approved !== x.amount ? ' → ' + rupee(x.approved) : '') + '</span><span class="chip acc">₹ Advance</span></div>' +
    '<div class="muted">' + esc(x.reason) + ' · recover: ' + esc(x.plan) + (x.needBy ? ' · needed by ' + fmtD(x.needBy) : '') + ' · asked ' + esc(x.on) + '</div>' + advSteps(x) +
    (e ? '<div class="muted" style="margin-top:4px">Eligibility: monthly gross ' + rupee(e.gross) + ' · asked = <b>' + (e.timesGross === null ? '–' : e.timesGross + '×') + '</b> gross (limit ' + e.maxTimes + '×) · service ' + (e.service === null ? 'DOJ not set' : '<b>' + e.service + '</b> months') + ' (min ' + e.minService + ')' +
      (e.probation ? ' · <b>on probation</b>' : '') + ' · advance balance now <b>' + rupee(e.openBalance) + '</b></div>' : '') +
    (x.adminNote ? '<div class="muted">Admin: ' + esc(x.adminNote) + '</div>' : '') + (x.hist.length ? '<details><summary class="muted">History</summary>' + x.hist.map(function (h) { return '<div class="muted">' + esc(h) + '</div>'; }).join('') + '</details>' : '') +
    (x.canAct ? '<div style="margin-top:6px">' + (x.canAct === 'ADMIN' ? '<div class="row"><div><label>Eligible amount (₹)</label><input data-am="' + esc(x.id) + '" type="number" value="' + x.amount + '"></div><div><label>Recover in (months)</label><input data-mo="' + esc(x.id) + '" type="number" min="1" max="24" value="' + ((/\((\d+) months\)/.exec(x.plan) || [0, 1])[1]) + '"></div></div>' : '') +
      (x.canAct === 'PAY' ? '<div class="row"><div><label>Paid on</label><input data-pd="' + esc(x.id) + '" type="date" value="' + ymd(new Date()) + '"></div><div><label>Mode / reference</label><input data-md="' + esc(x.id) + '" placeholder="e.g. NEFT UTR / cash"></div></div>' : '') +
      '<input placeholder="Comment' + (x.canAct === 'PAY' ? '' : ' (needed to reject)') + '" data-ac="' + esc(x.id) + '"><div class="row" style="margin-top:6px">' + (x.canAct !== 'PAY' ? '<button class="btn bad small" data-ano="' + esc(x.id) + '">✖ Reject</button>' : '') +
      '<button class="btn ok small" data-ayes="' + esc(x.id) + '" data-act="' + act + '">' + lbl + '</button></div></div>' : '') + '</div>';
}
function advQueueInto(root, admin) {
  var box = document.createElement('div'); box.className = 'card'; box.innerHTML = '<h3>₹ Advance requests</h3><div class="list"><p class="muted">Loading…</p></div>'; root.insertBefore(box, root.firstChild);
  api('advQueue').then(function (j) {
    var list = admin ? j.all : j.list;
    if (!list.length) { if (admin) box.querySelector('.list').innerHTML = '<p class="muted">No advance requests yet.</p>'; else box.remove(); return; }
    box.querySelector('.list').innerHTML = list.map(function (x) { return advItem(x, admin); }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('[data-ayes],[data-ano]'), function (b) {
      b.onclick = function () {
        var id = b.dataset.ayes || b.dataset.ano, q = function (a) { var el = box.querySelector('[' + a + '="' + id + '"]'); return el ? el.value : ''; };
        var o = { id: id, act: b.dataset.ano ? 'reject' : b.dataset.act, comment: q('data-ac'), amount: q('data-am'), months: q('data-mo'), date: q('data-pd'), mode: q('data-md') };
        if (o.act === 'pay' && !confirm('Mark ' + id + ' as PAID? It will be added to Advances and recovered from salary.')) return;
        busy(b, true); api('advAct', o).then(function (r) { toast('✔ ' + r.msg, 4000); loadMe().then(function () { go(S.tab); }); }).catch(function (e) { busy(b, false); toast(e.message, 5000); });
      };
    });
  }).catch(function (e) { box.querySelector('.list').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
}
/* one-tap decision from the e-mail – no sign-in needed */
function renderDecision(tok, a) {
  hideSplash();
  view.innerHTML = '<div class="login"><img src="icon-192.png" alt=""><h2>Approval</h2><div class="card" id="dc"><p class="muted">Loading the request…</p></div></div>';
  api('decideLink', { d: tok, peek: 1 }).then(function (j) {
    var x = j.req;
    $('#dc').innerHTML = '<p><b>' + esc(x.name) + '</b></p><p>' + reqLine(x) + '</p><p class="muted">' + esc(x.reason) + '</p>' + (j.balance ? '<p class="muted">Leave balance: <b>' + fmtN(j.balance.left) + '</b>' + (j.balance.probation ? ' (probation)' : '') + ' – days beyond the balance are unpaid.</p>' : '') +
      (x.status !== 'Pending' ? '<p>' + stChip(x.status) + ' by ' + esc(x.decidedBy) + '</p>' :
      '<label>Comment (optional)</label><input id="dcC"><div class="row" style="margin-top:10px"><button class="btn bad" id="dcNo">✖ Reject</button><button class="btn ok" id="dcYes">✔ Approve</button></div><div class="err" id="dcE"></div>');
    var send = function (dec, b) { busy(b, true); api('decideLink', { d: tok, a: dec, comment: $('#dcC').value }).then(function (r) {
      $('#dc').innerHTML = '<p style="font-size:18px">' + (r.status === 'Approved' ? '✅' : '❌') + ' <b>' + esc(r.status) + '</b></p><p>' + esc(x.name) + ' has been told by e-mail.</p><p class="muted">You can close this page.</p>'; })
      .catch(function (e) { busy(b, false); $('#dcE').textContent = e.message; }); };
    if ($('#dcYes')) { $('#dcYes').onclick = function () { send('approve', this); }; $('#dcNo').onclick = function () { send('reject', this); }; if (a === 'reject') $('#dcC').focus(); }
  }).catch(function (e) { $('#dc').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
}

/* ---------------- profile */
function renderProfile() {
  var m = S.me, p = m.prefs || {}, cols = ['#00058A', '#0EA5E9', '#0F766E', '#7C3AED', '#BE185D', '#C2410C', '#334155'];
  view.innerHTML = '<div class="card"><h3>👤 ' + esc(m.name) + '</h3><table style="width:100%;font-size:14px">' +
    [['Employee ID', m.id], ['E-mail', m.email], ['Mobile', m.phone], ['Team', m.team], ['Designation', m.desig], ['Reporting manager', m.mgrName || m.mgr || 'MD'], ['Date of joining', fmtD(m.doj)], ['Role', m.role]].map(function (r) { return '<tr><td class="muted" style="padding:4px 0">' + r[0] + '</td><td class="right">' + esc(r[1] || '—') + '</td></tr>'; }).join('') +
    '</table><p class="muted">Something wrong? Ask the admin to correct it.</p></div>' +
    '<div class="card"><h3>🎨 Personalise</h3><label>Call me</label><input id="pNick" value="' + esc(p.nick || '') + '" placeholder="' + esc(m.name.split(' ')[0]) + '">' +
    '<label>Colour</label><div class="swatches">' + cols.map(function (c) { return '<button data-c="' + c + '" style="background:' + c + '" class="' + ((p.accent || '#00058A') === c ? 'on' : '') + '" aria-label="' + c + '"></button>'; }).join('') + '</div>' +
    '<label style="display:flex;align-items:center;gap:8px;margin-top:12px"><input type="checkbox" id="pHide" style="width:auto"' + (p.hideSalary ? ' checked' : '') + '> Hide salary figures on my screens</label>' +
    '<button class="btn" style="width:100%;margin-top:12px" id="pSave">Save</button></div>' +
    '<div class="card"><h3>📲 Add the app to this phone</h3><p class="muted">Android (Chrome): menu ⋮ → Install app / Add to Home screen. iPhone (Safari): Share ⬆ → Add to Home Screen. The JVG icon then opens the app directly.</p>' + (installBtn() ? '<button class="btn" id="pInst" style="width:100%">Install JVG Attendance</button>' : '<p class="muted">✔ Installed – you are using the app.</p>') + '</div>' +
    '<button class="btn bad" style="width:100%" id="pOut">Sign out of this device</button>';
  var acc = p.accent || '#00058A';
  Array.prototype.forEach.call(view.querySelectorAll('.swatches button'), function (b) { b.onclick = function () { acc = b.dataset.c; setAccent(acc); Array.prototype.forEach.call(view.querySelectorAll('.swatches button'), function (x) { x.classList.toggle('on', x === b); }); }; });
  $('#pSave').onclick = function () { var b = this; busy(b, true); api('prefs', { prefs: { accent: acc, nick: $('#pNick').value.trim(), hideSalary: $('#pHide').checked } }).then(function () { toast('Saved'); loadMe().then(function () { go('home'); }); }).catch(function (e) { busy(b, false); toast(e.message); }); };
  $('#pOut').onclick = function () { if (confirm('Sign out of this device?')) signOut(); };
  var pi = $('#pInst'); if (pi) pi.onclick = doInstall;
  Array.prototype.forEach.call($('#tabs').children, function (b) { b.classList.remove('on'); });
}

/* ---------------- admin (Yugender, MD) */
function renderAdmin(sub) {
  S.admin = sub || S.admin || 'today';
  var tabs = [['today', 'Today'], ['proofs', 'Proofs'], ['people', 'People'], ['payroll', 'Payroll'], ['adv', 'Advances'], ['rep', 'Reports']];
  view.innerHTML = '<div class="seg" id="adSeg">' + tabs.map(function (t) { return '<button data-s="' + t[0] + '" class="' + (S.admin === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div><div id="adBody"><div class="card"><p class="muted">Loading…</p></div></div>';
  Array.prototype.forEach.call($('#adSeg').children, function (b) { b.onclick = function () { renderAdmin(b.dataset.s); }; });
  ({ today: adToday, proofs: adProofs, people: adPeople, payroll: adPayroll, adv: adAdv, rep: adReports }[S.admin])($('#adBody'));
}
function fail(el) { return function (e) { el.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; }; }
function adProofs(el) {
  api('admProofs').then(function (j) {
    var cls = { 'Awaiting proof': 'warn', 'Submitted': 'acc', 'Accepted': 'ok', 'Waived': 'ok', 'Rejected': 'bad', 'LOP – no proof': 'bad', 'LOP – proof rejected': 'bad' };
    var open = j.list.filter(function (x) { return x.status === 'Submitted'; }).length;
    el.innerHTML = '<div class="card"><h3>Absence proofs</h3><p class="muted">Absent more than the limit in a row → the person uploads a medical certificate / proof within the set days after coming back; otherwise the days become LOP by themselves. ' +
      (open ? '<b>' + open + ' to check.</b>' : 'Nothing to check.') + '</p></div>' +
      (j.list.length ? '<div class="card"><div class="list">' + j.list.map(function (x) {
        return '<div class="item"><div class="top"><span><b>' + esc(x.name) + '</b> <span class="muted">' + fmtD(x.from) + (x.to !== x.from ? ' – ' + fmtD(x.to) : '') + ' · ' + x.days + ' days</span></span><span class="chip ' + (cls[x.status] || '') + '">' + esc(x.status) + '</span></div>' +
          '<div class="muted">' + (x.back ? 'Back ' + fmtD(x.back) : 'Not back yet') + (x.due ? ' · due ' + fmtD(x.due) : '') + (x.submitted ? ' · sent ' + esc(x.submitted) : '') + (x.note ? ' · “' + esc(x.note) + '”' : '') + (x.comment ? ' · ' + esc(x.by) + ': ' + esc(x.comment) : '') +
          (x.file ? ' · <a href="' + esc(x.file) + '" target="_blank" rel="noopener" class="lnk">view proof ↗</a>' : '') + '</div>' +
          '<div class="row" style="margin-top:6px">' + (x.status !== 'Accepted' ? '<button class="btn small" data-pd="accept" data-id="' + esc(x.id) + '">Accept</button>' : '') +
          (x.status === 'Submitted' ? '<button class="btn small sec" data-pd="reject" data-id="' + esc(x.id) + '">Reject</button>' : '') +
          (x.status !== 'Waived' && x.status !== 'Accepted' ? '<button class="btn small sec" data-pd="waive" data-id="' + esc(x.id) + '">Waive</button>' : '') +
          (!/^LOP/.test(x.status) && x.status !== 'Accepted' && x.status !== 'Waived' ? '<button class="btn small sec" data-pd="lop" data-id="' + esc(x.id) + '">Make LOP now</button>' : '') + '</div></div>';
      }).join('') + '</div></div>' : '');
    Array.prototype.forEach.call(el.querySelectorAll('[data-pd]'), function (b) {
      b.onclick = function () {
        var d = b.dataset.pd, c = d === 'reject' ? prompt('Why is the proof not accepted? (the employee sees this)') : d === 'waive' ? prompt('Reason for waiving (optional)', '') : '';
        if (c === null) return; if (d === 'lop' && !confirm('Convert these days to LOP now?')) return;
        busy(b, true); api('admProofDecide', { id: b.dataset.id, decision: d, comment: c || '' }).then(function (r) { toast('✔ ' + r.msg); adProofs(el); }).catch(function (e) { busy(b, false); toast(e.message, 4000); });
      };
    });
  }).catch(fail(el));
}
function adToday(el) {
  if (!swrGet('adToday')) el.innerHTML = '<div class="card"><p class="muted">Loading today…</p></div>';
  swr('adToday', 'admToday', {}, function (j) { if (S.tab !== 'admin' || S.admin !== 'today' || !document.body.contains(el)) return; adTodayDraw(el, j); }, fail(el));
}
function adTodayDraw(el, j) {
  (function () {
    var c = {}; j.list.forEach(function (x) { c[x.status] = (c[x.status] || 0) + 1; }); var late = j.list.filter(function (x) { return x.late; }).length;
    var cls = { 'In office': 'ok', 'Checked out': 'acc', 'On OD': 'warn', 'On leave': 'acc', 'Not in': 'bad', 'Off': '', 'Not yet': '' };
    el.innerHTML = '<div class="card"><h3>' + esc(j.date) + '</h3><div class="tiles">' + tile('In office', (c['In office'] || 0) + (c['Checked out'] || 0), late + ' late') + tile('On OD', c['On OD'] || 0, '') + tile('On leave', c['On leave'] || 0, '') + tile('Not in', c['Not in'] || 0, j.pending + ' request(s) pending') + '</div>' +
      (j.proofs ? '<p style="margin:10px 0 0"><a href="#" class="lnk" id="adPf">📄 ' + j.proofs + ' absence proof(s) to check →</a></p>' : '') +
      '<p class="muted" style="margin:10px 0 0">E-mails left today: ' + j.mailLeft + '</p></div><div class="card"><div class="list">' + j.list.map(function (x) {
        return '<div class="item"><div class="top"><span><b>' + esc(x.name) + '</b> <span class="muted">' + esc(x.team) + '</span></span><span class="chip ' + (cls[x.status] || '') + '">' + esc(x.status) + '</span></div><div class="muted">' +
          (x.in ? 'In ' + esc(x.in) + (x.late ? ' <span class="chip warn">late</span>' : '') : '') + (x.out ? ' · out ' + esc(x.out) : '') + (x.lastOd ? ' · last OD punch ' + esc(x.lastOd) : '') + (x.far ? ' · <span class="chip warn">' + esc(x.far) + '</span>' : '') +
          (x.map ? ' · <a href="' + esc(x.map) + '" target="_blank" rel="noopener" class="lnk">map ↗</a>' : '') + '</div></div>'; }).join('') + '</div></div>';
    var pf = $('#adPf'); if (pf) pf.onclick = function (e) { e.preventDefault(); renderAdmin('proofs'); };
  })();
}
/* joining dates + earlier accumulated leave for everyone on one screen (admins / super admins) */
function bulkDoj(j) {
  var list = j.list.filter(function (e) { return e.status !== 'Left'; }).sort(function (a, b) { return (a.doj ? 1 : 0) - (b.doj ? 1 : 0) || a.name.localeCompare(b.name); });
  var tf = j.trackFrom || '';
  sheet('<h3>🗓 Joining dates &amp; earlier leaves</h3><p class="muted">Date of joining decides probation (no paid leave for the first months) and the quarterly leave credit. ' +
    '“Earlier leaves” = leave already accumulated before the app, as at the start of the month shown' + (tf ? ' (normally ' + esc(tf) + ')' : '') + '. Leave a box empty if not known.</p>' +
    '<div style="max-height:55vh;overflow:auto;margin:10px -4px 0"><table class="tbl" style="width:100%;font-size:13px"><tr><th style="text-align:left">Name</th><th>Date of joining</th><th>Earlier leaves</th><th>As at</th></tr>' +
    list.map(function (e, i) {
      return '<tr data-id="' + esc(e.id) + '"><td><b>' + esc(e.name) + '</b><div class="muted">' + esc(e.id) + (e.team ? ' · ' + esc(e.team) : '') + '</div></td>' +
        '<td><input type="date" class="bD" value="' + esc(e.doj || '') + '" style="min-width:140px' + (e.doj ? '' : ';border-color:var(--warn)') + '"></td>' +
        '<td><input type="number" class="bL" min="0" max="60" step="0.5" value="' + esc(e.leaveOpen === '' || e.leaveOpen === null || e.leaveOpen === undefined ? '' : e.leaveOpen) + '" style="width:80px"></td>' +
        '<td><input type="month" class="bM" value="' + esc(e.openMonth || tf) + '" style="min-width:130px"></td></tr>';
    }).join('') + '</table></div><button class="btn" id="bSave" style="width:100%;margin-top:12px">Save all</button>');
  $('#bSave').onclick = function () {
    var rows = Array.prototype.slice.call(document.querySelectorAll('#sheetBody tr[data-id]')).map(function (tr) { return { id: tr.getAttribute('data-id'), doj: $('.bD', tr).value, leaveOpen: $('.bL', tr).value, openMonth: $('.bL', tr).value === '' ? '' : $('.bM', tr).value }; });
    var b = this; busy(b, true, 'Saving…');
    api('admBulkDoj', { rows: rows }).then(function (r) { closeSheet(); toast('✔ Saved ' + r.saved + ' change' + (r.saved === 1 ? '' : 's')); go('admin'); }).catch(function (e) { busy(b, false); toast(e.message, 5000); });
  };
}
function adPeople(el) {
  api('admEmployees').then(function (j) {
    S.emps = j.list; S.teams = j.teams;
    var order = { Pending: 0, Active: 1, Blocked: 2, Left: 3 };
    var list = j.list.slice().sort(function (a, b) { return (order[a.status] - order[b.status]) || a.name.localeCompare(b.name); });
    var noDoj = j.list.filter(function (e) { return e.status === 'Active' && !e.doj; }).length;
    el.innerHTML = '<div class="card"><div class="row"><input id="ppQ" placeholder="Search name, ID, team…"><button class="btn" id="ppAdd" style="flex:0 0 auto">+ Add</button></div>' +
      '<button class="btn sec" id="ppBulk" style="width:100%;margin-top:10px">🗓 Joining dates &amp; earlier leaves' + (noDoj ? ' <span class="chip warn">' + noDoj + ' missing</span>' : '') + '</button></div><div class="card"><div class="list" id="ppL"></div></div>';
    $('#ppBulk').onclick = function () { bulkDoj(j); };
    var draw = function () { var q = $('#ppQ').value.toLowerCase();
      $('#ppL').innerHTML = list.filter(function (e) { return !q || (e.name + ' ' + e.id + ' ' + e.team + ' ' + e.email).toLowerCase().indexOf(q) > -1; }).map(function (e) {
        return '<div class="item" data-id="' + esc(e.id) + '" style="cursor:pointer"><div class="top"><span><b>' + esc(e.name) + '</b> <span class="muted">' + esc(e.id) + '</span></span><span class="chip ' + (e.status === 'Active' ? 'ok' : e.status === 'Pending' ? 'warn' : 'bad') + '">' + esc(e.status) + '</span></div>' +
          '<div class="muted">' + esc([e.team, e.desig, e.role].filter(Boolean).join(' · ')) + (e.structure.gross ? ' · ' + rupee(e.structure.gross) + (e.payType === 'Stipend' ? ' stipend' : '') : ' · <span style="color:var(--warn)">no salary</span>') + (e.email ? '' : ' · <span style="color:var(--warn)">no e-mail</span>') + (e.doj ? '' : ' · <span style="color:var(--warn)">no joining date</span>') + '</div></div>'; }).join('');
      Array.prototype.forEach.call($('#ppL').children, function (r) { r.onclick = function () { empForm(S.emps.filter(function (x) { return x.id === r.dataset.id; })[0]); }; }); };
    $('#ppQ').oninput = draw; $('#ppAdd').onclick = function () { empForm(null); }; draw();
  }).catch(fail(el));
}
function empForm(e) {
  var n = !e; e = e || { status: 'Active', role: 'Employee', epf: 'Yes', esi: 'Auto', payType: 'Salary' };
  var opt = function (arr, v) { return arr.map(function (x) { var val = Array.isArray(x) ? x[0] : x, lab = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(val) + '"' + (String(val) === String(v || '') ? ' selected' : '') + '>' + esc(lab) + '</option>'; }).join(''); };
  var mgrs = [['', '— MD (default) —']].concat(S.emps.filter(function (x) { return x.status === 'Active' && x.id !== e.id && x.email; }).map(function (x) { return [x.email, x.name + ' (' + (x.team || '—') + ')']; }));
  var inp = function (id, lab, v, t) { return '<div><label>' + lab + '</label><input id="' + id + '"' + (t ? ' type="' + t + '"' : '') + ' value="' + esc(v === undefined || v === null ? '' : v) + '"></div>'; };
  sheet('<h3>' + (n ? 'Add employee' : esc(e.name) + ' <span class="muted">' + esc(e.id) + '</span>') + (e.status === 'Pending' ? ' <span class="chip warn">waiting approval</span>' : '') + '</h3>' +
    (n ? '<div class="row">' + inp('eNewId', 'Employee code (empty = automatic)', '') + '</div>' : '') +
    '<div class="row">' + inp('eName', 'Full name *', e.name) + inp('eEmail', 'E-mail (login)', e.email, 'email') + '</div>' +
    '<div class="row">' + inp('ePhone', 'Mobile', e.phone, 'tel') + '<div><label>Team</label><select id="eTeam">' + opt([''].concat(S.teams), e.team) + '</select></div></div>' +
    '<div class="row">' + inp('eDesig', 'Designation', e.desig) + inp('eLoc', 'Location', e.loc) + '</div>' +
    '<label>Reports to (approves leave / OD / regularisation)</label><select id="eMgr">' + opt(mgrs, e.mgr) + '</select>' +
    '<div class="row">' + inp('eDoj', 'Date of joining', e.doj, 'date') + '<div><label>Status</label><select id="eSt">' + opt(['Active', 'Pending', 'Left', 'Blocked'], e.status) + '</select></div><div><label>Role</label><select id="eRole">' + opt(['Employee', 'Manager', 'Admin', 'MD', 'Super Admin'], e.role) + '</select></div></div>' +
    '<h3 style="margin:16px 0 4px">₹ Salary (monthly, fixed)</h3><p class="muted" style="margin:0">Type the breakup as in the salary sheet – or only the monthly gross and the system splits it (Basic 50 %, HRA 50 % of Basic, Conveyance 1,600, Medical 1,500, rest Special allowance).</p>' +
    '<div class="row">' + inp('eBasic', 'Basic', e.basic, 'number') + inp('eHra', 'HRA', e.hra, 'number') + inp('eConv', 'Conveyance', e.conv, 'number') + '</div>' +
    '<div class="row">' + inp('eMed', 'Medical', e.med, 'number') + inp('eSpl', 'Special allowance', e.spl, 'number') + inp('eCtc', 'or Monthly gross', e.ctc, 'number') + '</div>' +
    '<p class="muted" id="eGross"></p>' +
    '<div class="row"><div><label>Pay type</label><select id="ePay">' + opt(['Salary', 'Stipend'], e.payType) + '</select></div><div><label>EPF</label><select id="eEpf">' + opt(['Yes', 'No'], e.epf) + '</select></div><div><label>ESIC</label><select id="eEsi">' + opt([['Auto', 'Auto (Basic ≤ 21,000)'], ['No', 'No']], e.esi) + '</select></div></div>' +
    '<div class="row">' + inp('ePan', 'PAN', e.pan) + inp('eUan', 'UAN', e.uan) + inp('eEsic', 'ESIC IP', e.esic) + '</div>' +
    '<h3 style="margin:16px 0 4px">📝 Leave</h3><div class="row">' + inp('eLo', 'Opening leave balance', e.leaveOpen, 'number') + inp('eLm', 'as at the start of (month)', e.openMonth, 'month') + '</div>' +
    (e.probationEnds ? '<p class="muted">Probation ends ' + fmtD(e.probationEnds) + '.</p>' : '') +
    '<div class="row">' + inp('eExit', 'Date of exit (if left)', e.exit, 'date') + inp('eNotes', 'Notes', e.notes) + '</div>' +
    '<div class="err" id="eErr"></div><div class="row" style="margin-top:8px"><button class="btn sec" id="eNo">Close</button><button class="btn ' + (e.status === 'Pending' ? 'ok' : '') + '" id="eGo">' + (e.status === 'Pending' ? 'Approve & save' : 'Save') + '</button></div>');
  var gsum = function () { var t = ['eBasic', 'eHra', 'eConv', 'eMed', 'eSpl'].reduce(function (s, id) { return s + (Number($('#' + id).value) || 0); }, 0);
    $('#eGross').innerHTML = t ? 'Fixed monthly gross: <b>' + rupee(t) + '</b>' : (Number($('#eCtc').value) ? 'Gross ' + rupee($('#eCtc').value) + ' – split automatically.' : 'No salary set yet.'); };
  ['eBasic', 'eHra', 'eConv', 'eMed', 'eSpl', 'eCtc'].forEach(function (id) { $('#' + id).oninput = gsum; }); gsum();
  $('#eNo').onclick = closeSheet;
  $('#eGo').onclick = function () {
    var b = this, v = function (id) { return $('#' + id).value; };
    var f = { id: n ? '' : e.id, email: v('eEmail'), newId: n ? v('eNewId') : '', name: v('eName'), phone: v('ePhone'), team: v('eTeam'), desig: v('eDesig'), loc: v('eLoc'), mgr: v('eMgr'), doj: v('eDoj'),
      status: e.status === 'Pending' && v('eSt') === 'Pending' ? 'Active' : v('eSt'), role: v('eRole'), basic: v('eBasic'), hra: v('eHra'), conv: v('eConv'), med: v('eMed'), spl: v('eSpl'), ctc: v('eCtc'),
      payType: v('ePay'), epf: v('eEpf'), esi: v('eEsi'), pan: v('ePan'), uan: v('eUan'), esic: v('eEsic'), leaveOpen: v('eLo'), openMonth: v('eLm'), exit: v('eExit'), notes: v('eNotes') };
    if (f.status === 'Active' && !f.doj && !confirm('No date of joining – probation and leave credit cannot be worked out. Save anyway?')) return;
    busy(b, true); api('admSaveEmp', { emp: f }).then(function () { closeSheet(); toast('Saved'); renderAdmin('people'); }).catch(function (x) { busy(b, false); $('#eErr').textContent = x.message; });
  };
}
function monthOpts(back, fwd) { var o = [], d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (fwd || 0)); for (var i = 0; i < back + (fwd || 0) + 1; i++) { var k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); o.push('<option value="' + k + '">' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + '</option>'); d.setMonth(d.getMonth() - 1); } return o.join(''); }
function adPayroll(el, month) {
  if (!month) { var d = new Date(); month = d.getDate() <= 10 ? shiftMonth(ymd(d).slice(0, 7), -1) : ymd(d).slice(0, 7); }
  api('admPayroll', { month: month }).then(function (j) {
    S.pay = j;
    var cell = function (id, k, v) { return '<td><input type="number" min="0" data-k="' + k + '" data-id="' + esc(id) + '" value="' + (v || 0) + '"></td>'; };
    el.innerHTML = '<div class="card"><div class="row" style="align-items:end"><div><label>Month</label><select id="prM">' + monthOpts(12) + '</select></div><button class="btn sec" id="prX" style="flex:0 0 auto">⬇ Excel</button></div>' +
      '<p class="muted">' + (j.finalised ? '✅ Finalised. You can change the figures and finalise again.' : j.complete ? 'Month complete – check the muster, enter TDS / incentive / other deductions, decide the advances, then finalise.' : '⏳ Month in progress – figures are provisional.') + '</p></div>' +
      '<div class="grid-wrap"><table class="grid"><thead><tr><th class="nm">Name</th>' + j.days.map(function (d) { return '<th style="' + (d.w === 0 ? 'color:#aaa' : '') + '">' + d.n + '<br><small>' + DOW[d.w][0] + '</small></th>'; }).join('') +
      '<th>Present</th><th>Absent</th><th>WO</th><th>Hol.</th><th>Leave</th><th>LOP</th><th>Lates</th><th>Late adj.</th><th>Pay days</th><th>Leave OP</th><th>+ADD</th><th>−Availed</th><th>Closing</th>' +
      '<th>Fixed gross</th><th>Earned gross</th><th>EPF</th><th>ESIC</th><th>PT</th><th>TDS</th><th>Other ded.</th><th>Incentive</th><th>Advance due</th><th>Recover now</th><th>Net pay</th></tr></thead><tbody>' +
      j.rows.map(function (r) { var t = r.t;
        return '<tr><td class="nm"><b>' + esc(r.name) + '</b><br><small class="muted">' + esc(r.id) + '</small></td>' + r.codes.map(function (c) { return '<td class="' + codeCls(c) + '">' + esc(c) + '</td>'; }).join('') +
          '<td>' + fmtN(t.worked) + '</td><td>' + fmtN(t.absent) + '</td><td>' + t.wo + '</td><td>' + t.hol + '</td><td>' + fmtN(t.paidLeave) + '</td><td>' + fmtN(t.lop) + '</td><td>' + t.lates + '</td><td>' + fmtN(t.lateCut) + '</td><td><b>' + fmtN(t.paidDays) + '</b></td>' +
          '<td>' + fmtN(t.leaveOp) + '</td><td>' + fmtN(t.leaveAdd) + '</td><td>' + fmtN(t.leaveUsed) + '</td><td>' + fmtN(t.leaveClose) + '</td>' +
          '<td>' + (r.fixed ? rupee(r.fixed) : '<span style="color:var(--warn)">—</span>') + '</td><td>' + rupee(r.gross) + '</td><td>' + rupee(r.epf) + '</td><td>' + rupee(r.esi) + '</td><td>' + rupee(r.pt) + '</td>' +
          cell(r.id, 'tds', r.tds) + cell(r.id, 'other', r.other) + cell(r.id, 'incentive', r.incentive) +
          '<td>' + (r.advBal ? rupee(r.advBal) + '<br><small class="muted">' + esc(r.advPlan) + '</small>' : '—') + '</td>' +
          (r.advBal ? '<td><input type="number" min="0" data-k="advance" data-id="' + esc(r.id) + '" value="' + (r.advance || 0) + '"><br><small><a href="#" class="lnk" data-full="' + esc(r.id) + '" data-b="' + r.advBal + '">full</a> · <a href="#" class="lnk" data-zero="' + esc(r.id) + '">none</a></small></td>' : '<td>—</td>') +
          '<td><b data-net="' + esc(r.id) + '"></b></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="card" style="margin-top:12px"><p class="muted">Codes: P present · P/A half day · A absent · L paid leave · LOP unpaid leave · OD on duty · WO weekly off · H holiday. Each salary component × pay days ÷ ' + j.dim + '; EPF 12 % of earned Basic (max 3,000); ESIC 0.75 % when Basic ≤ 21,000; PT 0 / 150 / 200. Late adjustments come from the leave balance first.</p>' +
      '<button class="btn ok" style="width:100%" id="prFin"' + (j.complete ? '' : ' disabled') + '>' + (j.finalised ? 'Finalise again' : 'Finalise payroll for ' + esc(j.label)) + '</button>' + (j.complete ? '' : '<p class="muted">You can finalise after the month ends.</p>') + '</div>';
    $('#prM').value = j.month; $('#prM').onchange = function () { el.innerHTML = '<div class="card"><p class="muted">Loading…</p></div>'; adPayroll(el, this.value); };
    var val = function (id, k) { var i = el.querySelector('[data-id="' + id + '"][data-k="' + k + '"]'); return i ? Math.max(0, Number(i.value) || 0) : 0; };
    var net = function (r) { var before = r.gross - r.epf - r.esi - r.pt - val(r.id, 'tds') - val(r.id, 'other') + val(r.id, 'incentive'); return before - Math.min(val(r.id, 'advance'), Math.max(0, before)); };
    var upd = function () { j.rows.forEach(function (r) { el.querySelector('[data-net="' + r.id + '"]').textContent = rupee(net(r)); }); };
    Array.prototype.forEach.call(el.querySelectorAll('input[data-k]'), function (i) { i.oninput = upd; }); upd();
    Array.prototype.forEach.call(el.querySelectorAll('[data-full]'), function (a) { a.onclick = function (ev) { ev.preventDefault(); el.querySelector('[data-id="' + a.dataset.full + '"][data-k="advance"]').value = a.dataset.b; upd(); }; });
    Array.prototype.forEach.call(el.querySelectorAll('[data-zero]'), function (a) { a.onclick = function (ev) { ev.preventDefault(); el.querySelector('[data-id="' + a.dataset.zero + '"][data-k="advance"]').value = 0; upd(); }; });
    $('#prX').onclick = function () {
      api('admReport', { type: 'muster', month: j.month, from: j.month + '-01', to: j.month + '-28', empId: 'all' }).then(function (x) { downloadXlsx(x.title, x.head, x.rows); }).catch(function (e) { toast(e.message); }); };
    $('#prFin').onclick = function () {
      var b = this, adj = {}; j.rows.forEach(function (r) { adj[r.id] = { tds: val(r.id, 'tds'), other: val(r.id, 'other'), incentive: val(r.id, 'incentive'), advance: val(r.id, 'advance') }; });
      if (!confirm('Finalise the payroll for ' + j.label + '? Advance recoveries will be applied and payslips will use these figures.')) return;
      busy(b, true, 'Finalising…'); api('admFinalize', { month: j.month, adj: adj }).then(function (r) { toast('Finalised for ' + r.count + ' people'); adPayroll(el, j.month); }).catch(function (e) { busy(b, false); toast(e.message, 5000); });
    };
  }).catch(fail(el));
}
function adAdv(el) {
  setTimeout(function () { advQueueInto(el, true); }, 0);
  Promise.all([api('admAdvances'), S.emps ? Promise.resolve({ list: S.emps }) : api('admEmployees')]).then(function (r) {
    var list = r[0].list, emps = r[1].list.filter(function (e) { return e.status === 'Active'; }); S.emps = S.emps || r[1].list; S.teams = S.teams || r[1].teams;
    el.innerHTML = '<div class="card"><h3>Add an advance</h3><label>Employee</label><select id="avE">' + emps.map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(e.name) + ' (' + esc(e.id) + ')</option>'; }).join('') + '</select>' +
      '<div class="row"><div><label>Amount (₹)</label><input id="avA" type="number" inputmode="numeric"></div><div><label>Date given</label><input id="avD" type="date" value="' + ymd(new Date()) + '"></div></div>' +
      '<label>Recovery plan</label><select id="avP"><option>Ask every month</option><option>Full in next payroll</option><option value="per">Fixed amount per month…</option></select><input id="avPer" type="number" placeholder="Amount per month (₹)" hidden style="margin-top:6px">' +
      '<label>Reason</label><input id="avR"><div class="err" id="avErr"></div><button class="btn" style="width:100%" id="avGo">Save advance</button><p class="muted">Before every payroll, Yugender and the MD are asked how much to recover – full, part or nothing.</p></div>' +
      '<div class="card"><h3>Advances</h3><div class="list">' + (list.length ? list.map(function (a) {
        return '<div class="item"><div class="top"><span><b>' + esc(a.name) + '</b> · ' + rupee(a.amount) + '</span><span class="chip ' + (a.status === 'Closed' ? 'ok' : 'warn') + '">' + (a.status === 'Closed' ? 'Recovered' : 'Balance ' + rupee(a.balance)) + '</span></div><div class="muted">' + fmtD(a.date) + ' · ' + esc(a.plan) + (a.reason ? ' · ' + esc(a.reason) : '') + ' · by ' + esc(a.by) + '</div></div>'; }).join('') : '<p class="muted">No advances.</p>') + '</div></div>';
    $('#avP').onchange = function () { $('#avPer').hidden = this.value !== 'per'; };
    $('#avGo').onclick = function () { var b = this, plan = $('#avP').value === 'per' ? ($('#avPer').value + ' per month') : $('#avP').value; busy(b, true);
      api('admAddAdvance', { empId: $('#avE').value, amount: $('#avA').value, date: $('#avD').value, reason: $('#avR').value, plan: plan }).then(function () { toast('Advance saved'); adAdv(el); }).catch(function (e) { busy(b, false); $('#avErr').textContent = e.message; }); };
  }).catch(fail(el));
}
function adReports(el) {
  var go2 = function (emps) {
    var d = new Date(), first = ymd(new Date(d.getFullYear(), d.getMonth(), 1));
    el.innerHTML = '<div class="card"><h3>⬇ Download a report</h3><label>Report</label><select id="rpT">' +
      [['muster', 'Monthly attendance & salary sheet (days across, P / A …, pay days, leave OP / closing, salary)'], ['daily', 'Daily attendance (one row per person per day)'], ['punches', 'Time & location log'], ['leaves', 'Leave register'], ['regularise', 'Regularisations'], ['od', 'On duty (OD)'],
       ['requests', 'All requests'], ['balance', 'Leave balance'], ['payroll', 'Finalised payroll'], ['advances', 'Advances'], ['employees', 'Employee list']].map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join('') + '</select>' +
      '<div id="rpMonth"><label>Month</label><select id="rpM">' + monthOpts(12) + '</select></div><div class="row" id="rpRange" hidden><div><label>From</label><input type="date" id="rpF" value="' + first + '"></div><div><label>To</label><input type="date" id="rpTo" value="' + ymd(d) + '"></div></div>' +
      '<label>Employee</label><select id="rpE"><option value="all">Everyone</option>' + emps.map(function (e) { return '<option value="' + esc(e.id) + '">' + esc(e.name) + '</option>'; }).join('') + '</select>' +
      '<div class="err" id="rpErr"></div><div class="row" style="margin-top:8px"><button class="btn" id="rpX">⬇ Excel</button><button class="btn sec" id="rpC">⬇ CSV</button></div><p class="muted" id="rpN"></p></div>';
    var sync = function () { var t = $('#rpT').value, byMonth = t === 'muster' || t === 'payroll'; $('#rpMonth').hidden = !byMonth; $('#rpRange').hidden = byMonth || t === 'employees'; };
    $('#rpT').onchange = sync; sync();
    var run = function (kind, b) {
      var t = $('#rpT').value, m = $('#rpM').value, q = { type: t, empId: $('#rpE').value, month: m, from: $('#rpF').value, to: $('#rpTo').value };
      if (t === 'muster' || t === 'payroll') { q.from = m + '-01'; q.to = m + '-28'; }
      busy(b, true, 'Preparing…'); $('#rpErr').textContent = '';
      api('admReport', q).then(function (j) { busy(b, false); $('#rpN').textContent = j.rows.length + ' row(s).';
        var name = j.title + (t === 'muster' || t === 'payroll' || t === 'employees' ? '' : ' ' + j.from + ' to ' + j.to);
        kind === 'x' ? downloadXlsx(name, j.head, j.rows) : downloadCsv(name, j.head, j.rows); }).catch(function (e) { busy(b, false); $('#rpErr').textContent = e.message; });
    };
    $('#rpX').onclick = function () { run('x', this); }; $('#rpC').onclick = function () { run('c', this); };
  };
  if (S.emps) go2(S.emps); else api('admEmployees').then(function (j) { S.emps = j.list; S.teams = j.teams; go2(j.list); }).catch(fail(el));
}
function downloadCsv(name, head, rows) {
  var q = function (v) { v = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  var csv = '﻿' + [head].concat(rows).map(function (r) { return r.map(q).join(','); }).join('\n');
  save(new Blob([csv], { type: 'text/csv' }), name + '.csv');
}
function downloadXlsx(name, head, rows) {
  var go3 = function () { var ws = XLSX.utils.aoa_to_sheet([head].concat(rows)); ws['!cols'] = head.map(function (h) { return { wch: Math.max(4, Math.min(30, String(h).length + 2)) }; });
    var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Report'); XLSX.writeFile(wb, name.replace(/[\\/:*?"<>|]/g, '-') + '.xlsx'); };
  if (window.XLSX) return go3();
  var s = document.createElement('script'); s.src = 'xlsx.full.min.js'; s.onload = go3; s.onerror = function () { toast('Excel library did not load – downloading CSV instead.'); downloadCsv(name, head, rows); }; document.head.appendChild(s);
}
function save(blob, fname) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

start();
})();
