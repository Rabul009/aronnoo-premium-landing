import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

function resolveCliEntry() {
  const cacheRoot = resolve(process.env.LOCALAPPDATA || "", "npm-cache", "_npx");
  const candidates = existsSync(cacheRoot)
    ? readdirSync(cacheRoot)
        .map((entry) =>
          resolve(cacheRoot, entry, "node_modules", "@insforge", "cli", "dist", "index.js"),
        )
        .filter((entry) => existsSync(entry))
        .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs)
    : [];
  if (!candidates[0]) throw new Error("Run npx @insforge/cli current before syncing env.");
  return candidates[0];
}

const cliEntry = resolveCliEntry();

function runCli(args) {
  const result = spawnSync(process.execPath, [cliEntry, ...args], {
    cwd: process.cwd(),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `InsForge CLI failed with ${result.status}.`);
  }
  return result.stdout.replace(/\u001b\[[0-9;]*m/g, "").trim();
}

function setEnvValue(source, key, value) {
  const nextLine = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  if (pattern.test(source)) return source.replace(pattern, nextLine);
  return `${source.trimEnd()}\n${nextLine}\n`;
}

const current = JSON.parse(runCli(["current", "--json"]));
const baseUrl = current?.project?.oss_host;
const anonOutput = runCli(["secrets", "get", "ANON_KEY"]);
const anonCandidates = anonOutput.match(/[A-Za-z0-9._-]{32,}/g) || [];
const anonKey = anonCandidates.sort((left, right) => right.length - left.length)[0];
const connectionOutput = runCli(["db", "connection-string"]);
const databaseUrl = connectionOutput.match(/postgres(?:ql)?:\/\/\S+/)?.[0];

if (!baseUrl || !anonKey || !databaseUrl) {
  throw new Error(
    `Linked project values missing: baseUrl=${Boolean(baseUrl)}, anonKey=${Boolean(anonKey)}, ` +
      `databaseUrl=${Boolean(databaseUrl)}.`,
  );
}

const envPath = resolve(process.cwd(), ".env");
let envSource = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
envSource = setEnvValue(envSource, "VITE_INSFORGE_URL", baseUrl);
envSource = setEnvValue(envSource, "VITE_INSFORGE_ANON_KEY", anonKey);
envSource = setEnvValue(envSource, "DATABASE_URL", databaseUrl);
envSource = setEnvValue(envSource, "DB_URL", databaseUrl);
writeFileSync(envPath, envSource, { encoding: "utf8", mode: 0o600 });

const appHost = new URL(baseUrl).hostname;
const databaseHost = new URL(databaseUrl).hostname;
process.stdout.write(
  JSON.stringify({
    synced: true,
    branch: current.project?.branched_from ? "backend-branch" : "parent",
    appHostMatchesDatabaseFamily: appHost.split(".")[0] === databaseHost.split(".")[0],
  }),
);
