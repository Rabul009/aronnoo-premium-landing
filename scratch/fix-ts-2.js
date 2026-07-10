import fs from "fs";
import path from "path";

// Fix all <Link to="/shop"> and search={{}}
const walk = (dir, done) => {
  let results = [];
  fs.readdir(dir, (err, list) => {
    if (err) return done(err);
    let i = 0;
    (function next() {
      let file = list[i++];
      if (!file) return done(null, results);
      file = path.resolve(dir, file);
      fs.stat(file, (err, stat) => {
        if (stat && stat.isDirectory()) {
          walk(file, (err, res) => {
            results = results.concat(res);
            next();
          });
        } else {
          results.push(file);
          next();
        }
      });
    })();
  });
};

walk("src/routes", (err, files) => {
  if (err) throw err;
  files
    .filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"))
    .forEach((file) => {
      let content = fs.readFileSync(file, "utf8");
      let changed = false;

      // Replace all `to="/shop"` without search, or `search={{}}` with the correct type.
      const searchString = "search={{ category: undefined, q: undefined }}";

      // First, remove existing search={{}} if any so we can apply cleanly.
      content = content.replace(
        /search=\{\{\}\}/g,
        "search={{ category: undefined, q: undefined }}",
      );

      // Add search to `<Link to="/shop">` that don't have it.
      if (content.includes('to="/shop"') && !content.includes("search=")) {
        content = content.replace(/<Link\s+to="\/shop"/g, `<Link to="/shop" ${searchString}`);
        content = content.replace(
          /to:\s*"\/shop"/g,
          'to: "/shop", search: { category: undefined, q: undefined }',
        );
        changed = true;
      }

      if (content.includes("to: redirectTo as any, search: {}")) {
        content = content.replace(
          "to: redirectTo as any, search: {}",
          "to: redirectTo as any, search: { category: undefined, q: undefined }",
        );
        changed = true;
      }

      if (changed || content.includes("search={{ category: undefined, q: undefined }}")) {
        fs.writeFileSync(file, content, "utf8");
      }
    });
});

// Settings.tsx fixes
let settingsPath = path.resolve("src/routes/admin/settings.tsx");
let settingsContent = fs.readFileSync(settingsPath, "utf8");

settingsContent = settingsContent.replace(
  "meta_capi_token_ui: settings.meta_capi_token_ui",
  "meta_capi_token: settings.meta_capi_token",
);
settingsContent = settingsContent.replace(
  /settings\.meta_capi_token_ui/g,
  "settings.meta_capi_token",
);

// Fix `testMetaConnection(...)` to `testMetaConnection({ data: ... })`
settingsContent = settingsContent.replace(
  /testMetaConnection\(\{\n\s*eventName:/,
  "testMetaConnection({ data: {\n        eventName:",
);
settingsContent = settingsContent.replace(
  /eventSourceUrl: window\.location\.href,\n\s*\}\)/,
  "eventSourceUrl: window.location.href,\n      } })",
);

// Fix `saveMetaSettings(...)` to `saveMetaSettings({ data: ... })`
settingsContent = settingsContent.replace(
  /saveMetaSettings\(\{\n\s*pixelEnabled:/,
  "saveMetaSettings({ data: {\n        pixelEnabled:",
);
settingsContent = settingsContent.replace(
  /debugLogging: settings\.meta_debug_logging \|\| false,\n\s*\}\);/,
  "debugLogging: settings.meta_debug_logging || false,\n      } });",
);

fs.writeFileSync(settingsPath, settingsContent, "utf8");
console.log("Done fixing TS step 2");
