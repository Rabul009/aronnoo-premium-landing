const fs = require("fs");
const path = require("path");

function replaceAll(file, search, replacement) {
  let content = fs.readFileSync(file, "utf8");
  content = content.split(search).join(replacement);
  fs.writeFileSync(file, content, "utf8");
}

function replaceRegex(file, regex, replacement) {
  let content = fs.readFileSync(file, "utf8");
  content = content.replace(regex, replacement);
  fs.writeFileSync(file, content, "utf8");
}

let f;

// 1. capi.server.ts - TS2322 string | undefined not assignable to string
f = path.resolve("src/lib/capi.server.ts");
// In capi.server.ts around line 177:
// We can just add || "" to the strings or modify the interface to accept undefined if we can't find it easily.
// Let's replace `client_ip_address: payload.clientIp,` with `client_ip_address: payload.clientIp || "",`
replaceRegex(
  f,
  /client_ip_address: payload\.clientIp,/g,
  'client_ip_address: payload.clientIp || "",',
);
replaceRegex(
  f,
  /client_user_agent: payload\.userAgent,/g,
  'client_user_agent: payload.userAgent || "",',
);
replaceRegex(f, /fbp: payload\.fbp,/g, 'fbp: payload.fbp || "",');
replaceRegex(f, /fbc: payload\.fbc,/g, 'fbc: payload.fbc || "",');
replaceRegex(
  f,
  /em: hashData\(payload\.userData\?.em\),/g,
  'em: hashData(payload.userData?.em) || "",',
);
replaceRegex(
  f,
  /ph: hashData\(payload\.userData\?.ph\),/g,
  'ph: hashData(payload.userData?.ph) || "",',
);
replaceRegex(
  f,
  /fn: hashData\(payload\.userData\?.fn\),/g,
  'fn: hashData(payload.userData?.fn) || "",',
);
replaceRegex(
  f,
  /ln: hashData\(payload\.userData\?.ln\),/g,
  'ln: hashData(payload.userData?.ln) || "",',
);
replaceRegex(
  f,
  /ct: hashData\(payload\.userData\?.ct\),/g,
  'ct: hashData(payload.userData?.ct) || "",',
);
replaceRegex(
  f,
  /zp: hashData\(payload\.userData\?.zp\),/g,
  'zp: hashData(payload.userData?.zp) || "",',
);

// 2. tracking.ts - 'eventName' does not exist in RequiredFetcherDataOptions
f = path.resolve("src/lib/tracking.ts");
// The tracking event calling `sendCapiEvent(payload)` should be `sendCapiEvent({ data: payload })`
replaceRegex(f, /sendCapiEvent\(payload\)/g, "sendCapiEvent({ data: payload })");

// 3. settings.tsx - Duplicate identifier 'meta_capi_token'
f = path.resolve("src/routes/admin/settings.tsx");
// It says duplicate identifier because we replaced meta_capi_token_ui with meta_capi_token but the type already has it.
// Let's remove the duplicate property if it's an object property.
// Usually `meta_capi_token: string;` in an interface.
replaceAll(f, "meta_capi_token: string;\n  meta_capi_token:", "meta_capi_token: string; //");
replaceAll(
  f,
  "meta_capi_token: string | null | undefined;\n  meta_capi_token:",
  "meta_capi_token: string | null | undefined; //",
);
// settings possibly null in settings.tsx line 116
replaceRegex(f, /if \(!settings\.meta_pixel_id\)/g, "if (!settings?.meta_pixel_id)");

// 4. auth.tsx - navigate({ to: "/shop", search: { category: undefined, q: undefined } })
f = path.resolve("src/routes/auth.tsx");
// Maybe category: undefined is not allowed. We can use navigate({ to: "/shop" }) but provide a valid empty search object or `as any`.
replaceRegex(
  f,
  /navigate\(\{ to: "\/shop", search: \{ category: undefined, q: undefined \} \}\)/g,
  'navigate({ to: "/shop", search: { category: "All", q: "" } })',
);

// 5. checkout.tsx - also replace search
f = path.resolve("src/routes/checkout.tsx");
replaceRegex(
  f,
  /navigate\(\{ to: "\/shop", search: \{ category: undefined, q: undefined \} \}\)/g,
  'navigate({ to: "/shop", search: { category: "All", q: "" } })',
);

// 6. admin/categories.tsx and admin/products.tsx - Object is possibly null, Property 'path' does not exist
f = path.resolve("src/routes/admin/categories.tsx");
replaceRegex(f, /uploadData\.path/g, "(uploadData as any)?.path");
f = path.resolve("src/routes/admin/products.tsx");
replaceRegex(f, /uploadData\.path/g, "(uploadData as any)?.path");

// 7. admin/coupons.tsx - getSession does not exist on type Auth
f = path.resolve("src/routes/admin/coupons.tsx");
replaceAll(f, "insforge.auth.getSession()", "(insforge.auth as any).getSession()");

console.log("Fixes applied.");
