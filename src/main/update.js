'use strict';
// "New version" note only. Jarvis PC never downloads or installs anything by itself.
const REPO = 'anil6836/jarvis-pc';

function parse(v) { return String(v || '').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0); }
function newer(a, b) { // is a newer than b?
  const x = parse(a), y = parse(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); }
  return false;
}

async function check(fetchFn, current) {
  const r = await fetchFn(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'JarvisPC', Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error(`GitHub HTTP ${r.status}`);
  const j = await r.json();
  const tag = String(j.tag_name || '');
  return { latest: tag.replace(/^v/, ''), current, isNew: newer(tag, current), page: j.html_url || `https://github.com/${REPO}/releases/latest` };
}

module.exports = { check, newer, REPO };
