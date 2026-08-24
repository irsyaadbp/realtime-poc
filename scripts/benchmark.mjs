import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { resolve } from "node:path";

const argument = (name, fallback) => {
  const value = process.argv.find((item) => item.startsWith(`--${name}=`));
  return value ? value.slice(name.length + 3) : fallback;
};
const hasFlag = (name) => process.argv.includes(`--${name}`);
const selectedPath = argument("path", "all");
const viewers = Number(argument("viewers", process.env.BENCHMARK_VIEWERS ?? "3"));
const events = Number(argument("events", process.env.BENCHMARK_EVENTS ?? "5"));
const port = Number(argument("port", process.env.PORT ?? "3000"));
const baseUrl = (argument("base-url", process.env.BENCHMARK_BASE_URL ?? `http://localhost:${port}`)).replace(/\/$/, "");
const shouldOpenBrowser = !hasFlag("no-open");
const providers = selectedPath === "all" ? ["rtdb", "firestore", "sse"] : [selectedPath];
const providerPaths = { rtdb: "rtdb", firestore: "firestore", sse: "sse" };

if (!providers.every((provider) => provider in providerPaths)) throw new Error("--path must be all, rtdb, firestore, or sse.");
if (!Number.isInteger(viewers) || viewers < 1 || viewers > 20) throw new Error("--viewers must be an integer from 1 to 20.");
if (!Number.isInteger(events) || events < 1 || events > 20) throw new Error("--events must be an integer from 1 to 20.");

const wait = (milliseconds) => new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));
const post = async (path, body) => {
  const response = await fetch(`${baseUrl}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error(`${path} failed: ${await response.text()}`);
  return response.json();
};
const getReport = async (sessionId) => {
  const response = await fetch(`${baseUrl}/api/benchmark?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not read benchmark report: ${await response.text()}`);
  return response.json();
};

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/`);
      if (response.ok) return;
    } catch { /* Server is still starting. */ }
    await wait(1000);
  }
  throw new Error(`The app did not start at ${baseUrl} within 60 seconds.`);
}

async function ensureServer() {
  try {
    const response = await fetch(`${baseUrl}/`);
    if (response.ok) return false;
  } catch { /* Start a local server below. */ }
  if (!baseUrl.startsWith("http://localhost:")) throw new Error("A non-local --base-url must already be running.");
  const command = process.platform === "win32" ? (process.env.ComSpec ?? "cmd.exe") : "pnpm";
  const args = process.platform === "win32"
    ? ["/d", "/s", "/c", `pnpm exec next dev --port ${port}`]
    : ["exec", "next", "dev", "--port", String(port)];
  const child = spawn(command, args, { stdio: "ignore", windowsHide: true });
  child.unref();
  await waitForServer();
  return true;
}

function openBrowser(urls, sessionId) {
  const candidates = [
    process.env.BENCHMARK_BROWSER,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
  ].filter(Boolean);
  const browser = candidates.find((candidate) => existsSync(candidate));
  if (!browser) throw new Error("Chrome or Edge was not found. Set BENCHMARK_BROWSER to its executable path, or use --no-open.");
  const profileDirectory = resolve("benchmark-results", `chrome-profile-${sessionId}`);
  const child = spawn(browser, ["--new-window", `--user-data-dir=${profileDirectory}`, "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-features=CalculateNativeWinOcclusion", ...urls], { detached: true, stdio: "ignore", windowsHide: false });
  child.unref();
}

function summary(report, sessionId, matchId) {
  const webhookDurations = report.webhookDurationMs.toSorted((left, right) => left - right);
  const p50 = webhookDurations.length ? webhookDurations[Math.ceil(webhookDurations.length * 0.5) - 1] : null;
  const p95 = webhookDurations.length ? webhookDurations[Math.ceil(webhookDurations.length * 0.95) - 1] : null;
  return {
    benchmarkedAt: new Date().toISOString(),
    sessionId,
    baseUrl,
    viewersPerPath: viewers,
    eventCount: events,
    matchId,
    webhookDurationMs: { p50, p95, max: webhookDurations.at(-1) ?? null },
    providers: report.providers
  };
}

const sessionId = randomUUID();
const matchId = `benchmark-${sessionId.slice(0, 8)}`;
const clients = providers.flatMap((provider) => Array.from({ length: viewers }, (_, index) => ({ provider, subscriberId: `${provider}-${index + 1}` })));

await ensureServer();
const created = await post("/api/benchmark", { action: "create", sessionId, clients });
for (const provider of providers) {
  if (provider !== "sse" && !created.firebase[provider]) {
    throw new Error(`${provider} is not configured. Fill the Firebase values in .env before running this benchmark.`);
  }
}

const detailUrls = clients.map(({ provider, subscriberId }) => `${baseUrl}/${providerPaths[provider]}/detail/${encodeURIComponent(matchId)}?benchmark=${encodeURIComponent(sessionId)}&subscriber=${encodeURIComponent(subscriberId)}`);
if (shouldOpenBrowser) openBrowser(detailUrls, sessionId);
else console.log("Browser opening skipped. Load these URLs yourself:", detailUrls);

for (let attempt = 0; attempt < 60; attempt += 1) {
  const report = await getReport(sessionId);
  if (report.readyClients === clients.length) break;
  if (attempt === 59) throw new Error(`Only ${report.readyClients}/${clients.length} clients became ready. Check the browser tabs and Firebase rules.`);
  await wait(1000);
}

for (let index = 0; index < events; index += 1) {
  const requestStartedAt = Date.now();
  const response = await fetch(`${baseUrl}/webhook/${encodeURIComponent(matchId)}`, { cache: "no-store" });
  const payload = await response.json();
  if (!response.ok) throw new Error(`Webhook failed: ${JSON.stringify(payload)}`);
  await post("/api/benchmark", {
    action: "event",
    sessionId,
    provider: providers[0],
    subscriberId: clients[0].subscriberId,
    eventId: payload.event.id,
    createdAt: Date.parse(payload.event.at),
    webhookDurationMs: Date.now() - requestStartedAt
  });
  await wait(750);
}

let report = await getReport(sessionId);
for (let attempt = 0; attempt < 30 && !report.complete; attempt += 1) {
  await wait(1000);
  report = await getReport(sessionId);
}

const output = summary(report, sessionId, matchId);
const outputDirectory = resolve("benchmark-results");
await mkdir(outputDirectory, { recursive: true });
const outputFile = resolve(outputDirectory, `benchmark-${new Date().toISOString().replaceAll(":", "-")}.json`);
await writeFile(outputFile, `${JSON.stringify(output, null, 2)}\n`);
console.log(`\nBenchmark finished. Result: ${outputFile}\n${JSON.stringify(output, null, 2)}`);