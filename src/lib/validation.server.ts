import { z, type ZodType } from "zod";

const SENSITIVE_KEY_PATTERN =
  /token|secret|password|authorization|cookie|api[_-]?key|capi|phone|email|address|shipping|customer|recipient|user[_-]?id/i;

export function redactSensitive(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitive(value.message),
    };
  }

  if (Array.isArray(value)) return value.map((item) => redactSensitive(item));

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, val]) => [
        key,
        SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : redactSensitive(val),
      ]),
    );
  }

  if (typeof value === "string") {
    return value
      .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]")
      .replace(/(postgres(?:ql)?:\/\/[^:]+:)[^@]+(@)/gi, "$1[REDACTED]$2")
      .replace(/anon_[a-f0-9]{24,}/gi, "anon_[REDACTED]")
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
      .replace(/(?:\+?880|0)1[3-9]\d{8}/g, "[REDACTED_PHONE]");
  }

  return value;
}

export function logServerError(label: string, error: unknown, details?: Record<string, unknown>) {
  console.error(label, redactSensitive({ error, details }));
}

const DANGEROUS_OBJECT_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function assertNoDangerousKeys(value: unknown, seen = new WeakSet<object>()) {
  if (!value || typeof value !== "object") return;
  if (seen.has(value)) throw publicError("Request input is invalid.");
  seen.add(value);

  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (DANGEROUS_OBJECT_KEYS.has(key)) throw publicError("Request input is invalid.");
    assertNoDangerousKeys(child, seen);
  }
}

export function parseServerInput<T>(schema: ZodType<T>, value: unknown): T {
  assertNoDangerousKeys(value);
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw publicError("Request input is invalid.");
  return parsed.data;
}

export const optionalAuthTokenSchema = z.string().trim().min(1).max(8_192).optional();
export const uuidSchema = z.string().uuid();

export function plainTextSchema(minLength: number, maxLength: number) {
  return z
    .string()
    .transform((value) => value.replace(/<\/?[a-z][^>]*>/gi, "").trim())
    .pipe(z.string().min(minLength).max(maxLength));
}

export function validateUuid(value: string | null | undefined, label: string) {
  if (
    !value ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    throw publicError(`${label} is invalid.`);
  }
  return value;
}

export function validateBoundedString(
  value: unknown,
  label: string,
  minLength: number,
  maxLength: number,
) {
  const normalized = String(value ?? "")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .trim();
  if (normalized.length < minLength || normalized.length > maxLength) {
    throw publicError(`${label} is invalid.`);
  }
  if (
    [...normalized].some((character) => {
      const code = character.charCodeAt(0);
      return (code < 32 && code !== 9 && code !== 10 && code !== 13) || code === 127;
    })
  ) {
    throw publicError(`${label} contains unsupported characters.`);
  }
  return normalized;
}

export function validateEmail(value: unknown) {
  const email = validateBoundedString(value, "Email", 3, 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw publicError("Email is invalid.");
  }
  return email;
}

export function safeClientError(error: unknown, fallback: string) {
  if (error instanceof Error && error.name === "PublicError") return error.message;
  return fallback;
}

export function publicError(message: string) {
  const error = new Error(message);
  error.name = "PublicError";
  return error;
}

export function assertFiniteMoney(value: unknown, label: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 100_000_000) {
    throw publicError(`${label} is invalid.`);
  }
  return Math.round((amount + Number.EPSILON) * 100) / 100;
}

export function assertPositiveInteger(value: unknown, label: string, max: number) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) {
    throw publicError(`${label} is invalid.`);
  }
  return number;
}
