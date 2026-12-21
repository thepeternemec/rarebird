// Run once on a dedicated operator host. No installation, account setup or scheduler here.
// node scripts/agent-reach.mjs --x --reddit [--send]
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

const sources = JSON.parse(readFileSync(new URL("../apps/api/src/lib/agent-reach-sources.json", import.meta.url), "utf8"));
const endpoint = "https://www.rarebird.network/api/internal/agent-reach";
const hour = 3600_000;
const maxPosts = 16;
const limitBytes = 24 * 1024;
const failureCodes = new Set(["NEED_LOGIN", "NEED_SETUP", "RATE_LIMITED", "PLATFORM_BLOCKED", "BUSY", "TIMEOUT", "UPSTREAM_BROKEN", "BAD_INPUT", "NOT_FOUND"]);

function commands(args, now) {
  if (args.some(arg => !["--x", "--reddit", "--send"].includes(arg)) || !(args.includes("--x") || args.includes("--reddit"))) {
    throw new Error("Usage: node scripts/agent-reach.mjs --x and/or --reddit [--send]");
  }
  const jobs = [];
  if (args.includes("--x")) {
    const handles = sources.x.map(handle => "from:" + handle).join(" OR ");
    jobs.push(["twitter", "search", "(" + handles + ") -filter:nativeretweets -filter:replies since_time:" + Math.floor((now - hour) / 1000)]);
  }
  if (args.includes("--reddit")) {
    for (const community of sources.reddit) jobs.push(["reddit", "subreddit", community]);
  }
  return jobs;
}

// Agent Reach 1.6 normalizes OpenCLI rows in items. Never forward raw rows,
// session data, attachments, comments, display names or linked destinations.
function normalize(item, [channel, , target]) {
  if (!item || typeof item !== "object" || typeof item.url !== "string") return null;
  if ([item, item.raw].some(row => row && (row.protected || row.private || row.is_private ||
    row.is_protected || row.promoted || row.retweeted_status || row.subreddit_type === "private"))) return null;
  const x = channel === "twitter";
  const original = x ? item.text : item.title;
  if (typeof original !== "string" || /^RT\s+@/i.test(original.trim())) return null;
  const title = original.replace(/https?:\/\/\S+/gi, " ").replace(/\s+/g, " ").trim();
  if (!title || title.length > 500) return null;
  if (x) {
    // OpenCLI emits /i/status/ links, with the actual screen name in author.
    const match = /^https:\/\/(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/status\/([1-9]\d{17,19})\/?(?:[?#].*)?$/i.exec(item.url);
    const handle = typeof item.author === "string" ? item.author.replace(/^@/, "").toLowerCase() : "";
    if (!match || !sources.x.includes(handle) || !["i", handle].includes(match[1].toLowerCase())) return null;
    const id = match[2];
    const timestamp = Number(BigInt(id) >> 22n) + 1288834974657;
    return { platform: "x", url: "https://x.com/" + handle + "/status/" + id, title, published_at: new Date(timestamp).toISOString() };
  }
  const match = /^https:\/\/(?:www\.)?reddit\.com\/r\/([a-z0-9_]+)\/comments\/([a-z0-9]{3,15})(?:\/[^/?#]*)?\/?(?:[?#].*)?$/i.exec(item.url);
  if (!match || match[1].toLowerCase() !== target) return null;
  // created_utc is normalized to this UTC field by Agent Reach. Reject relative times.
  const at = item.published_at;
  if (typeof at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(at) || !Number.isFinite(Date.parse(at))) return null;
  const published_at = new Date(at).toISOString();
  if (!published_at.startsWith(at.slice(0, 19))) return null;
  return { platform: "reddit", url: "https://www.reddit.com/r/" + target + "/comments/" + match[2].toLowerCase() + "/", title, published_at };
}

async function readChannel(job, exec, env) {
  const [channel, action] = job;
  const options = {
    shell: false, timeout: 45_000, killSignal: "SIGKILL", maxBuffer: 512 * 1024, encoding: "utf8",
    env: Object.fromEntries(["PATH", "HOME", "USER", "TMPDIR", "LANG", "LC_ALL"].filter(key => env[key]).map(key => [key, env[key]])),
  };
  const argv = [...job, "--backend", "opencli", "--limit", "16", "--timeout", "35"];
  let stdout, failed = false;
  try {
    ({ stdout } = await exec("agent-reach", argv, options));
  } catch (error) {
    // CLI errors may return a JSON envelope and a nonzero exit. Never log stderr.
    if (error.code === "ENOENT") throw new Error("Agent Reach CLI is unavailable");
    stdout = error.stdout;
    failed = true;
  }
  let result;
  try { result = JSON.parse(stdout); } catch { throw new Error(channel + " returned no valid Agent Reach response"); }
  if (failed || result?.ok !== true || result.error) {
    const code = result?.error?.code;
    throw new Error(channel + " stopped: " + (failureCodes.has(code) ? code : "collection failed"));
  }
  if (result.schema_version !== 1 || result.channel !== channel || result.action !== action ||
      result.backend !== "opencli" || !Array.isArray(result.items) || result.items.length > 16) {
    throw new Error(channel + " returned an unexpected Agent Reach response");
  }
  const posts = result.items.map(item => normalize(item, job)).filter(Boolean);
  if (result.items.length && !posts.length) throw new Error(channel + " returned no usable public posts");
  return posts;
}

export async function collectAgentReach(args, {
  exec = promisify(execFile), request = fetch, env = process.env, clock = Date.now,
} = {}) {
  const jobs = commands(args, clock());
  const send = args.includes("--send");
  const token = env.RAREBIRD_AGENT_REACH_TOKEN;
  if (send && (typeof token !== "string" || !/^[\x21-\x7e]{32,512}$/.test(token))) throw new Error("Set RAREBIRD_AGENT_REACH_TOKEN before sending");
  const seen = new Map(), incomplete = new Set();
  let successful = 0, lastError;
  for (const job of jobs) {
    const source = job[0] === "twitter" ? "x" : "reddit";
    // Never retry on a platform after a failed read, even for a second subreddit.
    if (incomplete.has(source)) continue;
    try {
      const rows = await readChannel(job, exec, env);
      successful++;
      for (const post of rows) if (!seen.has(post.url)) seen.set(post.url, post);
    } catch (error) {
      if (error.message === "Agent Reach CLI is unavailable") throw error;
      incomplete.add(source);
      lastError = error;
    }
  }
  if (!successful) throw lastError;
  const now = clock();
  const posts = [...seen.values()].filter(post => {
    const age = now - Date.parse(post.published_at);
    return age >= 0 && age < hour;
  }).sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)).slice(0, maxPosts);
  const batch = { version: 1, collected_at: new Date(now).toISOString(), posts, incomplete: [...incomplete] };
  while (Buffer.byteLength(JSON.stringify(batch)) > limitBytes) posts.pop();
  if (send) {
    const response = await request(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify(batch),
    }).catch(() => { throw new Error("Social upload failed"); });
    if (!response.ok) throw new Error("Social upload rejected (HTTP " + response.status + ")");
  }
  return batch;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  try {
    const batch = await collectAgentReach(args);
    console.log(JSON.stringify({ sent: args.includes("--send"), collected_at: batch.collected_at, posts: batch.posts.length, incomplete: batch.incomplete }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
