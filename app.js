/* JoEra — gamified course progress tracker. Data lives in localStorage and syncs to Google Drive (My Drive/claude/JoEra/joera-data.json). */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const uid = () => Math.random().toString(36).slice(2, 10) + now().toString(36).slice(-4);
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDur = s => { if (!s) return ''; s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`; };
const fmtHours = s => s >= 3600 ? (s / 3600).toFixed(1) + ' س' : Math.round(s / 60) + ' د';
const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

/* ---------------- State ---------------- */
const STORE = 'joera.state.v1';
const EMOJIS = ['🚀', '🧠', '🎨', '💻', '📐', '🎬', '🧪', '🎮', '📊', '🔥', '⚡', '🌌', '🐉', '🛡️', '🎯'];
let S = load();
function blank() { return { v: 1, updatedAt: 0, profile: { name: 'Jo', dailyGoal: 60, t: 0 }, courses: [], done: {} }; }
function load() { try { return Object.assign(blank(), JSON.parse(localStorage.getItem(STORE))); } catch { return blank(); } }
function save(silent) { S.updatedAt = now(); localStorage.setItem(STORE, JSON.stringify(S)); if (!silent) Sync.schedule(); }
const liveCourses = () => S.courses.filter(c => !c.deleted);
const isDone = (cid, lid) => !!S.done[cid + ':' + lid]?.v;

/* Merge two states: courses by newest updatedAt, done marks by newest t. Makes PC + phone edits combine safely. */
function merge(a, b) {
  const out = blank();
  out.profile = (a.profile?.t || 0) >= (b.profile?.t || 0) ? a.profile : b.profile;
  const map = new Map();
  for (const c of [...(a.courses || []), ...(b.courses || [])]) { const o = map.get(c.id); if (!o || (c.updatedAt || 0) > (o.updatedAt || 0)) map.set(c.id, c); }
  out.courses = [...map.values()].sort((x, y) => (x.createdAt || 0) - (y.createdAt || 0));
  out.done = { ...(a.done || {}) };
  for (const [k, v] of Object.entries(b.done || {})) if (!out.done[k] || v.t > out.done[k].t) out.done[k] = v;
  out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
  return out;
}

/* ---------------- Game rules ---------------- */
const lessonXP = l => l.dur ? Math.min(40, 10 + Math.floor(l.dur / 180)) : 15;
const SECTION_BONUS = 50, COURSE_BONUS = 300;
const RANKS = ['مبتدئ', 'مستكشف', 'متدرب', 'محارب', 'فارس', 'خبير', 'بطل', 'أسطورة', 'خارق', 'إله المعرفة'];
const needFor = L => 100 + 50 * (L - 1); // XP to go from L to L+1
function levelOf(xp) { let L = 1, rest = xp; while (rest >= needFor(L)) { rest -= needFor(L); L++; } return { L, rest, need: needFor(L), rank: RANKS[Math.min(RANKS.length - 1, Math.floor((L - 1) / 5))] }; }

function stats() {
  const day = {}; let xp = 0, lessons = 0, secs = 0, sectionsDone = 0, coursesDone = 0, night = 0, early = 0;
  const add = (t, v) => { const k = dayKey(t); day[k] = (day[k] || 0) + v; xp += v; };
  const per = {};
  for (const c of liveCourses()) {
    let cTotal = 0, cDone = 0, cLast = 0, cSecs = 0, cSecsDone = 0;
    for (const s of c.sections) {
      let sDone = 0, sLast = 0;
      for (const l of s.lessons) {
        cTotal++; cSecs += l.dur || 0;
        const d = S.done[c.id + ':' + l.id];
        if (d?.v) {
          sDone++; cDone++; lessons++; secs += l.dur || 0; cSecsDone += l.dur || 0; sLast = Math.max(sLast, d.t);
          add(d.t, lessonXP(l));
          const h = new Date(d.t).getHours(); if (h < 5) night++; if (h >= 5 && h < 8) early++;
        }
      }
      if (s.lessons.length && sDone === s.lessons.length) { sectionsDone++; add(sLast, SECTION_BONUS); cLast = Math.max(cLast, sLast); }
    }
    const complete = cTotal > 0 && cDone === cTotal;
    if (complete) { coursesDone++; add(cLast, COURSE_BONUS); }
    per[c.id] = { total: cTotal, done: cDone, pct: cTotal ? cDone / cTotal : 0, complete, secs: cSecs, secsDone: cSecsDone };
  }
  // streak: consecutive active days ending today (or yesterday, still alive)
  let streak = 0, best = 0, run = 0; const d = new Date(); const today = dayKey(d);
  const keys = Object.keys(day).sort();
  for (let i = 0; i < keys.length; i++) {
    const prev = i && new Date(keys[i - 1]); const cur = new Date(keys[i]);
    run = i && (cur - prev) / 864e5 <= 1.04 ? run + 1 : 1; best = Math.max(best, run);
  }
  const cur = new Date(d); if (!day[today]) cur.setDate(cur.getDate() - 1);
  while (day[dayKey(cur)]) { streak++; cur.setDate(cur.getDate() - 1); }
  const maxDay = Math.max(0, ...Object.values(day));
  const lessonsByDay = {}; for (const v of Object.values(S.done)) if (v.v) { const k = dayKey(v.t); lessonsByDay[k] = (lessonsByDay[k] || 0) + 1; }
  const maxLessonsDay = Math.max(0, ...Object.values(lessonsByDay));
  return { xp, day, lessons, secs, sectionsDone, coursesDone, streak, best, today: day[today] || 0, per, lvl: levelOf(xp), night, early, maxDay, maxLessonsDay, courses: liveCourses().length };
}

const ACH = [
  ['first', 'target', 'أول خطوة', 'خلّص أول درس', s => s.lessons >= 1],
  ['l10', 'book', 'قارئ نهم', '10 دروس', s => s.lessons >= 10],
  ['l50', 'book', 'ماكينة تعلم', '50 درس', s => s.lessons >= 50],
  ['l100', 'book', 'مئوية', '100 درس', s => s.lessons >= 100],
  ['l500', 'courses', 'مكتبة متنقلة', '500 درس', s => s.lessons >= 500],
  ['sec1', 'key', 'فتحت باب', 'خلّص أول قسم', s => s.sectionsDone >= 1],
  ['sec10', 'layers', 'غازي الأقسام', '10 أقسام', s => s.sectionsDone >= 10],
  ['c1', 'crown', 'هزمت الزعيم', 'خلّص كورس كامل', s => s.coursesDone >= 1],
  ['c5', 'peak', 'صياد التنانين', '5 كورسات', s => s.coursesDone >= 5],
  ['st3', 'flame', 'ولّعت', 'ستريك 3 أيام', s => s.best >= 3],
  ['st7', 'flame', 'أسبوع نار', 'ستريك 7 أيام', s => s.best >= 7],
  ['st30', 'flame', 'بركان', 'ستريك 30 يوم', s => s.best >= 30],
  ['h10', 'clock', '10 ساعات', '10 ساعات فيديو', s => s.secs >= 36000],
  ['h100', 'clock', 'رجل الوقت', '100 ساعة فيديو', s => s.secs >= 360000],
  ['combo', 'bolt', 'كومبو', '5 دروس في يوم', s => s.maxLessonsDay >= 5],
  ['beast', 'bolt', 'وحش', '15 درس في يوم', s => s.maxLessonsDay >= 15],
  ['owl', 'moon', 'بومة الليل', 'درس بعد 12 بالليل', s => s.night >= 1],
  ['bird', 'sunrise', 'العصفور المبكر', 'درس قبل 8 الصبح', s => s.early >= 1],
  ['lv5', 'star', 'مستوى 5', 'وصلت لفل 5', s => s.lvl.L >= 5],
  ['lv10', 'star', 'مستوى 10', 'وصلت لفل 10', s => s.lvl.L >= 10],
  ['lv25', 'star', 'مستوى 25', 'وصلت لفل 25', s => s.lvl.L >= 25],
  ['col', 'layers', 'جامع', 'ضيف 5 كورسات', s => s.courses >= 5],
];

/* ---------------- FX: sound + particles ---------------- */
const FX = {
  ctx: null, muted: localStorage.getItem('joera.mute') === '1',
  tone(freq, t0, dur, type = 'triangle', vol = .15) {
    if (this.muted) return; this.ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, c.currentTime + t0); g.gain.linearRampToValueAtTime(vol, c.currentTime + t0 + .01); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + t0 + dur);
    o.connect(g).connect(c.destination); o.start(c.currentTime + t0); o.stop(c.currentTime + t0 + dur + .05);
  },
  ding() { [660, 880, 1320].forEach((f, i) => this.tone(f, i * .06, .25)); },
  undo() { this.tone(300, 0, .15, 'sine', .1); },
  bonus() { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(f, i * .07, .35, 'square', .07)); },
  fanfare() { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone(f, i * .11, .4, 'sawtooth', .06)); },
  parts: [], raf: 0,
  burst(x, y, n = 40, colors = ['#CFE5FF', '#78B4FF', '#3C78FF', '#FFFFFF'], power = 8) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = Math.random() * power + 2; this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, life: 60 + Math.random() * 40, c: colors[i % colors.length], s: 3 + Math.random() * 5, r: Math.random() * 6 }); }
    if (!this.raf) this.loop();
  },
  rain() { const w = innerWidth; for (let i = 0; i < 6; i++) setTimeout(() => this.burst(Math.random() * w, innerHeight * .3 * Math.random(), 60, undefined, 12), i * 180); },
  loop() {
    const cv = $('#fx'), g = cv.getContext('2d'); if (cv.width !== innerWidth) { cv.width = innerWidth; cv.height = innerHeight; }
    g.clearRect(0, 0, cv.width, cv.height);
    this.parts = this.parts.filter(p => p.life-- > 0);
    for (const p of this.parts) { p.vy += .12; p.vx *= .965; p.vy *= .965; p.x += p.vx; p.y += p.vy; }
    const P = this.parts; g.lineWidth = .6;
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length && j < i + 24; j++) { const d = Math.hypot(P[i].x - P[j].x, P[i].y - P[j].y); if (d < 70) { g.strokeStyle = `rgba(120,180,255,${(1 - d / 70) * .5 * Math.min(1, P[i].life / 40, P[j].life / 40)})`; g.beginPath(); g.moveTo(P[i].x, P[i].y); g.lineTo(P[j].x, P[j].y); g.stroke(); } }
    for (const p of P) { g.globalAlpha = Math.min(1, p.life / 30); g.fillStyle = p.c; g.shadowColor = '#78B4FF'; g.shadowBlur = 8; g.beginPath(); g.arc(p.x, p.y, p.s * .35, 0, 6.28); g.fill(); } g.globalAlpha = 1; g.shadowBlur = 0;
    this.raf = this.parts.length ? requestAnimationFrame(() => this.loop()) : (g.clearRect(0, 0, cv.width, cv.height), 0);
  },
  float(x, y, text) { const el = document.createElement('div'); el.className = 'floater'; el.textContent = text; el.style.left = x + 'px'; el.style.top = y + 'px'; document.body.append(el); setTimeout(() => el.remove(), 1200); },
};
function toast(ic, title, sub = '') { const el = document.createElement('div'); el.className = 'toast'; el.innerHTML = `<span class="ic">${ico(ic)}</span><div>${esc(title)}<small>${esc(sub)}</small></div>`; $('#toasts').append(el); setTimeout(() => el.remove(), 3700); }
function levelUp(lvl) {
  FX.fanfare(); FX.rain(); $('#lvlBadge').classList.add('pop'); setTimeout(() => $('#lvlBadge').classList.remove('pop'), 800);
  const el = document.createElement('div'); el.className = 'levelup';
  el.innerHTML = `<canvas></canvas><div class="box"><p>LEVEL UP</p><div class="lv">${lvl.L}</div><h1>${esc(lvl.rank)}</h1><small>اضغط في أي مكان للمتابعة</small></div>`;
  document.body.append(el); const sc = Plexus.scene($('canvas', el), { shape: 'arrows', seed: lvl.L });
  const close = () => { sc.destroy(); el.remove(); }; el.onclick = close; setTimeout(close, 5200);
}

/* ---------------- Progress actions ---------------- */
function toggleLesson(cid, lid, ev, force) {
  const before = stats(); const key = cid + ':' + lid; const val = force ?? !S.done[key]?.v;
  if (!!S.done[key]?.v === val) return;
  S.done[key] = { v: val, t: now() }; save();
  const after = stats();
  const x = ev?.clientX ?? innerWidth / 2, y = ev?.clientY ?? innerHeight / 2;
  if (val) {
    FX.ding(); FX.burst(x, y, 26); FX.float(x - 20, y - 20, `+${after.xp - before.xp} XP`);
    if (after.sectionsDone > before.sectionsDone) { setTimeout(() => { FX.bonus(); FX.burst(innerWidth / 2, innerHeight / 3, 80); toast('key', 'قسم خلص!', `+${SECTION_BONUS} XP بونص`); }, 250); }
    if (after.coursesDone > before.coursesDone) { setTimeout(() => { FX.rain(); FX.fanfare(); toast('crown', 'وصلت القمة: الكورس خلص', `+${COURSE_BONUS} XP`); }, 600); }
    if (after.lvl.L > before.lvl.L) setTimeout(() => levelUp(after.lvl), 900);
    if (before.today < S.profile.dailyGoal && after.today >= S.profile.dailyGoal) setTimeout(() => toast('target', 'حققت هدف النهارده', 'الستريك محفوظ'), 1200);
    const had = new Set(ACH.filter(a => a[4](before)).map(a => a[0]));
    ACH.filter(a => !had.has(a[0]) && a[4](after)).forEach((a, i) => setTimeout(() => { FX.bonus(); toast(a[1], 'إنجاز جديد: ' + a[2], a[3]); }, 1500 + i * 700));
  } else FX.undo();
  renderHUD(after); render(true);
}

/* ---------------- Course importers ---------------- */
const VIDEO_EXT = /\.(mp4|mkv|webm|avi|mov|m4v|wmv|flv|ts|mpg|mpeg|3gp)$/i;
function cleanTitle(n) { return n.replace(VIDEO_EXT, '').replace(/[_]+/g, ' ').trim(); }

// Build sections from a list of {path:'Sec/Sub/file.mp4', file?} relative to course root.
function buildSections(entries) {
  const groups = new Map();
  for (const e of entries) {
    const parts = e.path.split('/'); const name = parts.pop(); const sec = parts.join(' / ') || 'الدروس';
    if (!groups.has(sec)) groups.set(sec, []); groups.get(sec).push({ id: hash(e.path), title: cleanTitle(name), path: e.path, dur: e.dur || 0 });
  }
  return [...groups.keys()].sort(natural).map(k => ({ id: hash('s:' + k), title: k, lessons: groups.get(k).sort((a, b) => natural(a.path, b.path)) }));
}
async function readDurations(entries, onProgress) {
  let i = 0, doneN = 0;
  const one = e => new Promise(res => {
    const v = document.createElement('video'); v.preload = 'metadata'; const url = URL.createObjectURL(e.file);
    const fin = d => { clearTimeout(to); URL.revokeObjectURL(url); v.src = ''; e.dur = isFinite(d) ? d : 0; onProgress?.(++doneN, entries.length); res(); };
    const to = setTimeout(() => fin(0), 6000); v.onloadedmetadata = () => fin(v.duration); v.onerror = () => fin(0); v.src = url;
  });
  const worker = async () => { while (i < entries.length) await one(entries[i++]); };
  await Promise.all([1, 2, 3, 4].map(worker));
}
async function walkHandle(dir, prefix = '', out = []) {
  for await (const [name, h] of dir.entries()) {
    if (h.kind === 'directory') await walkHandle(h, prefix + name + '/', out);
    else if (VIDEO_EXT.test(name)) out.push({ path: prefix + name, file: await h.getFile() });
  }
  return out;
}
function entriesFromInput(files) {
  const list = [...files].filter(f => VIDEO_EXT.test(f.name));
  const root = (list[0]?.webkitRelativePath || '').split('/')[0];
  return { root, entries: list.map(f => ({ path: f.webkitRelativePath.split('/').slice(1).join('/') || f.name, file: f })) };
}

// Parse pasted curriculum (Udemy/Coursera/YouTube/anything) into sections + lessons.
function parseCurriculum(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const secRe = /^(#+\s*|(section|module|week|chapter|part|unit|القسم|الجزء|الوحدة|الفصل|الأسبوع|المحور|السكشن)\s*[\w\u0600-\u06FF]{0,8}\s*([:\-–|.]|$))/i;
  const onlyDur = /^\s*(\d{1,2}:\d{2}(?::\d{2})?|\d+\s*(min|mins|minutes|m|دقيقة|دقائق|د))\s*$/i;
  const durRe = /(\d{1,2}:\d{2}(?::\d{2})?)|(\d+)\s*(min|mins|minutes|m|دقيقة|دقائق|د)\b/i;
  const junk = /^(\d+\s*\/\s*\d+|\d+\s*(lectures?|دروس|محاضرات?)\b.*|preview|معاينة|\d+(\.\d+)?\s*(hr|hrs|h)\b.*)$/i;
  const sections = []; let cur = null;
  for (let raw of lines) {
    if (junk.test(raw)) continue;
    let dur = 0;
    if (onlyDur.test(raw) && cur?.lessons.length) { const L = cur.lessons[cur.lessons.length - 1]; if (!L.dur) { const m0 = raw.match(durRe); L.dur = m0[1] ? m0[1].split(':').map(Number).reduce((a, b) => a * 60 + b) : +m0[2] * 60; } continue; } const m = raw.match(durRe);
    if (m) { if (m[1]) { const p = m[1].split(':').map(Number); dur = p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1]; } else dur = +m[2] * 60; }
    const title = raw.replace(durRe, '').replace(/^#+\s*/, '').replace(/^[-*•▶►✓✔☐□\d.)\s]+(?=\D)/, '').replace(/[\s·|–-]+$/, '').trim() || raw;
    const isSec = secRe.test(raw) || (raw.endsWith(':') && !m);
    if (isSec) { cur = { id: hash('s:' + sections.length + title), title: title.replace(/:$/, ''), lessons: [] }; sections.push(cur); continue; }
    if (!cur) { cur = { id: hash('s:0main'), title: 'الدروس', lessons: [] }; sections.push(cur); }
    cur.lessons.push({ id: hash(cur.id + ':' + cur.lessons.length + ':' + title), title, dur });
  }
  return sections.filter(s => s.lessons.length);
}

/* Persist local folder handles (PC only) so lessons can be played in-app and rescanned. */
const IDB = {
  db: null,
  open() { return this.db ||= new Promise((res, rej) => { const r = indexedDB.open('joera', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async get(k) { const db = await this.open(); return new Promise(res => { const r = db.transaction('h').objectStore('h').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); },
  async set(k, v) { const db = await this.open(); return new Promise(res => { const t = db.transaction('h', 'readwrite'); t.objectStore('h').put(v, k); t.oncomplete = res; }); },
};
async function getDirHandle(cid, ask = true) {
  const h = await IDB.get('dir:' + cid); if (!h) return null;
  if ((await h.queryPermission({ mode: 'read' })) === 'granted') return h;
  if (ask && (await h.requestPermission({ mode: 'read' })) === 'granted') return h;
  return null;
}

/* ---------------- Google Drive sync ---------------- */
const Sync = {
  FILE: 'joera-data.json', token: null, exp: 0, timer: 0, busy: false, fileId: localStorage.getItem('joera.fileId'),
  clientId: () => localStorage.getItem('joera.clientId') || window.JOERA_CLIENT_ID || '',
  status(s, title) { const b = $('#syncBtn'); b.className = 'chip sync ' + s; $('#syncIcon').innerHTML = ico({ spin: 'sync', ok: 'cloud-check', err: 'alert', off: 'cloud' }[s] || 'cloud'); b.title = title || ''; },
  auth(interactive) {
    return new Promise((res, rej) => {
      if (this.token && now() < this.exp) return res(this.token);
      const cid = this.clientId(); if (!cid) return rej(new Error('noclient'));
      if (!window.google?.accounts?.oauth2) return rej(new Error('gsi not loaded'));
      const tc = google.accounts.oauth2.initTokenClient({
        client_id: cid, scope: 'https://www.googleapis.com/auth/drive', prompt: interactive ? '' : 'none',
        callback: r => { if (r.error) return rej(new Error(r.error)); this.token = r.access_token; this.exp = now() + (r.expires_in - 60) * 1000; localStorage.setItem('joera.linked', '1'); res(this.token); },
        // Google can report popup_closed while the consent popup is still open: keep waiting for the real callback.
        error_callback: e => { if (e.type !== 'popup_closed') rej(new Error(e.type || 'auth')); },
      });
      setTimeout(() => rej(new Error('timeout')), 180000);
      tc.requestAccessToken();
    });
  },
  async api(path, opt = {}) {
    const r = await fetch('https://www.googleapis.com' + path, { ...opt, headers: { Authorization: 'Bearer ' + this.token, ...(opt.headers || {}) } });
    if (r.status === 401) { this.token = null; throw new Error('401'); }
    if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 200));
    return r.status === 204 ? null : (opt.raw ? r.text() : r.json());
  },
  async findOrCreateFolder(name, parent) {
    const q = encodeURIComponent(`name='${name}' and mimeType='application/vnd.google-apps.folder' and '${parent}' in parents and trashed=false`);
    const r = await this.api(`/drive/v3/files?q=${q}&fields=files(id)`); if (r.files[0]) return r.files[0].id;
    return (await this.api('/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }) })).id;
  },
  async locate() {
    if (this.fileId) { try { await this.api(`/drive/v3/files/${this.fileId}?fields=id,trashed`); return this.fileId; } catch { this.fileId = null; } }
    const claude = await this.findOrCreateFolder('claude', 'root'); const proj = await this.findOrCreateFolder('JoEra', claude);
    const q = encodeURIComponent(`name='${this.FILE}' and '${proj}' in parents and trashed=false`);
    const r = await this.api(`/drive/v3/files?q=${q}&fields=files(id)`);
    this.fileId = r.files[0]?.id || (await this.api('/upload/drive/v3/files?uploadType=multipart&fields=id', this.multipart({ name: this.FILE, parents: [proj], mimeType: 'application/json' }, blank(), 'POST'))).id;
    localStorage.setItem('joera.fileId', this.fileId); return this.fileId;
  },
  multipart(meta, data, method) {
    const b = 'joera' + uid();
    return { method, headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: `--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(data)}\r\n--${b}--` };
  },
  async run(interactive = false) {
    if (this.busy) return; this.busy = true; this.status('spin', 'جاري المزامنة...');
    try {
      await this.auth(interactive); const id = await this.locate();
      const remote = JSON.parse((await this.api(`/drive/v3/files/${id}?alt=media`, { raw: true })) || '{}');
      const merged = merge(S, Object.assign(blank(), remote)); const changedLocal = JSON.stringify(merged) !== JSON.stringify(S);
      S = merged; localStorage.setItem(STORE, JSON.stringify(S));
      await this.api(`/upload/drive/v3/files/${id}?uploadType=multipart`, this.multipart({}, S, 'PATCH'));
      localStorage.setItem('joera.lastSync', now()); this.status('ok', 'متزامن ' + new Date().toLocaleTimeString('ar-EG'));
      if (changedLocal) { renderHUD(); render(true); }
    } catch (e) {
      console.warn('sync', e);
      if (e.message === 'noclient') this.status('off', 'Drive مش متوصل — روح الإعدادات');
      else this.status('err', 'فشل: ' + e.message);
      if (interactive && e.message === 'noclient') { go('settings'); toast('cloud', 'حط Client ID الأول', 'من الإعدادات'); }
    } finally { this.busy = false; }
  },
  schedule() { clearTimeout(this.timer); if (localStorage.getItem('joera.linked')) this.timer = setTimeout(() => this.run(false), 2500); },
};

/* ---------------- Rendering ---------------- */
let tab = 'home', openCourse = null;
const openSecs = new Set();

function renderHUD(st = stats()) {
  const { lvl } = st;
  $('#lvlNum').textContent = lvl.L; $('#rankName').textContent = lvl.rank;
  $('#xpText').textContent = `${lvl.rest} / ${lvl.need} XP`; $('#xpFill').style.width = (lvl.rest / lvl.need * 100) + '%';
  $('#streakNum').textContent = st.streak; $('#streakChip').classList.toggle('off', !st.today);
  const g = Math.min(1, st.today / S.profile.dailyGoal); $('#goalRing').style.strokeDashoffset = 94.25 * (1 - g); $('#goalText').textContent = st.today;
}

function go(t, cid) { tab = t; openCourse = cid ?? null; $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t || (t === 'course' && b.dataset.tab === 'courses'))); render(); scrollTo({ top: 0 }); }

function nextLesson(c) { for (const s of c.sections) for (const l of s.lessons) if (!isDone(c.id, l.id)) return { s, l }; return null; }

/* plexus canvases survive re-renders: the new placeholder is swapped for the live canvas with the same key */
const scenes = new Map();
const sceneTag = (key, p, opt = '') => `<canvas data-scene="${key}" data-p="${p}" ${opt}></canvas>`;
function mountScenes() {
  const used = new Set();
  $$('canvas[data-scene]', $('#view')).forEach(ph => {
    const key = ph.dataset.scene, p = +ph.dataset.p; used.add(key); const s = scenes.get(key);
    if (s) { ph.replaceWith(s.el); s.el.className = ph.className; s.ctl.set(p); }
    else scenes.set(key, { el: ph, ctl: Plexus.scene(ph, { shape: 'mountain', seed: key, progress: p, still: ph.hasAttribute('data-still') }) });
  });
  for (const [k, s] of scenes) if (!used.has(k)) { s.ctl.destroy(); scenes.delete(k); }
}

function courseCard(c, p) {
  return `<div class="card clickable ccard ${p.complete ? 'done' : ''}" data-open="${c.id}">
    ${sceneTag('c-' + c.id, p.pct, 'class="peak" data-still')}<span class="pct">${Math.round(p.pct * 100)}%</span>
    <h3>${esc(c.title)}</h3><div class="meta">${ico(c.type === 'local' ? 'folder' : 'globe')} ${p.done} من ${p.total} درس${p.secs ? ' · ' + fmtHours(p.secs) : ''}</div>
    <div class="pbar"><i style="width:${p.pct * 100}%"></i></div></div>`;
}

function heatmap(st) {
  const cells = []; const d = new Date(); d.setDate(d.getDate() - (7 * 20 - 1) - d.getDay());
  const max = Math.max(30, st.maxDay);
  for (let i = 0; i < 7 * 21; i++) { const k = dayKey(d); const v = st.day[k] || 0; const lv = !v ? 0 : v < max * .25 ? 1 : v < max * .5 ? 2 : v < max * .8 ? 3 : 4; if (d <= new Date()) cells.push(`<i class="l${lv}" title="${k}: ${v} XP"></i>`); d.setDate(d.getDate() + 1); }
  return `<div class="heat">${cells.join('')}</div>`;
}

function render(keep) {
  const st = stats(); const v = $('#view'); const y = scrollY;
  if (tab === 'home') {
    const active = liveCourses().filter(c => !st.per[c.id].complete && st.per[c.id].total);
    const hour = new Date().getHours(); const greet = hour < 12 ? 'صباح الفل' : hour < 18 ? 'يومك حلو' : 'مساء الإنجاز';
    v.innerHTML = `
      <section class="scene">${sceneTag('hero', st.lvl.rest / st.lvl.need)}<div class="scene-text"><p class="kicker">${greet} يا ${esc(S.profile.name)}</p>
        <h1>الطريق لليفل ${st.lvl.L + 1}</h1><p class="sub">فاضل ${st.lvl.need - st.lvl.rest} XP على القمة. ${st.today >= S.profile.dailyGoal ? 'هدف النهارده اتحقق.' : `وفاضل ${S.profile.dailyGoal - st.today} XP على هدف النهارده.`}</p></div></section>
      <div class="stats" style="margin-top:14px">
        <div class="stat"><b>${st.xp}</b><span>إجمالي XP</span></div>
        <div class="stat"><b>${st.lessons}</b><span>دروس خلصت</span></div>
        <div class="stat"><b>${fmtHours(st.secs)}</b><span>وقت تعلم</span></div>
        <div class="stat"><b>${st.best}</b><span>أطول ستريك</span></div>
      </div>
      <h2>كمّل من مكان ما وقفت</h2>
      ${active.length ? `<div class="grid">${active.map(c => { const n = nextLesson(c); return `<div class="card next"><button class="play" data-play="${c.id}|${n.l.id}" title="علّم إنه خلص">${ico('check')}</button><div class="t clickable" data-open="${c.id}"><b>${esc(n.l.title)}</b><small>${esc(c.title)} · ${esc(n.s.title)}</small><div class="pbar"><i style="width:${st.per[c.id].pct * 100}%"></i></div></div></div>`; }).join('')}</div>`
        : `<div class="card empty"><span class="big">${ico('peak')}</span>مفيش كورس شغال دلوقتي. ضيف كورس عشان تبدأ الطلوع.<br><br><button class="btn" data-act="add">${ico('plus')} ضيف كورس</button></div>`}
      <h2>نشاطك <span class="sub">آخر 20 أسبوع</span></h2><div class="card">${heatmap(st)}</div>`;
  } else if (tab === 'courses') {
    const cs = liveCourses();
    v.innerHTML = `<div class="row"><h2 style="margin:0">الكورسات <span class="sub">${cs.length}</span></h2><span class="spacer"></span><button class="btn" data-act="add">${ico('plus')} كورس جديد</button></div>
      <div class="grid" style="margin-top:14px">${cs.map(c => courseCard(c, st.per[c.id])).join('') || `<div class="card empty"><span class="big">${ico('layers')}</span>لسه مفيش كورسات</div>`}</div>`;
  } else if (tab === 'course') {
    const c = S.courses.find(x => x.id === openCourse); if (!c) return go('courses');
    const p = st.per[c.id]; const C = 2 * Math.PI * 38;
    if (!keep && !openSecs.size) { const n = nextLesson(c); if (n) openSecs.add(n.s.id); }
    v.innerHTML = `<button class="btn ghost small" data-act="back">${ico('back')} رجوع</button>
      <section class="scene small" style="margin-top:12px">${sceneTag('c-' + c.id, p.pct)}<div class="scene-text"><p class="kicker">${p.complete ? 'وصلت القمة' : 'التقدم في الكورس'}</p><h1>${Math.round(p.pct * 100)}%</h1></div></section>
      <div class="card chead" style="margin-top:12px">
        <div style="flex:1;min-width:0"><h2 style="margin:0">${esc(c.title)}</h2>
          <div class="hint">${p.done}/${p.total} درس · ${c.sections.length} قسم${p.secs ? ` · ${fmtHours(p.secsDone)} من ${fmtHours(p.secs)}` : ''}${c.url ? ` · <a href="${esc(c.url)}" target="_blank" rel="noopener" style="color:var(--glow)">افتح الكورس ${ico('link-out')}</a>` : ''}${c.type === 'local' && c.root ? ` · ${ico('folder')} ${esc(c.root)}` : ''}</div>
          <div class="row" style="margin-top:8px"><button class="btn ghost small" data-act="edit">${ico('edit')} تعديل</button>${c.type === 'local' && 'showDirectoryPicker' in window ? `<button class="btn ghost small" data-act="rescan">${ico('refresh')} إعادة فحص الفولدر</button>` : ''}</div></div></div>
      ${c.sections.map((s, si) => { const sd = s.lessons.filter(l => isDone(c.id, l.id)).length; const open = openSecs.has(s.id);
        return `<div class="card section ${open ? 'open' : ''} ${sd === s.lessons.length ? 'cleared' : ''}" data-sec="${s.id}">
          <div class="sec-h" data-toggle="${s.id}"><span class="arrow">${ico('back')}</span><b>${si + 1}. ${esc(s.title)}</b><small>${sd}/${s.lessons.length}</small></div>
          <div class="pbar" style="margin:0 16px 10px"><i style="width:${sd / s.lessons.length * 100}%"></i></div>
          <div class="lessons">${s.lessons.map(l => `<div class="lesson ${isDone(c.id, l.id) ? 'done' : ''}" data-l="${l.id}">
            <button class="chk" data-chk="${c.id}|${l.id}">${isDone(c.id, l.id) ? ico('check') : ''}</button>
            <span class="tt ${c.type === 'local' && l.path && 'showDirectoryPicker' in window ? 'playable' : ''}" data-video="${c.id}|${l.id}">${esc(l.title)}</span>
            <span class="xp">+${lessonXP(l)}</span><span class="dur">${fmtDur(l.dur)}</span></div>`).join('')}</div></div>`; }).join('')}`;
  } else if (tab === 'trophies') {
    const got = ACH.filter(a => a[4](st)).length;
    v.innerHTML = `<h2>الإنجازات <span class="sub">${got}/${ACH.length}</span></h2><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))">
      ${ACH.map(a => `<div class="card trophy ${a[4](st) ? 'got' : 'locked'}"><span class="ic">${ico(a[1])}</span><b>${a[2]}</b><small>${a[3]}</small></div>`).join('')}</div>
      <h2>الرتب</h2><div class="card hint">${RANKS.map((r, i) => `<span style="${st.lvl.rank === r ? 'color:var(--ice);font-weight:600' : ''}">لفل ${i * 5 + 1}: ${r}</span>`).join(' · ')}</div>`;
  } else if (tab === 'settings') {
    const last = +localStorage.getItem('joera.lastSync');
    v.innerHTML = `<h2>الإعدادات</h2>
      <div class="card"><label>اسمك</label><input type="text" id="setName" value="${esc(S.profile.name)}">
        <label>هدف XP اليومي</label><input type="number" id="setGoal" min="10" step="10" value="${S.profile.dailyGoal}">
        <label><input type="checkbox" id="setMute" ${FX.muted ? 'checked' : ''}> كتم الأصوات</label>
        <div class="row" style="margin-top:12px"><button class="btn" data-act="saveSettings">حفظ</button></div></div>
      <h2>التطبيق</h2>
      <div class="card"><div class="hint">${Install.standalone() ? 'JoEra شغال دلوقتي كتطبيق مستقل.' : Install.evt ? 'ثبّت JoEra كتطبيق: هيبقى له أيقونة وشباك لوحده من غير شريط المتصفح، وبيتحدث لوحده.' : 'لو زرار التثبيت مش ظاهر: افتح قايمة المتصفح (⋮) واختار Install app أو Add to Home screen.'}</div>
        ${Install.evt && !Install.standalone() ? `<div class="row" style="margin-top:12px"><button class="btn" data-act="install">${ico('download')} ثبّت التطبيق</button></div>` : ''}</div>
      <h2>Google Drive</h2>
      <div class="card"><div class="hint">الداتا بتتحفظ في <b>My Drive / claude / JoEra / joera-data.json</b> وبتتدمج تلقائي بين الكمبيوتر والموبايل.<br>آخر مزامنة: ${last ? new Date(last).toLocaleString('ar-EG') : 'لسه'}</div>
        <label>OAuth Client ID</label><input type="text" id="setClient" dir="ltr" placeholder="xxxx.apps.googleusercontent.com" value="${esc(Sync.clientId())}">
        <div class="row" style="margin-top:12px"><button class="btn" data-act="connect">${ico('sync')} اتصل وزامن دلوقتي</button></div></div>
      <h2>نسخة احتياطية</h2>
      <div class="card row"><button class="btn ghost" data-act="export">${ico('download')} تصدير JSON</button><button class="btn ghost" data-act="import">${ico('upload')} استيراد JSON</button></div>`;
  }
  mountScenes();
  if (keep) scrollTo({ top: y });
}

/* ---------------- Modals ---------------- */
function modal(html, wide) { $('#modalCard').className = 'modal-card' + (wide ? ' wide' : ''); $('#modalCard').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { const vid = $('#modalCard video'); if (vid) { vid.pause(); URL.revokeObjectURL(vid.src); } $('#modal').hidden = true; $('#modalCard').innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

let draft = null; // course being created
function addCourseModal(mode = 'local') {
  draft = { mode, sections: [], root: '', handle: null };
  const fsOk = 'showDirectoryPicker' in window;
  modal(`<h3>كورس جديد</h3>
    <div class="seg"><button data-mode="local" class="${mode === 'local' ? 'on' : ''}">${ico('folder')} من الجهاز</button><button data-mode="online" class="${mode === 'online' ? 'on' : ''}">${ico('globe')} أونلاين</button></div>
    <label>اسم الكورس</label><input type="text" id="cTitle" placeholder="هيتملى تلقائي من الفولدر">
    ${mode === 'local' ? `<div class="hint" style="margin-top:10px">اختار فولدر الكورس: كل فولدر جوه هيبقى <b>قسم</b> وكل فيديو هيبقى <b>درس</b> (وهيقرا مدة كل فيديو).${fsOk ? '' : '<br>المتصفح ده مش بيدعم تشغيل الفيديو من جوه التطبيق — هيتسجل الهيكل بس.'}</div>
      <div class="row" style="margin-top:10px"><button class="btn" data-act="pick">${ico('folder')} اختار الفولدر</button><span class="hint" id="scanMsg"></span></div>`
    : `<label>لينك الكورس (اختياري)</label><input type="url" id="cUrl" dir="ltr" placeholder="https://www.udemy.com/course/...">
      <label>محتوى الكورس — انسخه من صفحة الكورس والصقه هنا</label>
      <textarea id="cText" placeholder="Section 1: Introduction&#10;Welcome to the course 3:20&#10;Setup 12:05&#10;Section 2: Basics&#10;..."></textarea>
      <div class="hint">أي سطر بيبدأ بـ Section / Module / Week / القسم / # أو بينتهي بـ : بيبقى قسم، والباقي دروس. المدد زي 12:05 بتتقري تلقائي.</div>
      <label>أو عدد دروس بس (لو مش عايز تلصق)</label><input type="number" id="cCount" min="1" placeholder="مثلاً 40">`}
    <div class="preview" id="cPrev" hidden></div>
    <div class="row" style="margin-top:14px"><button class="btn" data-act="create">${ico('plus')} ضيف الكورس</button><button class="btn ghost" data-act="close">إلغاء</button></div>`);
  const t = $('#cText'); if (t) t.oninput = () => { draft.sections = parseCurriculum(t.value); preview(); };
}
function preview() {
  const p = $('#cPrev'); if (!p) return; const n = draft.sections.reduce((a, s) => a + s.lessons.length, 0);
  p.hidden = !n; p.innerHTML = `<b>${draft.sections.length} قسم · ${n} درس</b><br>` + draft.sections.slice(0, 30).map(s => `• ${esc(s.title)} <span class="hint">(${s.lessons.length})</span>`).join('<br>');
}
async function pickFolder() {
  const msg = $('#scanMsg');
  try {
    let entries, root;
    if ('showDirectoryPicker' in window) { const h = await showDirectoryPicker({ id: 'joera', mode: 'read' }); draft.handle = h; root = h.name; msg.textContent = 'بيقرا الفولدر...'; entries = await walkHandle(h); }
    else { $('#dirInput').value = ''; $('#dirInput').click(); return; }
    await finishScan(root, entries);
  } catch (e) { if (e.name !== 'AbortError') { msg.textContent = e.message; } }
}
$('#dirInput').addEventListener('change', async e => { const { root, entries } = entriesFromInput(e.target.files); await finishScan(root, entries); });
async function finishScan(root, entries) {
  const msg = $('#scanMsg');
  if (!entries.length) { msg.textContent = 'مفيش فيديوهات في الفولدر ده'; return; }
  await readDurations(entries, (d, n) => msg.textContent = `⏱️ قراءة المدد ${d}/${n}`);
  draft.sections = buildSections(entries); draft.root = root; msg.textContent = `${entries.length} فيديو جاهز`;
  const ti = $('#cTitle'); if (ti && !ti.value) ti.value = cleanTitle(root); preview();
}
async function createCourse() {
  if (draft.mode === 'online' && !draft.sections.length) { const n = +$('#cCount').value; if (n > 0) draft.sections = [{ id: hash('s:main'), title: 'الدروس', lessons: Array.from({ length: n }, (_, i) => ({ id: hash('l' + i), title: `درس ${i + 1}`, dur: 0 })) }]; }
  const title = $('#cTitle').value.trim();
  if (!draft.sections.length) { $('#modalCard').classList.add('shake'); setTimeout(() => $('#modalCard').classList.remove('shake'), 400); return toast('alert', 'مفيش دروس لسه'); }
  if (!title) { $('#cTitle').focus(); return toast('alert', 'اكتب اسم الكورس'); }
  const c = { id: uid(), title, type: draft.mode, url: $('#cUrl')?.value.trim() || '', root: draft.root, emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)], sections: draft.sections, createdAt: now(), updatedAt: now() };
  S.courses.push(c); save(); if (draft.handle) await IDB.set('dir:' + c.id, draft.handle);
  closeModal(); FX.bonus(); FX.burst(innerWidth / 2, innerHeight / 2, 70); toast('peak', 'كورس جديد اتضاف', `${c.sections.length} قسم`); go('course', c.id);
}
function editModal(c) {
  modal(`<h3>تعديل الكورس</h3><label>الاسم</label><input type="text" id="eTitle" value="${esc(c.title)}">
    <label>اللينك</label><input type="url" id="eUrl" dir="ltr" value="${esc(c.url || '')}">
    <div class="row" style="margin-top:14px"><button class="btn" data-act="saveEdit">حفظ</button><button class="btn ghost" data-act="close">إلغاء</button><span class="spacer"></span><button class="btn danger small" data-act="delete">${ico('trash')} حذف</button></div>`);
  $('#modalCard').dataset.emoji = c.emoji;
}
async function playLesson(cid, lid) {
  const c = S.courses.find(x => x.id === cid); const l = c?.sections.flatMap(s => s.lessons).find(x => x.id === lid); if (!l?.path) return;
  const h = await getDirHandle(cid); if (!h) return toast('folder', 'محتاج إذن للفولدر', 'دوس "إعادة فحص الفولدر" واختاره تاني');
  try {
    let d = h; const parts = l.path.split('/'); const name = parts.pop(); for (const p of parts) d = await d.getDirectoryHandle(p);
    const file = await (await d.getFileHandle(name)).getFile(); const url = URL.createObjectURL(file);
    modal(`<h3>${esc(l.title)}</h3><video src="${url}" controls autoplay></video><div class="hint" style="margin-top:8px">هيتعلم خلصان أوتوماتيك لما توصل 90%</div>
      <div class="row" style="margin-top:10px"><button class="btn" data-act="markPlayed">${ico('check')} خلصته</button><button class="btn ghost" data-act="close">قفل</button></div>`, true);
    const v = $('#modalCard video'); let marked = false;
    $('#modalCard').dataset.key = cid + '|' + lid;
    v.ontimeupdate = () => { if (!marked && v.duration && v.currentTime / v.duration >= .9) { marked = true; toggleLesson(cid, lid, null, true); } };
  } catch (e) { toast('alert', 'مش لاقي الفيديو', e.message); }
}
async function rescan(c) {
  try {
    const h = await showDirectoryPicker({ id: 'joera', mode: 'read' }); toast('refresh', 'بيفحص الفولدر...');
    const entries = await walkHandle(h); await readDurations(entries);
    c.sections = buildSections(entries); c.root = h.name; c.updatedAt = now(); await IDB.set('dir:' + c.id, h); save(); render(true); toast('refresh', 'الكورس اتحدث', `${entries.length} فيديو`);
  } catch (e) { if (e.name !== 'AbortError') toast('alert', e.message); }
}

/* ---------------- Events ---------------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-tab],[data-open],[data-act],[data-chk],[data-play],[data-toggle],[data-mode],[data-video],[data-emoji]'); if (!t) return;
  const d = t.dataset; const c = S.courses.find(x => x.id === openCourse);
  if (d.tab) go(d.tab);
  else if (d.chk || d.play) { const [cid, lid] = (d.chk || d.play).split('|'); toggleLesson(cid, lid, e); const row = $(`[data-l="${lid}"]`); row?.classList.add('just'); }
  else if (d.open) go('course', d.open);
  else if (d.toggle) { openSecs.has(d.toggle) ? openSecs.delete(d.toggle) : openSecs.add(d.toggle); t.parentElement.classList.toggle('open'); }
  else if (d.mode) addCourseModal(d.mode);
  else if (d.video) { if (t.classList.contains('playable')) playLesson(...d.video.split('|')); }
  else if (d.emoji) { $$('[data-emoji]').forEach(b => b.style.borderColor = ''); t.style.borderColor = 'var(--gold)'; $('#modalCard').dataset.emoji = d.emoji; }
  else switch (d.act) {
    case 'add': addCourseModal(); break;
    case 'close': closeModal(); break;
    case 'pick': pickFolder(); break;
    case 'create': createCourse(); break;
    case 'back': openSecs.clear(); go('courses'); break;
    case 'edit': editModal(c); break;
    case 'rescan': rescan(c); break;
    case 'saveEdit': c.title = $('#eTitle').value.trim() || c.title; c.url = $('#eUrl').value.trim(); c.emoji = $('#modalCard').dataset.emoji; c.updatedAt = now(); save(); closeModal(); render(true); break;
    case 'delete': if (confirm('متأكد إنك عايز تحذف الكورس؟')) { c.deleted = true; c.updatedAt = now(); save(); closeModal(); go('courses'); } break;
    case 'markPlayed': { const [cid, lid] = $('#modalCard').dataset.key.split('|'); closeModal(); toggleLesson(cid, lid, e, true); break; }
    case 'saveSettings': S.profile = { name: $('#setName').value.trim() || 'Jo', dailyGoal: Math.max(10, +$('#setGoal').value || 60), t: now() }; FX.muted = $('#setMute').checked; localStorage.setItem('joera.mute', FX.muted ? '1' : '0'); save(); renderHUD(); toast('check', 'اتحفظ'); break;
    case 'connect': localStorage.setItem('joera.clientId', $('#setClient').value.trim()); Sync.token = null; Sync.run(true); break;
    case 'install': Install.run(); break;
    case 'export': { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' })); a.download = `joera-backup-${dayKey(now())}.json`; a.click(); break; }
    case 'import': { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { S = merge(S, JSON.parse(await i.files[0].text())); save(); renderHUD(); render(); toast('check', 'اتدمجت النسخة'); } catch (er) { toast('alert', er.message); } }; i.click(); break; }
  }
});
$('#syncBtn').onclick = () => Sync.run(true);

/* ---------------- Install as an app (Chrome / Edge / Android) ---------------- */
const Install = {
  evt: null,
  standalone: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  async run() { if (!this.evt) return; this.evt.prompt(); const r = await this.evt.userChoice; if (r.outcome === 'accepted') this.evt = null; this.sync(); },
  sync() { $('#installBtn').hidden = !this.evt || this.standalone(); if (tab === 'settings') render(true); },
};
addEventListener('beforeinstallprompt', e => { e.preventDefault(); Install.evt = e; Install.sync(); });
addEventListener('appinstalled', () => { Install.evt = null; Install.sync(); toast('check', 'JoEra اتثبت كتطبيق', 'افتحه من الأيقونة على الشاشة'); });
$('#installBtn').onclick = () => Install.run();
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && localStorage.getItem('joera.linked')) Sync.run(false); });

/* ---------------- Boot ---------------- */
renderHUD(); render();
Sync.status('off', Sync.clientId() ? 'دوس للمزامنة' : 'Drive مش متوصل');
if (localStorage.getItem('joera.linked')) window.addEventListener('load', () => setTimeout(() => Sync.run(false), 800));
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
