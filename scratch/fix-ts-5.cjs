const fs = require("fs");
const path = require("path");

function read(file) {
  return fs.readFileSync(path.resolve(file), "utf8");
}
function write(file, content) {
  fs.writeFileSync(path.resolve(file), content, "utf8");
}

// 1. auth.tsx (lib/auth.tsx)
let content = read("src/lib/auth.tsx");
content = content
  .replace(
    /const \{ data: existingProfile \} = await insforge\.database/g,
    "const { data: existingProfile } = (await insforge.database",
  )
  .replace(
    /\.eq\("user_id", user\.id\)\n\s*\.single\(\);/g,
    '.eq("user_id", user.id)\n        .single()) as any;',
  );
content = content
  .replace(
    /const \{ data: profile \} = await insforge\.database/g,
    "const { data: profile } = (await insforge.database",
  )
  .replace(
    /\.insert\(\[\n\s*\{\n\s*user_id: user\.id,\n\s*name: user\.user_metadata\?\.full_name \|\| "User",\n\s*email: user\.email,\n\s*role: "customer",\n\s*\},\n\s*\]\)\n\s*\.select\(\)\n\s*\.single\(\);/g,
    '.insert([\n            {\n              user_id: user.id,\n              name: user.user_metadata?.full_name || "User",\n              email: user.email,\n              role: "customer",\n            },\n          ])\n          .select()\n          .single()) as any;',
  );
write("src/lib/auth.tsx", content);

// 2. capi.server.ts
content = read("src/lib/capi.server.ts");
content = content.replace(
  /.handler\(async \(\{ data: payload \}\) => \{/g,
  ".handler(async ({ data: payload }) : Promise<any> => {",
);
content = content.replace(
  /if \(userData\.em\) metaUserData\.em = \[hashData\(userData\.em\)\];/g,
  "if (userData.em) metaUserData.em = [hashData(userData.em) as string];",
);
content = content.replace(
  /if \(userData\.ph\) metaUserData\.ph = \[hashData\(userData\.ph\)\];/g,
  "if (userData.ph) metaUserData.ph = [hashData(userData.ph) as string];",
);
content = content.replace(
  /if \(userData\.fn\) metaUserData\.fn = \[hashData\(userData\.fn\)\];/g,
  "if (userData.fn) metaUserData.fn = [hashData(userData.fn) as string];",
);
content = content.replace(
  /if \(userData\.ln\) metaUserData\.ln = \[hashData\(userData\.ln\)\];/g,
  "if (userData.ln) metaUserData.ln = [hashData(userData.ln) as string];",
);
content = content.replace(
  /if \(userData\.ct\) metaUserData\.ct = \[hashData\(userData\.ct\)\];/g,
  "if (userData.ct) metaUserData.ct = [hashData(userData.ct) as string];",
);
content = content.replace(
  /if \(userData\.st\) metaUserData\.st = \[hashData\(userData\.st\)\];/g,
  "if (userData.st) metaUserData.st = [hashData(userData.st) as string];",
);
content = content.replace(
  /if \(userData\.country\) metaUserData\.country = \[hashData\(userData\.country\)\];/g,
  "if (userData.country) metaUserData.country = [hashData(userData.country) as string];",
);
content = content.replace(
  /if \(userData\.zp\) metaUserData\.zp = \[hashData\(userData\.zp\)\];/g,
  "if (userData.zp) metaUserData.zp = [hashData(userData.zp) as string];",
);
write("src/lib/capi.server.ts", content);

// 3. tracking.ts
content = read("src/lib/tracking.ts");
content = content.replace(
  /await sendCapiEvent\(payload\);/g,
  "await sendCapiEvent({ data: payload });",
);
write("src/lib/tracking.ts", content);

// 4. categories.tsx
content = read("src/routes/admin/categories.tsx");
content = content.replace(/image_url: uploadData\.path/g, "image_url: (uploadData as any).path");
write("src/routes/admin/categories.tsx", content);

// 5. products.tsx
content = read("src/routes/admin/products.tsx");
content = content.replace(
  /imageUrls\.push\(\`\$\{bucket\}\/\$\{uploadData\.path\}\`\);/g,
  "imageUrls.push(`${bucket}/${(uploadData as any).path}`);",
);
write("src/routes/admin/products.tsx", content);

// 6. coupons.tsx
content = read("src/routes/admin/coupons.tsx");
content = content.replace(
  /valid_from: formData\.get\("validFrom"\) as string,/g,
  'valid_from: (formData.get("validFrom") as string) || undefined,',
);
content = content.replace(
  /valid_until: formData\.get\("validUntil"\) as string,/g,
  'valid_until: (formData.get("validUntil") as string) || undefined,',
);
content = content.replace(
  /Date\(coupon\.valid_from \|\| ""\)/g,
  'Date((coupon.valid_from as string) || "")',
);
content = content.replace(
  /Date\(coupon\.valid_until \|\| ""\)/g,
  'Date((coupon.valid_until as string) || "")',
);
content = content.replace(
  /coupon\.valid_from\? new Date\(coupon\.valid_from\) : undefined/g,
  "coupon.valid_from? new Date(coupon.valid_from as string) : undefined",
);
write("src/routes/admin/coupons.tsx", content);

// 7. delivery.tsx
content = read("src/routes/admin/delivery.tsx");
content = content.replace(
  /name: formData\.get\("name"\) as string,/g,
  'name: (formData.get("name") as string) || "",',
);
content = content.replace(
  /conditions: formData\.get\("conditions"\) as string,/g,
  'conditions: (formData.get("conditions") as string) || undefined,',
);
write("src/routes/admin/delivery.tsx", content);

// 8. orders.tsx
content = read("src/routes/admin/orders.tsx");
content = content.replace(
  /tracking_id: order\.tracking_id \|\| undefined,/g,
  "tracking_id: (order.tracking_id as string | undefined),",
);
write("src/routes/admin/orders.tsx", content);

// 9. auth.tsx (routes/auth.tsx)
content = read("src/routes/auth.tsx");
content = content.replace(
  /navigate\(\{ to: "\/shop", search: \{\} \}\);/g,
  'navigate({ to: "/shop", search: { category: "All", q: "" } });',
);
content = content.replace(
  /navigate\(\{ to: "\/shop" \}\);/g,
  'navigate({ to: "/shop", search: { category: "All", q: "" } });',
);
write("src/routes/auth.tsx", content);

console.log("Fixes 5 applied.");
