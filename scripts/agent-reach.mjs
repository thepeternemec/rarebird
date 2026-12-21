// Run once on a dedicated operator host. No installation, account setup or scheduler here.
// node scripts/agent-reach.mjs --x [--send]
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

function xSearch(now) {
  const handles = sources.x.map(handle => "from:" + handle).join(" OR ");
  return ["twitter", "search", "(" + handles + ") -filter:nativeretweets -filter:replies since_time:" + Math.floor((now - hour) / 1000)];
}

// Agent Reach 1.6 normalizes OpenCLI rows in items. Never forward raw rows,
// session data, attachments, comments, display names or linked destinations.
function normalize(item) {
  if (!item || typeof item !== "object" || typeof item.url !== "string") return null;
  if ([item, item.raw].some(row => row && (row.protected || row.private || row.is_private ||
    row.is_protected || row.promoted || row.retweeted_status))) return null;
  const original = item.text;
  if (typeof original !== "string" || /^RT\s+@/i.test(original.trim())) return null;
  const title = original.replace(/https?:\/\/\S+/gi, " ").replace(/\s+/g, " ").trim();
  if (!title || title.length > 500) return null;
  // OpenCLI emits /i/status/ links, with the actual screen name in author.
  const match = /^https:\/\/(?:x|twitter)\.com\/([a-z0-9_]{1,15})\/status\/([1-9]\d{17,19})\/?(?:[?#].*)?$/i.exec(item.url);
  const handle = typeof item.author === "string" ? item.author.replace(/^@/, "").toLowerCase() : "";
  if (!match || !sources.x.includes(handle) || !["i", handle].includes(match[1].toLowerCase())) return null;
  const id = match[2];
  const timestamp = Number(BigInt(id) >> 22n) + 1288834974657;
  return { platform: "x", url: "https://x.com/" + handle + "/status/" + id, title, published_at: new Date(timestamp).toISOString() };
}

async function readX(job, exec, env) {
  const [channel, action] = job;
  const options = {
    shell: false, timeout: 45_000, killSignal: "SIGKILL", maxBuffer: 512 * 1024, encoding: "utf8",
    env: Object.fromEntries(["PATH", "HOME", "USER", "TMPDIR", "LANG", "LC_ALL"].filter(key => env[key]).map(key => [key, env[key]])),
  };
  const argv = [...job, "--backend", "opencli", "--limit", String(maxPosts), "--timeout", "35"];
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
      result.backend !== "opencli" || !Array.isArray(result.items) || result.items.length > maxPosts) {
    throw new Error(channel + " returned an unexpected Agent Reach response");
  }
  const posts = result.items.map(normalize).filter(Boolean);
  if (result.items.length && !posts.length) throw new Error(channel + " returned no usable public posts");
  return posts;
}

export async function collectAgentReach(args, {
  exec = promisify(execFile), request = fetch, env = process.env, clock = Date.now,
} = {}) {
  if (args[0] !== "--x" || args.length > 2 || (args.length === 2 && args[1] !== "--send")) {
    throw new Error("Usage: node scripts/agent-reach.mjs --x [--send]");
  }
  const send = args.includes("--send");
  const token = env.RAREBIRD_AGENT_REACH_TOKEN;
  if (send && (typeof token !== "string" || !/^[\x21-\x7e]{32,512}$/.test(token))) throw new Error("Set RAREBIRD_AGENT_REACH_TOKEN before sending");
  const seen = new Map();
  for (const post of await readX(xSearch(clock()), exec, env)) {
    if (!seen.has(post.url)) seen.set(post.url, post);
  }
  const now = clock();
  const posts = [...seen.values()].filter(post => {
    const age = now - Date.parse(post.published_at);
    return age >= 0 && age < hour;
  }).sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at)).slice(0, maxPosts);
  const batch = { version: 1, collected_at: new Date(now).toISOString(), posts };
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
    console.log(JSON.stringify({ sent: args.includes("--send"), collected_at: batch.collected_at, posts: batch.posts.length }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
