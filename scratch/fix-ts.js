import fs from "fs";
import path from "path";

// Fix auth.tsx
let authPath = path.resolve("src/routes/auth.tsx");
let authContent = fs.readFileSync(authPath, "utf8");
authContent = authContent.replace(
  "navigate({ to: redirectTo as any });",
  'navigate({ to: (redirectTo as any) || "/shop", search: {} });',
);
// Note: wait, my previous script probably changed line 32 but not 30.
fs.writeFileSync(authPath, authContent, "utf8");
console.log("Fixed auth.tsx");

// Fix admin/settings.tsx
let settingsPath = path.resolve("src/routes/admin/settings.tsx");
let settingsContent = fs.readFileSync(settingsPath, "utf8");
settingsContent = settingsContent.replace(/err: any/g, "err: unknown");
settingsContent = settingsContent.replace(/value: any/g, "value: string | boolean | number");
// Add if (!settings) return; in handleSave
if (
  settingsContent.includes("async function handleSave(e?: React.FormEvent) {") &&
  !settingsContent.includes("if (!settings) return;")
) {
  settingsContent = settingsContent.replace(
    "async function handleSave(e?: React.FormEvent) {\n    if (e) e.preventDefault();\n    setSaving(true);",
    "async function handleSave(e?: React.FormEvent) {\n    if (e) e.preventDefault();\n    if (!settings) return;\n    setSaving(true);",
  );
}
// For the alert(err.message) we need to cast or handle unknown error.
settingsContent = settingsContent.replace(
  /alert\("Error: " \+ err\.message\);/g,
  'alert("Error: " + (err instanceof Error ? err.message : String(err)));',
);
fs.writeFileSync(settingsPath, settingsContent, "utf8");
console.log("Fixed settings.tsx");

// Fix wishlistStore.ts
let wlPath = path.resolve("src/store/wishlistStore.ts");
let wlContent = fs.readFileSync(wlPath, "utf8");
wlContent = wlContent.replace(/item: any/g, "item: { product: Product }");
fs.writeFileSync(wlPath, wlContent, "utf8");
console.log("Fixed wishlistStore.ts");

// Fix checkout.tsx exhaustive-deps
let checkoutPath = path.resolve("src/routes/checkout.tsx");
let checkoutContent = fs.readFileSync(checkoutPath, "utf8");
if (checkoutContent.includes("  }, []);")) {
  // We need to just ignore the exhaustive-deps or add items and totalAmount. Since we only want to track once when the page loads, eslint-disable is the right choice.
  checkoutContent = checkoutContent.replace(
    "  }, []);",
    "    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }, []);",
  );
}
fs.writeFileSync(checkoutPath, checkoutContent, "utf8");
console.log("Fixed checkout.tsx deps");
