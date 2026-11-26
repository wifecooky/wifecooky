// Build assets/contributions-{light,dark}.svg from the public GitHub GraphQL API.
// Usage: GITHUB_TOKEN=... node scripts/build.mjs
import { mkdirSync, writeFileSync } from 'node:fs';

const LOGIN = 'wifecooky';
const FIRST = 2014;
const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
if (!token) throw new Error('set GITHUB_TOKEN');

async function year(y) {
  const q = `{ user(login:"${LOGIN}") { contributionsCollection(from:"${y}-01-01T00:00:00Z", to:"${y}-12-31T23:59:59Z") {
    contributionCalendar { totalContributions } restrictedContributionsCount } } }`;
  const r = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-build' },
    body: JSON.stringify({ query: q }),
  });
  const j = await r.json();
  if (!j.data) throw new Error(JSON.stringify(j));
  const c = j.data.user.contributionsCollection;
  const total = c.contributionCalendar.totalContributions;
  const priv = c.restrictedContributionsCount;
  return { year: y, total, private: priv, public: total - priv };
}

const now = new Date();
const last = now.getUTCFullYear();
const rows = [];
for (let y = FIRST; y <= last; y++) rows.push(await year(y));

const THEMES = {
  light: { fg: '#1f2328', muted: '#59636e', axis: '#d1d9e0', priv: '#216e39', pub: '#7ee2a8' },
  dark: { fg: '#f0f6fc', muted: '#9198a1', axis: '#3d444d', priv: '#238636', pub: '#7ee2a8' },
};

const fmt = (n) => n.toLocaleString('en-US');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function svg(t) {
  const W = 840, H = 300, top = 92, bottom = 268, left = 8, right = W - 8;
  const max = Math.max(...rows.map((r) => r.total), 1);
  const step = (right - left) / rows.length, bw = Math.min(40, step * 0.6);
  const y = (v) => bottom - (v / max) * (bottom - top);
  const sum = rows.reduce((a, r) => a + r.total, 0);
  const cur = rows[rows.length - 1], prev = rows[rows.length - 2];
  const share = cur.total ? Math.round((cur.private / cur.total) * 1000) / 10 : 0;
  const times = prev && prev.total ? Math.round((cur.total / prev.total) * 10) / 10 : null;
  const asof = now.toISOString().slice(0, 10);
  const font = `-apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans SC','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif`;

  const bars = rows.map((r, i) => {
    const cx = left + step * i + step / 2, x = cx - bw / 2;
    const yp = y(r.private), yt = y(r.total);
    return `<rect x="${x}" y="${yp}" width="${bw}" height="${bottom - yp}" fill="${t.priv}"/>` +
      `<rect x="${x}" y="${yt}" width="${bw}" height="${yp - yt}" fill="${t.pub}"/>` +
      `<text x="${cx}" y="${yt - 6}" text-anchor="middle" font-size="12" fill="${t.fg}">${fmt(r.total)}</text>` +
      `<text x="${cx}" y="${bottom + 20}" text-anchor="middle" font-size="12" fill="${t.muted}">${r.year}</text>`;
  }).join('');

  const headline = times
    ? `${cur.year} 年到目前 ${fmt(cur.total)} 次，是 ${prev.year} 年的 ${times} 倍；${share}% 在私有仓库`
    : `${cur.year} 年到目前 ${fmt(cur.total)} 次；${share}% 在私有仓库`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${font}" role="img" aria-label="${esc(`每年贡献次数，${FIRST} 到 ${cur.year} 年。${headline}`)}">
<text x="${left}" y="26" font-size="20" font-weight="600" fill="${t.fg}">${esc(headline)}</text>
<text x="${left}" y="50" font-size="13" fill="${t.muted}">每年贡献次数 · ${FIRST} 年起累计 ${fmt(sum)} 次 · 数据截至 ${asof}</text>
<rect x="${left}" y="62" width="11" height="11" rx="2" fill="${t.priv}"/><text x="${left + 16}" y="72" font-size="12" fill="${t.muted}">私有仓库</text>
<rect x="${left + 80}" y="62" width="11" height="11" rx="2" fill="${t.pub}"/><text x="${left + 96}" y="72" font-size="12" fill="${t.muted}">公开仓库</text>
<line x1="${left}" x2="${right}" y1="${bottom}" y2="${bottom}" stroke="${t.axis}"/>
${bars}
</svg>
`;
}

mkdirSync(new URL('../assets/', import.meta.url), { recursive: true });
for (const [name, t] of Object.entries(THEMES)) {
  writeFileSync(new URL(`../assets/contributions-${name}.svg`, import.meta.url), svg(t));
}
console.log(rows.map((r) => `${r.year} ${r.total} (${r.private} private)`).join('\n'));
