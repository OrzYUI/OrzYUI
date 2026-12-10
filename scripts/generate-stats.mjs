// 生成个人主页用的 GitHub 统计卡（亮色 / 暗色两张 SVG），不依赖任何第三方服务。
// 用法：GITHUB_TOKEN=xxx node scripts/generate-stats.mjs <输出目录>
// 在 GitHub Actions 里由 .github/workflows/main.yml 调用。
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const LOGIN = process.env.STATS_LOGIN || 'OrzYUI';
const OUT_DIR = process.argv[2] || 'dist';
const TOKEN = process.env.GITHUB_TOKEN || '';
const HEADERS = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'dsh-agent',
  'X-GitHub-Api-Version': '2022-11-28',
  ...(TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {}),
};

async function api(path, attempts = 3) {
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch('https://api.github.com' + path, { headers: HEADERS });
      if (!res.ok) throw new Error(`${res.status} ${path}`);
      return await res.json();
    } catch (err) {
      if (i === attempts) {
        console.warn('warn:', err.message);
        return null;
      }
      await new Promise((r) => setTimeout(r, 1500 * i));
    }
  }
}

// —— 取数 ——
const user = await api(`/users/${LOGIN}`);

let stars = 0;
let repos = [];
for (let page = 1; page <= 5; page++) {
  const chunk = await api(`/users/${LOGIN}/repos?per_page=100&page=${page}&type=owner`);
  if (!chunk || chunk.length === 0) break;
  repos = repos.concat(chunk);
  if (chunk.length < 100) break;
}
stars = repos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);

async function searchCount(q) {
  const data = await api(`/search/issues?q=${encodeURIComponent(q)}&per_page=1`);
  return data?.total_count ?? 0;
}

const [prs, issues, commits] = await Promise.all([
  searchCount(`author:${LOGIN} type:pr`),
  searchCount(`author:${LOGIN} type:issue`),
  api(`/search/commits?q=${encodeURIComponent(`author:${LOGIN}`)}&per_page=1`).then((d) => d?.total_count ?? 0),
]);

const since = user?.created_at ? new Date(user.created_at).getFullYear() : '';

const stats = {
  stars,
  commits,
  prs,
  issues,
  repos: user?.public_repos ?? repos.length,
  followers: user?.followers ?? 0,
  following: user?.following ?? 0,
  since,
};

console.log('stats:', JSON.stringify(stats));

// —— 画图 ——
const W = 495;
const H = 195;

const THEMES = {
  light: {
    text: '#24292e',
    muted: '#57606a',
    faint: 'rgba(27,31,35,.16)',
    icon: '#0366d6',
    accent: '#0366d6',
  },
  dark: {
    text: '#c9d1d9',
    muted: '#8b949e',
    faint: 'rgba(240,246,252,.16)',
    icon: '#58a6ff',
    accent: '#58a6ff',
  },
};

// 每个图标都是完整 markup，颜色用 {c} 占位；填充型和描边型分开写，避免 <g fill> 影响不到描边。
const ICONS = {
  star: '<path d="M6 .9l1.6 3.2 3.5.5-2.5 2.5.6 3.5L6 9l-3.2 1.6.6-3.5L.9 4.6l3.5-.5z" fill="{c}"/>',
  commit:
    '<path d="M0 6h12" stroke="{c}" stroke-width="1.3"/><circle cx="6" cy="6" r="2.5" fill="{c}" stroke="none"/>',
  pr: '<path d="M2.5 3.9v4.4M2.5 3.2a1.4 1.4 0 1 0 0-.1M9.5 8.7V5.2A2.2 2.2 0 0 0 7.3 3H5.6" fill="none" stroke="{c}" stroke-width="1.3"/><circle cx="2.5" cy="2.4" r="1.5" fill="{c}"/><circle cx="2.5" cy="9.6" r="1.5" fill="{c}"/><circle cx="9.5" cy="9.6" r="1.5" fill="{c}"/>',
  issue:
    '<circle cx="6" cy="6" r="4.6" fill="none" stroke="{c}" stroke-width="1.4"/><circle cx="6" cy="6" r="1.25" fill="{c}"/>',
  repo: '<path d="M2.2 1.3h7.2c.7 0 1.2.5 1.2 1.2v8.2H2.6c-.3 0-.6.2-.6.6V3" fill="none" stroke="{c}" stroke-width="1.25"/><path d="M2.6 9.5h8" stroke="{c}" stroke-width="1.25"/>',
  people:
    '<circle cx="4" cy="3.4" r="2" fill="{c}"/><path d="M.7 11c0-1.9 1.5-3.3 3.3-3.3S7.3 9.1 7.3 11" fill="none" stroke="{c}" stroke-width="1.25"/><circle cx="9.3" cy="4.3" r="1.55" fill="{c}"/><path d="M7.6 11c0-1.5.9-2.5 2.2-2.5 1.1 0 1.9.7 2.1 1.9" fill="none" stroke="{c}" stroke-width="1.25"/>',
  follow:
    '<path d="M1 6h8.2M6.6 2.8L10 6l-3.4 3.2" fill="none" stroke="{c}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>',
  calendar:
    '<rect x="1.2" y="2.6" width="9.6" height="8" rx="1.4" fill="none" stroke="{c}" stroke-width="1.25"/><path d="M1.2 5.4h9.6M3.7 1.2v2.2M8.3 1.2v2.2" stroke="{c}" stroke-width="1.25"/>',
};

function row(theme, icon, label, value, x, y) {
  const t = THEMES[theme];
  return [
    `<g transform="translate(${x},${y - 9.6})">${ICONS[icon].replaceAll('{c}', t.icon)}</g>`,
    `<text x="${x + 21}" y="${y}" fill="${t.muted}" font-size="12.5">${label}</text>`,
    `<text x="${x + 200}" y="${y}" fill="${t.accent}" font-size="12.5" font-weight="600" text-anchor="end">${value}</text>`,
  ].join('');
}

const fmt = (n) => Number(n).toLocaleString('en-US');

function card(theme) {
  const t = THEMES[theme];
  const rows = [
    ['star', '总星标', fmt(stats.stars)],
    ['commit', '提交数', fmt(stats.commits)],
    ['pr', 'PR 数', fmt(stats.prs)],
    ['issue', 'Issue 数', fmt(stats.issues)],
  ];
  const right = [
    ['repo', '公开仓库', fmt(stats.repos)],
    ['people', '关注者', fmt(stats.followers)],
    ['follow', '关注中', fmt(stats.following)],
    ['calendar', '加入年份', stats.since || '—'],
  ];

  const body = [
    `<text x="25" y="36" fill="${t.text}" font-size="17" font-weight="700">${LOGIN} 的 GitHub 数据</text>`,
    `<line x1="25" y1="50" x2="470" y2="50" stroke="${t.faint}" stroke-width="1"/>`,
    ...rows.map((r, i) => row(theme, ...r, 25, 80 + i * 30)),
    ...right.map((r, i) => row(theme, ...r, 265, 80 + i * 30)),
  ].join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${LOGIN} 的 GitHub 数据">
<title>${LOGIN} 的 GitHub 数据</title>
<rect width="${W}" height="${H}" fill="none"/>
${body}
</svg>
`;
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(join(OUT_DIR, 'stats-light.svg'), card('light'), 'utf8');
writeFileSync(join(OUT_DIR, 'stats-dark.svg'), card('dark'), 'utf8');
console.log('wrote', join(OUT_DIR, 'stats-light.svg'), 'and stats-dark.svg');
