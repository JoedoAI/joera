/* Structural course-outline reader for any site: finds repeated "section" blocks that each hold a list of lessons.
   Reads hidden (collapsed) sections too. Returns [{title, lessons:[{title, dur, done}]}] or null. Self-contained. */
function readOutline(doc) {
  // text with a space between every text node, so "Lesson 01" + "10:52" never fuse into "Lesson 0110:52"
  const T = e => { if (!e) return ''; const w = doc.createTreeWalker(e, NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) out.push(w.currentNode.nodeValue); return out.join(' ').replace(/\s+/g, ' ').trim(); };
  const durOf = s => { const m = s.match(/\b(\d{1,2}):(\d{2})(?::(\d{2}))?\b/); if (m) return m[3] ? +m[1] * 3600 + +m[2] * 60 + +m[3] : +m[1] * 60 + +m[2]; const n = s.match(/\b(\d+)\s*(?:min|mins|minutes|m|دقيقة|دقائق)\b/i); return n ? +n[1] * 60 : 0; };
  const clean = s => s.replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '').replace(/\b\d+\s*(?:min|mins|minutes)\b/gi, '').replace(/\s+/g, ' ').trim();
  const doneRe = /(complete|completed|is-done|--done|\bdone\b|checked|watched|finished)/i;
  const pickTitle = (root, skip) => {
    for (const sel of ['[class*="title" i]', '[class*="name" i]', 'h1,h2,h3,h4,h5,h6', 'button,summary,strong,b']) {
      const e = [...root.querySelectorAll(sel)].find(e => !skip?.contains(e) && !e.contains(skip) && T(e).length > 1);
      if (e) return T(e);
    }
    return '';
  };
  // candidate lesson lists
  const lists = [...doc.querySelectorAll('ol,ul,[role="list"]')].filter(l => { const items = [...l.children].filter(c => T(c)); return items.length && items.every(c => T(c).length < 260) && !l.closest('nav,header,footer'); });
  const groups = new Map(); // parent of repeated section blocks -> [{block, list}]
  for (const L of lists) {
    let A = L;
    while (A.parentElement && A.parentElement !== doc.body) {
      const P = A.parentElement, k = e => e.tagName + '.' + String(e.className || '').trim().split(/\s+/)[0], sib = [...P.children].filter(c => k(c) === k(A));
      if (sib.length >= 2 && A !== L) break;
      A = P;
    }
    if (!A.parentElement || A === L) continue;
    const P = A.parentElement; if (!groups.has(P)) groups.set(P, []);
    const g = groups.get(P); if (!g.some(x => x.block === A)) g.push({ block: A, list: L });
  }
  let best = null, bestN = 0;
  for (const [P, blocks] of groups) {
    if (blocks.length < 2) continue;
    const sections = [...P.children].map(b => blocks.find(x => x.block === b)).filter(Boolean).map(({ block, list }) => {
      const rawTitle = pickTitle(block, list).replace(/^\d{1,2}\s+/, '');
      const lessons = [...list.children].filter(c => T(c)).map(li => { const tt = li.querySelector('[class*="title" i],[class*="name" i]'); const txt = T(li); return { title: clean(tt ? T(tt) : txt) || txt, dur: durOf(txt), done: doneRe.test(li.outerHTML.match(/class="[^"]*"/g)?.join(' ') || '') || !!li.querySelector('[aria-checked="true"],input:checked') }; });
      return { title: clean(rawTitle.replace(/\b\d+\s*\/\s*\d+\b/g, '').replace(/\b\d+\s*lessons?\b.*$/i, '')) || 'Section', lessons };
    });
    const n = sections.reduce((a, s) => a + s.lessons.length, 0);
    if (n > bestN) { bestN = n; best = sections; }
  }
  // empty sections (e.g. "0 lessons") are kept out; a single list page becomes one section
  if (best) return best.filter(s => s.lessons.length);
  return null;
}
