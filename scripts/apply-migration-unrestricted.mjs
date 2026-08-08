import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const fileArg = process.argv[2];
if (!fileArg || !/^\d{14}_[a-z0-9_-]+\.sql$/.test(basename(fileArg))) {
  throw new Error("Pass one valid migration filename.");
}

const migrationsRoot = resolve(process.cwd(), "migrations");
const migrationPath = resolve(migrationsRoot, basename(fileArg));
if (!migrationPath.startsWith(`${migrationsRoot}\\`) && migrationPath !== migrationsRoot) {
  throw new Error("Migration path escaped the migrations directory.");
}

function splitSql(source) {
  const statements = [];
  let current = "";
  let singleQuoted = false;
  let doubleQuoted = false;
  let lineComment = false;
  let blockComment = false;
  let dollarTag = null;

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const next = source[index + 1];

    if (lineComment) {
      current += char;
      if (char === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      current += char;
      if (char === "*" && next === "/") {
        current += next;
        index += 1;
        blockComment = false;
      }
      continue;
    }
    if (dollarTag) {
      if (source.startsWith(dollarTag, index)) {
        current += dollarTag;
        index += dollarTag.length - 1;
        dollarTag = null;
      } else {
        current += char;
      }
      continue;
    }
    if (!singleQuoted && !doubleQuoted && char === "-" && next === "-") {
      current += `${char}${next}`;
      index += 1;
      lineComment = true;
      continue;
    }
    if (!singleQuoted && !doubleQuoted && char === "/" && next === "*") {
      current += `${char}${next}`;
      index += 1;
      blockComment = true;
      continue;
    }
    if (!singleQuoted && !doubleQuoted && char === "$") {
      const match = source.slice(index).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/);
      if (match) {
        dollarTag = match[0];
        current += dollarTag;
        index += dollarTag.length - 1;
        continue;
      }
    }
    if (!doubleQuoted && char === "'") {
      current += char;
      if (singleQuoted && next === "'") {
        current += next;
        index += 1;
      } else {
        singleQuoted = !singleQuoted;
      }
      continue;
    }
    if (!singleQuoted && char === '"') {
      current += char;
      if (doubleQuoted && next === '"') {
        current += next;
        index += 1;
      } else {
        doubleQuoted = !doubleQuoted;
      }
      continue;
    }
    if (!singleQuoted && !doubleQuoted && char === ";") {
      const statement = current.trim();
      if (statement) statements.push(statement);
      current = "";
      continue;
    }
    current += char;
  }

  const trailing = current.trim();
  if (trailing) statements.push(trailing);
  if (singleQuoted || doubleQuoted || blockComment || dollarTag) {
    throw new Error("Migration contains an unterminated SQL token.");
  }
  return statements;
}

function resolveCliEntry() {
  if (process.env.INSFORGE_CLI_PATH && existsSync(process.env.INSFORGE_CLI_PATH)) {
    return process.env.INSFORGE_CLI_PATH;
  }
  const cacheRoot = resolve(process.env.LOCALAPPDATA || "", "npm-cache", "_npx");
  if (!existsSync(cacheRoot)) {
    throw new Error("InsForge CLI cache was not found. Run npx @insforge/cli current first.");
  }
  const candidates = readdirSync(cacheRoot)
    .map((entry) =>
      resolve(cacheRoot, entry, "node_modules", "@insforge", "cli", "dist", "index.js"),
    )
    .filter((entry) => existsSync(entry))
    .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs);
  if (!candidates[0]) throw new Error("InsForge CLI entry point was not found.");
  return candidates[0];
}

const cliEntry = resolveCliEntry();

function runQuery(sql) {
  const result = spawnSync(
    process.execPath,
    [cliEntry, "db", "query", "--unrestricted", "--", sql],
    { cwd: process.cwd(), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.status !== 0) {
    if (result.stderr) process.stderr.write(result.stderr);
    throw new Error(`Database query failed with exit code ${result.status}.`);
  }
}

const sql = readFileSync(migrationPath, "utf8");
const statements = splitSql(sql);
const stem = basename(fileArg, ".sql");
const version = stem.slice(0, 14);
const name = stem.slice(15);
const chunks = [];
let currentChunk = "";

for (const statement of statements) {
  const candidate = currentChunk ? `${currentChunk};\n${statement}` : statement;
  if (candidate.length > 12_000 && currentChunk) {
    chunks.push(currentChunk);
    currentChunk = statement;
  } else {
    currentChunk = candidate;
  }
}
if (currentChunk) chunks.push(currentChunk);

for (const [index, chunk] of chunks.entries()) {
  process.stdout.write(`Applying ${basename(fileArg)} chunk ${index + 1}/${chunks.length}\n`);
  runQuery(chunk);
}

runQuery(
  `INSERT INTO system.custom_migrations (version, name, statements, created_at) ` +
    `VALUES ('${version}', '${name}', ARRAY[]::text[], CURRENT_TIMESTAMP) ` +
    `ON CONFLICT (version) DO UPDATE SET name = EXCLUDED.name, statements = ARRAY[]::text[]`,
);

for (const chunk of chunks) {
  const encoded = Buffer.from(chunk, "utf8").toString("base64");
  runQuery(
    `UPDATE system.custom_migrations SET statements = statements || ` +
      `ARRAY[convert_from(decode('${encoded}', 'base64'), 'UTF8')] ` +
      `WHERE version = '${version}'`,
  );
}

process.stdout.write(
  `Recorded ${basename(fileArg)} with ${statements.length} statements in ${chunks.length} chunks.\n`,
);
