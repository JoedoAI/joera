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
const fmtHours = s => s >= 3600 ? (s / 3600).toFixed(1) + ' h' : Math.round(s / 60) + ' min';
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
const RANKS = ['Novice', 'Explorer', 'Apprentice', 'Warrior', 'Knight', 'Expert', 'Champion', 'Legend', 'Titan', 'Sage'];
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
  ['first', 'target', 'First step', 'Finish your first lesson', s => s.lessons >= 1],
  ['l10', 'book', 'Eager reader', '10 lessons', s => s.lessons >= 10],
  ['l50', 'book', 'Learning machine', '50 lessons', s => s.lessons >= 50],
  ['l100', 'book', 'Century', '100 lessons', s => s.lessons >= 100],
  ['l500', 'courses', 'Walking library', '500 lessons', s => s.lessons >= 500],
  ['sec1', 'key', 'Door opener', 'Finish your first section', s => s.sectionsDone >= 1],
  ['sec10', 'layers', 'Section conqueror', '10 sections', s => s.sectionsDone >= 10],
  ['c1', 'crown', 'Boss defeated', 'Finish a whole course', s => s.coursesDone >= 1],
  ['c5', 'peak', 'Dragon slayer', '5 courses', s => s.coursesDone >= 5],
  ['st3', 'flame', 'Spark', '3-day streak', s => s.best >= 3],
  ['st7', 'flame', 'Week on fire', '7-day streak', s => s.best >= 7],
  ['st30', 'flame', 'Volcano', '30-day streak', s => s.best >= 30],
  ['h10', 'clock', '10 hours', '10 hours of video', s => s.secs >= 36000],
  ['h100', 'clock', 'Time master', '100 hours of video', s => s.secs >= 360000],
  ['combo', 'bolt', 'Combo', '5 lessons in a day', s => s.maxLessonsDay >= 5],
  ['beast', 'bolt', 'Beast', '15 lessons in a day', s => s.maxLessonsDay >= 15],
  ['owl', 'moon', 'Night owl', 'A lesson after midnight', s => s.night >= 1],
  ['bird', 'sunrise', 'Early bird', 'A lesson before 8 am', s => s.early >= 1],
  ['lv5', 'star', 'Level 5', 'Reach level 5', s => s.lvl.L >= 5],
  ['lv10', 'star', 'Level 10', 'Reach level 10', s => s.lvl.L >= 10],
  ['lv25', 'star', 'Level 25', 'Reach level 25', s => s.lvl.L >= 25],
  ['col', 'layers', 'Collector', 'Add 5 courses', s => s.courses >= 5],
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
  float(x, y, text) { const el = document.createElement('div'); el.className = 'floater'; el.textContent = text; el.style.left = x / (window.UI_ZOOM || 1) + 'px'; el.style.top = y / (window.UI_ZOOM || 1) + 'px'; document.body.append(el); setTimeout(() => el.remove(), 1200); },
};
function toast(ic, title, sub = '', onClick) { const el = document.createElement('div'); el.className = 'toast' + (onClick ? ' act' : ''); el.innerHTML = `<span class="ic">${ico(ic)}</span><div>${esc(title)}<small>${esc(sub)}</small></div>`; if (onClick) el.onclick = () => { el.remove(); onClick(); }; $('#toasts').append(el); setTimeout(() => el.remove(), onClick ? 15000 : 3700); }
function levelUp(lvl) {
  FX.fanfare(); FX.rain(); $('#lvlBadge').classList.add('pop'); setTimeout(() => $('#lvlBadge').classList.remove('pop'), 800);
  const el = document.createElement('div'); el.className = 'levelup';
  el.innerHTML = `<canvas></canvas><div class="box"><p>LEVEL UP</p><div class="lv">${lvl.L}</div><h1>${esc(lvl.rank)}</h1><small>Tap anywhere to continue</small></div>`;
  document.body.append(el); const sc = Plexus.scene($('canvas', el), { shape: 'arrows', seed: lvl.L });
  const close = () => { sc.destroy(); el.remove(); }; el.onclick = close; setTimeout(close, 5200);
}

/* ---------------- Progress actions ---------------- */
function toggleLesson(cid, lid, ev, force) { setLessons(cid, [lid], force ?? !isDone(cid, lid), ev); }
// Mark many lessons at once (a whole section or course): one save, one round of rewards.
function setLessons(cid, lids, val, ev) {
  const todo = lids.filter(lid => isDone(cid, lid) !== val); if (!todo.length) return;
  const before = stats(), t = now();
  todo.forEach(lid => S.done[cid + ':' + lid] = { v: val, t }); save();
  const after = stats();
  const x = ev?.clientX ?? innerWidth / 2, y = ev?.clientY ?? innerHeight / 2;
  if (val) {
    FX.ding(); FX.burst(x, y, todo.length > 1 ? 60 : 26); FX.float(x - 20, y - 20, `+${after.xp - before.xp} XP`);
    if (after.sectionsDone > before.sectionsDone) { setTimeout(() => { FX.bonus(); FX.burst(innerWidth / 2, innerHeight / 3, 80); toast('key', 'Section complete', `+${SECTION_BONUS} XP bonus`); }, 250); }
    if (after.coursesDone > before.coursesDone) { setTimeout(() => { FX.rain(); FX.fanfare(); toast('crown', 'Summit reached: course complete', `+${COURSE_BONUS} XP`); }, 600); }
    if (after.lvl.L > before.lvl.L) setTimeout(() => levelUp(after.lvl), 900);
    if (before.today < S.profile.dailyGoal && after.today >= S.profile.dailyGoal) setTimeout(() => toast('target', 'Daily goal reached', 'Streak safe'), 1200);
    const had = new Set(ACH.filter(a => a[4](before)).map(a => a[0]));
    ACH.filter(a => !had.has(a[0]) && a[4](after)).forEach((a, i) => setTimeout(() => { FX.bonus(); toast(a[1], 'Achievement unlocked: ' + a[2], a[3]); }, 1500 + i * 700));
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
    const parts = e.path.split('/'); const name = parts.pop(); const sec = parts.join(' / ') || 'Lessons';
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
    if (!cur) { cur = { id: hash('s:0main'), title: 'Lessons', lessons: [] }; sections.push(cur); }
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
    if (this.busy) return; this.busy = true; this.status('spin', 'Syncing...');
    try {
      await this.auth(interactive); const id = await this.locate();
      const remote = JSON.parse((await this.api(`/drive/v3/files/${id}?alt=media`, { raw: true })) || '{}');
      const merged = merge(S, Object.assign(blank(), remote)); const changedLocal = JSON.stringify(merged) !== JSON.stringify(S);
      S = merged; localStorage.setItem(STORE, JSON.stringify(S));
      await this.api(`/upload/drive/v3/files/${id}?uploadType=multipart`, this.multipart({}, S, 'PATCH'));
      localStorage.setItem('joera.lastSync', now()); this.status('ok', 'Synced ' + new Date().toLocaleTimeString('en-GB'));
      if (changedLocal) { renderHUD(); render(true); }
    } catch (e) {
      console.warn('sync', e);
      if (e.message === 'noclient') this.status('off', 'Drive not connected: open Settings');
      else this.status('err', 'Failed: ' + e.message);
      if (interactive && e.message === 'noclient') { go('settings'); toast('cloud', 'Add your Client ID first', 'In Settings'); }
    } finally { this.busy = false; }
  },
  schedule() { clearTimeout(this.timer); if (localStorage.getItem('joera.linked')) this.timer = setTimeout(() => this.run(false), 2500); },
};

/* ---------------- Rendering ---------------- */
let tab = 'home', openCourse = null;

function renderHUD(st = stats()) {
  const { lvl } = st;
  $('#lvlNum').textContent = lvl.L; $('#rankName').textContent = lvl.rank;
  $('#xpText').textContent = `${lvl.rest} / ${lvl.need} XP`; $('#xpFill').style.width = (lvl.rest / lvl.need * 100) + '%';
  $('#streakNum').textContent = st.streak; $('#streakChip').classList.toggle('off', !st.today);
  const g = Math.min(1, st.today / S.profile.dailyGoal); $('#goalRing').style.strokeDashoffset = 94.25 * (1 - g); $('#goalText').textContent = st.today;
}

function go(t, cid) { tab = t; openCourse = cid ?? null; $$('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === t || (t === 'course' && b.dataset.tab === 'courses'))); render(); }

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

function deleteCourse(id) {
  const c = S.courses.find(x => x.id === id); if (!c) return;
  if (!confirm(`Delete "${c.title}"?\n\nIt disappears from JoEra on all your devices. The XP you already earned stays.`)) return;
  c.deleted = true; c.updatedAt = now(); save();
  if (openCourse === id || tab === 'course') go('courses'); else render(true);
}

function courseCard(c, p) {
  return `<div class="card clickable ccard ${p.complete ? 'done' : ''}" data-open="${c.id}">
    <button class="cdel" data-del="${c.id}" title="Delete course" aria-label="Delete ${esc(c.title)}">${ico('trash')}</button>
    ${sceneTag('c-' + c.id, p.pct, 'class="peak" data-still')}<span class="pct">${Math.round(p.pct * 100)}%</span>
    <h3>${esc(c.title)}</h3><div class="meta">${ico(c.type === 'local' ? 'folder' : 'globe')} ${p.done} of ${p.total} lesson${p.total === 1 ? '' : 's'}${p.secs ? ' · ' + fmtHours(p.secs) : ''}</div>
    <div class="pbar"><i style="width:${p.pct * 100}%"></i></div></div>`;
}

function heatmap(st) {
  const cells = []; const d = new Date(); d.setDate(d.getDate() - (7 * 20 - 1) - d.getDay());
  const max = Math.max(30, st.maxDay);
  for (let i = 0; i < 7 * 21; i++) { const k = dayKey(d); const v = st.day[k] || 0; const lv = !v ? 0 : v < max * .25 ? 1 : v < max * .5 ? 2 : v < max * .8 ? 3 : 4; if (d <= new Date()) cells.push(`<i class="l${lv}" title="${k}: ${v} XP"></i>`); d.setDate(d.getDate() + 1); }
  return `<div class="heat">${cells.join('')}</div>`;
}

/* Every page fills the window exactly: no scrolling. Lists that can grow (courses, lessons) are split into pages sized to the space. */
const pages = {}, curSec = {};
const pager = (key, n, p) => n > 1 ? `<div class="pager"><button class="pg" data-page="${key}|-1" ${p ? '' : 'disabled'} aria-label="Previous page">${ico('back')}</button><span>${p + 1} / ${n}</span><button class="pg fwd" data-page="${key}|1" ${p < n - 1 ? '' : 'disabled'} aria-label="Next page">${ico('back')}</button></div>` : '';
function paged(el, items, key, minW, minH, gap = 12, maxH = 1e4, tight = true) {
  const W = el.clientWidth, H = el.clientHeight;
  const colsFit = Math.max(1, Math.floor((W + gap) / (minW + gap))), rowsFit = Math.max(1, Math.floor((H + gap) / (minH + gap)));
  // use as few columns as the list needs, and don't stretch rows past maxH: short lists stay compact instead of spreading out
  const cols = tight ? Math.min(colsFit, Math.max(1, Math.ceil(items.length / rowsFit))) : colsFit, rows = Math.min(rowsFit, Math.max(1, Math.ceil(items.length / cols))), per = cols * rowsFit;
  const n = Math.max(1, Math.ceil(items.length / per)), p = Math.min(pages[key] || 0, n - 1); pages[key] = p;
  el.style.gridTemplateColumns = `repeat(${cols},minmax(0,1fr))`; el.style.gridTemplateRows = `repeat(${items.length > per ? rowsFit : rows},minmax(0,${maxH}px))`; el.style.alignContent = 'start';
  el.innerHTML = items.slice(p * per, p * per + per).join('');
  return { n, p };
}
function fitAll(items, el, ratio = 1.4, minH = 56, gap = 10) { // choose the grid that shows every item as large as possible
  const W = el.clientWidth, H = el.clientHeight, n = items.length; let best = null;
  for (let cols = 1; cols <= n; cols++) { const rows = Math.ceil(n / cols), tw = (W - gap * (cols - 1)) / cols, th = (H - gap * (rows - 1)) / rows; const s = Math.min(tw / ratio, th); if (th >= minH * .6 && (!best || s > best.s)) best = { cols, rows, s }; }
  best ||= { cols: Math.ceil(Math.sqrt(n)), rows: Math.ceil(n / Math.ceil(Math.sqrt(n))) };
  // tiles never grow past a comfortable size: the grid centres instead of stretching into empty boxes
  const tw = Math.min((W - gap * (best.cols - 1)) / best.cols, 230), th = Math.min((H - gap * (best.rows - 1)) / best.rows, 150);
  el.style.gridTemplateColumns = `repeat(${best.cols},${tw}px)`; el.style.gridTemplateRows = `repeat(${best.rows},${th}px)`; el.innerHTML = items.join('');
}
const IS_PC = !matchMedia('(pointer: coarse)').matches && /Windows/.test(navigator.userAgent);
const lessonRow = (c, l) => `<div class="lesson ${isDone(c.id, l.id) ? 'done' : ''}" data-l="${l.id}">
  <button class="chk" data-chk="${c.id}|${l.id}" aria-label="Mark as done">${isDone(c.id, l.id) ? ico('check') : ''}</button>
  <span class="tt ${c.type === 'local' && l.path && 'showDirectoryPicker' in window ? 'playable' : ''}" data-video="${c.id}|${l.id}" title="${esc(l.title)}">${esc(l.title)}</span>
  ${c.type === 'local' && l.path && IS_PC ? `<button class="lplay" data-ext="${c.id}|${l.id}" title="Open in your media player" aria-label="Play ${esc(l.title)}">${ico('play')}</button>` : ''}<span class="xp">+${lessonXP(l)}</span><span class="dur">${fmtDur(l.dur)}</span></div>`;

function render() {
  const st = stats(), v = $('#view'); v.style.zoom = '';
  if (tab === 'home') {
    const active = liveCourses().filter(c => !st.per[c.id].complete && st.per[c.id].total);
    const hour = new Date().getHours(), greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    v.innerHTML = `<div class="page home">
      <section class="scene">${sceneTag('hero', st.lvl.rest / st.lvl.need)}<div class="scene-text"><p class="kicker">${greet}, ${esc(S.profile.name)}</p>
        <h1>Road to level ${st.lvl.L + 1}</h1><p class="sub">${st.lvl.need - st.lvl.rest} XP to the summit. ${st.today >= S.profile.dailyGoal ? 'Daily goal reached.' : `${S.profile.dailyGoal - st.today} XP left for today's goal.`}</p></div></section>
      <aside class="card summit">
        <div class="lvlblock"><div class="lvl-badge"><span class="lvl-num">${st.lvl.L}</span></div><div><small>Level ${st.lvl.L}</small><b>${st.lvl.rank}</b></div><span class="spacer"></span><span class="xpline">${st.lvl.rest}<small> / ${st.lvl.need} XP</small></span></div>
        <div class="pbar"><i style="width:${st.lvl.rest / st.lvl.need * 100}%"></i></div>
        <div class="goalblock"><div class="goal big"><svg viewBox="0 0 36 36"><circle class="goal-bg" cx="18" cy="18" r="15"/><circle class="goal-fg" cx="18" cy="18" r="15" style="stroke-dashoffset:${94.25 * (1 - Math.min(1, st.today / S.profile.dailyGoal))}"/></svg><span>${Math.round(Math.min(1, st.today / S.profile.dailyGoal) * 100)}%</span></div>
          <div><small>Today</small><b>${st.today} <em>/ ${S.profile.dailyGoal} XP</em></b><small>${st.streak ? `${st.streak}-day streak` : 'Start a streak today'}</small></div></div>
        ${liveCourses().length ? `<div class="mycourses"><small>Your courses</small>${liveCourses().map(c => [c, st.per[c.id]]).filter(([, p]) => p.total).sort((x, y) => (y[1].complete ? -1 : y[1].pct) - (x[1].complete ? -1 : x[1].pct)).slice(0, 4).map(([c, p]) => `<div class="mc clickable" data-open="${c.id}"><span>${esc(c.title)}</span><b>${Math.round(p.pct * 100)}%</b><div class="pbar"><i style="width:${p.pct * 100}%"></i></div></div>`).join('')}</div>` : ''}
        <dl class="kv"><div><dt>Total XP</dt><dd>${st.xp}</dd></div><div><dt>Lessons done</dt><dd>${st.lessons}</dd></div><div><dt>Time learned</dt><dd>${fmtHours(st.secs)}</dd></div><div><dt>Best streak</dt><dd>${st.best} <em>day${st.best === 1 ? '' : 's'}</em></dd></div></dl>
      </aside>
      <div class="nextwrap"><h2>Pick up where you left off ${active.length > 1 ? `<span class="sub">${active.length} active</span>` : ''}</h2>
        ${active.length ? `<div class="nextrow" data-items="${active.length}">${active.map(c => { const n = nextLesson(c); return `<div class="card next"><button class="play" data-play="${c.id}|${n.l.id}" title="Mark as done">${ico('check')}</button><div class="t clickable" data-open="${c.id}" title="${esc(n.s.title)}"><small class="kick">${esc(c.title)}</small><b>${esc(n.l.title)}</b><small class="sec">Section ${c.sections.indexOf(n.s) + 1} of ${c.sections.length} · ${esc(n.s.title.split(' / ').pop())}</small><div class="prow"><div class="pbar"><i style="width:${st.per[c.id].pct * 100}%"></i></div><span>${Math.round(st.per[c.id].pct * 100)}%</span></div></div></div>`; }).join('')}</div>`
        : `<div class="card empty"><span>${ico('peak')} No active course yet.</span><button class="btn small" data-act="add">${ico('plus')} Add course</button></div>`}</div>
      <div class="heatwrap"><h2>Activity <span class="sub">last 20 weeks</span></h2><div class="card">${heatmap(st)}</div></div></div>`;
    const nr = $('.nextrow', v); if (nr) { const cols = Math.max(1, Math.floor((nr.clientWidth + 12) / 272)); [...nr.children].forEach((el, i) => { if (i >= cols) el.remove(); }); nr.style.gridTemplateColumns = `repeat(${Math.min(cols, nr.children.length)},minmax(0,1fr))`; }
  } else if (tab === 'courses') {
    const cs = liveCourses();
    v.innerHTML = `<div class="page"><div class="phead"><h2>Courses <span class="sub">${cs.length}</span></h2><span class="spacer"></span><span id="pgSlot"></span><button class="btn small" data-act="add">${ico('plus')} New course</button></div>
      ${cs.length ? '<div class="fill cgrid"></div>' : `<div class="card empty fill"><span>${ico('layers')} No courses yet.</span><button class="btn small" data-act="add">${ico('plus')} Add your first course</button></div>`}</div>`;
    if (cs.length) { const r = paged($('.cgrid', v), [...cs.map(c => courseCard(c, st.per[c.id])), `<button class="card addcard" data-act="add">${ico('plus')}<span>Add a course</span><small>From a folder on this computer, or paste an online course outline</small></button>`], 'courses', 250, 190, 14, 280, false); $('#pgSlot').innerHTML = pager('courses', r.n, r.p); }
  } else if (tab === 'course') {
    const c = S.courses.find(x => x.id === openCourse); if (!c) return go('courses');
    const p = st.per[c.id]; if (!c.sections.length) return go('courses');
    if (curSec[c.id] == null) { const n = nextLesson(c); curSec[c.id] = n ? c.sections.indexOf(n.s) : 0; }
    const si = curSec[c.id] = Math.min(curSec[c.id], c.sections.length - 1), s = c.sections[si], sd = s.lessons.filter(l => isDone(c.id, l.id)).length;
    const secDone = x => x.lessons.filter(l => isDone(c.id, l.id)).length, sAll = sd === s.lessons.length;
    const secMin = x => x.lessons.reduce((m, l) => m + (l.dur || 0), 0);
    v.innerHTML = `<div class="page cview">
      <section class="scene chero">${sceneTag('c-' + c.id, p.pct)}
        <div class="chero-in">
          <div class="ctools"><button class="btn ghost small" data-act="back">${ico('back')} Courses</button><span class="spacer"></span>
            <button class="btn ghost small" data-act="edit">${ico('edit')} Edit</button>${c.type === 'local' && 'showDirectoryPicker' in window ? `<button class="btn ghost small" data-act="rescan" title="Rescan folder">${ico('refresh')}</button>` : ''}<button class="btn ghost small danger-ghost" data-del="${c.id}" title="Delete course">${ico('trash')} Delete</button></div>
          <div class="chead"><div class="cpct">${Math.round(p.pct * 100)}<small>%</small></div>
            <div class="ctitle"><p class="kicker">${p.complete ? 'Summit reached' : 'Course progress'}</p><h1 title="${esc(c.title)}">${esc(c.title)}</h1>
              <div class="hint">${p.done} of ${p.total} lessons · ${c.sections.length} section${c.sections.length === 1 ? '' : 's'}${p.secs ? ` · ${fmtHours(p.secsDone)} of ${fmtHours(p.secs)}` : ''}${c.url ? ` · <a href="${esc(c.url)}" target="_blank" rel="noopener">Open course ${ico('link-out')}</a>` : ''}</div></div></div>
          <div class="cbar"><div class="pbar"><i style="width:${p.pct * 100}%"></i></div>
            <button class="btn small ${p.complete ? 'ghost' : ''}" data-act="courseDone">${ico(p.complete ? 'undo' : 'check')} ${p.complete ? 'Mark course not done' : 'Mark course complete'}</button></div>
        </div></section>
      <div class="cbody">
        <div class="card secs"><div class="ph"><b>Sections</b><span class="hint">${c.sections.filter(x => secDone(x) === x.lessons.length).length}/${c.sections.length} cleared</span></div><div class="fill seclist"></div><div id="pgSecs" class="pgfoot"></div></div>
        <div class="card lpane">
          <div class="lhead"><button class="pg" data-secstep="-1" ${si ? '' : 'disabled'} aria-label="Previous section">${ico('back')}</button>
            <div class="st"><small>Section ${si + 1} of ${c.sections.length} · ${sd}/${s.lessons.length} done</small><b title="${esc(s.title)}">${esc(s.title)}</b></div>
            <button class="pg fwd" data-secstep="1" ${si < c.sections.length - 1 ? '' : 'disabled'} aria-label="Next section">${ico('back')}</button></div>
          <div class="lbar"><div class="pbar"><i style="width:${sd / s.lessons.length * 100}%"></i></div>
            <button class="btn small ${sAll ? 'ghost' : ''}" data-secdone="${si}">${ico(sAll ? 'undo' : 'check')} ${sAll ? 'Mark section not done' : 'Mark section done'}</button></div>
          <div class="fill lgrid"></div><div id="pgSlot" class="pgfoot"></div>
        </div>
      </div></div>`;
    const secRow = (x, i) => { const n = secDone(x), all = n === x.lessons.length, m = secMin(x);
      return `<div class="secrow ${i === si ? 'on' : ''} ${all ? 'clr' : ''}" data-secgo="${i}" role="button" tabindex="0">
        <button class="chk" data-secdone="${i}" aria-label="${all ? 'Mark section not done' : 'Mark section done'}" title="${all ? 'Mark section not done' : 'Mark whole section done'}">${all ? ico('check') : ''}</button>
        <span class="sx"><b title="${esc(x.title)}">${/^\d/.test(x.title) ? '' : i + 1 + '. '}${esc(x.title)}</b><small>${n}/${x.lessons.length} lessons${m ? ' · ' + fmtDur(m) : ''}</small><i class="mini"><i style="width:${n / x.lessons.length * 100}%"></i></i></span></div>`; };
    const sk = 's-' + c.id; if (pages[sk] == null) pages[sk] = 0;
    const rs = paged($('.seclist', v), c.sections.map(secRow), sk, 200, 62, 6, 76); $('#pgSecs').innerHTML = pager(sk, rs.n, rs.p);
    const key = 'l-' + c.id + '-' + si, r = paged($('.lgrid', v), s.lessons.map(l => lessonRow(c, l)), key, 300, 44, 0, 52); $('#pgSlot').innerHTML = pager(key, r.n, r.p);
  } else if (tab === 'trophies') {
    const got = ACH.filter(a => a[4](st)).length, nextR = RANKS[Math.min(RANKS.length - 1, RANKS.indexOf(st.lvl.rank) + 1)];
    v.innerHTML = `<div class="page"><div class="phead"><h2>Achievements <span class="sub">${got}/${ACH.length}</span></h2><span class="spacer"></span>
      <span class="hint">Rank <b style="color:var(--ice)">${st.lvl.rank}</b>${nextR !== st.lvl.rank ? ` · next: ${nextR} at level ${(RANKS.indexOf(nextR)) * 5 + 1}` : ''}</span></div><div class="fill tgrid"></div></div>`;
    fitAll([...ACH].sort((x, y) => y[4](st) - x[4](st)).map(a => `<div class="card trophy ${a[4](st) ? 'got' : 'locked'}" title="${a[3]}"><span class="ic">${ico(a[1])}</span><b>${a[2]}</b><small>${a[3]}</small></div>`), $('.tgrid', v), 1.3, 60, 10);
  } else if (tab === 'settings') {
    const last = +localStorage.getItem('joera.lastSync');
    v.innerHTML = `<div class="page"><div class="phead"><h2>Settings</h2></div><div class="fill sgrid">
      <div class="card"><h3>Profile</h3><label>Your name</label><input type="text" id="setName" value="${esc(S.profile.name)}">
        <label>Daily XP goal</label><input type="number" id="setGoal" min="10" step="10" value="${S.profile.dailyGoal}">
        <label class="inline"><input type="checkbox" id="setMute" ${FX.muted ? 'checked' : ''}> Mute sounds</label>
        <div class="row"><button class="btn small" data-act="saveSettings">Save</button></div></div>
      <div class="card"><h3>Google Drive</h3><div class="hint">Saved to <b>My Drive / claude / JoEra</b>, merged between desktop and phone.<br>Last sync: ${last ? new Date(last).toLocaleString('en-GB') : 'never'}</div>
        <label>OAuth Client ID</label><input type="text" id="setClient" dir="ltr" placeholder="xxxx.apps.googleusercontent.com" value="${esc(Sync.clientId())}">
        <div class="row"><button class="btn small" data-act="connect">${ico('sync')} Sync now</button></div></div>
      <div class="card"><h3>App</h3><div class="hint">${Install.standalone() ? 'JoEra is running as a standalone app.' : Install.evt ? 'Install JoEra to give it its own icon and window.' : 'To install: browser menu (⋮) → Install app.'}</div>
        ${Install.evt && !Install.standalone() ? `<div class="row"><button class="btn small" data-act="install">${ico('download')} Install app</button></div>` : ''}</div>
      <div class="card"><h3>Backup</h3><div class="hint">A JSON copy of everything, to keep or to move.</div><div class="row"><button class="btn ghost small" data-act="export">${ico('download')} Export</button><button class="btn ghost small" data-act="import">${ico('upload')} Import</button></div></div>
    </div></div>`;
  }
  mountScenes();
  // safety net: if a page still doesn't fit (very small windows), shrink it instead of scrolling
  const over = v.scrollHeight / v.clientHeight; if (over > 1.01) v.style.zoom = Math.max(.5, 1 / over);
}
let rsz = 0; addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(() => render(), 120); });

/* ---------------- Modals ---------------- */
function modal(html, wide) { $('#modalCard').className = 'modal-card' + (wide ? ' wide' : ''); $('#modalCard').innerHTML = html; $('#modal').hidden = false; }
function closeModal() { const vid = $('#modalCard video'); if (vid) { vid.pause(); URL.revokeObjectURL(vid.src); } $('#modal').hidden = true; $('#modalCard').innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });

let draft = null; // course being created
function addCourseModal(mode = 'local') {
  draft = { mode, sections: [], root: '', handle: null };
  const fsOk = 'showDirectoryPicker' in window;
  modal(`<h3>New course</h3>
    <div class="seg"><button data-mode="local" class="${mode === 'local' ? 'on' : ''}">${ico('folder')} From device</button><button data-mode="online" class="${mode === 'online' ? 'on' : ''}">${ico('globe')} Online</button></div>
    <label>Course name</label><input type="text" id="cTitle" placeholder="Filled in from the folder name">
    ${mode === 'local' ? `<div class="hint" style="margin-top:10px">Choose the course folder: each subfolder becomes a <b>section</b> and each video becomes a <b>lesson</b> (video durations are read too).${fsOk ? '' : '<br>This browser cannot play videos inside the app, so only the structure will be saved.'}</div>
      <div class="row" style="margin-top:10px"><button class="btn" data-act="pick">${ico('folder')} Choose folder</button><span class="hint" id="scanMsg"></span></div>`
    : `<label>Course link (optional)</label><input type="url" id="cUrl" dir="ltr" placeholder="https://www.udemy.com/course/...">
      <label>Course content: copy it from the course page and paste it here</label>
      <textarea id="cText" placeholder="Section 1: Introduction&#10;Welcome to the course 3:20&#10;Setup 12:05&#10;Section 2: Basics&#10;..."></textarea>
      <div class="hint">Any line starting with Section / Module / Week / # or ending with : becomes a section; the rest are lessons. Durations like 12:05 are read automatically.</div>
      <label>Or just a lesson count (if you would rather not paste)</label><input type="number" id="cCount" min="1" placeholder="e.g. 40">`}
    <div class="preview" id="cPrev" hidden></div>
    <div class="row" style="margin-top:14px"><button class="btn" data-act="create">${ico('plus')} Add course</button><button class="btn ghost" data-act="close">Cancel</button></div>`);
  const t = $('#cText'); if (t) t.oninput = () => { draft.sections = parseCurriculum(t.value); preview(); };
}
function preview() {
  const p = $('#cPrev'); if (!p) return; const n = draft.sections.reduce((a, s) => a + s.lessons.length, 0);
  p.hidden = !n; p.innerHTML = `<b>${draft.sections.length} section${draft.sections.length === 1 ? '' : 's'} · ${n} lesson${n === 1 ? '' : 's'}</b><br>` + draft.sections.slice(0, 30).map(s => `• ${esc(s.title)} <span class="hint">(${s.lessons.length})</span>`).join('<br>');
}
async function pickFolder() {
  const msg = $('#scanMsg');
  try {
    let entries, root;
    if ('showDirectoryPicker' in window) { const h = await showDirectoryPicker({ id: 'joera', mode: 'read' }); draft.handle = h; root = h.name; msg.textContent = 'Reading folder...'; entries = await walkHandle(h); }
    else { $('#dirInput').value = ''; $('#dirInput').click(); return; }
    await finishScan(root, entries);
  } catch (e) { if (e.name !== 'AbortError') { msg.textContent = e.message; } }
}
$('#dirInput').addEventListener('change', async e => { const { root, entries } = entriesFromInput(e.target.files); await finishScan(root, entries); });
async function finishScan(root, entries) {
  const msg = $('#scanMsg');
  if (!entries.length) { msg.textContent = 'No videos found in this folder'; return; }
  await readDurations(entries, (d, n) => msg.textContent = `Reading durations ${d}/${n}`);
  draft.sections = buildSections(entries); draft.root = root; msg.textContent = `${entries.length} video${entries.length === 1 ? '' : 's'} ready`;
  const ti = $('#cTitle'); if (ti && !ti.value) ti.value = cleanTitle(root); preview();
}
async function createCourse() {
  if (draft.mode === 'online' && !draft.sections.length) { const n = +$('#cCount').value; if (n > 0) draft.sections = [{ id: hash('s:main'), title: 'Lessons', lessons: Array.from({ length: n }, (_, i) => ({ id: hash('l' + i), title: `Lesson ${i + 1}`, dur: 0 })) }]; }
  const title = $('#cTitle').value.trim();
  if (!draft.sections.length) { $('#modalCard').classList.add('shake'); setTimeout(() => $('#modalCard').classList.remove('shake'), 400); return toast('alert', 'No lessons yet'); }
  if (!title) { $('#cTitle').focus(); return toast('alert', 'Enter a course name'); }
  const c = { id: uid(), title, type: draft.mode, url: $('#cUrl')?.value.trim() || '', root: draft.root, emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)], sections: draft.sections, createdAt: now(), updatedAt: now() };
  S.courses.push(c); save(); if (draft.handle) await IDB.set('dir:' + c.id, draft.handle);
  closeModal(); FX.bonus(); FX.burst(innerWidth / 2, innerHeight / 2, 70); toast('peak', 'Course added', `${c.sections.length} section${c.sections.length === 1 ? '' : 's'}`); go('course', c.id);
}
/* ---------------- Imports from the JoEra Chrome extension ---------------- */
const seenImports = new Set();
let incoming = null;
window.addEventListener('message', e => {
  if (e.source !== window || e.origin !== location.origin || e.data?.joera !== 'import') return;
  const p = e.data.payload; window.postMessage({ joera: 'ack', id: p.id }, location.origin);
  if (seenImports.has(p.id)) return; seenImports.add(p.id); importModal(p);
});
window.postMessage({ joera: 'hello' }, location.origin);
function importModal(p) {
  const key = p.url || '';
  const sections = p.sections
    ? p.sections.map(sx => ({ id: hash('x:' + key + '|' + sx.title), title: sx.title, lessons: sx.lessons.map((l, i) => ({ id: hash('x:' + key + '|' + sx.title + '|' + i + '|' + l.title), title: l.title, dur: l.dur || 0, siteDone: !!l.done })) }))
    : parseCurriculum(p.raw || '');
  const n = sections.reduce((a, x) => a + x.lessons.length, 0), done = sections.reduce((a, x) => a + x.lessons.filter(l => l.siteDone).length, 0);
  const old = key && S.courses.find(c => !c.deleted && c.url === key);
  incoming = { p, sections, old };
  modal(`<h3>${old ? 'Update course' : 'New course from ' + esc(p.source || 'the web')}</h3>
    ${old ? `<div class="hint">Already in JoEra as <b>${esc(old.title)}</b>. The outline is refreshed; lessons you already marked stay marked.</div>` : `<label>Course name</label><input type="text" id="iTitle" value="${esc(p.title || '')}">`}
    <div class="preview">${n ? `<b>${sections.length} section${sections.length === 1 ? '' : 's'} · ${n} lesson${n === 1 ? '' : 's'}</b><br>` + sections.slice(0, 30).map(x => `• ${esc(x.title)} <span class="hint">(${x.lessons.length})</span>`).join('<br>') : 'No lessons found on that page.'}</div>
    ${done ? `<label class="chkline"><input type="checkbox" id="iDone" checked> Also mark the ${done} lesson${done === 1 ? '' : 's'} you finished on ${esc(p.source)} as done</label>` : ''}
    ${p.note ? `<div class="hint">${esc(p.note)}</div>` : ''}
    <div class="row" style="margin-top:14px"><button class="btn" data-act="importGo" ${n ? '' : 'disabled'}>${ico(old ? 'refresh' : 'plus')} ${old ? 'Update course' : 'Add course'}</button><button class="btn ghost" data-act="close">Cancel</button></div>`);
}
function importGo() {
  const { p, sections, old } = incoming; const markDone = $('#iDone')?.checked;
  const doneIds = sections.flatMap(x => x.lessons.filter(l => l.siteDone).map(l => l.id));
  sections.forEach(x => x.lessons.forEach(l => delete l.siteDone));
  let c = old;
  if (c) { c.sections = sections; c.updatedAt = now(); }
  else { c = { id: uid(), title: ($('#iTitle')?.value || p.title || 'Online course').trim(), type: 'online', url: p.url || '', root: '', emoji: EMOJIS[Math.floor(Math.random() * EMOJIS.length)], sections, createdAt: now(), updatedAt: now() }; S.courses.push(c); }
  save(); closeModal(); incoming = null;
  toast('peak', old ? 'Course updated' : 'Course added', `${sections.length} section${sections.length === 1 ? '' : 's'} from ${p.source || 'the web'}`);
  go('course', c.id);
  if (markDone && doneIds.length) setTimeout(() => setLessons(c.id, doneIds, true), 400); else { FX.bonus(); FX.burst(innerWidth / 2, innerHeight / 2, 70); }
}
function editModal(c) {
  modal(`<h3>Edit course</h3><label>Name</label><input type="text" id="eTitle" value="${esc(c.title)}">
    <label>Link</label><input type="url" id="eUrl" dir="ltr" value="${esc(c.url || '')}">
    ${c.type === 'local' ? `<label>Folder on this PC</label><input type="text" id="eDisk" dir="ltr" placeholder="D:\\Courses\\${esc(c.root || 'My course')}" value="${esc(c.diskPath || '')}"><div class="hint">Optional. The play button finds the folder by itself; set this only if it can't.</div>` : ''}
    <div class="row" style="margin-top:14px"><button class="btn" data-act="saveEdit">Save</button><button class="btn ghost" data-act="close">Cancel</button><span class="spacer"></span><button class="btn danger small" data-act="delete">${ico('trash')} Delete</button></div>`);
  $('#modalCard').dataset.emoji = c.emoji;
}
/* ---------------- In-app player: subtitles next to the video, keyboard control, resume ---------------- */
const SUB_EXT = /\.(srt|vtt|ass|ssa)$/i;
function decodeText(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^﻿/, ''); }
  catch { return new TextDecoder('windows-1256').decode(buf); } // older Arabic subtitle files
}
function toVTT(text, ext) {
  text = text.replace(/\r\n?/g, '\n');
  if (ext === 'vtt') return text;
  if (ext === 'srt') return 'WEBVTT\n\n' + text.replace(/(\d{1,2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2').replace(/^\d+\n(?=\d{1,2}:\d{2}:\d{2}\.)/gm, '');
  // .ass / .ssa: read the Dialogue lines of [Events]
  const lines = text.split('\n'); let fmt = null; const out = ['WEBVTT', ''];
  const t = v => { const [h, m, sc] = v.trim().split(':'); const [s0, cs = '0'] = sc.split('.'); return `${h.padStart(2, '0')}:${m}:${s0.padStart(2, '0')}.${(cs + '00').slice(0, 3)}`; };
  for (const l of lines) {
    if (/^Format:/i.test(l) && !fmt) { const f = l.slice(7).split(',').map(x => x.trim().toLowerCase()); if (f.includes('text')) fmt = f; }
    else if (/^Dialogue:/i.test(l) && fmt) {
      const parts = l.slice(9).split(','); const txt = parts.slice(fmt.length - 1).join(',');
      const st = parts[fmt.indexOf('start')], en = parts[fmt.indexOf('end')];
      const clean = txt.replace(/\{[^}]*\}/g, '').replace(/\\N/gi, '\n').trim(); if (clean) out.push(`${t(st)} --> ${t(en)}`, clean, '');
    }
  }
  return out.join('\n');
}
async function findSubtitles(dir, videoName) {
  const base = videoName.replace(/\.[^.]+$/, '').toLowerCase(); const found = [];
  const scan = async (d, inSubFolder) => {
    for await (const [name, h] of d.entries()) {
      if (h.kind === 'directory') { if (!inSubFolder && /^(subs?|subtitles?|ترجم)/i.test(name)) await scan(h, true); continue; }
      if (!SUB_EXT.test(name)) continue;
      const stem = name.replace(SUB_EXT, ''), low = stem.toLowerCase();
      if (low !== base && !low.startsWith(base + '.') && !low.startsWith(base + '_') && !(inSubFolder && low.includes(base))) continue;
      const ext = name.match(SUB_EXT)[1].toLowerCase();
      const vtt = toVTT(decodeText(await (await h.getFile()).arrayBuffer()), ext);
      const tag = stem.slice(base.length).replace(/^[._\s-]+/, '');
      found.push({ label: tag || ext.toUpperCase(), lang: /^[a-z]{2,3}$/i.test(tag) ? tag : '', url: URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })) });
    }
  };
  await scan(dir, false);
  return found.sort((a, b) => (b.lang === 'ar') - (a.lang === 'ar'));
}
const POS_KEY = 'joera.pos';
const getPos = k => (JSON.parse(localStorage.getItem(POS_KEY) || '{}')[k] || 0);
function setPos(k, v) { const m = JSON.parse(localStorage.getItem(POS_KEY) || '{}'); if (v) m[k] = Math.round(v); else delete m[k]; localStorage.setItem(POS_KEY, JSON.stringify(m)); }
const Player = {
  osdT: 0,
  v: () => $('#modalCard video'),
  osd(text) { const o = $('#modalCard .osd'); if (!o) return; o.textContent = text; o.classList.add('on'); clearTimeout(this.osdT); this.osdT = setTimeout(() => o.classList.remove('on'), 900); },
  seek(d) { const v = this.v(); v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + d)); this.osd(`${d > 0 ? '+' : '−'}${Math.abs(d)}s  ·  ${fmtClock(v.currentTime)}`); },
  subs() {
    const tr = [...this.v().textTracks]; if (!tr.length) return this.osd('No subtitles found');
    const i = tr.findIndex(t => t.mode === 'showing'); tr.forEach(t => t.mode = 'disabled');
    const n = i + 1 < tr.length ? i + 1 : -1; if (n >= 0) tr[n].mode = 'showing';
    this.osd(n >= 0 ? `Subtitles: ${tr[n].label}` : 'Subtitles off');
  },
  key(e) {
    const v = this.v(); if (!v || $('#modal').hidden || e.target.matches('input,textarea')) return;
    const k = e.key, big = e.shiftKey || e.ctrlKey; let ok = true;
    if (k === 'ArrowRight') this.seek(big ? 30 : 5);
    else if (k === 'ArrowLeft') this.seek(big ? -30 : -5);
    else if (k === 'l' || k === 'L') this.seek(10);
    else if (k === 'j' || k === 'J') this.seek(-10);
    else if (k === ' ' || k === 'k' || k === 'K') { v.paused ? v.play() : v.pause(); this.osd(v.paused ? 'Paused' : 'Play'); }
    else if (k === 'ArrowUp' || k === 'ArrowDown') { v.muted = false; v.volume = Math.max(0, Math.min(1, v.volume + (k === 'ArrowUp' ? .05 : -.05))); this.osd(`Volume ${Math.round(v.volume * 100)}%`); }
    else if (k === 'm' || k === 'M') { v.muted = !v.muted; this.osd(v.muted ? 'Muted' : 'Sound on'); }
    else if (k === 'f' || k === 'F' || k === 'Enter') { const w = $('#modalCard .vwrap'); document.fullscreenElement ? document.exitFullscreen() : w.requestFullscreen(); }
    else if (k === 'c' || k === 'C' || k === 's' || k === 'S') this.subs();
    else if (k === '>' || k === '.' || k === ']') { v.playbackRate = Math.min(3, +(v.playbackRate + .25).toFixed(2)); this.osd(`Speed ${v.playbackRate}×`); }
    else if (k === '<' || k === ',' || k === '[') { v.playbackRate = Math.max(.25, +(v.playbackRate - .25).toFixed(2)); this.osd(`Speed ${v.playbackRate}×`); }
    else if (k === 'Backspace' || k === '=') { v.playbackRate = 1; this.osd('Speed 1×'); }
    else if (/^[0-9]$/.test(k) && v.duration) { v.currentTime = v.duration * (+k / 10); this.osd(fmtClock(v.currentTime)); }
    else ok = false;
    if (ok) { e.preventDefault(); e.stopPropagation(); }
  },
};
const fmtClock = s => { s = Math.floor(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
document.addEventListener('keydown', e => Player.key(e), true);

async function playLesson(cid, lid) {
  const c = S.courses.find(x => x.id === cid); const l = c?.sections.flatMap(s => s.lessons).find(x => x.id === lid); if (!l?.path) return;
  const h = await getDirHandle(cid); if (!h) return toast('folder', 'Folder access needed', 'Press "Rescan folder" and pick it again');
  try {
    let d = h; const parts = l.path.split('/'); const name = parts.pop(); for (const p of parts) d = await d.getDirectoryHandle(p);
    const file = await (await d.getFileHandle(name)).getFile(); const url = URL.createObjectURL(file);
    const subs = await findSubtitles(d, name).catch(() => []);
    modal(`<h3>${esc(l.title)}</h3>
      <div class="vwrap"><video src="${url}" controls autoplay crossorigin="anonymous">${subs.map((s, i) => `<track kind="subtitles" src="${s.url}" label="${esc(s.label)}" ${s.lang ? `srclang="${esc(s.lang)}"` : ''} ${i === 0 ? 'default' : ''}>`).join('')}</video><div class="osd"></div></div>
      <div class="keys"><span><b>← →</b> 5s</span><span><b>Shift</b> 30s</span><span><b>Space</b> play</span><span><b>↑ ↓</b> volume</span><span><b>F</b> full screen</span><span><b>C</b> subtitles${subs.length ? ` (${subs.length})` : ' (none)'}</span><span><b>&lt; &gt;</b> speed</span></div>
      <div class="row" style="margin-top:10px"><button class="btn" data-act="markPlayed">${ico('check')} Mark as done</button><button class="btn ghost" data-act="close">Close</button><span class="spacer"></span><span class="hint">Marked as done automatically at 90%</span></div>`, true);
    const v = Player.v(); let marked = false, lastSave = 0; const key = cid + '|' + lid;
    $('#modalCard').dataset.key = key;
    v.focus();
    v.onloadedmetadata = () => { const p = getPos(key); if (p > 10 && p < v.duration - 15) { v.currentTime = p; Player.osd(`Resumed at ${fmtClock(p)}`); } if (subs.length) [...v.textTracks].forEach((t, i) => t.mode = i === 0 ? 'showing' : 'disabled'); };
    v.ontimeupdate = () => {
      if (Math.abs(v.currentTime - lastSave) > 5) { lastSave = v.currentTime; setPos(key, v.currentTime); }
      if (!marked && v.duration && v.currentTime / v.duration >= .9) { marked = true; toggleLesson(cid, lid, null, true); }
    };
    v.onended = () => setPos(key, 0);
    v.addEventListener('emptied', () => subs.forEach(s => URL.revokeObjectURL(s.url)), { once: true });
  } catch (e) { toast('alert', 'Video not found', e.message); }
}
/* Open a lesson in Windows' own media player through the joera: link (see opener/). */
function openExternal(cid, lid) {
  const c = S.courses.find(x => x.id === cid); const l = c?.sections.flatMap(s => s.lessons).find(x => x.id === lid); if (!l?.path) return;
  const q = new URLSearchParams({ name: c.root || '', path: l.path }); if (c.diskPath) q.set('root', c.diskPath);
  const a = document.createElement('a'); a.href = 'joera:open?' + q.toString().replace(/\+/g, '%20'); a.click();
  toast('play', 'Opening in your player', l.title);
}

/* Re-read a course folder: new videos are added, removed ones dropped. Lesson ids come from the file path, so progress is kept. */
async function scanCourse(c, h, quiet) {
  const entries = await walkHandle(h);
  const old = new Map(c.sections.flatMap(s => s.lessons).map(l => [l.path, l]));
  const fresh = entries.filter(e => !old.get(e.path)?.dur);
  entries.forEach(e => { const o = old.get(e.path); if (o?.dur) e.dur = o.dur; });
  await readDurations(fresh);
  const paths = entries.map(e => e.path).sort().join('|'), before = [...old.keys()].sort().join('|');
  const added = entries.filter(e => !old.has(e.path)).length, removed = [...old.keys()].filter(p => !entries.some(e => e.path === p)).length;
  if (paths !== before || h.name !== c.root) { c.sections = buildSections(entries); c.root = h.name; c.updatedAt = now(); save(); }
  if (!quiet || added || removed) toast('refresh', added || removed ? `${c.title}: ${added ? added + ' new' : ''}${added && removed ? ', ' : ''}${removed ? removed + ' removed' : ''}` : 'Course is up to date', `${entries.length} video${entries.length === 1 ? '' : 's'}`);
  return added || removed;
}
async function rescan(c) {
  try {
    let h = await getDirHandle(c.id);
    if (!h) { h = await showDirectoryPicker({ id: 'joera', mode: 'read' }); await IDB.set('dir:' + c.id, h); }
    toast('refresh', 'Scanning folder...'); await scanCourse(c, h); render(true);
  } catch (e) { if (e.name !== 'AbortError') toast('alert', e.message); }
}
/* On open: refresh every local course folder this PC can still read. Folders that need a click are listed in one prompt. */
const AutoScan = {
  need: [],
  async run() {
    if (!('showDirectoryPicker' in window)) return;
    let changed = false; this.need = [];
    for (const c of liveCourses().filter(c => c.type === 'local')) {
      const h = await IDB.get('dir:' + c.id).catch(() => null); if (!h) continue;
      try {
        const st = await h.queryPermission({ mode: 'read' });
        if (st === 'granted') changed = (await scanCourse(c, h, true)) || changed; else this.need.push(c);
      } catch { /* folder moved or deleted */ }
    }
    if (changed) render(true);
    if (this.need.length) toast('folder', `Refresh ${this.need.length} course folder${this.need.length === 1 ? '' : 's'}?`, 'Click here to let JoEra look for new videos', () => this.grant());
  },
  async grant() {
    let changed = false;
    for (const c of this.need) { try { const h = await getDirHandle(c.id, true); if (h) changed = (await scanCourse(c, h, true)) || changed; } catch {} }
    this.need = []; if (changed) render(true); else toast('check', 'Course folders are up to date');
  },
};

/* ---------------- Events ---------------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-ext],[data-del],[data-tab],[data-open],[data-act],[data-chk],[data-play],[data-page],[data-secgo],[data-secstep],[data-secdone],[data-mode],[data-video],[data-emoji]'); if (!t) return;
  const d = t.dataset; const c = S.courses.find(x => x.id === openCourse);
  if (d.ext) openExternal(...d.ext.split('|'));
  else if (d.del) deleteCourse(d.del);
  else if (d.tab) go(d.tab);
  else if (d.chk || d.play) { const [cid, lid] = (d.chk || d.play).split('|'); toggleLesson(cid, lid, e); const row = $(`[data-l="${lid}"]`); row?.classList.add('just'); }
  else if (d.open) go('course', d.open);
  else if (d.page) { const [k, dd] = d.page.split('|'); pages[k] = Math.max(0, (pages[k] || 0) + +dd); render(); }
  else if (d.secdone != null && c) { const x = c.sections[+d.secdone], all = x.lessons.every(l => isDone(c.id, l.id)); curSec[c.id] = +d.secdone; setLessons(c.id, x.lessons.map(l => l.id), !all, e); }
  else if (d.secgo) { curSec[openCourse] = +d.secgo; render(); }
  else if (d.secstep) { curSec[openCourse] = Math.max(0, (curSec[openCourse] || 0) + +d.secstep); render(); }
  else if (d.mode) addCourseModal(d.mode);
  else if (d.video) { if (t.classList.contains('playable')) playLesson(...d.video.split('|')); }
  else if (d.emoji) { $$('[data-emoji]').forEach(b => b.style.borderColor = ''); t.style.borderColor = 'var(--gold)'; $('#modalCard').dataset.emoji = d.emoji; }
  else switch (d.act) {
    case 'add': addCourseModal(); break;
    case 'close': closeModal(); break;
    case 'pick': pickFolder(); break;
    case 'create': createCourse(); break;
    case 'importGo': importGo(); break;
    case 'back': go('courses'); break;
    case 'courseDone': { const ids = c.sections.flatMap(x => x.lessons.map(l => l.id)), all = ids.every(id => isDone(c.id, id));
      if (confirm(all ? 'Mark every lesson in this course as not done?' : `Mark all ${ids.length} lessons in "${c.title}" as done?`)) setLessons(c.id, ids, !all, e); break; }
    case 'edit': editModal(c); break;
    case 'rescan': rescan(c); break;
    case 'saveEdit': c.title = $('#eTitle').value.trim() || c.title; c.url = $('#eUrl').value.trim(); if ($('#eDisk')) c.diskPath = $('#eDisk').value.trim().replace(/[\\/]+$/, ''); c.emoji = $('#modalCard').dataset.emoji; c.updatedAt = now(); save(); closeModal(); render(true); break;
    case 'delete': closeModal(); deleteCourse(c.id); break;
    case 'markPlayed': { const [cid, lid] = $('#modalCard').dataset.key.split('|'); closeModal(); toggleLesson(cid, lid, e, true); break; }
    case 'saveSettings': S.profile = { name: $('#setName').value.trim() || 'Jo', dailyGoal: Math.max(10, +$('#setGoal').value || 60), t: now() }; FX.muted = $('#setMute').checked; localStorage.setItem('joera.mute', FX.muted ? '1' : '0'); save(); renderHUD(); toast('check', 'Saved'); break;
    case 'connect': localStorage.setItem('joera.clientId', $('#setClient').value.trim()); Sync.token = null; Sync.run(true); break;
    case 'install': Install.run(); break;
    case 'export': { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' })); a.download = `joera-backup-${dayKey(now())}.json`; a.click(); break; }
    case 'import': { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json'; i.onchange = async () => { try { S = merge(S, JSON.parse(await i.files[0].text())); save(); renderHUD(); render(); toast('check', 'Backup merged'); } catch (er) { toast('alert', er.message); } }; i.click(); break; }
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
addEventListener('appinstalled', () => { Install.evt = null; Install.sync(); toast('check', 'JoEra installed', 'Open it from the icon on your screen'); });
$('#installBtn').onclick = () => Install.run();
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && localStorage.getItem('joera.linked')) Sync.run(false); });

/* ---------------- Boot ---------------- */
renderHUD(); render();
setTimeout(() => AutoScan.run(), 600);
Sync.status('off', Sync.clientId() ? 'Click to sync' : 'Drive not connected');
if (localStorage.getItem('joera.linked')) window.addEventListener('load', () => setTimeout(() => Sync.run(false), 800));
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // when a new version is published, the new worker takes over and the app reloads once into it
  const hadWorker = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadWorker && !reloaded && $('#modal').hidden) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
}
