import { gzipSync } from "node:zlib";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const assetDir = join(process.cwd(), ".output", "public", "assets");
const publicDir = join(process.cwd(), "public");
const kib = 1024;
const mib = 1024 * kib;
const limits = {
  entryGzip: 90 * kib,
  initialGzip: 200 * kib,
  javascriptRaw: 500 * kib,
  cssRaw: 100 * kib,
  cssGzip: 18 * kib,
  publicMedia: 20 * mib,
};

const files = readdirSync(assetDir);
const javascript = files.filter((name) => name.endsWith(".js"));
const stylesheets = files.filter((name) => name.endsWith(".css"));
const failures = [];

function size(name) {
  const bytes = readFileSync(join(assetDir, name));
  return { raw: bytes.length, gzip: gzipSync(bytes).length };
}

for (const name of javascript) {
  const { raw } = size(name);
  if (raw > limits.javascriptRaw) failures.push(`${name} is ${(raw / kib).toFixed(1)} KiB raw`);
}

for (const name of stylesheets) {
  const { raw, gzip } = size(name);
  if (raw > limits.cssRaw) failures.push(`${name} is ${(raw / kib).toFixed(1)} KiB raw`);
  if (gzip > limits.cssGzip) failures.push(`${name} is ${(gzip / kib).toFixed(1)} KiB gzip`);
}

const entry = javascript.find((name) => /^index-[\w-]+\.js$/.test(name));
if (!entry) {
  failures.push("Client entry chunk was not found");
} else {
  const entrySize = size(entry);
  if (entrySize.gzip > limits.entryGzip) {
    failures.push(`${entry} is ${(entrySize.gzip / kib).toFixed(1)} KiB gzip`);
  }

  const initialFiles = new Set();
  const visit = (name) => {
    if (initialFiles.has(name)) return;
    initialFiles.add(name);
    const source = readFileSync(join(assetDir, name), "utf8");
    const imports = source.matchAll(/(?:from\s*|import\s*)["']\.\/([^"']+\.js)["']/g);
    for (const match of imports) visit(match[1]);
  };
  visit(entry);
  const initialGzip = [...initialFiles].reduce((total, name) => total + size(name).gzip, 0);
  if (initialGzip > limits.initialGzip) {
    failures.push(`Initial storefront JavaScript is ${(initialGzip / kib).toFixed(1)} KiB gzip`);
  }
  console.log(
    `Initial JS: ${(initialGzip / kib).toFixed(1)} KiB gzip across ${initialFiles.size} chunks`,
  );
}

const mediaExtensions = new Set([".avif", ".gif", ".ico", ".jpeg", ".jpg", ".png", ".webp"]);
function mediaBytes(directory) {
  return readdirSync(directory, { withFileTypes: true }).reduce((total, entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return total + mediaBytes(path);
    return (
      total + (mediaExtensions.has(extname(entry.name).toLowerCase()) ? statSync(path).size : 0)
    );
  }, 0);
}
const publicMediaBytes = mediaBytes(publicDir);
if (publicMediaBytes > limits.publicMedia) {
  failures.push(`Public media is ${(publicMediaBytes / mib).toFixed(2)} MiB`);
}

console.log(`Public media: ${(publicMediaBytes / mib).toFixed(2)} MiB`);
if (failures.length > 0) {
  console.error(`Performance budgets failed:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("Performance budgets passed.");
