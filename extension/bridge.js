/* Runs inside JoEra: hands courses grabbed by the popup to the app, then forgets them once the app confirms. */
const send = async () => {
  const { pending = [] } = await chrome.storage.local.get('pending');
  for (const p of pending) window.postMessage({ joera: 'import', payload: p }, location.origin);
};
window.addEventListener('message', async e => {
  if (e.source !== window || e.origin !== location.origin || !e.data?.joera) return;
  if (e.data.joera === 'hello') send();
  if (e.data.joera === 'ack') {
    const { pending = [] } = await chrome.storage.local.get('pending');
    await chrome.storage.local.set({ pending: pending.filter(p => p.id !== e.data.id) });
  }
});
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.pending) send(); });
document.documentElement.dataset.joeraExt = '1';
send();
