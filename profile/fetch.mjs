import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');

const USER_AGENT = 'pranaykhodade1922-dot-profile-builder/2.0';

async function fetchJson(url, token = '', options = {}) {
  const headers = {
    'User-Agent': USER_AGENT,
    Accept: 'application/vnd.github+json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status} for ${url}: ${body.slice(0, 200)}`);
    err.status = res.status;
    err.isAuthError = res.status === 401;
    err.isRateLimit = res.status === 403 && /rate limit/i.test(body);
    throw err;
  }
  return res.json();
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT },
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} for ${url}`);
    err.status = res.status;
    throw err;
  }
  return res.text();
}

async function graphql(query, variables, token) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      'User-Agent': USER_AGENT,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`GraphQL HTTP ${res.status}: ${body.slice(0, 200)}`);
    err.status = res.status;
    err.isAuthError = res.status === 401;
    err.isRateLimit = res.status === 403 && /rate limit/i.test(body);
    throw err;
  }
  const payload = await res.json();
  if (payload.errors?.length) {
    throw new Error(`GraphQL errors: ${payload.errors.map((e) => e.message).join('; ')}`);
  }
  return payload.data;
}

/**
 * Computes current streak, longest streak, active days, and recent weeks
 * from chronologically sorted daily contribution records [{ date, count }].
 */
export function computeContributionMetrics(days) {
  if (!Array.isArray(days) || days.length === 0) {
    return {
      totalInWindow: null,
      activeDays: null,
      currentStreak: null,
      longestStreak: null,
      recentWeeks: [],
    };
  }

  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  const todayIso = new Date().toISOString().slice(0, 10);
  const upToToday = sorted.filter((d) => d.date <= todayIso);

  let totalInWindow = 0;
  let activeDays = 0;

  let longestCount = 0;
  let longestStart = null;
  let longestEnd = null;

  let runCount = 0;
  let runStart = null;

  for (const day of upToToday) {
    totalInWindow += day.count;
    if (day.count > 0) {
      activeDays += 1;
      if (runCount === 0) runStart = day.date;
      runCount += 1;
      if (runCount >= longestCount) {
        longestCount = runCount;
        longestStart = runStart;
        longestEnd = day.date;
      }
    } else {
      runCount = 0;
      runStart = null;
    }
  }

  // Current streak: if today has 0 contributions so far, continue counting from yesterday.
  let currentCount = 0;
  let currentStart = null;
  let currentEnd = null;
  let idx = upToToday.length - 1;
  if (idx >= 0 && upToToday[idx].date === todayIso && upToToday[idx].count === 0) {
    idx -= 1;
  }
  while (idx >= 0 && upToToday[idx].count > 0) {
    if (currentCount === 0) currentEnd = upToToday[idx].date;
    currentStart = upToToday[idx].date;
    currentCount += 1;
    idx -= 1;
  }

  // Last 18 weeks (126 days) grouped into columns of 7 days for mini contribution matrix.
  const tail = upToToday.slice(-126);
  const recentWeeks = [];
  for (let i = 0; i < tail.length; i += 7) {
    recentWeeks.push(tail.slice(i, i + 7));
  }

  return {
    totalInWindow,
    activeDays,
    currentStreak: {
      days: currentCount,
      start: currentStart,
      end: currentEnd,
    },
    longestStreak: {
      days: longestCount,
      start: longestStart,
      end: longestEnd,
    },
    recentWeeks,
  };
}

/**
 * Aggregates repository language byte counts into sorted percentages summing to 100 squares.
 */
export function buildLanguageDistribution(languageBytesMap) {
  const entries = Object.entries(languageBytesMap)
    .filter(([, bytes]) => typeof bytes === 'number' && bytes > 0)
    .sort((a, b) => b[1] - a[1]);

  const totalBytes = entries.reduce((acc, [, bytes]) => acc + bytes, 0);
  if (totalBytes === 0) {
    return { totalBytes: 0, languages: [] };
  }

  const top = entries.slice(0, 5);
  const restBytes = entries.slice(5).reduce((acc, [, b]) => acc + b, 0);
  const combined = restBytes > 0 ? [...top, ['Other', restBytes]] : top;

  const raw = combined.map(([name, bytes]) => {
    const exact = (bytes / totalBytes) * 100;
    return {
      name,
      bytes,
      percent: Number(exact.toFixed(1)),
      squares: Math.floor(exact),
      remainder: exact - Math.floor(exact),
    };
  });

  let allocated = raw.reduce((acc, item) => acc + item.squares, 0);
  const byRemainder = [...raw].sort((a, b) => b.remainder - a.remainder);
  let i = 0;
  while (allocated < 100 && byRemainder.length > 0) {
    const target = byRemainder[i % byRemainder.length];
    target.squares += 1;
    allocated += 1;
    i += 1;
  }

  return {
    totalBytes,
    languages: raw.map(({ name, bytes, percent, squares }) => ({
      name,
      bytes,
      percent,
      squares,
    })),
  };
}

async function fetchViaGraphQL(username, excludeForks, token) {
  const userQuery = `
    query($login: String!) {
      user(login: $login) {
        login
        name
        createdAt
        followers { totalCount }
        pullRequests { totalCount }
        issues { totalCount }
        repositories(first: 100, privacy: PUBLIC, ownerAffiliations: OWNER, orderBy: { field: STARGAZERS, direction: DESC }) {
          totalCount
          nodes {
            name
            isFork
            stargazerCount
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node { name }
              }
            }
          }
        }
        contributionsCollection {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
      }
    }
  `;

  const data = await graphql(userQuery, { login: username }, token);
  const user = data.user;
  if (!user) throw new Error(`GitHub user ${username} not found via GraphQL`);

  const createdYear = new Date(user.createdAt).getUTCFullYear();
  const currentYear = new Date().getUTCFullYear();
  let totalContributionsAllTime = 0;

  for (let year = createdYear; year <= currentYear; year++) {
    const from = `${year}-01-01T00:00:00Z`;
    const to = `${year}-12-31T23:59:59Z`;
    const yearData = await graphql(
      `query($login: String!, $from: DateTime!, $to: DateTime!) {
        user(login: $login) {
          contributionsCollection(from: $from, to: $to) {
            contributionCalendar { totalContributions }
          }
        }
      }`,
      { login: username, from, to },
      token
    );
    totalContributionsAllTime +=
      yearData.user?.contributionsCollection?.contributionCalendar?.totalContributions || 0;
  }

  const repoNodes = user.repositories?.nodes || [];
  const totalStars = repoNodes.reduce((sum, r) => sum + (r.stargazerCount || 0), 0);

  const langBytes = {};
  for (const repo of repoNodes) {
    if (excludeForks && repo.isFork) continue;
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name) continue;
      langBytes[name] = (langBytes[name] || 0) + edge.size;
    }
  }

  const days = [];
  for (const week of user.contributionsCollection?.contributionCalendar?.weeks || []) {
    for (const day of week.contributionDays || []) {
      days.push({ date: day.date, count: day.contributionCount });
    }
  }

  return {
    source: 'graphql',
    user: {
      login: user.login,
      name: user.name,
      createdAt: user.createdAt,
    },
    stats: {
      totalContributions: totalContributionsAllTime,
      lastYearContributions:
        user.contributionsCollection?.contributionCalendar?.totalContributions ?? null,
      publicRepos: user.repositories?.totalCount ?? null,
      followers: user.followers?.totalCount ?? null,
      pullRequests: user.pullRequests?.totalCount ?? null,
      issues: user.issues?.totalCount ?? null,
      stars: totalStars,
    },
    languages: buildLanguageDistribution(langBytes),
    languagesComplete: true,
    contributions: computeContributionMetrics(days),
    errors: [],
  };
}

/**
 * Parses daily contributions from GitHub's public contributions calendar HTML.
 */
async function fetchPublicContributionDays(username) {
  const html = await fetchText(`https://github.com/users/${encodeURIComponent(username)}/contributions`);
  const idToDate = new Map();
  const tdRegex = /<td\b([^>]*)>/g;
  let match;
  while ((match = tdRegex.exec(html)) !== null) {
    const attrs = match[1];
    const idMatch = attrs.match(/\bid="(contribution-day-component-[^"]+)"/);
    const dateMatch = attrs.match(/\bdata-date="(\d{4}-\d{2}-\d{2})"/);
    if (idMatch && dateMatch) {
      idToDate.set(idMatch[1], dateMatch[1]);
    }
  }

  const days = [];
  const tipRegex = /<tool-tip\b([^>]*)>([^<]+)<\/tool-tip>/g;
  while ((match = tipRegex.exec(html)) !== null) {
    const attrs = match[1];
    const forMatch = attrs.match(/\bfor="(contribution-day-component-[^"]+)"/);
    if (!forMatch) continue;
    const date = idToDate.get(forMatch[1]);
    if (!date) continue;
    const text = match[2].trim();
    const numMatch = text.match(/^(\d+)\s+contribution/i);
    const count = numMatch ? Number.parseInt(numMatch[1], 10) : 0;
    days.push({ date, count });
  }

  const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
  const lastYearTotal = totalMatch ? Number.parseInt(totalMatch[1].replace(/,/g, ''), 10) : null;

  return { days, lastYearTotal };
}

async function fetchViaRestFallback(username, excludeForks, token = '') {
  const errors = [];
  let activeToken = token;
  let invalidTokenDetected = false;

  const restGet = async (url, label) => {
    try {
      return await fetchJson(url, activeToken);
    } catch (err) {
      if (err.isAuthError && activeToken) {
        invalidTokenDetected = true;
        console.warn(`WARN: Token rejected (HTTP 401) during ${label}; retrying unauthenticated.`);
        errors.push(`${label}: invalid GITHUB_TOKEN (HTTP 401)`);
        activeToken = '';
        return await fetchJson(url, '');
      }
      throw err;
    }
  };

  let user = null;
  let prCount = null;
  let issueCount = null;
  let totalStars = null;
  let langBytes = {};
  let languagesComplete = false;

  try {
    user = await restGet(`https://api.github.com/users/${encodeURIComponent(username)}`, 'REST user profile');
  } catch (err) {
    errors.push(`REST user profile: ${err.message}`);
    console.warn(`WARN: Failed to fetch REST user profile: ${err.message}`);
  }

  try {
    const repos = await restGet(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100`,
      'REST repositories'
    );
    totalStars = repos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0);

    languagesComplete = true;
    for (const repo of repos) {
      if (excludeForks && repo.fork) continue;
      if (!repo.size) continue;
      try {
        const repoLangs = await restGet(repo.languages_url, `REST languages (${repo.name})`);
        for (const [lang, bytes] of Object.entries(repoLangs)) {
          langBytes[lang] = (langBytes[lang] || 0) + bytes;
        }
      } catch (err) {
        errors.push(`REST languages (${repo.name}): ${err.message}`);
        console.warn(`WARN: Language fetch failed for ${repo.name}: ${err.message}`);
        languagesComplete = false;
        break;
      }
    }
  } catch (err) {
    errors.push(`REST repositories: ${err.message}`);
    console.warn(`WARN: Failed to fetch REST repos: ${err.message}`);
  }

  try {
    const prs = await restGet(
      `https://api.github.com/search/issues?q=${encodeURIComponent(`author:${username} type:pr`)}&per_page=1`,
      'REST search PRs'
    );
    prCount = typeof prs.total_count === 'number' ? prs.total_count : null;
  } catch (err) {
    errors.push(`REST PR search: ${err.message}`);
    console.warn(`WARN: Failed to fetch PR count: ${err.message}`);
  }

  try {
    const issues = await restGet(
      `https://api.github.com/search/issues?q=${encodeURIComponent(`author:${username} type:issue`)}&per_page=1`,
      'REST search issues'
    );
    issueCount = typeof issues.total_count === 'number' ? issues.total_count : null;
  } catch (err) {
    errors.push(`REST issue search: ${err.message}`);
    console.warn(`WARN: Failed to fetch issue count: ${err.message}`);
  }

  let streakMetrics = computeContributionMetrics([]);
  let lastYearTotal = null;
  try {
    const contrib = await fetchPublicContributionDays(username);
    streakMetrics = computeContributionMetrics(contrib.days);
    lastYearTotal = contrib.lastYearTotal ?? streakMetrics.totalInWindow;
  } catch (err) {
    errors.push(`Contributions calendar: ${err.message}`);
    console.warn(`WARN: Failed to fetch public contributions calendar: ${err.message}`);
  }

  return {
    source: 'rest+contributions',
    invalidTokenDetected,
    user: {
      login: user?.login || username,
      name: user?.name || null,
      createdAt: user?.created_at || null,
    },
    stats: {
      totalContributions: lastYearTotal,
      lastYearContributions: lastYearTotal,
      publicRepos: typeof user?.public_repos === 'number' ? user.public_repos : null,
      followers: typeof user?.followers === 'number' ? user.followers : null,
      pullRequests: prCount,
      issues: issueCount,
      stars: totalStars,
    },
    languages: languagesComplete ? buildLanguageDistribution(langBytes) : { totalBytes: 0, languages: [] },
    languagesComplete,
    contributions: streakMetrics,
    errors,
  };
}

/**
 * Merges freshly fetched metrics with previously saved valid metrics so transient
 * API errors never overwrite good data with fake numbers and stale fields are flagged.
 */
export function mergeWithPreviousData(fresh, prev, { nowIso, authMode }) {
  const staleFields = [];
  const prevFreshAt = prev?.lastFreshAt || {};
  const lastFreshAt = {
    stats: prevFreshAt.stats || prev?.fetchedAt || null,
    languages: prevFreshAt.languages || prev?.fetchedAt || null,
    contributions: prevFreshAt.contributions || prev?.fetchedAt || null,
  };

  const statKeys = [
    'totalContributions',
    'lastYearContributions',
    'publicRepos',
    'followers',
    'pullRequests',
    'issues',
    'stars',
  ];

  const mergedStats = {};
  let anyStatsFresh = false;
  let anyStatsStale = false;

  for (const key of statKeys) {
    const freshVal = fresh.stats?.[key];
    const prevVal = prev?.stats?.[key];
    if (typeof freshVal === 'number' && !Number.isNaN(freshVal)) {
      mergedStats[key] = freshVal;
      anyStatsFresh = true;
    } else if (typeof prevVal === 'number' && !Number.isNaN(prevVal)) {
      mergedStats[key] = prevVal;
      staleFields.push(`stats.${key}`);
      anyStatsStale = true;
    } else {
      mergedStats[key] = null;
    }
  }
  if (anyStatsFresh && !anyStatsStale) {
    lastFreshAt.stats = nowIso;
  }

  let mergedLanguages;
  if (fresh.languagesComplete) {
    mergedLanguages = fresh.languages;
    lastFreshAt.languages = nowIso;
  } else if (prev?.languages?.languages?.length > 0) {
    mergedLanguages = prev.languages;
    staleFields.push('languages');
  } else {
    mergedLanguages = { totalBytes: 0, languages: [] };
  }

  let mergedContributions;
  const freshContribOk =
    typeof fresh.contributions?.activeDays === 'number' &&
    Array.isArray(fresh.contributions?.recentWeeks) &&
    fresh.contributions.recentWeeks.length > 0;
  const prevContribOk =
    typeof prev?.contributions?.activeDays === 'number' &&
    Array.isArray(prev?.contributions?.recentWeeks) &&
    prev.contributions.recentWeeks.length > 0;

  if (freshContribOk) {
    mergedContributions = fresh.contributions;
    lastFreshAt.contributions = nowIso;
  } else if (prevContribOk) {
    mergedContributions = prev.contributions;
    staleFields.push('contributions');
  } else {
    mergedContributions = fresh.contributions;
  }

  const user = {
    login: fresh.user?.login || prev?.user?.login,
    name: fresh.user?.name || prev?.user?.name || 'Pranay Khodade',
    createdAt: fresh.user?.createdAt || prev?.user?.createdAt || null,
  };

  return {
    source: fresh.source,
    authMode,
    fetchedAt: nowIso,
    stale: staleFields.length > 0,
    staleFields,
    lastFreshAt,
    errors: fresh.errors || [],
    user,
    stats: mergedStats,
    languages: mergedLanguages,
    contributions: mergedContributions,
  };
}

export async function fetchGitHubProfileData() {
  const config = JSON.parse(await fs.readFile(path.join(ROOT_DIR, 'profile/config.json'), 'utf8'));
  const username = config.github.username;
  const excludeForks = Boolean(config.github.excludeForks);
  const token = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();

  const dataPath = path.join(ROOT_DIR, 'profile/data.json');
  let prevData = null;
  try {
    prevData = JSON.parse(await fs.readFile(dataPath, 'utf8'));
  } catch {
    prevData = null;
  }

  let authMode = token ? 'authenticated' : 'unauthenticated';
  let fresh;

  if (!token) {
    console.warn(
      'INFO: GITHUB_TOKEN / GH_TOKEN is not set. Using unauthenticated REST API (60 req/hr limit) + public contributions page.'
    );
    fresh = await fetchViaRestFallback(username, excludeForks, '');
  } else {
    try {
      fresh = await fetchViaGraphQL(username, excludeForks, token);
    } catch (err) {
      if (err.isAuthError) {
        authMode = 'invalid_token';
        console.error(
          'ERROR: GITHUB_TOKEN / GH_TOKEN was rejected (HTTP 401 Unauthorized). Falling back to unauthenticated public endpoints.'
        );
        fresh = await fetchViaRestFallback(username, excludeForks, '');
        fresh.errors.unshift(`GraphQL auth failed: ${err.message}`);
      } else {
        console.warn(`WARN: GraphQL fetch failed (${err.message}); falling back to authenticated REST + contributions HTML.`);
        fresh = await fetchViaRestFallback(username, excludeForks, token);
        fresh.errors.unshift(`GraphQL fallback: ${err.message}`);
        if (fresh.invalidTokenDetected) authMode = 'invalid_token';
      }
    }
  }

  const nowIso = new Date().toISOString();
  const merged = mergeWithPreviousData(fresh, prevData, { nowIso, authMode });

  await fs.writeFile(dataPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  return merged;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = await fetchGitHubProfileData();
  console.log(`Fetched GitHub data (source=${data.source}, auth=${data.authMode}, stale=${data.stale}) -> profile/data.json`);
  if (data.stale) {
    console.warn(`WARN: Preserved stale fields due to API errors: ${data.staleFields.join(', ')}`);
  }
  console.log(JSON.stringify(data.stats, null, 2));
}
