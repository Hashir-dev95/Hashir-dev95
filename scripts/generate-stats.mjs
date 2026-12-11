// Generates assets/stats.svg from your GitHub data. No dependencies (Node 18+).
// Run by .github/workflows/stats.yml with GH_TOKEN and USERNAME set.
import { writeFileSync, mkdirSync } from "node:fs";

const USER = process.env.USERNAME || "Hashir-dev95";
const TOKEN = process.env.GH_TOKEN;
const OUT = "assets/stats.svg";

const QUERY = `
query($login:String!){
  user(login:$login){
    followers{totalCount}
    repositories(ownerAffiliations:OWNER,isFork:false,first:100,privacy:PUBLIC){
      totalCount
      nodes{ stargazerCount languages(first:8,orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name color } } } }
    }
    contributionsCollection{
      totalCommitContributions totalPullRequestContributions totalIssueContributions
      contributionCalendar{ totalContributions weeks{ contributionDays{ contributionCount date } } }
    }
  }
}`;

async function fetchData() {
  if (process.env.MOCK) return JSON.parse(process.env.MOCK);
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json", "User-Agent": "profile-stats" },
    body: JSON.stringify({ query: QUERY, variables: { login: USER } }),
  });
  const json = await res.json();
  if (!json.data || !json.data.user) throw new Error("GitHub API error: " + JSON.stringify(json).slice(0, 300));
  return json.data.user;
}

function compute(u) {
  const repos = u.repositories.nodes;
  const stars = repos.reduce((a, r) => a + r.stargazerCount, 0);
  const cc = u.contributionsCollection;
  // languages
  const lang = {};
  for (const r of repos) for (const e of r.languages.edges) {
    const k = e.node.name; lang[k] = lang[k] || { size: 0, color: e.node.color || "#8b949e" }; lang[k].size += e.size;
  }
  const total = Object.values(lang).reduce((a, l) => a + l.size, 0) || 1;
  const langs = Object.entries(lang).sort((a, b) => b[1].size - a[1].size).slice(0, 5)
    .map(([name, l]) => ({ name, color: l.color, pct: (l.size / total) * 100 }));
  // streaks
  const days = cc.contributionCalendar.weeks.flatMap(w => w.contributionDays).sort((a, b) => a.date.localeCompare(b.date));
  let longest = 0, run = 0;
  for (const d of days) { run = d.contributionCount > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
  let current = 0, i = days.length - 1;
  if (i >= 0 && days[i].contributionCount === 0) i--; // today may not have activity yet
  for (; i >= 0 && days[i].contributionCount > 0; i--) current++;
  return {
    stars, commits: cc.totalCommitContributions, prs: cc.totalPullRequestContributions, issues: cc.totalIssueContributions,
    repos: u.repositories.totalCount, followers: u.followers.totalCount,
    year: cc.contributionCalendar.totalContributions, current, longest, langs,
  };
}

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const fmt = n => n >= 10000 ? (n / 1000).toFixed(1) + "k" : String(n);

const ICON = {
  star: '<path d="M0 -9 L2.6 -3 L9 -2.5 L4.2 1.8 L5.6 8.2 L0 5 L-5.6 8.2 L-4.2 1.8 L-9 -2.5 L-2.6 -3 Z" fill="#F78166"/>',
  commit: '<g stroke="#D2A8FF" stroke-width="2" fill="none"><circle r="4.5"/><path d="M-10 0H-4.5M4.5 0H10"/></g>',
  pr: '<g stroke="#F778BA" stroke-width="2" fill="none"><circle cx="-5" cy="-6" r="2.6"/><circle cx="-5" cy="6" r="2.6"/><circle cx="6" cy="6" r="2.6"/><path d="M-5 -3.4V3.4M6 3.4V-2C6 -5 3 -6 0 -6"/></g>',
  issue: '<g stroke="#FFA198" stroke-width="2" fill="none"><circle r="8"/></g><circle r="2.2" fill="#FFA198"/>',
  repo: '<g stroke="#E6EDF3" stroke-width="2" fill="none"><path d="M-7 -8H6a1 1 0 0 1 1 1V8H-5a2 2 0 0 1-2-2Z"/><path d="M-7 4H7"/></g>',
  users: '<g stroke="#E2C5FF" stroke-width="2" fill="none"><circle cy="-3" r="4"/><path d="M-8 9c0-4 3-6 8-6s8 2 8 6"/></g>',
};

function render(s) {
  const tiles = [
    ["Stars earned", s.stars, "star"], ["Commits (last year)", s.commits, "commit"], ["Pull requests", s.prs, "pr"],
    ["Issues opened", s.issues, "issue"], ["Public repos", s.repos, "repo"], ["Followers", s.followers, "users"],
  ];
  const tilesSvg = tiles.map(([label, val, ic], i) => {
    const x = 28 + (i % 3) * 214, y = 78 + Math.floor(i / 3) * 78;
    return `<g transform="translate(${x},${y})"><g class="rise" style="animation-delay:${0.1 + i * 0.12}s">
  <rect width="198" height="64" rx="14" fill="#161b22" stroke="#30363d"/>
  <g transform="translate(30,32)">${ICON[ic]}</g>
  <text x="58" y="30" fill="#fff" font-size="24" font-weight="800" class="sans">${fmt(val)}</text>
  <text x="58" y="49" fill="#8b949e" font-size="12" class="sans">${label}</text></g></g>`;
  }).join("\n");
  let lx = 28; const barW = 944;
  const bar = s.langs.map((l, i) => { const w = Math.max(4, (l.pct / 100) * barW); const r = `<rect x="${lx}" y="268" width="${w.toFixed(1)}" height="10" fill="${l.color}"/>`; lx += w; return r; }).join("");
  let gx = 28;
  const legend = s.langs.map(l => { const t = `<g transform="translate(${gx},302)"><circle r="5" cx="5" cy="-4" fill="${l.color}"/><text x="16" y="0" fill="#C9D1D9" font-size="13" class="sans">${esc(l.name)} <tspan fill="#8b949e">${l.pct.toFixed(1)}%</tspan></text></g>`; gx += 40 + (l.name.length + 6) * 7.4; return t; }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="330" viewBox="0 0 1000 330" role="img" aria-label="GitHub stats for ${esc(USER)}">
<defs>
 <linearGradient id="ac" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F78166"/><stop offset="1" stop-color="#D2A8FF"/></linearGradient>
 <clipPath id="bc"><rect x="28" y="268" width="${barW}" height="10" rx="5"><animate attributeName="width" from="0" to="${barW}" dur="1.4s" begin="0.4s" fill="freeze"/></rect></clipPath>
 <style>
  .sans{font-family:'Segoe UI',Helvetica,Arial,sans-serif}
  @keyframes rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
  .rise{opacity:0;animation:rise .7s ease-out forwards}
  @keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
  .grow{transform-box:fill-box;transform-origin:0 50%;animation:grow 1.2s .5s ease-out both}
  @keyframes glow{0%,100%{opacity:.6}50%{opacity:1}}
  .gl{animation:glow 2.4s ease-in-out infinite}
 </style>
</defs>
<rect x="1" y="1" width="998" height="328" rx="20" fill="#0d1117" stroke="#30363d"/>
<rect x="1" y="1" width="998" height="4" rx="2" fill="url(#ac)"/>
<text x="28" y="46" fill="#fff" font-size="20" font-weight="700" class="sans">GitHub activity <tspan fill="#8b949e" font-weight="500">· @${esc(USER)}</tspan></text>
${tilesSvg}
<g transform="translate(668,78)"><g class="rise" style="animation-delay:.9s">
 <rect width="304" height="142" rx="14" fill="#161b22" stroke="#30363d"/>
 <text x="22" y="30" fill="#8b949e" font-size="12" class="sans">CONTRIBUTIONS · LAST YEAR</text>
 <text x="22" y="64" fill="url(#ac)" font-size="36" font-weight="800" class="sans">${fmt(s.year)}</text>
 <path d="M22 80H282" stroke="#30363d"/>
 <g transform="translate(22,100)"><text fill="#8b949e" font-size="12" class="sans">Current streak</text><text y="26" fill="#fff" font-size="22" font-weight="800" class="sans">${s.current} <tspan font-size="13" fill="#8b949e" font-weight="500">days</tspan></text></g>
 <g transform="translate(168,100)"><text fill="#8b949e" font-size="12" class="sans">Longest streak</text><text y="26" fill="#fff" font-size="22" font-weight="800" class="sans">${s.longest} <tspan font-size="13" fill="#8b949e" font-weight="500">days</tspan></text></g>
 <circle class="gl" cx="282" cy="28" r="5" fill="#F78166"/>
</g></g>
<text x="28" y="254" fill="#8b949e" font-size="12" class="sans">TOP LANGUAGES</text>
<rect x="28" y="268" width="${barW}" height="10" rx="5" fill="#161b22"/>
<g clip-path="url(#bc)">${bar}</g>
${legend}
</svg>`;
}

const data = compute(await fetchData());
mkdirSync("assets", { recursive: true });
writeFileSync(OUT, render(data));
console.log("Wrote", OUT, JSON.stringify({ ...data, langs: data.langs.length }));
