import fs from "fs";
import path from "path";
import pg from "pg";
import { createClient } from "@insforge/sdk";

const connectionString =
  "postgresql://postgres:303e6c20a88e5e760d25701c650cb80e@tpgs5a5v.us-east.database.insforge.app:5432/insforge?sslmode=require";
const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";

async function main() {
  console.log("============================================================");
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
    console.log("Connected to PostgreSQL database successfully.");

    insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });
    console.log("Initialized InsForge SDK client.");
  } catch (err) {
    console.error("Initialization failed:", err.message);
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
      console.error(`Failed to import spec file ${file}:`, importErr);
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
        message: err.message,
        stack: err.stack,
      };
      console.error(`[ERROR] ${err.message}`);
      if (err.stack) {
        console.error(err.stack);
      }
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
    fs.writeFileSync("e2e-test-report.json", JSON.stringify(report, null, 2), "utf8");
    console.log("Wrote E2E test report to e2e-test-report.json");
  } catch (writeErr) {
    console.error("Failed to write e2e-test-report.json:", writeErr.message);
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
  console.error("Fatal Runner Error:", err);
  process.exit(1);
});
