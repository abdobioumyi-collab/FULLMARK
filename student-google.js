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
    /* على رابط طالب الباب بيفتح دايمًا، حتى لو الجهاز ده عليه جلسة مدرس أو مالك:
       رابط الطالب مالوش غير وضع الطالب. المدرس بيدخل من رابطه من غير ?t=. */
    return false;
  }

  /* ---------------------------------------------------------------- styles */
  function css() {
    if ($('mzSgCss')) return;
    var s = document.createElement('style');
    s.id = 'mzSgCss';
    s.textContent = [
      /* ---- the veil: light, soft, the platform still breathing behind it ---- */
      '#mzSg{position:fixed;inset:0;z-index:2147483400;display:flex;align-items:center;justify-content:center;padding:20px;',
      '  background:radial-gradient(120% 90% at 100% 0%,rgba(243,233,255,.96) 0%,rgba(251,247,255,.97) 45%,rgba(246,240,255,.97) 100%);',
      '  -webkit-backdrop-filter:blur(14px) saturate(1.05);backdrop-filter:blur(14px) saturate(1.05);',
      '  font-family:Cairo,system-ui,sans-serif;direction:rtl}',
      /* ---- the card ---- */
      '#mzSg .c{position:relative;width:100%;max-width:430px;background:#fff;border-radius:30px;padding:26px 22px 22px;',
      '  border:1px solid #F1EAFB;box-shadow:0 22px 50px -28px rgba(56,24,120,.42),0 1px 2px rgba(56,24,120,.04);',
      '  max-height:calc(100vh - 40px);overflow:auto}',
      '#mzSg .sg-eyebrow{display:inline-flex;align-items:center;gap:8px;padding:7px 13px;border-radius:999px;background:#F5EFFF;color:#5B2BB5;font:800 .72rem Cairo,sans-serif;margin-bottom:14px}',
      '#mzSg .sg-eyebrow i{width:6px;height:6px;border-radius:50%;background:#E0B53C;display:block}',
      '#mzSg h2{margin:0 0 6px;font-size:1.34rem;line-height:1.5;font-weight:900;color:#241049;letter-spacing:-.2px}',
      '#mzSg h2 .nm{color:#5B2BB5}',
      '#mzSg p.sub{margin:0 0 18px;font-size:.86rem;font-weight:700;color:#6F6585;line-height:1.95}',
      /* ---- the Google door: a calm white key, not a framed box ---- */
      '#mzSg .g{width:100%;display:flex;align-items:center;justify-content:center;gap:11px;height:56px;padding:0 16px;',
      '  border-radius:18px;border:1.5px solid #EDE6F9;background:#fff;font:900 1rem Cairo,sans-serif;color:#241049;cursor:pointer;',
      '  transition:transform .16s ease,box-shadow .22s ease,border-color .22s ease;box-shadow:0 8px 18px -14px rgba(56,24,120,.55)}',
      '#mzSg .g:hover{border-color:#D9C9F5;box-shadow:0 14px 26px -18px rgba(56,24,120,.6)}',
      '#mzSg .g:active{transform:scale(.985)}',
      '#mzSg .t{width:100%;display:flex;align-items:center;justify-content:center;gap:10px;height:52px;padding:0 16px;border-radius:18px;border:0;',
      '  background:#EAF6FD;color:#1E7FB0;font:900 .95rem Cairo,sans-serif;margin-top:10px;cursor:pointer}',
      '#mzSg .lnk{display:block;text-align:center;margin-top:16px;font:800 .8rem Cairo,sans-serif;color:#6F6585;cursor:pointer}',
      '#mzSg .lnk b{color:#5B2BB5}',
      '#mzSg .sg-trust{display:flex;align-items:center;justify-content:center;gap:14px;margin-top:18px;padding-top:16px;border-top:1px solid #F4EEFC;',
      '  font:800 .72rem Cairo,sans-serif;color:#8B82A0}',
      '#mzSg .sg-trust span{display:inline-flex;align-items:center;gap:6px}',
      '#mzSg .sg-trust svg{width:14px;height:14px;opacity:.85}',
      /* ---- inputs ---- */
      '#mzSg input{width:100%;height:54px;padding:0 16px;border-radius:16px;border:1.5px solid #EDE6F9;background:#FCFAFF;font:800 1rem Cairo,sans-serif;color:#241049;direction:ltr;text-align:left;box-sizing:border-box;outline:none}',
      '#mzSg input:focus{border-color:#B79BF0;background:#fff}',
      '#mzSg .go{width:100%;margin-top:12px;height:54px;border-radius:18px;border:0;background:linear-gradient(135deg,#6A35C9,#4B22A8);color:#fff;font:900 1rem Cairo,sans-serif;cursor:pointer;',
      '  box-shadow:0 14px 26px -16px rgba(106,53,201,.75);transition:transform .16s ease}',
      '#mzSg .go:active{transform:scale(.985)}',
      '#mzSg .go[disabled]{opacity:.55;box-shadow:none}',
      '#mzSg .err{margin-top:12px;padding:11px 13px;border-radius:14px;background:#FFF1F0;color:#96291d;font:800 .8rem Cairo,sans-serif;display:none;line-height:1.85}',
      '#mzSg .who{margin:14px 0;padding:14px 16px;border-radius:18px;background:#FCFAFF;border:1px solid #F1EAFB}',
      '#mzSg .who b{display:block;font-size:1rem;color:#241049;margin-bottom:2px}',
      '#mzSg .who small{font-size:.78rem;font-weight:800;color:#6F6585}',
      '#mzSg .x{position:absolute;inset-inline-end:16px;top:16px;border:0;background:#F5F1FB;width:32px;height:32px;border-radius:50%;font-size:.85rem;cursor:pointer;color:#5B4A78;line-height:1}',
      /* ---- the queue screen ---- */
      '#mzSg .q-top{display:flex;flex-direction:column;align-items:center;text-align:center;margin:6px 0 4px}',
      '#mzSg .q-ring{width:76px;height:76px;border-radius:50%;display:grid;place-items:center;position:relative;margin-bottom:16px;',
      '  background:radial-gradient(circle at 32% 26%,#8B5CF0,#5B2BB5 70%);box-shadow:0 16px 30px -16px rgba(91,43,181,.85)}',
      '#mzSg .q-ring::after{content:"";position:absolute;inset:-9px;border-radius:50%;border:2px solid rgba(139,92,240,.35);animation:qPulse 2.6s ease-out infinite}',
      '#mzSg .q-ring svg{width:34px;height:34px;display:block}',
      '@keyframes qPulse{0%{transform:scale(.9);opacity:.85}70%{transform:scale(1.16);opacity:0}100%{transform:scale(1.16);opacity:0}}',
      '#mzSg .q-card{margin:18px 0 16px;border:1px solid #F1EAFB;border-radius:20px;overflow:hidden;background:#FCFAFF}',
      '#mzSg .q-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:13px 16px;font:800 .84rem Cairo,sans-serif;color:#6F6585}',
      '#mzSg .q-row+.q-row{border-top:1px solid #F4EEFC}',
      '#mzSg .q-row b{color:#241049;font-weight:900;max-width:64%;text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#mzSg .q-row b[dir=ltr]{max-width:none;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:.8rem;direction:ltr;text-align:left;unicode-bidi:isolate}',
      '#mzSg .q-live{display:inline-flex;align-items:center;gap:8px;color:#1F8A5B}',
      '#mzSg .q-live i{width:8px;height:8px;border-radius:50%;background:#22B573;display:block;animation:qDot 1.9s ease-out infinite}',
      '@keyframes qDot{0%{box-shadow:0 0 0 0 rgba(34,181,115,.5)}70%{box-shadow:0 0 0 9px rgba(34,181,115,0)}100%{box-shadow:0 0 0 0 rgba(34,181,115,0)}}',
      '#mzSg .q-bar{position:relative;height:6px;border-radius:99px;background:#F1EAFB;overflow:hidden}',
      '#mzSg .q-bar i{position:absolute;top:0;bottom:0;width:40%;border-radius:99px;background:linear-gradient(90deg,#8B5CF0,#5B2BB5);animation:qSlide 2.8s cubic-bezier(.45,0,.55,1) infinite}',
      '@keyframes qSlide{0%{inset-inline-start:-42%}100%{inset-inline-start:100%}}',
      '#mzSg .q-note{margin:14px 0 0;font:800 .78rem Cairo,sans-serif;color:#6F6585;line-height:1.95;text-align:center}',
      '#mzSg .q-close{width:100%;margin-top:18px;height:52px;border-radius:18px;border:1.5px solid #EDE6F9;background:#fff;color:#241049;font:900 .95rem Cairo,sans-serif;cursor:pointer}',
      '@media (prefers-reduced-motion:reduce){#mzSg .q-ring::after,#mzSg .q-live i,#mzSg .q-bar i{animation:none}}',
      /* ---- the one-page registration form ---- */
      '#mzSg .fm-lbl{display:block;margin:14px 0 7px;font:800 .78rem Cairo,sans-serif;color:#6F6585}',
      '#mzSg select{width:100%;height:54px;padding:0 14px;border-radius:16px;border:1.5px solid #EDE6F9;background:#FCFAFF;font:800 .95rem Cairo,sans-serif;color:#241049;box-sizing:border-box;outline:none;cursor:pointer}',
      '#mzSg .up{display:flex;align-items:center;justify-content:center;gap:9px;height:52px;border-radius:16px;border:1.5px dashed #D9C9F5;background:#FCFAFF;color:#5B2BB5;font:800 .85rem Cairo,sans-serif;cursor:pointer}',
      '#mzSg .up.done{border-style:solid;border-color:#BFE6CF;background:#F3FBF6;color:#1F8A5B}',
      '#mzSg .up img{width:26px;height:26px;border-radius:8px;object-fit:cover}',
      /* ---- the welcome celebration ---- */
      '#mzSgWelcome{position:fixed;inset:0;z-index:2147483500;display:flex;align-items:center;justify-content:center;padding:22px;',
      '  background:radial-gradient(120% 90% at 50% 0%,rgba(243,233,255,.97),rgba(251,247,255,.99));direction:rtl;font-family:Cairo,system-ui,sans-serif}',
      '#mzSgWelcome canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}',
      '#mzSgWelcome .wc-card{position:relative;width:100%;max-width:400px;background:#fff;border-radius:30px;padding:30px 22px 22px;text-align:center;',
      '  border:1px solid #F1EAFB;box-shadow:0 24px 50px -30px rgba(56,24,120,.45);animation:wcIn .5s cubic-bezier(.2,.8,.25,1) both}',
      '@keyframes wcIn{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}',
      '#mzSgWelcome .wc-ring{width:78px;height:78px;margin:0 auto 16px;border-radius:50%;display:grid;place-items:center;',
      '  background:radial-gradient(circle at 32% 26%,#8B5CF0,#5B2BB5 70%);box-shadow:0 16px 30px -16px rgba(91,43,181,.85)}',
      '#mzSgWelcome h2{margin:0 0 8px;font-size:1.26rem;font-weight:900;color:#241049;line-height:1.55}',
      '#mzSgWelcome h2 .nm{color:#5B2BB5}',
      '#mzSgWelcome p{margin:0 0 20px;font:800 .86rem Cairo,sans-serif;color:#6F6585;line-height:1.95}',
      '#mzSgWelcome .wc-go{width:100%;height:54px;border-radius:18px;border:0;background:linear-gradient(135deg,#6A35C9,#4B22A8);color:#fff;font:900 1rem Cairo,sans-serif;cursor:pointer;',
      '  box-shadow:0 14px 26px -16px rgba(106,53,201,.75)}',
      '@media (prefers-reduced-motion:reduce){#mzSgWelcome .wc-card{animation:none}}'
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

  /* شاشة الانتظار: طلب الطالب في الطابور، ومكتوب فيها بياناته هو */
  var lastWho = { name: '', contact: '' }, signinEmail = '';
  function queue(o) {
    o = o || {};
    var nm = o.name || lastWho.name || 'طالب جديد';
    var ct = o.contact || lastWho.contact || signinEmail || '';
    var teach = tname();
    var note = o.note || ('طلبك في الطابور عند ' + teach + '. مش محتاج تعمل حاجة دلوقتي.');
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<div class="q-top">' +
        '<div class="q-ring"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg></div>' +
        '<h2>طلبك وصل</h2>' +
        '<p class="sub" style="margin-bottom:0">سجّلناه باسمك، وفاضل موافقة <b>' + esc(teach) + '</b> عشان تدخل.</p>' +
      '</div>' +
      '<div class="q-card">' +
        '<div class="q-row"><span>الاسم</span><b>' + esc(nm) + '</b></div>' +
        (ct ? '<div class="q-row"><span>الحساب</span><b dir="ltr">' + esc(ct) + '</b></div>' : '') +
        '<div class="q-row"><span>الحالة</span><b class="q-live"><i></i> في انتظار الموافقة</b></div>' +
      '</div>' +
      '<div class="q-bar"><i></i></div>' +
      '<p class="q-note">' + esc(note) + '</p>' +
      '<button class="q-close" onclick="document.getElementById(\'mzSg\').remove()">تمام</button>');
  }
  window.mzSgQueue = queue;

  /* ------------------------------------------------------------ screens */
  function door() {
    var tg = !!window.MZ_TG_LOGIN;
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<div class="sg-eyebrow"><i></i> دخول الطالب</div>' +
      '<h2>أهلاً بيك في منصة<br><span class="nm" data-mz-tname>' + esc(tname()) + '</span></h2>' +
      '<p class="sub">سجّل دخولك بحسابك، والمنصة تفتكرك على أي جهاز من غير رقم سري.</p>' +
      '<button class="g" id="mzSgGoogle"><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.3l7.8 6.1C12.2 13.4 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-2.8-.4-4.1H24v8.4h12.7c-.3 2.1-1.7 5.2-4.8 7.3l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.4z"/><path fill="#FBBC05" d="M10.3 28.6c-.5-1.4-.8-2.9-.8-4.6s.3-3.2.8-4.6l-7.8-6.1C.9 16.7 0 20.2 0 24s.9 7.3 2.5 10.7l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.2 0 11.5-2 15.3-5.5l-7.5-5.8c-2 1.4-4.7 2.4-7.8 2.4-6.4 0-11.8-3.9-13.7-9.4l-7.8 6.1C6.4 42.6 14.6 48 24 48z"/></svg> المتابعة بحساب جوجل</button>' +
      (tg ? '<button class="t" id="mzSgTg">الدخول بتيليجرام</button>' : '') +
      '<div class="err" id="mzSgErr"></div>' +
      '<div class="sg-trust">' +
        '<span><svg viewBox="0 0 24 24" fill="none" stroke="#8B5CF0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6l7-3z"/></svg> نفس الحساب على أي جهاز</span>' +
        '<span><svg viewBox="0 0 24 24" fill="none" stroke="#8B5CF0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="10" rx="3"/><path d="M8 10V7a4 4 0 018 0v3"/></svg> من غير باسورد</span>' +
      '</div>' +
      '<span class="lnk" id="mzSgOld">مش معاك جيميل؟ كلّم <b><span data-mz-tname>' + esc(tname()) + '</span></b></span>');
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
    signinEmail = u.email || '';

    var d = dev(), r = null;
    try { r = await c.rpc('student_google_login', { p_slug: slug(), p_device: d }); } catch (e) {}
    var out = (r && r.data) || {};
    var row = out.row || null;

    if (out.status === 'ok' && row) { enter(row.phone, d); return; }
    if (out.status === 'pending' && row) { enter(row.phone, d); return; }
    if (out.status === 'kicked') { waiting('حسابك موقوف', 'تواصل مع ' + tname() + ' لمعرفة السبب.'); return; }
    if (out.status === 'request_pending') {
      try { ls('mz_pending_' + slug(), (row && row.phone) || ''); } catch (e) {}
      queue({ name: (row && (row.name || row.student_name)) || '',
              contact: (row && (row.email || row.phone)) || signinEmail || '',
              note: 'طلب نقل الجهاز وصل. جهازك القديم شغال لحد ما ' + tname() + ' يوافق.' });
      return;
    }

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
    if (!out.found) { registerForm(phone); return; }
    confirmIt(phone, out);
  }

  function confirmIt(phone, out) {
    lastWho = { name: (out && out.name) || '', contact: (out && out.email) || phone || '' };
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<h2>ده حسابك؟</h2>' +
      '<div class="who"><b>' + esc(out.name || 'بدون اسم') + '</b><small>' + esc(out.stage || '') + ' · ' + esc(phone) + '</small></div>' +
      '<p class="sub">لو ده حسابك، ابعت طلب لـ ' + esc(tname()) + ' يفعّل الدخول من الجهاز ده. جهازك القديم هيفضل شغال لحد ما يوافق.</p>' +
      '<button class="go" id="mzSgClaim">أيوه، ده حسابي</button>' +
      '<span class="lnk" id="mzSgNotMe">مش حسابي — سجّل حساب جديد</span>' +
      '<div class="err" id="mzSgErr"></div>');
    $('mzSgClaim').onclick = function () { claim(phone); };
    $('mzSgNotMe').onclick = function () { registerForm(phone); };
  }

  async function claim(phone) {
    var c = sb(); var b = $('mzSgClaim'); if (b) b.disabled = true;
    var r = null;
    try { r = await c.rpc('student_request_google', { p_slug: slug(), p_phone: phone, p_device: dev() }); } catch (e) {}
    var out = (r && r.data) || {};
    if (out.result === 'bound' || out.result === 'already') { enter(phone, dev()); return; }
    if (out.result === 'requested') {
      queue({ name: lastWho.name, contact: lastWho.contact || phone,
              note: 'طلب نقل الجهاز وصل. جهازك القديم شغال لحد ما ' + tname() + ' يوافق.' });
      return;
    }
    if (out.result === 'account_taken') { if (b) b.disabled = false; err('الحساب ده مربوط بحساب تاني — كلّم ' + tname()); return; }
    if (out.result === 'kicked') { waiting('حسابك موقوف', 'تواصل مع ' + tname() + '.'); return; }
    if (b) b.disabled = false;
    err('مش قادر أبعت الطلب — جرّب تاني');
  }

  /* صفحة واحدة: كل اللي السجل محتاجه، بعد جوجل على طول */
  function registerForm(phone) {
    var stages = [];
    try { if (typeof getGradeStages === 'function') stages = getGradeStages() || []; } catch (e) {}
    var opts = stages.map(function (st) {
      return '<option value="' + esc(st.key) + '">' + esc(st.label) + '</option>';
    }).join('');
    sheet('<button class="x" onclick="document.getElementById(\'mzSg\').remove()">✕</button>' +
      '<div class="sg-eyebrow"><i></i> حساب جديد</div>' +
      '<h2>سجّل بياناتك</h2>' +
      '<p class="sub">خطوة واحدة، وطلبك يروح لـ <b>' + esc(tname()) + '</b> على طول. مش هتحتاج تكتب حاجة تاني بعد كده.</p>' +
      '<label class="fm-lbl" for="mzSgStage">الصف الدراسي</label>' +
      '<select id="mzSgStage">' + (opts || '<option value="">اختر صفك</option>') + '</select>' +
      '<label class="fm-lbl" for="mzSgName">الاسم بالكامل</label>' +
      '<input id="mzSgName" placeholder="الاسم الأول واسم العائلة" autocomplete="name">' +
      '<label class="fm-lbl" for="mzSgPhone2">رقم الموبايل</label>' +
      '<input id="mzSgPhone2" type="tel" inputmode="tel" dir="ltr" placeholder="01xxxxxxxxx" autocomplete="tel" value="' + esc(phone || '') + '">' +
      '<label class="fm-lbl">إيصال التحويل</label>' +
      '<label class="up" id="mzSgUp" for="mzSgFile"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 001 1h14a1 1 0 001-1v-3"/></svg> <span id="mzSgUpTx">ارفع صورة الإيصال</span></label>' +
      '<input type="file" id="mzSgFile" accept="image/*" style="display:none">' +
      '<div class="err" id="mzSgErr"></div>' +
      '<button class="go" id="mzSgSend">ابعت الطلب</button>');
    var up = { url: '', busy: false };
    var f = $('mzSgFile');
    if (f) f.onchange = async function (ev) {
      var file = ev && ev.target && ev.target.files && ev.target.files[0];
      if (!file) return;
      var lab = $('mzSgUp'), tx = $('mzSgUpTx');
      try {
        up.busy = true; if (tx) tx.textContent = 'بيرفع...';
        var r = await compressImageToWebP(file, 1400, 0.86);
        up.url = await uploadImageToStorage(r.blob, 'receipts', r.ext);
        up.busy = false;
        if (lab) lab.classList.add('done');
        if (tx) tx.textContent = 'الإيصال اترفع ✓';
      } catch (e) { up.busy = false; if (tx) tx.textContent = 'ارفع صورة الإيصال'; err('مش قادر أرفع الصورة — جرّب تاني'); }
    };
    var send = $('mzSgSend');
    if (send) send.onclick = function () { sendForm(phone, up); };
  }
  window.mzSgRegister = registerForm;

  async function sendForm(phone0, up) {
    var b = $('mzSgSend');
    var name = ($('mzSgName') && $('mzSgName').value || '').trim().replace(/\s+/g, ' ');
    var phone = norm(($('mzSgPhone2') && $('mzSgPhone2').value) || phone0);
    var stage = ($('mzSgStage') && $('mzSgStage').value) || '';
    var okName = true;
    try { if (typeof isRealName === 'function') okName = isRealName(name); else okName = name.length >= 4; } catch (e) {}
    if (!okName) { err('اكتب اسمك الحقيقي كامل — اسم واسم عائلة، من غير ألقاب'); return; }
    if (phone.length < 8) { err('اكتب رقم موبايل صحيح'); return; }
    if (!stage) { err('اختر صفك الدراسي'); return; }
    if (up.busy) { err('استنى الصورة تخلص رفع'); return; }
    if (!up.url) { err('ارفع صورة إيصال التحويل'); return; }
    if (b) { b.disabled = true; b.textContent = 'بيبعت...'; }
    var c = sb();
    var token = dev();
    var r = null;
    try {
      r = await c.rpc('student_register', { p_slug: slug(), p_phone: phone, p_name: name, p_stage: stage, p_device: token, p_screenshot: up.url, p_hash: null });
    } catch (e) { r = null; }
    var out = (r && r.data) || {};
    if (r && r.error) {
      if (b) { b.disabled = false; b.textContent = 'ابعت الطلب'; }
      err('مش قادر أبعت الطلب — جرّب تاني');
      return;
    }
    var row = out.row || null;
    if (row) { try { window.myStudent = row; } catch (e) {} }
    ls('mz_student_phone', phone);
    ls('mz_device_token', token);
    ls('mz_student_tenant', slug());
    ls('mz_pending_' + slug(), phone);
    queue({ name: (row && row.name) || name, contact: signinEmail || phone,
            note: 'طلبك في الطابور عند ' + tname() + '. أول ما يوافق هتقدر تدخل بنفس الحساب من أي جهاز.' });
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
        var nm = '';
        try { nm = (window.myStudent && myStudent.name) || localStorage.getItem('mz_student_name') || ''; } catch (e) {}
        try { if (!nm && window.myStudent && myStudent.name_en) nm = myStudent.name_en; } catch (e) {}
        queue({ name: nm, contact: signinEmail || phone,
                note: 'طلبك في الطابور عند ' + tname() + '. أول ما يوافق هتقدر تدخل بنفس الحساب من أي جهاز.' });
        return;
      }
      if (tries > 300) clearInterval(iv);   /* ~5 minutes */
    }, 1000);
  }

  /* ===== أول فتحة بعد الموافقة: ترحيب بالطالب مرة واحدة بس ===== */
  function celebrate() {
    if (document.getElementById('mzSgWelcome')) return;
    var teach = tname();
    var o = document.createElement('div');
    o.id = 'mzSgWelcome';
    o.innerHTML = '<canvas id="mzWc"></canvas>' +
      '<div class="wc-card">' +
        '<div class="wc-ring"><svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg></div>' +
        '<h2>مرحبًا بك في منصة <span class="nm">' + esc(teach) + '</span></h2>' +
        '<p>تم قبولك، وحسابك اتفعّل. كل كورساتك مفتوحة من دلوقتي.</p>' +
        '<button class="wc-go">يلا نبدأ</button>' +
      '</div>';
    document.body.appendChild(o);
    var btn = o.querySelector('.wc-go');
    if (btn) btn.onclick = function () { try { o.remove(); } catch (e) {} };
    var cv = o.querySelector('#mzWc');
    var ctx = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!ctx) return;
    var W = cv.width = o.clientWidth || window.innerWidth;
    var H = cv.height = o.clientHeight || window.innerHeight;
    var COL = ['#6A35C9', '#8B5CF0', '#E0B53C', '#FF7AB6', '#34C77B', '#5B7BFF'];
    var ps = [], i;
    for (i = 0; i < 110; i++) {
      ps.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.7, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
        vy: 1.5 + Math.random() * 2.4, vx: -0.7 + Math.random() * 1.4, a: Math.random() * Math.PI, va: -0.12 + Math.random() * 0.24,
        c: COL[(Math.random() * COL.length) | 0] });
    }
    var t0 = Date.now();
    function frame() {
      var el = Date.now() - t0;
      ctx.clearRect(0, 0, W, H);
      for (var k = 0; k < ps.length; k++) {
        var p = ps[k];
        p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.a += p.va;
        if (p.y > H + 30) { p.y = -20; p.x = Math.random() * W; }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        ctx.globalAlpha = el > 3400 ? Math.max(0, 1 - (el - 3400) / 600) : 1;
        ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      }
      if (el < 4000) requestAnimationFrame(frame);
      else { try { cv.remove(); } catch (e) {} }
    }
    requestAnimationFrame(frame);
  }
  window.mzSgCelebrate = celebrate;

  function welcomeCheck() {
    try {
      if (!slug()) return;
      if (document.getElementById('mzSgWelcome')) return;
      var phone = ls('mz_student_phone'); if (!phone) return;
      var key = 'mz_welcomed_' + slug();
      if (ls(key) === phone) return;
      if (ls('mz_pending_' + slug()) !== phone) return;
      var st = '';
      try { st = (typeof myStudent !== 'undefined' && myStudent && myStudent.status) || ''; } catch (e) {}
      if (st !== 'active') return;
      ls(key, phone);
      celebrate();
    } catch (e) {}
  }
  window.mzSgWelcomeCheck = welcomeCheck;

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
    [1200, 2600, 5000, 9000].forEach(function (ms) { try { setTimeout(welcomeCheck, ms); } catch (e) {} });
    try { window.addEventListener('load', function () { setTimeout(welcomeCheck, 1800); }); } catch (e) {}
    try { var c = sb(); if (c && c.auth && c.auth.onAuthStateChange) { c.auth.onAuthStateChange(function (ev) { if (ev === 'SIGNED_IN') setTimeout(boot, 600); }); } } catch (e) {}
    window.mzStudentDoor = boot;   /* quick menu can call it */
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
