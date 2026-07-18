$required = @(
  "DATABASE_URL",
  "VITE_INSFORGE_URL",
  "VITE_INSFORGE_ANON_KEY",
  "STEADFAST_API_KEY",
  "STEADFAST_SECRET_KEY",
  "META_CAPI_ENCRYPTION_KEY",
  "APP_ORIGIN"
)

foreach ($name in $required) {
  if (-not [Environment]::GetEnvironmentVariable($name)) {
    throw "Missing required environment variable: $name"
  }
}

npx @insforge/cli deployments deploy
