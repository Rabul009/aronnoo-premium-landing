# Security Notes

All production secrets must live in local or deployment environment variables only. Do not commit database URLs, InsForge anon keys, courier keys, Meta CAPI tokens, admin passwords, or access tokens.

The following values are required by the app:

- `VITE_INSFORGE_URL`
- `VITE_INSFORGE_ANON_KEY`
- `DATABASE_URL` or `DB_URL`
- `STEADFAST_API_KEY`
- `STEADFAST_SECRET_KEY`
- `META_CAPI_ENCRYPTION_KEY`
- `APP_ORIGIN`

Previously exposed credentials should be treated as compromised. Rotate the InsForge anon/API/database credentials, courier credentials, Meta CAPI tokens, and any test/admin passwords before launch.

Custom tracking snippets are intentionally restricted to approved external tracking URLs. Inline JavaScript, event handlers, `javascript:` URLs, and arbitrary HTML are not supported.
