/* ============================================================================
   Student door — the account key is the sign-in identity, not the phone.
   ----------------------------------------------------------------------------
   * A student signs in with Google (Telegram later, behind MZ_TG_LOGIN).
   * The same account on any device: straight in.
   * A different account presenting a number that already belongs to a student:
     name + grade are shown back for confirmation, then the teacher gets a
     request. The old device keeps working until the teacher approves.
   * First-time registration keeps the existing form (name, phone, grade,
     receipt photo) and lands in the teacher's queue.
   Flags:
     window.MZ_SG_ON   - master switch for this module (default on)
     window.MZ_TG_LOGIN- show the Telegram door (needs /api/tg configured)
     ?sg=off           - kill switch for one visit
   Nothing here runs on the teacher door (no ?t=) or when an admin is signed in.
   ========================================================================== */
(function () {
  'use strict';
  if (window.__mzSg) return;
  window.__mzSg = true;

  function $(id) { return document.getElementById(id); }
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  function sb() {
    /* the app declares its client with a top-level const: it is reachable as a
       bare identifier but it is NOT a property of window */
    try { if (typeof _supabase !== 'undefined' && _supabase && _supabase.auth) return _supabase; } catch (e) {}
    try { if (window._supabase && window._supabase.auth) return window._supabase; } catch (e) {}
    return null;
  }
  function slug() { return window.MZ_TENANT || ''; }
  function newDev() { try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {} return 'dev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 12); }
  function dev() { var d = ls('mz_device_token'); if (!d) { d = newDev(); ls('mz_device_token', d); } return d; }
  function tname() {
    try { if (window.appSettings && appSettings.teacher_name) return appSettings.teacher_name; } catch (e) {}
    try {
      var c = JSON.parse(localStorage.getItem('mz_cfg_v1_' + slug()) || 'null');
      if (c && c.teacher_name) return c.teacher_name;
    } catch (e) {}
    return 'المستر';
  }
  /* الاسم بيتحمّل بعد فتح الشاشة بشوية: نحدّثه أول ما يوصل */
  function refreshName() {
    var n = tname();
    if (n === 'المستر') return;
    var o = $('mzSg');
    if (!o) return;
    [].slice.call(o.querySelectorAll('[data-mz-tname]')).forEach(function (el) { el.textContent = n; });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function off() {
    if (!window.MZ_SG_ON && window.MZ_SG_ON !== undefined) return true;
    if (/[?&]sg=off/.test(location.search)) return true;
    if (!slug()) return true;                                  /* teacher door */
    if (ls('mz_student_phone')) return true;                    /* already a student here */
    try { if (typeof isAdminUnlocked !== 'undefined' && isAdminUnlocked) return true; } catch (e) {}
    if (ls('mz_admin_token') || ls('mz_owner_token')) return true;
    return false;
  }

  /* ---------------------------------------------------------------- styles */
  function css() {
    if ($('mzSgCss')) return;
    var s = document.createElement('style');
    s.id = 'mzSgCss';
    s.textContent = [
      '#mzSg{position:fixed;inset:0;z-index:2147483400;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(28,18,30,.55);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);font-family:Cairo,system-ui,sans-serif;direction:rtl}',
      '#mzSg .c{width:100%;max-width:430px;background:#fff;border-radius:24px;padding:22px 18px 18px;box-shadow:0 24px 60px rgba(0,0,0,.3);max-height:calc(100vh - 40px);overflow:auto}',
      '#mzSg h2{margin:0 0 4px;font-size:1.12rem;font-weight:900;color:#2C2230}',
      '#mzSg p.sub{margin:0 0 16px;font-size:.82rem;font-weight:700;color:#8B8073;line-height:1.9}',
      '#mzSg .g{width:100%;display:flex;align-items:center;justify-content:center;gap:10px;padding:14px;border-radius:16px;border:2px solid #e6e1dd;background:#fff;font:900 .98rem Cairo,sans-serif;color:#332B24;cursor:pointer}',
      '#mzSg .g:active{transform:scale(.99)}',
      '#mzSg .t{width:100%;display:flex;align-items:center;justify-content:center;gap:10px;padding:14px;border-radius:16px;border:0;background:#229ED9;color:#fff;font:900 .95rem Cairo,sans-serif;margin-top:10px;cursor:pointer}',
      '#mzSg .lnk{display:block;text-align:center;margin-top:14px;font:800 .78rem Cairo,sans-serif;color:#8B8073;cursor:pointer;text-decoration:underline}',
      '#mzSg input{width:100%;padding:13px 14px;border-radius:14px;border:2px solid #e6e1dd;font:800 1rem Cairo,sans-serif;color:#332B24;direction:ltr;text-align:left;box-sizing:border-box}',
      '#mzSg .go{width:100%;margin-top:12px;padding:14px;border-radius:14px;border:0;background:linear-gradient(135deg,#6a2c91,#c2577a);color:#fff;font:900 1rem Cairo,sans-serif;cursor:pointer}',
      '#mzSg .go[disabled]{opacity:.55}',
      '#mzSg .err{margin-top:10px;padding:10px 12px;border-radius:12px;background:#fdecea;color:#96291d;font:800 .8rem Cairo,sans-serif;display:none;line-height:1.8}',
      '#mzSg .who{margin:14px 0;padding:12px 14px;border-radius:16px;background:#f7f3f0}',
      '#mzSg .who b{display:block;font-size:1rem;color:#2C2230;margin-bottom:2px}',
      '#mzSg .who small{font-size:.78rem;font-weight:800;color:#8B8073}',
      '#mzSg .x{position:absolute;inset-inline-end:14px;top:14px;border:0;background:rgba(0,0,0,.06);width:30px;height:30px;border-radius:50%;font-size:.9rem;cursor:pointer;color:#332B24}',
      '#mzSg .c{position:relative}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function sheet(html) {
    css();
    var o = $('mzSg');
    if (!o) { o = document.createElement('div'); o.id = 'mzSg'; document.body.appendChild(o); }
    o.innerHTML = '<div class="c">' + html + '</div>';
    var x = o.querySelector('.x');
    if (x) x.addEventListener('click', function () { userClosed = true; });
    return o;
  }
  function close() { var o = $('mzSg'); if (o) o.remove(); }
  function err(msg) { var e = $('mzSgErr'); if (e) { e.textContent = msg; e.style.display = 'block'; } }

  /* -------------------------------------- رابط طالب: مفيش مسار مدرس */
  /* على رابط ?t=<كود المدرس> الطالب هو الوحيد اللي ليه وجود. تلات حاجات كانت
     بتخرّج الطالب من بابه:
       1. رجوع جوجل كان بيتعامل معاه كرجوع مدرس (mzAfterOAuth ← mzTeacherFlow)
          فالطالب بيتقفل بعد ما يدخل.
       2. زرار جوجل بتاع البوابة وزرار «واحد لكل الناس» كانوا بيبعتوا
          redirectTo = mzTeacherUrl(MZ_TENANT) — يعني يرجع على رابط المدرس.
       3. أي حساب مدرس في منصة تانية كان بيتحوّل للوحة المدرس.
     هنا بنسدّ التلاتة على رابط الطالب، وبنحرس كمان دخول لوحة المدرس نفسها. */
  function studentLink() { return !!slug(); }

  /* 1) رجوع جوجل على رابط طالب = ملك باب الطالب، مهما كانت العلامة اللي قبله */
  function guardOAuthReturn() {
    var o = window.mzAfterOAuth;
    if (typeof o !== 'function' || o.__mzSgGuard) return;
    var w = function () {
      if (studentLink()) {
        /* شاشة الغطا بتتحط مع أي رجوع من جوجل — بنشيلها هنا بدل ما تفضل ١٥ ثانية */
        try { window.__mzKeepCover = false; if (window.mzCoverOff) window.mzCoverOff(); } catch (e) {}
        return Promise.resolve();
      }
      return o.apply(this, arguments);
    };
    w.__mzSgGuard = 1;
    try { window.mzAfterOAuth = w; } catch (e) {}
  }

  /* 2) كل زرار جوجل في الصفحة بيرجع على نفس رابط الطالب، ومن غير علامة مدرس */
  function guardStudentSignIn() {
    var c = sb();
    if (!c || !c.auth || typeof c.auth.signInWithOAuth !== 'function' || c.auth.__mzSgOAuth) return;
    var o = c.auth.signInWithOAuth;
    c.auth.signInWithOAuth = function (args) {
      try {
        if (studentLink()) {
          args = args || {};
          args.options = args.options || {};
          args.options.redirectTo = location.origin + location.pathname + location.search;
          ls('mz_sg_intent', String(Date.now()));
          ls('mz_oauth_pending', null);
        }
      } catch (e) {}
      return o.call(c.auth, args);
    };
    c.auth.__mzSgOAuth = 1;
  }

  /* 3) مسار المدرس ولوحة المدرس مقفولين على رابط الطالب — والباب بيرجع يشتغل */
  function guardTeacherPath() {
    ['mzTeacherFlow', 'mzEnterAsTeacher', 'mzOwnerFlow'].forEach(function (n) {
      var o = window[n];
      if (typeof o !== 'function' || o.__mzSgNoTeacher) return;
      var w = function () {
        if (studentLink()) { try { boot(); } catch (e) {} return Promise.resolve(); }
        return o.apply(this, arguments);
      };
      w.__mzSgNoTeacher = 1;
      try { window[n] = w; } catch (e) {}
    });
  }

  function guardStudentLink() { guardOAuthReturn(); guardStudentSignIn(); guardTeacherPath(); }

  /* ------------------------------------------------------------ entry */
  function enter(phone, device) {
    ls('mz_student_phone', phone);
    ls('mz_device_token', device);
    ls('mz_student_tenant', slug());
    ls('mz_pending_device_token', null);
    close();
    try {
      if (typeof restoreStudentSession === 'function') { restoreStudentSession(); return; }
    } catch (e) {}
    location.reload();
  }

  function waiting(title, text) {
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<h2>' + esc(title) + '</h2><p class="sub">' + esc(text) + '</p>' +
      '<div class="who"><b data-mz-tname>' + esc(tname()) + '</b><small>هيوصلك ردّه في أقرب وقت</small></div>');
  }

  /* ------------------------------------------------------------ screens */
  function door() {
    var tg = !!window.MZ_TG_LOGIN;
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<h2>دخول الطالب</h2>' +
      '<p class="sub">منصة <span data-mz-tname>' + esc(tname()) + '</span>. سجّل دخولك بحسابك، والمنصة تفتكرك على أي جهاز.</p>' +
      '<button class="g" id="mzSgGoogle"><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.3l7.8 6.1C12.2 13.4 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-2.8-.4-4.1H24v8.4h12.7c-.3 2.1-1.7 5.2-4.8 7.3l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.4z"/><path fill="#FBBC05" d="M10.3 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.8-6.1C.9 16.7 0 20.2 0 24s.9 7.3 2.5 10.7l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.2 0 11.5-2 15.3-5.5l-7.5-5.8c-2 1.4-4.7 2.4-7.8 2.4-6.4 0-11.8-3.9-13.7-9.4l-7.8 6.1C6.4 42.6 14.6 48 24 48z"/></svg> المتابعة بحساب جوجل</button>' +
      (tg ? '<button class="t" id="mzSgTg">الدخول بتيليجرام</button>' : '') +
      '<div class="err" id="mzSgErr"></div>' +
      '<span class="lnk" id="mzSgOld">مش معاك جيميل؟ كلّم <span data-mz-tname>' + esc(tname()) + '</span></span>');
    var g = $('mzSgGoogle');
    if (g) g.onclick = function () { google(); };
    var t = $('mzSgTg');
    if (t) t.onclick = function () { telegram(); };
    var o = $('mzSgOld');
    if (o) o.onclick = function () {
      try {
        var w = (window.appSettings && appSettings.whatsapp_number) || '';
        if (w) { location.href = 'https://wa.me/' + String(w).replace(/\D/g, ''); return; }
      } catch (e) {}
      showToast ? showToast('كلّم ' + tname() + ' وهو يضيفك') : alert('كلّم ' + tname());
    };
  }

  function google() {
    var c = sb();
    if (!c || !c.auth) {
      /* لا نسدّ الباب في وش الطالب: نفتحله فورم التسجيل القديم بدل رسالة خطأ */
      try { close(); var ov = document.getElementById('gateOverlay'); if (ov) ov.classList.add('show'); if (typeof showGatePayment === 'function') showGatePayment(); } catch (e) {}
      return;
    }
    try {
      ls('mz_sg_intent', String(Date.now()));   /* وقت البدء: بيقفل مسار رجوع باب المدرس مؤقتًا */
      c.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: location.origin + location.pathname + location.search,
          queryParams: { prompt: 'select_account' }
        }
      });
    } catch (e) { err('تعذّر فتح جوجل — جرّب تاني'); }
  }

  function telegram() {
    var q = '?start=1&slug=' + encodeURIComponent(slug()) + '&back=' + encodeURIComponent(location.pathname + location.search);
    location.href = '/api/tg' + q;
  }

  /* --------------------------------------------------- the signed-in path */
  async function resume() {
    var c = sb(); if (!c) { door(); return; }
    var s = null;
    try { s = await c.auth.getSession(); } catch (e) {}
    var u = s && s.data && s.data.session && s.data.session.user;
    if (!u) { door(); return; }

    var d = dev(), r = null;
    try { r = await c.rpc('student_google_login', { p_slug: slug(), p_device: d }); } catch (e) {}
    var out = (r && r.data) || {};
    var row = out.row || null;

    if (out.status === 'ok' && row) { enter(row.phone, d); return; }
    if (out.status === 'pending' && row) { enter(row.phone, d); return; }
    if (out.status === 'kicked') { waiting('حسابك موقوف', 'تواصل مع ' + tname() + ' لمعرفة السبب.'); return; }
    if (out.status === 'request_pending') { waiting('طلبك وصل', 'طلبك مستني موافقة ' + tname() + '. جهازك القديم شغال لحد ما يوافق.'); return; }

    /* new: who are you? */
    askPhone(u.email || '');
  }

  function askPhone(email) {
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<h2>رقم موبايلك</h2>' +
      '<p class="sub">' + (email ? 'داخل بحساب ' + esc(email) + '. ' : '') + 'اكتب رقمك عشان نعرف حسابك، أو نسجّله لأول مرة.</p>' +
      '<input id="mzSgPhone" type="tel" inputmode="tel" placeholder="01xxxxxxxxx" autocomplete="tel">' +
      '<button class="go" id="mzSgNext">التالي</button>' +
      '<div class="err" id="mzSgErr"></div>');
    $('mzSgNext').onclick = function () { lookup(); };
    $('mzSgPhone').addEventListener('keydown', function (e) { if (e.key === 'Enter') lookup(); });
    setTimeout(function () { try { $('mzSgPhone').focus(); } catch (e) {} }, 200);
  }

  function norm(v) {
    var d = String(v || '').replace(/[٠-٩]/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(c); }).replace(/\D/g, '');
    if (d.indexOf('0020') === 0) d = '0' + d.slice(4);
    else if (d.indexOf('20') === 0 && d.length === 12) d = '0' + d.slice(2);
    if (d.length === 9) d = '0' + d;
    return d;
  }

  async function lookup() {
    var c = sb(); var phone = norm($('mzSgPhone') && $('mzSgPhone').value);
    if (phone.length < 8) { err('اكتب رقم موبايل صحيح'); return; }
    var r = null;
    try { r = await c.rpc('student_phone_lookup', { p_slug: slug(), p_phone: phone }); } catch (e) {}
    var out = (r && r.data) || {};
    if (!out.found) { newStudent(phone); return; }
    confirmIt(phone, out);
  }

  function confirmIt(phone, out) {
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<h2>ده حسابك؟</h2>' +
      '<div class="who"><b>' + esc(out.name || 'بدون اسم') + '</b><small>' + esc(out.stage || '') + ' · ' + esc(phone) + '</small></div>' +
      '<p class="sub">لو ده حسابك، ابعت طلب لـ ' + esc(tname()) + ' يفعّل الدخول من الجهاز ده. جهازك القديم هيفضل شغال لحد ما يوافق.</p>' +
      '<button class="go" id="mzSgClaim">أيوه، ده حسابي</button>' +
      '<span class="lnk" id="mzSgNotMe">مش حسابي — سجّل حساب جديد</span>' +
      '<div class="err" id="mzSgErr"></div>');
    $('mzSgClaim').onclick = function () { claim(phone); };
    $('mzSgNotMe').onclick = function () { newStudent(phone); };
  }

  async function claim(phone) {
    var c = sb(); var b = $('mzSgClaim'); if (b) b.disabled = true;
    var r = null;
    try { r = await c.rpc('student_request_google', { p_slug: slug(), p_phone: phone, p_device: dev() }); } catch (e) {}
    var out = (r && r.data) || {};
    if (out.result === 'bound' || out.result === 'already') { enter(phone, dev()); return; }
    if (out.result === 'requested') { waiting('طلبك وصل', 'طلبك مستني موافقة ' + tname() + '. جهازك القديم شغال لحد ما يوافق.'); return; }
    if (out.result === 'account_taken') { if (b) b.disabled = false; err('الحساب ده مربوط بحساب تاني — كلّم ' + tname()); return; }
    if (out.result === 'kicked') { waiting('حسابك موقوف', 'تواصل مع ' + tname() + '.'); return; }
    if (b) b.disabled = false;
    err('مش قادر أبعت الطلب — جرّب تاني');
  }

  function newStudent(phone) {
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<h2>حساب جديد</h2>' +
      '<p class="sub">الرقم ده مش مسجل عند <span data-mz-tname>' + esc(tname()) + '</span>. سجّل بياناتك وارفع إيصال التحويل، والطلب هيوصل للمستر للموافقة.</p>' +
      '<button class="go" id="mzSgReg">سجّل بياناتي</button>');
    $('mzSgReg').onclick = function () {
      close();
      ls('mz_sg_phone_prefill', phone || null);
      try {
        var ov = document.getElementById('gateOverlay'); if (ov) ov.classList.add('show');
        if (typeof showGatePayment === 'function') showGatePayment();
        setTimeout(function () {
          var i = document.getElementById('gatePhoneInput');
          if (i && !i.value) { i.value = phone || ''; try { i.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {} }
        }, 400);
      } catch (e) {}
      watchRegistration();
    };
  }

  /* after the existing registration form creates the row, key it to this account */
  function watchRegistration() {
    var tries = 0;
    var iv = setInterval(async function () {
      tries++;
      var phone = ls('mz_student_phone');
      if (phone) {
        clearInterval(iv);
        var c = sb();
        try { await c.rpc('student_bind_after_register', { p_slug: slug(), p_phone: phone, p_device: dev() }); } catch (e) {}
        return;
      }
      if (tries > 300) clearInterval(iv);   /* ~5 minutes */
    }, 1000);
  }

  /* ------------------------------------------------------------- boot */
  function boot() {
    if (off()) return;
    if (document.visibilityState === 'hidden') return;
    resume();
  }

  /* قافل الشاشة بنفسه؟ لو التطبيق طلب بوابة تاني، بنرجّع الباب بدل ما يبقى مسدود */
  var userClosed = false;
  function wrapGates() {
    ['showGatePayment', 'showGatePending', 'showGateKicked', 'showGateNoGrade', 'showGateStopped'].forEach(function (fn) {
      var o = window[fn];
      if (typeof o !== 'function' || o.__mzSgWrapped) return;
      var w = function () {
        if (userClosed) { userClosed = false; resume(); return; }
        return o.apply(this, arguments);
      };
      w.__mzSgWrapped = true;
      try { window[fn] = w; } catch (e) {}
    });
  }

  function start() {
    guardStudentLink();
    window.addEventListener('load', guardStudentLink);   /* لو اتلفّ أي واحد منهم قبل التحميل */
    if (off()) return;
    wrapGates();
    setInterval(refreshName, 900);
    setTimeout(boot, 1200);
    try { var c = sb(); if (c && c.auth && c.auth.onAuthStateChange) { c.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN') setTimeout(boot, 600); }); } } catch (e) {}
    window.mzStudentDoor = boot;   /* quick menu can call it */
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
