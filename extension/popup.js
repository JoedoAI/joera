const APP = 'https://joedoai.github.io/joera/';
const $main = document.getElementById('main');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* Runs inside the course page (your signed-in session). Must be self-contained. */
async function extract() {
  const href = location.href, host = location.hostname;
  const secs = t => { if (!t) return 0; const p = String(t).trim().split(':').map(Number); return p.some(isNaN) ? 0 : p.reduce((a, b) => a * 60 + b, 0); };
  const pageText = () => (document.querySelector('main') || document.body).innerText.slice(0, 200000);
  const getJSON = async url => { const r = await fetch(url, { credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' } }); if (!r.ok) throw new Error(r.status); return r.json(); };

  // ---- Udemy: the same API the course player uses, with your login ----
  if (/(^|\.)udemy\.com$/.test(host)) {
    const slug = (location.pathname.match(/\/course\/([^/]+)/) || [])[1];
    try {
      if (!slug) throw new Error('no slug');
      const info = await getJSON(`/api-2.0/courses/${slug}/?fields[course]=id,title`);
      let url = `/api-2.0/courses/${info.id}/subscriber-curriculum-items/?page_size=200&fields[lecture]=title,object_index,asset&fields[quiz]=title,object_index&fields[practice]=title,object_index&fields[chapter]=title,object_index&fields[asset]=time_estimation`;
      const items = []; while (url) { const j = await getJSON(url); items.push(...j.results); url = j.next; }
      let doneIds = new Set();
      try { const pr = await getJSON(`/api-2.0/users/me/subscribed-courses/${info.id}/progress/?fields[course]=completed_lecture_ids,completed_quiz_ids`); doneIds = new Set([...(pr.completed_lecture_ids || []), ...(pr.completed_quiz_ids || [])]); } catch (e) {}
      const sections = []; let cur = null;
      for (const it of items) {
        if (it._class === 'chapter') { cur = { title: it.title, lessons: [] }; sections.push(cur); continue; }
        if (!cur) { cur = { title: 'Lessons', lessons: [] }; sections.push(cur); }
        cur.lessons.push({ title: it.title, dur: it.asset?.time_estimation || 0, done: doneIds.has(it.id) });
      }
      return { source: 'Udemy', url: `https://www.udemy.com/course/${slug}/`, title: info.title, sections: sections.filter(s => s.lessons.length) };
    } catch (e) { return { source: 'Udemy', url: href, title: document.title.replace(/\s*\|\s*Udemy.*$/, ''), raw: pageText(), note: 'Could not use the Udemy API (' + e.message + '), read the visible page instead. Open every section in the sidebar first.' }; }
  }

  // ---- Coursera ----
  if (/(^|\.)coursera\.org$/.test(host)) {
    const slug = (location.pathname.match(/\/learn\/([^/]+)/) || [])[1];
    try {
      if (!slug) throw new Error('no slug');
      const j = await getJSON(`/api/onDemandCourseMaterials.v2/?q=slug&slug=${slug}&includes=modules,lessons,items&fields=moduleIds,onDemandCourseMaterialModules.v1(name,lessonIds),onDemandCourseMaterialLessons.v1(name,itemIds),onDemandCourseMaterialItems.v2(name,timeCommitment)`);
      const L = j.linked || {}, mods = L['onDemandCourseMaterialModules.v1'] || [], lessons = new Map((L['onDemandCourseMaterialLessons.v1'] || []).map(x => [x.id, x])), items = new Map((L['onDemandCourseMaterialItems.v2'] || []).map(x => [x.id, x]));
      const order = j.elements?.[0]?.moduleIds || mods.map(m => m.id), byId = new Map(mods.map(m => [m.id, m]));
      const sections = order.map(id => byId.get(id)).filter(Boolean).map(m => ({ title: m.name, lessons: (m.lessonIds || []).flatMap(lid => (lessons.get(lid)?.itemIds || []).map(iid => items.get(iid)).filter(Boolean).map(it => ({ title: it.name, dur: Math.round((it.timeCommitment || 0) / 1000), done: false }))) }));
      const t = document.querySelector('h1, [data-e2e="course-name"]')?.innerText || document.title;
      return { source: 'Coursera', url: `https://www.coursera.org/learn/${slug}`, title: t.split('|')[0].trim(), sections: sections.filter(s => s.lessons.length) };
    } catch (e) { return { source: 'Coursera', url: href, title: document.title.split('|')[0].trim(), raw: pageText(), note: 'Read the visible page.' }; }
  }

  // ---- YouTube playlist ----
  if (/(^|\.)youtube\.com$/.test(host)) {
    const list = new URL(href).searchParams.get('list');
    const rows = [...document.querySelectorAll('ytd-playlist-video-renderer, ytd-playlist-panel-video-renderer')];
    if (rows.length) {
      const lessons = rows.map(r => ({ title: (r.querySelector('#video-title')?.textContent || '').trim(), dur: secs((r.querySelector('ytd-thumbnail-overlay-time-status-renderer, badge-shape .yt-badge-shape__text, .badge-shape-wiz__text')?.textContent || '').trim()), done: !!r.querySelector('ytd-thumbnail-overlay-resume-playback-renderer #progress[style*="100%"]') })).filter(l => l.title);
      const t = document.querySelector('ytd-playlist-header-renderer h1, yt-page-header-renderer h1, #header-description h3 a, .title.ytd-playlist-panel-renderer')?.textContent?.trim() || document.title.replace(/ - YouTube$/, '');
      return { source: 'YouTube', url: list ? `https://www.youtube.com/playlist?list=${list}` : href, title: t, sections: [{ title: 'Videos', lessons }], note: lessons.length >= 100 ? 'YouTube only loads about 100 videos at a time: scroll to the end of the playlist and send again for the rest.' : '' };
    }
  }

  // ---- Anything else: send the page text, JoEra splits it into sections and lessons ----
  return { source: host.replace(/^www\./, ''), url: href, title: (document.querySelector('h1')?.innerText || document.title).trim().slice(0, 140), raw: pageText() };
}

function show(html) { $main.innerHTML = html; }
const openApp = () => chrome.tabs.create({ url: APP });

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || !/^https?:/.test(tab.url) || tab.url.startsWith(APP)) {
    return show(`<div class="muted">Open the course page (Udemy, Coursera, a YouTube playlist or any course outline), then click JoEra again.</div><button class="ghost" id="open">Open JoEra</button>`), document.getElementById('open').onclick = openApp;
  }
  let res;
  try { [{ result: res }] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extract }); }
  catch (e) { return show(`<div class="err">Could not read this page: ${esc(e.message)}</div>`); }
  const n = res.sections ? res.sections.reduce((a, s) => a + s.lessons.length, 0) : 0, done = res.sections ? res.sections.reduce((a, s) => a + s.lessons.filter(l => l.done).length, 0) : 0;
  show(`<div class="site">${esc(res.source)}</div><h1>${esc(res.title || 'Untitled course')}</h1>
    ${res.sections ? `<div class="stats"><div><b>${res.sections.length}</b><small>sections</small></div><div><b>${n}</b><small>lessons</small></div><div><b>${done}</b><small>done on site</small></div></div>
      <ul>${res.sections.slice(0, 40).map(s => `<li>${esc(s.title)} (${s.lessons.length})</li>`).join('')}</ul>`
    : `<div class="muted">No course outline found automatically. JoEra will read the page text and split it into sections and lessons: you can check it before adding.</div>`}
    ${res.note ? `<div class="muted">${esc(res.note)}</div>` : ''}
    <div class="row"><button id="send">Send to JoEra</button><button class="ghost" id="open">Open JoEra</button></div><div id="msg" class="muted"></div>`);
  document.getElementById('open').onclick = openApp;
  document.getElementById('send').onclick = async () => {
    const item = { ...res, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now() };
    document.getElementById('send').disabled = true;
    // JoEra already open (tab or installed app window): hand it the course straight away and bring it to the front
    const tabs = await chrome.tabs.query({ url: [APP + '*', 'http://localhost:5173/*'] });
    let delivered = false;
    for (const t of tabs) {
      try {
        await chrome.scripting.executeScript({ target: { tabId: t.id }, func: p => window.postMessage({ joera: 'import', payload: p }, location.origin), args: [item] });
        if (!delivered) { delivered = true; chrome.windows.update(t.windowId, { focused: true }); chrome.tabs.update(t.id, { active: true }); }
      } catch (e) {}
    }
    if (delivered) return (document.getElementById('msg').innerHTML = '<span class="ok">Sent to JoEra.</span>');
    const { pending = [] } = await chrome.storage.local.get('pending');
    pending.push(item); await chrome.storage.local.set({ pending });
    document.getElementById('msg').innerHTML = '<span class="ok">Saved.</span> JoEra is not open: it will appear the next time you open JoEra.';
  };
})();
