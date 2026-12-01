# ProductionTool orders integration

Deploy ReportsTool first, then ProductionTool. No database migration is needed.

## ReportsTool backend

Keep the existing BIGIN_API_DOMAIN, BIGIN_CLIENT_ID, BIGIN_CLIENT_SECRET and BIGIN_REFRESH_TOKEN settings. Add BIGIN_ORDERS_API_KEY with a long random secret. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. Never use a VITE_ prefix for this secret.

Redeploy/restart. The authenticated GET /api/bigin-orders?date=YYYY-MM-DD route is supported by both Vite (including start:render) and the serverless API handler. Use the backend origin, not a static-only frontend URL.

## ProductionTool backend

Set REPORTS_TOOL_URL=https://your-reports-backend.example and REPORTS_TOOL_API_KEY to the exact same secret as BIGIN_ORDERS_API_KEY. Restart/redeploy the Node backend and build/deploy the frontend.

If frontend and backend use separate origins, set VITE_ORDERS_API_URL to the ProductionTool backend origin at build time; its existing allowed-origin configuration must include the frontend. Existing VITE_HUBSPOT_ORDERS_URL or VITE_HUBSPOT_CALL_REPORT_URL is used as a fallback origin. Secrets belong only on the backend. No browser-to-ReportsTool CORS change is needed.

## Behavior and verification

Load Orders now calls ProductionTool GET /api/reports-tool/orders, which calls ReportsTool with a bearer key. The old HubSpot endpoint remains for compatibility; other HubSpot features still use their existing credentials.

Select a known paid date and verify customer, product, quantity, seller and paid date against Bigin, then verify medical-form and Strive matching. Source is PAID deals in New Leads and Customer Service using Paid Date, with the same identified-deal exclusions as Bigin finance. Refunds are not fulfillment orders. This intentionally replaces the old HubSpot stage/name filtering.

Address and language are blank in the source response; medical-form matching continues to enrich addresses. Items without a positive whole-number linked-product quantity and deals without products are excluded from order rows and surfaced as review warnings. Raw transactions and items are included in the API response for reconciliation. No quantity or address is invented. Processed orders continue using ProductionTool's existing Supabase history workflow. Existing historical HubSpot records are not migrated or deduplicated against Bigin; review overlapping dates before saving.

Unauthorized requests must return 401; an unset server key returns 503. Wrong upstream credentials or missing backend configuration produce a visible loading error, with no automatic fallback to HubSpot. Live end-to-end verification requires deployed environment settings.
