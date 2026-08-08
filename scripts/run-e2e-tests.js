import fs from "fs";
import path from "path";
import pg from "pg";
import { createClient } from "@insforge/sdk";

const connectionString = process.env.DATABASE_URL || process.env.DB_URL || "";
const insforgeUrl = process.env.VITE_INSFORGE_URL || "";
const insforgeAnonKey = process.env.VITE_INSFORGE_ANON_KEY || "";
const e2eTestPassword = process.env.E2E_TEST_PASSWORD || "";
const testBackendKind = process.env.E2E_BACKEND_KIND || "";
const mutationConfirmation = process.env.E2E_ALLOW_MUTATIONS || "";
const expectedInsforgeOrigin = process.env.E2E_EXPECTED_INSFORGE_ORIGIN || "";
const expectedDatabaseHost = process.env.E2E_EXPECTED_DATABASE_HOST || "";
const expectedDatabaseName = process.env.E2E_EXPECTED_DATABASE_NAME || "";

const PRODUCTION_LIKE_HOST = /(^|[.-])(prod|production|main|live)([.-]|$)/i;

function redactTestOutput(value) {
  return String(value || "Test failed")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
    .replace(/(postgres(?:ql)?:\/\/[^:]+:)[^@]+(@)/gi, "$1[REDACTED]$2")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    .replace(/(?:\+?880|0)1[3-9]\d{8}/g, "[REDACTED_PHONE]")
    .slice(0, 500);
}

function assertRequiredEnvironment() {
  const passwordIsStrong =
    e2eTestPassword.length >= 10 &&
    /(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9])/.test(e2eTestPassword);
  if (!connectionString || !insforgeUrl || !insforgeAnonKey || !passwordIsStrong) {
    throw new Error(
      "DATABASE_URL or DB_URL, VITE_INSFORGE_URL, VITE_INSFORGE_ANON_KEY, and a strong E2E_TEST_PASSWORD are required.",
    );
  }

  if (mutationConfirmation !== "ARONNOO_ISOLATED_TEST_BACKEND") {
    throw new Error(
      "E2E mutations are locked. Set E2E_ALLOW_MUTATIONS to the documented isolated-backend confirmation.",
    );
  }
  if (!new Set(["audit", "test", "local"]).has(testBackendKind)) {
    throw new Error("E2E_BACKEND_KIND must be audit, test, or local.");
  }
  if (!expectedInsforgeOrigin || !expectedDatabaseHost || !expectedDatabaseName) {
    throw new Error(
      "Exact E2E_EXPECTED_INSFORGE_ORIGIN, E2E_EXPECTED_DATABASE_HOST, and E2E_EXPECTED_DATABASE_NAME values are required.",
    );
  }

  const apiUrl = new URL(insforgeUrl);
  const databaseUrl = new URL(connectionString);
  const normalizedExpectedOrigin = new URL(expectedInsforgeOrigin).origin;
  if (apiUrl.origin !== normalizedExpectedOrigin) {
    throw new Error("InsForge origin does not match the explicitly approved E2E origin.");
  }
  if (
    databaseUrl.hostname !== expectedDatabaseHost ||
    databaseUrl.pathname.slice(1) !== expectedDatabaseName
  ) {
    throw new Error("Database identity does not match the explicitly approved E2E database.");
  }
  if (
    PRODUCTION_LIKE_HOST.test(apiUrl.hostname) ||
    PRODUCTION_LIKE_HOST.test(databaseUrl.hostname) ||
    PRODUCTION_LIKE_HOST.test(testBackendKind)
  ) {
    throw new Error("Production-like backend identities are never accepted by the E2E runner.");
  }
  if (databaseUrl.hostname !== "localhost" && databaseUrl.hostname !== "127.0.0.1") {
    const sslMode = databaseUrl.searchParams.get("sslmode");
    if (sslMode !== "require" && sslMode !== "verify-full") {
      throw new Error("Remote E2E database connections must require TLS.");
    }
  }
}

function installNetworkGuard() {
  const approvedOrigin = new URL(insforgeUrl).origin;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const rawUrl = typeof input === "string" || input instanceof URL ? input : input.url;
    const target = new URL(rawUrl, approvedOrigin);
    if (target.origin !== approvedOrigin) {
      throw new Error(`Automated tests blocked an unapproved network origin: ${target.origin}`);
    }
    return originalFetch(input, init);
  };
}

async function main() {
  console.log("============================================================");
  assertRequiredEnvironment();
  installNetworkGuard();
  console.log("              ARONNOO E2E TEST RUNNER INITIALIZING          ");
  console.log("============================================================");

  // 1. Parse Arguments
  const args = process.argv.slice(2);
  let tierFilter = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--tier" && args[i + 1]) {
      tierFilter = parseInt(args[i + 1], 10);
      i++;
    } else if (args[i].startsWith("--tier=")) {
      tierFilter = parseInt(args[i].split("=")[1], 10);
    }
  }

  if (tierFilter !== null) {
    console.log(`Filtering for Tier: ${tierFilter}`);
  }

  // 2. Initialize Database and SDK Clients
  const { Client } = pg;
  const pgClient = new Client({ connectionString });
  let insforge;
  try {
    await pgClient.connect();
    const identity = await pgClient.query("SELECT current_database() AS database_name");
    if (identity.rows[0]?.database_name !== expectedDatabaseName) {
      throw new Error("Connected database identity differs from the approved E2E database.");
    }
    console.log("Connected to PostgreSQL database successfully.");

    insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });
    console.log("Initialized InsForge SDK client.");
  } catch (err) {
    console.error(
      "Initialization failed:",
      redactTestOutput(err instanceof Error ? err.message : err),
    );
    process.exit(1);
  }

  // 3. Load Spec Files
  const specsDir = path.resolve("tests/specs");
  if (!fs.existsSync(specsDir)) {
    console.error(`Specs directory not found at: ${specsDir}`);
    await pgClient.end();
    process.exit(1);
  }

  const specFiles = fs.readdirSync(specsDir).filter((f) => f.endsWith(".spec.js"));
  console.log(`Found spec files: ${specFiles.join(", ")}`);

  const allTestCases = [];

  for (const file of specFiles) {
    const absolutePath = path.join(specsDir, file);
    const fileUrl = `file://${absolutePath.replace(/\\/g, "/")}`;
    try {
      const specModule = await import(fileUrl);
      const spec = specModule.default;

      if (Array.isArray(spec)) {
        allTestCases.push(...spec);
      } else if (spec && typeof spec.run === "function") {
        allTestCases.push(spec);
      } else {
        console.warn(
          `Warning: Spec file ${file} does not export a valid test case or test case array.`,
        );
      }
    } catch (importErr) {
      console.error(
        `Failed to import spec file ${file}:`,
        redactTestOutput(importErr instanceof Error ? importErr.message : importErr),
      );
    }
  }

  // Filter by Tier if specified
  const filteredCases =
    tierFilter !== null
      ? allTestCases.filter((tc) => tc.metadata?.tier === tierFilter || tc.tier === tierFilter)
      : allTestCases;

  console.log(`Executing ${filteredCases.length} of ${allTestCases.length} loaded test cases.`);

  // Context object to support object destructuring parameter signature
  const context = {
    insforge,
    dbClient: pgClient,
    pgClient,
    insforgeUrl,
    insforgeAnonKey,
    e2eTestPassword,
  };

  // Add properties to insforge client itself to support different spec signatures
  insforge.insforge = insforge;
  insforge.dbClient = pgClient;
  insforge.pgClient = pgClient;
  insforge.insforgeUrl = insforgeUrl;
  insforge.insforgeAnonKey = insforgeAnonKey;

  const results = [];
  let passedCount = 0;
  let failedCount = 0;
  const startTime = Date.now();

  console.log("\n============================================================");
  console.log("              RUNNING SPECIFICATIONS                        ");
  console.log("============================================================");

  for (const tc of filteredCases) {
    const tcId = tc.metadata?.id || tc.id || "UNKNOWN";
    const tcName = tc.metadata?.name || tc.name || "Unnamed Test Case";
    const tcFeature = tc.metadata?.feature || tc.feature || "General";
    const tcTier = tc.metadata?.tier || tc.tier || 1;

    console.log(`\n[RUN] ${tcId}: ${tcName} (Feature: ${tcFeature}, Tier: ${tcTier})`);

    const tcStart = Date.now();
    let status = "PASS";
    let errorDetail = null;

    try {
      const runFn = tc.run;
      if (typeof runFn !== "function") {
        throw new Error("Spec run method is not a function.");
      }

      // Check if function signature utilizes object destructuring (first arg is object)
      const runStr = runFn.toString();
      const isDestructured = runStr.match(/^(async\s+)?run\s*\(\s*\{/);

      if (isDestructured) {
        await runFn(context, pgClient, context);
      } else {
        await runFn(insforge, pgClient, context);
      }
    } catch (err) {
      status = "FAIL";
      errorDetail = {
        message: redactTestOutput(err instanceof Error ? err.message : err),
      };
      console.error(`[ERROR] ${errorDetail.message}`);
    }

    const duration = Date.now() - tcStart;
    const durationStr = (duration / 1000).toFixed(2) + "s";

    if (status === "PASS") {
      passedCount++;
      console.log(`[PASS] ${tcId}: ${tcName} (${durationStr})`);
    } else {
      failedCount++;
      console.log(`[FAIL] ${tcId}: ${tcName} (${durationStr})`);
    }

    results.push({
      id: tcId,
      name: tcName,
      feature: tcFeature,
      tier: tcTier,
      status,
      durationMs: duration,
      error: errorDetail,
    });
  }

  const totalDuration = Date.now() - startTime;
  const totalDurationStr = (totalDuration / 1000).toFixed(2) + "s";

  console.log("\n============================================================");
  console.log("              ARONNOO E2E TEST RUNNER SUMMARY               ");
  console.log("============================================================");
  results.forEach((r) => {
    console.log(`[${r.status}] ${r.id}: ${r.name} (${(r.durationMs / 1000).toFixed(2)}s)`);
  });

  console.log("------------------------------------------------------------");
  console.log(`TOTAL TESTS EXECUTED : ${filteredCases.length}`);
  console.log(`PASSED               : ${passedCount}`);
  console.log(`FAILED               : ${failedCount}`);
  console.log(`TOTAL EXECUTION TIME : ${totalDurationStr}`);
  console.log("============================================================");

  // 4. Save JSON Report
  const report = {
    summary: {
      totalExecuted: filteredCases.length,
      passed: passedCount,
      failed: failedCount,
      totalDurationMs: totalDuration,
      timestamp: new Date().toISOString(),
      tierFilter,
    },
    results,
  };

  try {
    const artifactDir = path.resolve(".artifacts/e2e");
    fs.mkdirSync(artifactDir, { recursive: true });
    const reportPath = path.join(artifactDir, "e2e-test-report.json");
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), "utf8");
    console.log("Wrote E2E test report to ignored artifact storage.");
  } catch {
    console.error("Failed to write the E2E report.");
  }

  // Close database connection
  await pgClient.end();

  // Exit code
  if (failedCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

main().catch((err) => {
  console.error("Fatal Runner Error:", redactTestOutput(err instanceof Error ? err.message : err));
  process.exit(1);
});
