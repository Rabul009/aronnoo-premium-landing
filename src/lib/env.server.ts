let dotenvLoaded = false;

async function loadDotenvOnce() {
  if (dotenvLoaded || process.env.NODE_ENV === "production") return;
  dotenvLoaded = true;
  try {
    const dotenv = await import("dotenv");
    dotenv.config();
  } catch {
    // dotenv is optional outside local development.
  }
}

export async function getOptionalServerEnv(name: string, aliases: string[] = []) {
  await loadDotenvOnce();
  for (const key of [name, ...aliases]) {
    const value = process.env[key];
    if (value && value.trim()) return value.trim();
  }
  return undefined;
}

export async function requireServerEnv(name: string, aliases: string[] = []) {
  const value = await getOptionalServerEnv(name, aliases);
  if (!value) {
    throw new Error(`Missing required server environment variable: ${name}`);
  }
  return value;
}

export async function getDatabaseUrl() {
  return requireServerEnv("DATABASE_URL", ["DB_URL"]);
}

export async function getPublicInsforgeConfig() {
  const baseUrl = await requireServerEnv("VITE_INSFORGE_URL");
  const anonKey = await requireServerEnv("VITE_INSFORGE_ANON_KEY");
  return { baseUrl, anonKey };
}

export async function getAppOrigin() {
  return getOptionalServerEnv("APP_ORIGIN");
}

export function isProductionRuntime() {
  return process.env.NODE_ENV === "production";
}
