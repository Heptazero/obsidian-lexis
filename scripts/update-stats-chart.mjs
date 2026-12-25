import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const PLUGIN_ID = "lexis";
const STATS_URL = "https://raw.githubusercontent.com/obsidianmd/obsidian-releases/master/community-plugin-stats.json";
const OUTPUT_DIR = path.resolve("docs/stats");
const HISTORY_PATH = path.join(OUTPUT_DIR, "history.json");

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function formatCompact(n) {
  if (n === 0) return "0";
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

function readGitTagDates() {
  try {
    const raw = execFileSync(
      "git",
      ["for-each-ref", "--format=%(refname:short)\t%(creatordate:short)", "refs/tags"],
      { encoding: "utf8" },
    );
    const map = new Map();
    for (const line of raw.trim().split("\n")) {
      const [tag, date] = line.split("\t");
      if (tag && date) map.set(tag, date);
    }
    return map;
  } catch {
    return new Map();
  }
}

function buildBackfillFromVersions(pluginStats, tagDates, endDate) {
  const rows = [];
  for (const [ver, count] of Object.entries(pluginStats)) {
    if (ver === "downloads" || ver === "updated" || typeof count !== "number") continue;
    const date = tagDates.get(ver);
    if (date) rows.push({ ver, date, count });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.ver.localeCompare(b.ver, undefined, { numeric: true }));
  if (!rows.length) return { points: [], latestRelease: null };

  // Each version accrues its downloads over its active window [release_i.date, release_{i+1}.date].
  const byDate = new Map();
  byDate.set(rows[0].date, { date: rows[0].date, downloads: 0 });
  let running = 0;
  let latestRelease = null;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    running += row.count;
    let nextDate = endDate;
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[j].date > row.date) {
        nextDate = rows[j].date;
        break;
      }
    }
    const pointDate = nextDate < row.date ? row.date : nextDate;
    byDate.set(pointDate, { date: pointDate, downloads: running });
    if (/^\d+\.\d+\.\d+$/.test(row.ver)) {
      latestRelease = { version: row.ver, downloads: row.count, date: row.date };
    }
  }
  return { points: [...byDate.values()], latestRelease };
}

function mergeHistory(existingPoints, backfillPoints, todayPoint) {
  const byDate = new Map();
  for (const point of backfillPoints) {
    byDate.set(point.date, { date: point.date, downloads: point.downloads });
  }
  for (const point of existingPoints) {
    if (!point?.date || !Number.isFinite(point.downloads)) continue;
    const prev = byDate.get(point.date);
    byDate.set(point.date, {
      date: point.date,
      downloads: prev ? Math.max(prev.downloads, point.downloads) : point.downloads,
    });
  }
  if (todayPoint) {
    const prev = byDate.get(todayPoint.date);
    byDate.set(todayPoint.date, {
      date: todayPoint.date,
      downloads: prev ? Math.max(prev.downloads, todayPoint.downloads) : todayPoint.downloads,
    });
  }
  const sorted = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  // Ensure cumulative series stays non-decreasing.
  let highWater = 0;
  return sorted.map((p) => {
    highWater = Math.max(highWater, p.downloads);
    return { date: p.date, downloads: highWater };
  });
}

/**
 * Tight Auto-Scaled Y-Axis: picks the smallest clean ceiling >= max * 1.07
 * with 3 or 4 evenly spaced round ticks so the peak sits near ~87%-93% height
 * (visually full while keeping an honest 0 baseline).
 */
function computeNiceCeiling(maxValue) {
  if (maxValue <= 0) return { ceiling: 100, ticks: [0, 25, 50, 75, 100] };
  const target = maxValue * 1.07;
  const exp = Math.floor(Math.log10(target));
  const base = Math.pow(10, exp);
  const candidates = [
    [1.2, 4], [1.5, 3], [1.6, 4], [1.8, 3], [2.0, 4], [2.4, 4],
    [2.5, 5], [3.0, 3], [3.2, 4], [3.6, 3], [4.0, 4], [4.5, 3],
    [4.8, 4], [5.0, 5], [6.0, 3], [7.5, 3], [8.0, 4], [9.0, 3], [10.0, 4],
  ];
  for (const [mult, divisions] of candidates) {
    const ceiling = Math.round(mult * base);
    if (ceiling >= target) {
      const step = ceiling / divisions;
      const ticks = Array.from({ length: divisions + 1 }, (_, i) => Math.round(i * step));
      return { ceiling, ticks };
    }
  }
  const ceiling = Math.ceil(target / base) * base;
  return { ceiling, ticks: [0, ceiling / 4, ceiling / 2, (ceiling * 3) / 4, ceiling].map(Math.round) };
}

/** Fritsch-Carlson monotone cubic spline: smooth curve with zero overshoot. */
function monotoneSplinePath(coords) {
  const n = coords.length;
  if (n === 0) return "";
  if (n === 1) return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  if (n === 2) {
    return `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)} L ${coords[1].x.toFixed(1)} ${coords[1].y.toFixed(1)}`;
  }

  const dx = new Array(n - 1);
  const dy = new Array(n - 1);
  const slopes = new Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(0.001, coords[i + 1].x - coords[i].x);
    dy[i] = coords[i + 1].y - coords[i].y;
    slopes[i] = dy[i] / dx[i];
  }

  const tangents = new Array(n);
  tangents[0] = slopes[0];
  tangents[n - 1] = slopes[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangents[i] = (w1 + w2) / (w1 / slopes[i - 1] + w2 / slopes[i]);
    }
  }

  // Clamp tangents to preserve monotonicity.
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slopes[i]) < 1e-9) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const a = tangents[i] / slopes[i];
    const b = tangents[i + 1] / slopes[i];
    const sumSq = a * a + b * b;
    if (sumSq > 9) {
      const tau = 3 / Math.sqrt(sumSq);
      tangents[i] = tau * a * slopes[i];
      tangents[i + 1] = tau * b * slopes[i];
    }
  }

  let d = `M ${coords[0].x.toFixed(1)} ${coords[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    const c1x = coords[i].x + h;
    const c1y = coords[i].y + tangents[i] * h;
    const c2x = coords[i + 1].x - h;
    const c2y = coords[i + 1].y - tangents[i + 1] * h;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${coords[i + 1].x.toFixed(1)} ${coords[i + 1].y.toFixed(1)}`;
  }
  return d;
}

function formatAxisDate(isoDate) {
  const [year, month, day] = isoDate.split("-");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const label = months[Math.max(0, Number(month) - 1)] || month;
  return `${label} ${Number(day)}, '${year.slice(2)}`;
}

function computeDelta30d(points) {
  if (points.length < 2) return null;
  const latest = points[points.length - 1];
  const latestMs = Date.parse(`${latest.date}T00:00:00Z`);
  const cutoffMs = latestMs - 30 * 86400_000;
  let baseline = points[0];
  for (const point of points) {
    if (Date.parse(`${point.date}T00:00:00Z`) <= cutoffMs) baseline = point;
    else break;
  }
  const diff = latest.downloads - baseline.downloads;
  return diff > 0 ? diff : null;
}

function renderSvg(points, meta, theme) {
  const dark = theme === "dark";
  const palette = dark
    ? {
        bg: "#0d1117",
        cardBorder: "#30363d",
        title: "#f0f6fc",
        muted: "#8b949e",
        grid: "#21262d",
        line: "#a78bfa",
        glow: "rgba(167, 139, 250, 0.35)",
        areaTop: "#8b5cf6",
        areaTopOpacity: "0.38",
        areaBottomOpacity: "0.02",
        pillBg: "#1f1b38",
        pillBorder: "#4c3f91",
        pillText: "#ddd6fe",
        dotFill: "#c4b5fd",
        dotRing: "#0d1117",
      }
    : {
        bg: "#ffffff",
        cardBorder: "#d0d7de",
        title: "#1f2328",
        muted: "#656d76",
        grid: "#eaeef2",
        line: "#7c5cff",
        glow: "rgba(124, 92, 255, 0.25)",
        areaTop: "#7c5cff",
        areaTopOpacity: "0.26",
        areaBottomOpacity: "0.01",
        pillBg: "#f3f0ff",
        pillBorder: "#d5ccff",
        pillText: "#5b3fd9",
        dotFill: "#7c5cff",
        dotRing: "#ffffff",
      };

  const width = 840;
  const height = 276;
  const padLeft = 58;
  const padRight = 28;
  const padTop = 72;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const latest = points[points.length - 1] || { date: todayUtc(), downloads: 0 };
  const maxDownloads = Math.max(...points.map((p) => p.downloads), 1);
  const { ceiling, ticks } = computeNiceCeiling(maxDownloads);

  const times = points.map((p) => Date.parse(`${p.date}T00:00:00Z`));
  const minTime = times[0] ?? 0;
  const maxTime = times[times.length - 1] ?? minTime + 86400_000;
  const spanTime = Math.max(86400_000, maxTime - minTime);

  const coords = points.map((point, idx) => ({
    x: padLeft + ((times[idx] - minTime) / spanTime) * plotW,
    y: padTop + plotH - (point.downloads / ceiling) * plotH,
    point,
  }));

  const linePath = monotoneSplinePath(coords);
  const first = coords[0];
  const last = coords[coords.length - 1];
  const baselineY = padTop + plotH;
  const areaPath = `${linePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;

  const yGridSvg = ticks.map((val) => {
    const y = padTop + plotH - (val / ceiling) * plotH;
    return [
      `<line x1="${padLeft}" y1="${y.toFixed(1)}" x2="${width - padRight}" y2="${y.toFixed(1)}" stroke="${palette.grid}" stroke-width="1" ${val === 0 ? "" : 'stroke-dasharray="3 4"'} />`,
      `<text x="${padLeft - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${palette.muted}" font-size="11">${formatCompact(val)}</text>`,
    ].join("");
  }).join("\n    ");

  // 5 evenly spaced date ticks along the X axis.
  const xTickCount = Math.min(5, Math.max(2, points.length));
  const xLabelsSvg = Array.from({ length: xTickCount }, (_, i) => {
    const frac = i / (xTickCount - 1);
    const ts = minTime + frac * spanTime;
    const iso = new Date(ts).toISOString().slice(0, 10);
    const x = padLeft + frac * plotW;
    const anchor = i === 0 ? "start" : i === xTickCount - 1 ? "end" : "middle";
    return `<text x="${x.toFixed(1)}" y="${height - 14}" text-anchor="${anchor}" fill="${palette.muted}" font-size="11">${formatAxisDate(iso)}</text>`;
  }).join("\n    ");

  const gradId = `lexisArea_${theme}`;
  const clipId = `lexisClip_${theme}`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Lexis Obsidian Downloads: ${formatNumber(latest.downloads)}">
  <defs>
    <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${palette.areaTop}" stop-opacity="${palette.areaTopOpacity}" />
      <stop offset="100%" stop-color="${palette.areaTop}" stop-opacity="${palette.areaBottomOpacity}" />
    </linearGradient>
    <clipPath id="${clipId}">
      <rect x="${padLeft}" y="${padTop - 8}" width="${plotW + 8}" height="${plotH + 10}" />
    </clipPath>
  </defs>

  <rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="12" fill="${palette.bg}" stroke="${palette.cardBorder}" />

  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif">
    <!-- Header -->
    <text x="${padLeft}" y="30" fill="${palette.title}" font-size="15" font-weight="600">Obsidian Community Downloads</text>
    <text x="${padLeft}" y="49" fill="${palette.muted}" font-size="11.5">Cumulative installs from obsidian-releases · Updated ${latest.date}</text>

    <!-- Total KPI -->
    <text x="${width - padRight}" y="34" text-anchor="end" fill="${palette.title}" font-size="24" font-weight="700" letter-spacing="-0.5">${formatNumber(latest.downloads)}</text>
    <text x="${width - padRight}" y="50" text-anchor="end" fill="${palette.muted}" font-size="11">Total installs</text>

    <!-- Grid & Axis -->
    ${yGridSvg}
    ${xLabelsSvg}

    <!-- Area + Monotone Curve -->
    <g clip-path="url(#${clipId})">
      <path d="${areaPath}" fill="url(#${gradId})" />
      <path d="${linePath}" fill="none" stroke="${palette.line}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
    </g>

    <!-- Peak / Latest Endpoint Highlight -->
    <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="8" fill="${palette.glow}" />
    <circle cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="4.2" fill="${palette.dotFill}" stroke="${palette.dotRing}" stroke-width="2" />
  </g>
</svg>
`;
}

async function fetchLiveStats() {
  try {
    const response = await fetch(STATS_URL, { headers: { "User-Agent": "obsidian-lexis-stats-updater" } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const allStats = await response.json();
    return allStats?.[PLUGIN_ID] || null;
  } catch (fetchError) {
    try {
      const raw = execFileSync("curl", ["-fsSL", STATS_URL], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
      const allStats = JSON.parse(raw);
      return allStats?.[PLUGIN_ID] || null;
    } catch {
      console.warn(`[stats] Could not fetch live stats (${fetchError.message}); using cached history.`);
      return null;
    }
  }
}

async function main() {
  await mkdir(OUTPUT_DIR, { recursive: true });
  let existing = { points: [], latestRelease: null };
  try {
    existing = JSON.parse(await readFile(HISTORY_PATH, "utf8"));
  } catch {
    // First run: history.json will be created.
  }

  const pluginStats = await fetchLiveStats();

  const tagDates = readGitTagDates();
  const backfill = pluginStats ? buildBackfillFromVersions(pluginStats, tagDates, todayUtc()) : { points: [], latestRelease: existing.latestRelease };
  const todayPoint = pluginStats && Number.isFinite(pluginStats.downloads)
    ? { date: todayUtc(), downloads: pluginStats.downloads }
    : null;

  const points = mergeHistory(existing.points || [], backfill.points, todayPoint);
  if (!points.length) throw new Error("No download history available to render.");

  const latestRelease = backfill.latestRelease || existing.latestRelease || null;
  const payload = {
    pluginId: PLUGIN_ID,
    updatedAt: todayUtc(),
    totalDownloads: points[points.length - 1].downloads,
    latestRelease,
    points,
  };

  await writeFile(HISTORY_PATH, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await writeFile(path.join(OUTPUT_DIR, "downloads-light.svg"), renderSvg(points, payload, "light"), "utf8");
  await writeFile(path.join(OUTPUT_DIR, "downloads-dark.svg"), renderSvg(points, payload, "dark"), "utf8");
  console.log(`Updated Lexis download charts: ${payload.totalDownloads} total across ${points.length} points.`);
}

await main();
