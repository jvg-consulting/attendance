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
var TYPE = { 'IN': '✅ Checked in', 'OUT': '🔴 Checked out', 'OD-IN': '🚗 OD started', 'OD-PING': '📍 OD location', 'OD-OUT': '🏁 OD ended' };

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
function toast(m, ms) { var t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, ms || 3200); }
function busy(btn, on, txt) { if (!btn) return; if (on) { btn._t = btn.innerHTML; btn.disabled = true; btn.innerHTML = txt || 'Please wait…'; } else { btn.disabled = false; if (btn._t) btn.innerHTML = btn._t; } }
function sheet(html) { var s = $('#sheet'); $('#sheetBody').innerHTML = html; s.hidden = false; $('#tabs').style.visibility = 'hidden'; s.onclick = function (e) { if (e.target === s) closeSheet(); }; }
function closeSheet() { $('#sheet').hidden = true; $('#tabs').style.visibility = ''; }
function device() { var u = navigator.userAgent; var m = /\(([^)]+)\)/.exec(u); return (m ? m[1] : u).slice(0, 100); }
function hideSplash(msg) { var s = $('#splash'); if (msg) { $('#splashMsg').textContent = msg; return; } s.style.opacity = 0; setTimeout(function () { s.style.display = 'none'; }, 300); }
function setAccent(c) { document.documentElement.style.setProperty('--acc', c || '#00058A'); document.documentElement.style.setProperty('--acc2', (c || '#00058A') + '18'); var m = $('meta[name=theme-color]'); if (m) m.content = c || '#00058A'; }

/* ---------------- start */
function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () { });
  var q = new URLSearchParams(location.search);
  if (q.get('d')) return renderDecision(q.get('d'), q.get('a'));
  S.token = store.get('jvgTok');
  if (!S.token) { hideSplash(); return renderLogin(); }
  loadMe().then(function () { hideSplash(); }).catch(function (e) { hideSplash(); if (!S.token) return; view.innerHTML = '<div class="card"><p>' + esc(e.message) + '</p><button class="btn" id="retry">Try again</button></div>'; $('#retry').onclick = function () { location.reload(); }; });
}
function loadMe() {
  return api('me').then(function (j) {
    S.me = j.me; S.data = j;
    if (j.waiting) return renderPending();
    setAccent(S.me.prefs && S.me.prefs.accent);
    shell(); go(S.tab || 'home');
  });
}
function shell() {
  $('#top').hidden = false; $('#tabs').hidden = false;
  var nm = (S.me.prefs && S.me.prefs.nick) || S.me.name.split(' ')[0], h = new Date().getHours();
  $('#hello').textContent = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + ', ' + nm;
  $('#today').textContent = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#avatar').textContent = S.me.name.split(' ').map(function (x) { return x[0]; }).slice(0, 2).join('').toUpperCase();
  $('#avatar').onclick = function () { go('profile'); };
  var tabs = [['home', '🏠', 'Home'], ['cal', '📅', 'Calendar'], ['leave', '🌴', 'Leave'], ['pay', '💰', 'Pay']];
  if (S.data.approvals || S.me.admin || S.me.role === 'Manager') tabs.push(['appr', '✅', 'Approvals']);
  if (S.me.admin) tabs.push(['admin', '🛠', 'Admin']);
  $('#tabs').innerHTML = tabs.map(function (t) { return '<button data-t="' + t[0] + '"><span class="i">' + t[1] + '</span>' + t[2] + (t[0] === 'appr' && S.data.approvals ? '<span class="dot">' + S.data.approvals + '</span>' : '') + '</button>'; }).join('');
  Array.prototype.forEach.call($('#tabs').children, function (b) { b.onclick = function () { go(b.dataset.t); }; });
}
function go(t) {
  S.tab = t; window.scrollTo(0, 0); view.classList.toggle('wide', t === 'admin');
  Array.prototype.forEach.call($('#tabs').children, function (b) { b.classList.toggle('on', b.dataset.t === t); });
  ({ home: renderHome, cal: renderCal, leave: renderLeave, pay: renderPay, appr: renderAppr, admin: renderAdmin, profile: renderProfile }[t] || renderHome)();
}
function signOut(silent) {
  var t = S.token; S.token = null; store.set('jvgTok', null);
  if (t && !silent) fetch(API, { method: 'POST', body: JSON.stringify({ action: 'logout', token: t }) }).catch(function () { });
  $('#top').hidden = true; $('#tabs').hidden = true; setAccent(); renderLogin();
}

/* ---------------- sign in / register */
function renderLogin(mode) {
  $('#top').hidden = true; $('#tabs').hidden = true;
  var reg = mode === 'register';
  view.innerHTML = '<div class="login"><img src="icon-192.png" alt=""><h2>JVG Attendance</h2><p class="muted">' + (reg ? 'Register once – you stay signed in on this phone.' : 'Sign in with your e-mail – we send you a code.') + '</p>' +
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
    '<p><a href="#" class="lnk" id="lSwitch">' + (reg ? 'Already registered? Sign in' : 'New here? Register') + '</a></p></div>';
  $('#lSwitch').onclick = function (e) { e.preventDefault(); renderLogin(reg ? '' : 'register'); };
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
function renderPending() {
  $('#top').hidden = true; $('#tabs').hidden = true;
  view.innerHTML = '<div class="login"><img src="icon-192.png" alt=""><h2>Almost there</h2><div class="card"><p>Your registration is <b>waiting for admin approval</b>. You will get an e-mail when it is approved – then open the app again.</p>' +
    '<button class="btn" id="pRe" style="width:100%">Check again</button><p style="text-align:center"><a href="#" class="lnk" id="pOut">Sign out</a></p></div></div>';
  $('#pRe').onclick = function () { location.reload(); };
  $('#pOut').onclick = function (e) { e.preventDefault(); signOut(); };
}

/* ---------------- home: check-in / check-out / OD */
function where() {
  return new Promise(function (ok) {
    if (!navigator.geolocation) return ok({});
    navigator.geolocation.getCurrentPosition(function (p) { ok({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }); },
      function (e) { toast(e.code === 1 ? 'Location is blocked – allow location for this app in your phone settings.' : 'Could not get your location – saved without it.', 5000); ok({}); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  });
}
function doPunch(kind, extra, btn) {
  busy(btn, true, kind === 'OUT' ? 'Checking out…' : 'Getting location…');
  return where().then(function (loc) {
    return api('punch', Object.assign({ kind: kind, device: device() }, loc, extra || {}));
  }).then(function (j) {
    S.data.today = j.today; toast((TYPE[kind] || kind) + ' at ' + j.punch.time + (j.punch.far ? ' · ' + j.punch.far : ''));
    if (navigator.vibrate) navigator.vibrate(60);
    if (kind === 'OD-IN') askNotify();
    return loadMe();
  }).catch(function (e) { busy(btn, false); toast(e.message, 5000); });
}
function renderHome() {
  var d = S.data, t = d.today, m = d.month.t, lv = d.leave, r = d.rules, big = '', sub = '';
  var lateNow = t.in && toMin(t.in) > toMin(r.start) + (r.grace || 0);
  if (t.state === 'none') { big = '<button class="bigbtn in" id="bIn">Check in<small>' + nowHM() + '</small></button>'; sub = '<button class="btn sec small" id="bOd">🚗 On Duty (OD) instead</button>'; }
  else if (t.state === 'in') { big = '<button class="bigbtn out" id="bOut">Check out<small>in since ' + t.in + '</small></button>'; }
  else if (t.state === 'od') {
    var due = nextDue(t);
    big = '<button class="bigbtn od" id="bPing">📍 Punch location<small>' + (due.over ? 'due now' : 'next by ' + due.at) + '</small></button>';
    sub = '<button class="btn sec small" id="bOdOut">🏁 End OD for today</button>';
  } else { big = '<button class="bigbtn done" disabled>Done for today<small>' + (t.in || t.odSince) + ' – ' + (t.out || '') + '</small></button>'; sub = '<button class="btn sec small" id="bIn2">Check in again</button>'; }
  var status = t.state === 'none' ? 'Office starts at <b>' + esc(r.start) + '</b>' + (r.grace ? ' (+' + r.grace + ' min grace)' : '') :
    t.state === 'od' ? '<b>On duty</b> since ' + t.odSince + ' · punch your location every ' + r.odEvery + ' h' :
    'Checked in <b>' + t.in + '</b>' + (lateNow ? ' <span class="chip warn">Late</span>' : ' <span class="chip ok">On time</span>') + (t.out ? ' · out <b>' + t.out + '</b>' : '');
  var odBanner = t.state === 'od' && nextDue(t).over ? '<div class="banner bad">📍 Your OD location punch is due – tap the yellow button.</div>' : '';
  var fix = d.month.days.filter(function (x) { return x.fix && !x.t; }).slice(-5);
  var pay = d.pay, est = pay ? Math.round(pay.ctc * pay.projected / pay.dim) : 0;
  view.innerHTML = odBanner +
    (d.myOpen ? '<div class="banner">⏳ You have ' + d.myOpen + ' request(s) waiting for approval.</div>' : '') +
    '<div class="card quote">“' + esc(d.quote) + '”</div>' +
    '<div class="card punch"><div class="status">' + status + '</div>' + big + '<div class="sp"></div>' + sub +
    (t.log.length ? '<ul class="log" style="text-align:left;margin-top:12px">' + t.log.map(logLi).join('') + '</ul>' : '') + '</div>' +
    '<div class="card"><h3>' + esc(d.month.label) + ' <small>so far</small></h3><div class="tiles">' +
      tile('Present', m.present, (m.half ? m.half + ' half day(s)' : '') + (m.od ? (m.half ? ' · ' : '') + m.od + ' on OD' : '')) +
      tile('Late', m.lates, (r.freeLates - m.lates > 0 ? (r.freeLates - m.lates) + ' free left' : m.lateCut ? m.lateCut + ' day cut' : 'next lates cut pay')) +
      tile('Paid leave left', lv.left, lv.probation ? 'probation' : lv.quarter.split(' (')[0]) +
      tile('Absent / LOP', fmtN(m.absent + m.lop), m.lop ? fmtN(m.lop) + ' unpaid leave' : '') + '</div>' +
      (pay ? '<p class="muted" style="margin:10px 0 0">Estimated salary this month: <b style="color:var(--ink)">' + rupee(est) + '</b> (if you attend every remaining working day) · <a href="#" class="lnk" id="hPay">calculator</a></p>' : '') + '</div>' +
    (fix.length ? '<div class="card"><h3>Needs attention</h3><div class="list">' + fix.map(function (x) {
      return '<div class="item"><div class="top"><span><b>' + fmtD(x.d) + '</b> · ' + codeLabel(x) + (x.note ? ' · <span class="muted">' + esc(x.note) + '</span>' : '') + '</span><button class="btn small sec" data-fix="' + x.d + '">Regularise</button></div></div>'; }).join('') + '</div></div>' : '');
  var on = function (id, fn) { var b = $('#' + id); if (b) b.onclick = fn; };
  on('bIn', function () { doPunch('IN', {}, this); }); on('bIn2', function () { doPunch('IN', {}, this); });
  on('bOut', function () { var b = this; if (confirm('Check out now (' + nowHM() + ')?')) doPunch('OUT', {}, b); });
  on('bPing', function () { doPunch('OD-PING', {}, this); });
  on('bOdOut', function () { var b = this; if (confirm('End your OD for today?')) doPunch('OD-OUT', {}, b); });
  on('bOd', odForm); on('hPay', function (e) { e.preventDefault(); go('pay'); });
  Array.prototype.forEach.call(view.querySelectorAll('[data-fix]'), function (b) { b.onclick = function () { regForm(b.dataset.fix); }; });
}
function odForm() {
  sheet('<h3>🚗 Start On Duty (OD)</h3><p class="muted">Use this when you work outside the office (client visit, joining formalities…). Your manager approves it within ' + S.data.rules.odWithin + ' hours. While on OD, punch your location every ' + S.data.rules.odEvery + ' hours.</p>' +
    '<label>Where are you going? *</label><input id="odPlace" placeholder="Client / site / city"><label>Purpose *</label><input id="odWhy" placeholder="e.g. Joining formalities for 3 candidates">' +
    '<div class="err" id="odErr"></div><div class="row" style="margin-top:10px"><button class="btn sec" id="odNo">Cancel</button><button class="btn gold" id="odGo">Start OD</button></div>');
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
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && S.token && S.me && S.tab === 'home' && S.data && !S.data.waiting) loadMe().catch(function () { }); });

/* ---------------- calendar */
var CODE = { 'P': 'Present', '½P': 'Half day', 'A': 'Absent', 'L': 'Paid leave', 'L½': 'Half-day leave', 'LOP': 'Unpaid leave', 'LOP½': 'Half-day unpaid', 'WO': 'Weekly off', 'H': 'Holiday', 'OD': 'On duty', '-': 'Not employed' };
function codeCls(c) { return c === '½P' ? 'c-half' : c ? 'c-' + c : 'c-none'; }
function codeLabel(x) { return (CODE[x.c] || (x.t ? 'Today' : '—')) + (x.l ? ' · late' : ''); }
function renderCal(month) {
  month = month || S.month || S.data.month.month; S.month = month;
  view.innerHTML = '<div class="card"><p class="muted">Loading ' + esc(month) + '…</p></div>';
  api('month', { month: month }).then(function (j) { S.cal = j; drawCal(j); }).catch(function (e) { view.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
}
function shiftMonth(m, n) { var p = m.split('-').map(Number), d = new Date(p[0], p[1] - 1 + n, 1); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); }
function drawCal(j) {
  var M = j.month, first = M.days[0].w, t = M.t, cells = '';
  for (var i = 0; i < first; i++) cells += '<div></div>';
  M.days.forEach(function (x) { cells += '<div class="d ' + codeCls(x.c) + (x.t ? ' t' : '') + (x.l ? ' late' : '') + '" data-d="' + x.d + '">' + x.n + '<b>' + esc(x.c || '') + '</b></div>'; });
  view.innerHTML = '<div class="card"><div class="row" style="align-items:center"><button class="btn sec small" id="cPrev" style="flex:0">‹</button><h3 style="text-align:center;margin:0">' + esc(M.label) + '</h3><button class="btn sec small" id="cNext" style="flex:0">›</button></div><div class="sp"></div>' +
    '<div class="cal">' + DOW.map(function (d) { return '<div class="h">' + d[0] + '</div>'; }).join('') + cells + '</div>' +
    '<div class="legend">' + [['P', 'Present'], ['half', '½ day'], ['A', 'Absent'], ['L', 'Paid leave'], ['LOP', 'Unpaid'], ['OD', 'On duty'], ['WO', 'Off / holiday']].map(function (l) { return '<span class="c-' + l[0] + '">' + l[1] + '</span>'; }).join('') + '<span style="color:var(--warn)">● late</span></div></div>' +
    '<div class="card"><h3>Month summary</h3><div class="tiles">' + tile('Present', t.present, t.half ? '+ ' + t.half + ' half day(s)' : '') + tile('Late', t.lates, t.lateCut ? t.lateCut + ' day cut' : (S.data.rules.freeLates + ' free / month')) +
    tile('Paid leave', fmtN(t.paidLeave), t.lop ? fmtN(t.lop) + ' unpaid' : '') + tile('Absent', fmtN(t.absent), t.missingOut ? t.missingOut + ' without check-out' : '') + '</div>' +
    '<p class="muted" style="margin:10px 0 0">Paid days so far: <b style="color:var(--ink)">' + fmtN(t.paidDays) + '</b> of ' + M.days.length + ' (weekly offs and holidays are paid).</p></div>';
  $('#cPrev').onclick = function () { renderCal(shiftMonth(M.month, -1)); };
  $('#cNext').onclick = function () { renderCal(shiftMonth(M.month, 1)); };
  Array.prototype.forEach.call(view.querySelectorAll('.cal .d'), function (c) { c.onclick = function () { dayDetail(c.dataset.d); }; });
}
function dayDetail(k) {
  var x = S.cal.month.days.filter(function (d) { return d.d === k; })[0], log = (S.cal.log || []).filter(function (l) { return l.d === k; });
  sheet('<h3>' + fmtD(k) + ' · ' + DOW[x.w] + '</h3><p><span class="chip ' + (x.c === 'P' || x.c === 'OD' ? 'ok' : x.c === 'A' || /LOP/.test(x.c) ? 'bad' : 'acc') + '">' + esc(codeLabel(x)) + '</span>' +
    (x.note ? ' <span class="muted">' + esc(x.note) + '</span>' : '') + '</p>' + (x.i ? '<p>In <b>' + esc(x.i) + '</b>' + (x.o ? ' · Out <b>' + esc(x.o) + '</b>' : '') + (x.h ? ' · ' + esc(x.h) + ' h' : '') + '</p>' : '') +
    (log.length ? '<ul class="log">' + log.map(logLi).join('') + '</ul>' : '<p class="muted">No punches this day.</p>') +
    '<div class="row" style="margin-top:12px">' + (x.fix ? '<button class="btn" id="dFix">Regularise this day</button>' : '') + '<button class="btn sec" id="dClose">Close</button></div>');
  $('#dClose').onclick = closeSheet; var f = $('#dFix'); if (f) f.onclick = function () { closeSheet(); regForm(k); };
}

/* ---------------- leave, regularisation, planned OD */
function renderLeave() {
  var l = S.data.leave, r = S.data.rules;
  view.innerHTML = '<div class="card"><h3>Paid leave · ' + esc(l.quarter) + '</h3><div class="tiles">' + tile('Credited', l.credit, l.probation ? 'probation' : 'this quarter') + tile('Used', fmtN(l.used), l.pending ? fmtN(l.pending) + ' pending' : '') +
    tile('Left', fmtN(l.left), 'lapses ' + esc(l.quarter.split('(')[1] ? 'at quarter end' : '')) + tile('Unpaid (LOP)', fmtN(l.lop), 'this quarter') + '</div>' +
    '<p class="muted" style="margin:10px 0 0">' + (l.probation ? '🕒 You are on probation' + (l.probationEnds ? ' until <b>' + fmtD(l.probationEnds) + '</b>' : '') + ' – leave taken now is unpaid. ' + r.perQuarter + ' paid leaves are credited every quarter from <b>' + fmtD(l.nextCredit) + '</b>.' :
      r.perQuarter + ' paid leaves every quarter (Jan, Apr, Jul, Oct). Unused leaves lapse at the end of the quarter. No leave encashment.') + '</p></div>' +
    '<div class="card"><h3>Apply</h3><div class="seg wrap" id="lType">' + ['Leave', 'Emergency leave', 'Regularise', 'OD'].map(function (t, i) { return '<button data-v="' + t + '"' + (i ? '' : ' class="on"') + '>' + (t === 'OD' ? 'On duty' : t) + '</button>'; }).join('') + '</div><div id="lForm"></div></div>' +
    '<div class="card"><h3>My requests</h3><div class="list" id="myReq"><p class="muted">Loading…</p></div></div>';
  var type = 'Leave';
  Array.prototype.forEach.call($('#lType').children, function (b) { b.onclick = function () { Array.prototype.forEach.call($('#lType').children, function (x) { x.classList.toggle('on', x === b); }); type = b.dataset.v; form(); }; });
  function form() {
    var today = ymd(new Date()), f = $('#lForm');
    if (type === 'Regularise') { f.innerHTML = regFields(today); }
    else f.innerHTML = '<div class="row"><div><label>From</label><input type="date" id="rFrom" value="' + today + '"></div><div><label>To</label><input type="date" id="rTo" value="' + today + '"></div></div>' +
      (type === 'OD' ? '<label>Start time (optional)</label><input type="time" id="rIn">' : '<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" id="rHalf" style="width:auto"> Half day (only when From = To)</label>') +
      '<label>' + (type === 'OD' ? 'Where and why *' : 'Reason *') + '</label><textarea id="rWhy"></textarea>' +
      '<p class="muted">' + (type === 'Leave' ? 'Planned leave – apply before the day.' : type === 'Emergency leave' ? 'For sudden leave – can be applied up to 7 days back.' : 'Planned OD for a future day, or a past day you forgot to mark (up to 7 days).') + '</p>';
    f.innerHTML += '<div class="err" id="rErr"></div><button class="btn" style="width:100%" id="rGo">Send for approval</button>';
    $('#rGo').onclick = function () {
      var b = this, d = { type: type, reason: ($('#rWhy') || {}).value };
      if (type === 'Regularise') { d.from = $('#rgDate').value; d.inTime = $('#rgIn').value; d.outTime = $('#rgOut').value; }
      else { d.from = $('#rFrom').value; d.to = $('#rTo').value; d.half = $('#rHalf') && $('#rHalf').checked; d.inTime = $('#rIn') && $('#rIn').value; }
      busy(b, true, 'Sending…');
      api('request', d).then(function (j) { busy(b, false); toast('✔ ' + j.msg, 4000); loadMe().then(function () { go('leave'); }); }).catch(function (e) { busy(b, false); $('#rErr').textContent = e.message; });
    };
  }
  form(); myRequests();
}
function regFields(k) {
  return '<label>Date</label><input type="date" id="rgDate" value="' + k + '" max="' + ymd(new Date()) + '"><div class="row"><div><label>Actual in time</label><input type="time" id="rgIn" value="' + esc(S.data.rules.start) + '"></div><div><label>Actual out time</label><input type="time" id="rgOut" value="' + esc(S.data.rules.end) + '"></div></div>' +
    '<label>Reason *</label><textarea id="rWhy" placeholder="e.g. Forgot to check out / network problem / was at a client"></textarea><p class="muted">Goes to your reporting manager (or the MD). Once approved, the day counts with these times.</p>';
}
function regForm(k) {
  sheet('<h3>Regularise ' + fmtD(k) + '</h3>' + regFields(k) + '<div class="err" id="rErr"></div><div class="row"><button class="btn sec" id="rgNo">Cancel</button><button class="btn" id="rgGo">Send for approval</button></div>');
  $('#rgNo').onclick = closeSheet;
  $('#rgGo').onclick = function () { var b = this; busy(b, true);
    api('request', { type: 'Regularise', from: $('#rgDate').value, inTime: $('#rgIn').value, outTime: $('#rgOut').value, reason: $('#rWhy').value })
      .then(function (j) { closeSheet(); toast('✔ ' + j.msg, 4000); loadMe(); }).catch(function (e) { busy(b, false); $('#rErr').textContent = e.message; }); };
}
function stChip(s) { return '<span class="chip ' + (s === 'Approved' ? 'ok' : s === 'Rejected' ? 'bad' : s === 'Pending' ? 'warn' : '') + '">' + esc(s) + '</span>'; }
function reqLine(x) { return '<b>' + esc(x.type) + '</b> · ' + fmtD(x.from) + (x.to && x.to !== x.from ? ' – ' + fmtD(x.to) : '') + (x.half ? ' (½)' : '') + (x.type === 'Regularise' ? ' · ' + esc(x.inTime) + '–' + esc(x.outTime) : x.days ? ' · ' + fmtN(x.days) + ' day(s)' : ''); }
function myRequests() {
  api('myRequests').then(function (j) {
    $('#myReq').innerHTML = j.list.length ? j.list.map(function (x) {
      return '<div class="item"><div class="top"><span>' + reqLine(x) + '</span>' + stChip(x.status) + '</div><div class="muted">' + esc(x.reason) + (x.decidedBy ? ' · ' + esc(x.decidedBy) + ' ' + esc(x.decidedOn) : '') + (x.comment ? ' · “' + esc(x.comment) + '”' : '') + '</div>' +
        (x.status === 'Pending' ? '<button class="btn small sec" data-cancel="' + esc(x.id) + '" style="margin-top:6px">Cancel request</button>' : '') + '</div>';
    }).join('') : '<p class="muted">No requests yet.</p>';
    Array.prototype.forEach.call(view.querySelectorAll('[data-cancel]'), function (b) { b.onclick = function () { if (!confirm('Cancel this request?')) return; api('cancel', { id: b.dataset.cancel }).then(function () { toast('Cancelled'); loadMe().then(function () { go('leave'); }); }).catch(function (e) { toast(e.message); }); }; });
  }).catch(function (e) { $('#myReq').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
}

/* ---------------- pay: salary calculator + payslip */
function renderPay() {
  var p = S.data.pay, months = [], d = new Date(); d.setDate(1);
  for (var i = 0; i < 12; i++) { var k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); if (!S.me.doj || k >= S.me.doj.slice(0, 7)) months.push(k); d.setMonth(d.getMonth() - 1); }
  view.innerHTML = '<div class="card"><h3>💰 Salary calculator <small>– this month</small></h3>' + (p ? '' : '<p class="muted">' + (S.me.prefs && S.me.prefs.hideSalary ? 'Salary figures are hidden (Profile → show salary).' : 'Your salary details are not set up yet – the admin will add them. You can still try the calculator with any amount.') + '</p>') +
    '<label>Monthly CTC (₹)</label><input id="kCtc" type="number" inputmode="numeric" value="' + (p ? p.ctc : '') + '">' +
    '<div class="row"><div><label>Extra leave</label><input id="kLv" type="number" min="0" step="0.5" value="0"></div><div><label>Extra absent</label><input id="kAb" type="number" min="0" step="0.5" value="0"></div><div><label>Extra lates</label><input id="kLt" type="number" min="0" value="0"></div></div>' +
    '<div id="kOut" style="margin-top:12px"></div><p class="muted">An estimate. The final amount follows the attendance at month end, approvals and any advance recovery.</p></div>' +
    '<div class="card"><h3>🧾 Payslip</h3><p class="muted">For your security, a one-time code is sent to the Admin head and the MD. Ask them for the code, then enter it here.</p>' +
    '<label>Month</label><select id="psM">' + months.map(function (k) { var x = k.split('-'); return '<option value="' + k + '">' + MONTHS[x[1] - 1] + ' ' + x[0] + '</option>'; }).join('') + '</select>' +
    '<button class="btn" style="width:100%;margin-top:10px" id="psAsk">Ask for the code</button><div id="psCode" hidden><label>Code from the Admin head / MD</label><input id="psC" class="code" inputmode="numeric" maxlength="6"><button class="btn ok" style="width:100%;margin-top:10px" id="psGo">Show payslip</button></div><div class="err" id="psErr"></div><div id="psOut"></div></div>';
  var calc = function () {
    var ctc = Number($('#kCtc').value) || 0, lv = Number($('#kLv').value) || 0, ab = Number($('#kAb').value) || 0, lt = Number($('#kLt').value) || 0;
    var base = p || { dim: 30, projected: 30, lateCut: 0, lates: 0, freeLates: S.data.rules.freeLates, perCut: S.data.rules.perCut, pfPct: 0, esiPct: 0, pt: 0 };
    var left = S.data.leave.left, lop = Math.max(0, lv - left), lates = base.lates + lt, cut = lates > base.freeLates ? Math.floor((lates - base.freeLates) / base.perCut) * 0.5 : 0;
    var paid = Math.max(0, base.projected + base.lateCut - ab - lop - cut), gross = Math.round(ctc * paid / base.dim), ded = Math.round(gross * (base.pfPct + base.esiPct) / 100) + (gross ? base.pt : 0);
    $('#kOut').innerHTML = '<div class="tiles">' + tile('Paid days', fmtN(paid), 'of ' + base.dim) + tile('Gross', rupee(gross), '') + tile('Deductions', rupee(ded), cut ? fmtN(cut) + ' day late cut' : '') + tile('Take home', rupee(gross - ded), lop ? fmtN(lop) + ' day(s) unpaid leave' : '') + '</div>';
  };
  ['kCtc', 'kLv', 'kAb', 'kLt'].forEach(function (id) { $('#' + id).oninput = calc; }); calc();
  $('#psAsk').onclick = function () { var b = this; busy(b, true, 'Sending…'); $('#psErr').textContent = '';
    api('payslipCode', { month: $('#psM').value }).then(function (j) { busy(b, false); b.textContent = 'Send the code again'; $('#psCode').hidden = false; toast(j.msg, 5000); }).catch(function (e) { busy(b, false); $('#psErr').textContent = e.message; }); };
  $('#psGo').onclick = function () { var b = this; busy(b, true); $('#psErr').textContent = '';
    api('payslip', { month: $('#psM').value, code: $('#psC').value }).then(function (j) { busy(b, false); showSlip(j.slip); }).catch(function (e) { busy(b, false); $('#psErr').textContent = e.message; }); };
}
function slipHtml(s) {
  var a = s.att, p = s.pay, line = function (l, v, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + l + '</td><td class="r">' + v + '</td></tr>'; };
  return '<div class="slip"><div style="display:flex;justify-content:space-between;align-items:center"><div><h2>' + esc(s.company) + '</h2><div class="muted">Payslip for ' + esc(s.month) + (s.provisional ? ' · provisional' : '') + '</div></div><img src="icon-192.png" style="width:48px;height:48px" alt=""></div>' +
    '<table>' + line('Employee', esc(s.name) + ' (' + esc(s.id) + ')') + line('Designation / team', esc([s.desig, s.team].filter(Boolean).join(' · '))) + line('Date of joining', esc(s.doj)) + '</table>' +
    '<table>' + line('Days in month', a.dim) + line('Present', a.present + (a.half ? ' + ' + a.half + ' half day(s)' : '')) + line('Paid leave', fmtN(a.paidLeave)) + line('Unpaid leave (LOP)', fmtN(a.lop)) + line('Absent', fmtN(a.absent)) +
      line('Weekly off / holidays', a.wo) + line('Late days · cut', a.lates + ' · ' + fmtN(a.lateCut) + ' day') + line('Paid days', '<b>' + fmtN(a.paidDays) + '</b>') + '</table>' +
    '<table>' + line('Monthly CTC', rupee(p.ctc)) + line('Gross earned (CTC × paid days ÷ ' + a.dim + ')', rupee(p.gross)) + (p.pf ? line('PF', '− ' + rupee(p.pf)) : '') + (p.esi ? line('ESI', '− ' + rupee(p.esi)) : '') + (p.pt ? line('Professional tax', '− ' + rupee(p.pt)) : '') +
      (p.advance ? line('Advance recovered', '− ' + rupee(p.advance)) : '') + line('Net pay', rupee(p.net), 'tot') + '</table>' +
    '<p class="muted" style="margin:8px 0 0">' + esc(s.words) + '</p><p class="muted" style="font-size:11px">' + esc(s.note) + ' Generated ' + esc(s.generated) + '.</p></div>';
}
function showSlip(s) {
  $('#psOut').innerHTML = '<div class="sp"></div>' + slipHtml(s) + '<button class="btn" style="width:100%;margin-top:10px" id="psPrint">⬇ Save as PDF / print</button>';
  $('#psPrint').onclick = function () { var pa = $('#printArea'); pa.innerHTML = slipHtml(s); var t = document.title; document.title = 'Payslip ' + s.month + ' ' + s.name; window.print(); document.title = t; };
}

/* ---------------- approvals (reporting manager / MD) */
function renderAppr(hist) {
  view.innerHTML = '<div class="seg"><button id="aP" class="' + (hist ? '' : 'on') + '">To decide</button><button id="aH" class="' + (hist ? 'on' : '') + '">Decided</button></div><div class="card"><div class="list" id="aList"><p class="muted">Loading…</p></div></div>';
  $('#aP').onclick = function () { renderAppr(false); }; $('#aH').onclick = function () { renderAppr(true); };
  api('approvals', { history: hist ? 1 : 0 }).then(function (j) {
    var list = hist ? j.history : j.pending;
    $('#aList').innerHTML = list.length ? list.map(function (x) {
      return '<div class="item"><div class="top"><span><b>' + esc(x.name) + '</b></span>' + stChip(x.status) + '</div><div>' + reqLine(x) + '</div><div class="muted">' + esc(x.reason) + ' · asked ' + esc(x.raised) + '</div>' +
        (x.balance ? '<div class="muted">Paid leave left: <b>' + fmtN(x.balance.left) + '</b>' + (x.balance.probation ? ' (probation – unpaid)' : '') + '</div>' : '') +
        (hist ? '<div class="muted">' + esc(x.decidedBy) + ' ' + esc(x.decidedOn) + (x.comment ? ' · “' + esc(x.comment) + '”' : '') + '</div>' :
          '<input placeholder="Comment (optional)" data-c="' + esc(x.id) + '" style="margin-top:6px"><div class="row" style="margin-top:6px"><button class="btn bad small" data-no="' + esc(x.id) + '">✖ Reject</button><button class="btn ok small" data-yes="' + esc(x.id) + '">✔ Approve</button></div>') + '</div>';
    }).join('') : '<p class="muted">' + (hist ? 'Nothing decided yet.' : 'Nothing waiting for you. 🎉') + '</p>';
    var act = function (b, dec) { var id = b.dataset.yes || b.dataset.no, c = view.querySelector('[data-c="' + id + '"]'); busy(b, true);
      api('decide', { id: id, decision: dec, comment: c ? c.value : '' }).then(function (r) { toast(r.status); loadMe().then(function () { go('appr'); }); }).catch(function (e) { busy(b, false); toast(e.message, 5000); }); };
    Array.prototype.forEach.call(view.querySelectorAll('[data-yes]'), function (b) { b.onclick = function () { act(b, 'approve'); }; });
    Array.prototype.forEach.call(view.querySelectorAll('[data-no]'), function (b) { b.onclick = function () { act(b, 'reject'); }; });
  }).catch(function (e) { $('#aList').innerHTML = '<p class="err">' + esc(e.message) + '</p>'; });
}
/* one-tap decision from the e-mail – no sign-in needed */
function renderDecision(tok, a) {
  hideSplash();
  view.innerHTML = '<div class="login"><img src="icon-192.png" alt=""><h2>Approval</h2><div class="card" id="dc"><p class="muted">Loading the request…</p></div></div>';
  api('decideLink', { d: tok, peek: 1 }).then(function (j) {
    var x = j.req;
    $('#dc').innerHTML = '<p><b>' + esc(x.name) + '</b></p><p>' + reqLine(x) + '</p><p class="muted">' + esc(x.reason) + '</p>' + (j.balance ? '<p class="muted">Paid leave left this quarter: <b>' + fmtN(j.balance.left) + '</b>' + (j.balance.probation ? ' (probation – leave is unpaid)' : '') + '</p>' : '') +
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
    '<div class="card"><h3>📲 Install on this phone</h3><p class="muted">Android (Chrome): menu ⋮ → Install app. iPhone (Safari): Share ⬆ → Add to Home Screen. You stay signed in until you sign out.</p></div>' +
    '<button class="btn bad" style="width:100%" id="pOut">Sign out of this device</button>';
  var acc = p.accent || '#00058A';
  Array.prototype.forEach.call(view.querySelectorAll('.swatches button'), function (b) { b.onclick = function () { acc = b.dataset.c; setAccent(acc); Array.prototype.forEach.call(view.querySelectorAll('.swatches button'), function (x) { x.classList.toggle('on', x === b); }); }; });
  $('#pSave').onclick = function () { var b = this; busy(b, true); api('prefs', { prefs: { accent: acc, nick: $('#pNick').value.trim(), hideSalary: $('#pHide').checked } }).then(function () { toast('Saved'); loadMe().then(function () { go('home'); }); }).catch(function (e) { busy(b, false); toast(e.message); }); };
  $('#pOut').onclick = function () { if (confirm('Sign out of this device?')) signOut(); };
  Array.prototype.forEach.call($('#tabs').children, function (b) { b.classList.remove('on'); });
}

/* ---------------- admin (Yugender, MD) */
function renderAdmin(sub) {
  S.admin = sub || S.admin || 'today';
  var tabs = [['today', 'Today'], ['people', 'People'], ['payroll', 'Payroll'], ['adv', 'Advances'], ['rep', 'Reports']];
  view.innerHTML = '<div class="seg" id="adSeg">' + tabs.map(function (t) { return '<button data-s="' + t[0] + '" class="' + (S.admin === t[0] ? 'on' : '') + '">' + t[1] + '</button>'; }).join('') + '</div><div id="adBody"><div class="card"><p class="muted">Loading…</p></div></div>';
  Array.prototype.forEach.call($('#adSeg').children, function (b) { b.onclick = function () { renderAdmin(b.dataset.s); }; });
  ({ today: adToday, people: adPeople, payroll: adPayroll, adv: adAdv, rep: adReports }[S.admin])($('#adBody'));
}
function fail(el) { return function (e) { el.innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; }; }
function adToday(el) {
  api('admToday').then(function (j) {
    var c = {}; j.list.forEach(function (x) { c[x.status] = (c[x.status] || 0) + 1; }); var late = j.list.filter(function (x) { return x.late; }).length;
    var cls = { 'In office': 'ok', 'Checked out': 'acc', 'On OD': 'warn', 'On leave': 'acc', 'Not in': 'bad', 'Off': '', 'Not yet': '' };
    el.innerHTML = '<div class="card"><h3>' + esc(j.date) + '</h3><div class="tiles">' + tile('In office', (c['In office'] || 0) + (c['Checked out'] || 0), late + ' late') + tile('On OD', c['On OD'] || 0, '') + tile('On leave', c['On leave'] || 0, '') + tile('Not in', c['Not in'] || 0, j.pending + ' request(s) pending') + '</div>' +
      '<p class="muted" style="margin:10px 0 0">E-mails left today: ' + j.mailLeft + '</p></div><div class="card"><div class="list">' + j.list.map(function (x) {
        return '<div class="item"><div class="top"><span><b>' + esc(x.name) + '</b> <span class="muted">' + esc(x.team) + '</span></span><span class="chip ' + (cls[x.status] || '') + '">' + esc(x.status) + '</span></div><div class="muted">' +
          (x.in ? 'In ' + esc(x.in) + (x.late ? ' <span class="chip warn">late</span>' : '') : '') + (x.out ? ' · out ' + esc(x.out) : '') + (x.lastOd ? ' · last OD punch ' + esc(x.lastOd) : '') + (x.far ? ' · <span class="chip warn">' + esc(x.far) + '</span>' : '') +
          (x.map ? ' · <a href="' + esc(x.map) + '" target="_blank" rel="noopener" class="lnk">map ↗</a>' : '') + '</div></div>'; }).join('') + '</div></div>';
  }).catch(fail(el));
}
function adPeople(el) {
  api('admEmployees').then(function (j) {
    S.emps = j.list; S.teams = j.teams;
    var order = { Pending: 0, Active: 1, Blocked: 2, Left: 3 };
    var list = j.list.slice().sort(function (a, b) { return (order[a.status] - order[b.status]) || a.name.localeCompare(b.name); });
    el.innerHTML = '<div class="card"><div class="row"><input id="ppQ" placeholder="Search name, ID, team…"><button class="btn" id="ppAdd" style="flex:0 0 auto">+ Add</button></div></div><div class="card"><div class="list" id="ppL"></div></div>';
    var draw = function () { var q = $('#ppQ').value.toLowerCase();
      $('#ppL').innerHTML = list.filter(function (e) { return !q || (e.name + ' ' + e.id + ' ' + e.team + ' ' + e.email).toLowerCase().indexOf(q) > -1; }).map(function (e) {
        return '<div class="item" data-id="' + esc(e.id) + '" style="cursor:pointer"><div class="top"><span><b>' + esc(e.name) + '</b> <span class="muted">' + esc(e.id) + '</span></span><span class="chip ' + (e.status === 'Active' ? 'ok' : e.status === 'Pending' ? 'warn' : 'bad') + '">' + esc(e.status) + '</span></div>' +
          '<div class="muted">' + esc([e.team, e.desig, e.role].filter(Boolean).join(' · ')) + (e.ctc ? ' · CTC ' + rupee(e.ctc) : ' · <span style="color:var(--warn)">no CTC</span>') + (e.doj ? '' : ' · <span style="color:var(--warn)">no joining date</span>') + '</div></div>'; }).join('');
      Array.prototype.forEach.call($('#ppL').children, function (r) { r.onclick = function () { empForm(S.emps.filter(function (x) { return x.id === r.dataset.id; })[0]); }; }); };
    $('#ppQ').oninput = draw; $('#ppAdd').onclick = function () { empForm(null); }; draw();
  }).catch(fail(el));
}
function empForm(e) {
  var n = !e; e = e || { status: 'Active', role: 'Employee' };
  var opt = function (arr, v) { return arr.map(function (x) { var val = Array.isArray(x) ? x[0] : x, lab = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(val) + '"' + (String(val) === String(v || '') ? ' selected' : '') + '>' + esc(lab) + '</option>'; }).join(''); };
  var mgrs = [['', '— MD (default) —']].concat(S.emps.filter(function (x) { return x.status === 'Active' && x.id !== e.id; }).map(function (x) { return [x.email, x.name + ' (' + x.team + ')']; }));
  sheet('<h3>' + (n ? 'Add employee' : esc(e.name)) + (e.status === 'Pending' ? ' <span class="chip warn">waiting approval</span>' : '') + '</h3>' +
    (n ? '<label>E-mail (login) *</label><input id="eEmail" type="email"><label>Employee ID (empty = automatic)</label><input id="eNewId">' : '<p class="muted">' + esc(e.id) + ' · ' + esc(e.email) + '</p>') +
    '<label>Full name *</label><input id="eName" value="' + esc(e.name || '') + '"><label>Mobile</label><input id="ePhone" inputmode="numeric" maxlength="10" value="' + esc(e.phone || '') + '">' +
    '<div class="row"><div><label>Team</label><select id="eTeam">' + opt([''].concat(S.teams), e.team) + '</select></div><div><label>Designation</label><input id="eDesig" value="' + esc(e.desig || '') + '"></div></div>' +
    '<label>Reports to (approves leave / OD / regularisation)</label><select id="eMgr">' + opt(mgrs, e.mgr) + '</select>' +
    '<div class="row"><div><label>Date of joining</label><input type="date" id="eDoj" value="' + esc(e.doj || '') + '"></div><div><label>Monthly CTC (₹)</label><input id="eCtc" type="number" inputmode="numeric" value="' + esc(e.ctc || '') + '"></div></div>' +
    '<div class="row"><div><label>Status</label><select id="eSt">' + opt(['Active', 'Pending', 'Left', 'Blocked'], e.status) + '</select></div><div><label>Role</label><select id="eRole">' + opt(['Employee', 'Manager', 'Admin', 'MD'], e.role) + '</select></div></div>' +
    '<label>Date of exit (if left)</label><input type="date" id="eExit" value="' + esc(e.exit || '') + '"><label>Notes</label><input id="eNotes" value="' + esc(e.notes || '') + '">' +
    (e.probationEnds ? '<p class="muted">Probation ends ' + fmtD(e.probationEnds) + '.</p>' : '') +
    '<div class="err" id="eErr"></div><div class="row" style="margin-top:8px"><button class="btn sec" id="eNo">Close</button><button class="btn ' + (e.status === 'Pending' ? 'ok' : '') + '" id="eGo">' + (e.status === 'Pending' ? 'Approve & save' : 'Save') + '</button></div>');
  $('#eNo').onclick = closeSheet;
  $('#eGo').onclick = function () {
    var b = this, f = { id: n ? '' : e.id, email: n ? $('#eEmail').value : e.email, newId: n ? $('#eNewId').value : '', name: $('#eName').value, phone: $('#ePhone').value, team: $('#eTeam').value, desig: $('#eDesig').value,
      mgr: $('#eMgr').value, doj: $('#eDoj').value, ctc: $('#eCtc').value, status: e.status === 'Pending' && $('#eSt').value === 'Pending' ? 'Active' : $('#eSt').value, role: $('#eRole').value, exit: $('#eExit').value, notes: $('#eNotes').value };
    if (f.status === 'Active' && !f.doj && !confirm('No date of joining – probation and leave credit cannot be worked out. Save anyway?')) return;
    busy(b, true); api('admSaveEmp', { emp: f }).then(function () { closeSheet(); toast('Saved'); renderAdmin('people'); }).catch(function (x) { busy(b, false); $('#eErr').textContent = x.message; });
  };
}
function monthOpts(back, fwd) { var o = [], d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (fwd || 0)); for (var i = 0; i < back + (fwd || 0) + 1; i++) { var k = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2); o.push('<option value="' + k + '">' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + '</option>'); d.setMonth(d.getMonth() - 1); } return o.join(''); }
function adPayroll(el, month) {
  if (!month) { var d = new Date(); month = d.getDate() <= 10 ? shiftMonth(ymd(d).slice(0, 7), -1) : ymd(d).slice(0, 7); }
  api('admPayroll', { month: month }).then(function (j) {
    S.pay = j;
    el.innerHTML = '<div class="card"><div class="row" style="align-items:end"><div><label>Month</label><select id="prM">' + monthOpts(12) + '</select></div><button class="btn sec" id="prX" style="flex:0 0 auto">⬇ Excel</button></div>' +
      '<p class="muted">' + (j.finalised ? '✅ Finalised. Change the advances and finalise again if needed.' : j.complete ? 'Month complete – check the muster, decide the advances, then finalise.' : '⏳ Month in progress – figures are provisional.') + '</p></div>' +
      '<div class="grid-wrap"><table class="grid"><thead><tr><th class="nm">Name</th>' + j.days.map(function (d) { return '<th style="' + (d.w === 0 ? 'color:#aaa' : '') + '">' + d.n + '<br><small>' + DOW[d.w][0] + '</small></th>'; }).join('') +
      '<th>P</th><th>½</th><th>L</th><th>LOP</th><th>A</th><th>Late</th><th>Cut</th><th>Paid days</th><th>CTC</th><th>Gross</th><th>Ded.</th><th>Advance due</th><th>Recover now</th><th>Net</th></tr></thead><tbody>' +
      j.rows.map(function (r) {
        var rec = r.final ? r.final.advance : r.advSuggest;
        return '<tr><td class="nm"><b>' + esc(r.name) + '</b><br><small class="muted">' + esc(r.id) + '</small></td>' + r.codes.map(function (c) { return '<td class="' + codeCls(c) + '">' + esc(c) + '</td>'; }).join('') +
          '<td>' + r.t.present + '</td><td>' + r.t.half + '</td><td>' + fmtN(r.t.paidLeave) + '</td><td>' + fmtN(r.t.lop) + '</td><td>' + fmtN(r.t.absent) + '</td><td>' + r.t.lates + '</td><td>' + fmtN(r.t.lateCut) + '</td><td><b>' + fmtN(r.t.paidDays) + '</b></td>' +
          '<td>' + (r.ctc ? rupee(r.ctc) : '<span style="color:var(--warn)">—</span>') + '</td><td>' + rupee(r.gross) + '</td><td>' + rupee(r.deductions) + '</td><td>' + (r.advBal ? rupee(r.advBal) + '<br><small class="muted">' + esc(r.advPlan) + '</small>' : '—') + '</td>' +
          '<td>' + (r.advBal || (r.final && r.final.advance) ? '<input type="number" min="0" data-rec="' + esc(r.id) + '" data-g="' + (r.gross - r.deductions) + '" value="' + (rec || 0) + '"><br><small><a href="#" class="lnk" data-full="' + esc(r.id) + '" data-b="' + r.advBal + '">full</a> · <a href="#" class="lnk" data-zero="' + esc(r.id) + '">none</a></small>' : '—') + '</td>' +
          '<td><b data-net="' + esc(r.id) + '">' + rupee(r.gross - r.deductions - (rec || 0)) + '</b></td></tr>';
      }).join('') + '</tbody></table></div>' +
      '<div class="card" style="margin-top:12px"><p class="muted">Codes: P present · ½P half day · A absent · L paid leave · LOP unpaid leave · OD on duty · WO weekly off · H holiday. Gross = CTC × paid days ÷ days in month.</p>' +
      '<button class="btn ok" style="width:100%" id="prFin"' + (j.complete ? '' : ' disabled') + '>' + (j.finalised ? 'Finalise again' : 'Finalise payroll for ' + esc(j.label)) + '</button>' + (j.complete ? '' : '<p class="muted">You can finalise after the month ends.</p>') + '</div>';
    $('#prM').value = j.month; $('#prM').onchange = function () { el.innerHTML = '<div class="card"><p class="muted">Loading…</p></div>'; adPayroll(el, this.value); };
    var upd = function (inp) { var g = Number(inp.dataset.g), v = Math.min(Math.max(0, Number(inp.value) || 0), g); view.querySelector('[data-net="' + inp.dataset.rec + '"]').textContent = rupee(g - v); };
    Array.prototype.forEach.call(el.querySelectorAll('[data-rec]'), function (i) { i.oninput = function () { upd(i); }; });
    Array.prototype.forEach.call(el.querySelectorAll('[data-full]'), function (a) { a.onclick = function (ev) { ev.preventDefault(); var i = el.querySelector('[data-rec="' + a.dataset.full + '"]'); i.value = Math.min(Number(a.dataset.b), Number(i.dataset.g)); upd(i); }; });
    Array.prototype.forEach.call(el.querySelectorAll('[data-zero]'), function (a) { a.onclick = function (ev) { ev.preventDefault(); var i = el.querySelector('[data-rec="' + a.dataset.zero + '"]'); i.value = 0; upd(i); }; });
    $('#prX').onclick = function () { downloadXlsx('Muster ' + j.label, ['Emp ID', 'Name'].concat(j.days.map(function (d) { return String(d.n); })).concat(['Present', 'Half days', 'Paid leave', 'LOP', 'Absent', 'Lates', 'Late cut', 'Paid days', 'CTC', 'Gross', 'Deductions', 'Advance', 'Net']),
      j.rows.map(function (r) { var i = el.querySelector('[data-rec="' + r.id + '"]'), a = i ? Number(i.value) || 0 : 0; return [r.id, r.name].concat(r.codes).concat([r.t.present, r.t.half, r.t.paidLeave, r.t.lop, r.t.absent, r.t.lates, r.t.lateCut, r.t.paidDays, r.ctc, r.gross, r.deductions, a, r.gross - r.deductions - a]); })); };
    $('#prFin').onclick = function () {
      var b = this, rec = {}; Array.prototype.forEach.call(el.querySelectorAll('[data-rec]'), function (i) { rec[i.dataset.rec] = Number(i.value) || 0; });
      if (!confirm('Finalise the payroll for ' + j.label + '? Advance recoveries will be applied and payslips will use these figures.')) return;
      busy(b, true, 'Finalising…'); api('admFinalize', { month: j.month, recover: rec }).then(function (r) { toast('Finalised for ' + r.count + ' people'); adPayroll(el, j.month); }).catch(function (e) { busy(b, false); toast(e.message, 5000); });
    };
  }).catch(fail(el));
}
function adAdv(el) {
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
      [['muster', 'Monthly muster (days across, P / A …, paid days, net salary)'], ['daily', 'Daily attendance (one row per person per day)'], ['punches', 'Time & location log'], ['leaves', 'Leave register'], ['regularise', 'Regularisations'], ['od', 'On duty (OD)'],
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
