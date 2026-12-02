# Weekly Sales and Customer Service reports

Both reports follow the supplied Sales PDF sequence: Major Points, treatments, product revenue, seller revenue, six product comparisons, refunds, performance, average ticket, no-show by weekday, no-show by seller, and calls. Existing CS list details follow the shared sections. Lead Management and Customer Care retain their existing views.

## Definitions

- Period: calls and meetings starting Monday-Saturday in America/New_York. HubSpot date-only Paid date properties are compared as calendar dates.
- Revenue: HubSpot deal amounts on Paid date (all pipelines), assigned to the current HubSpot deal owner, including archived-owner lookup and known owner aliases. Associated line items supply product units and product revenue. Other products are included. Deal/line-item differences remain explicitly unallocated rather than being assigned to a product.
- New Treatments: non-repurchase Weight Loss Injection units, including Microdose as confirmed by the user. Repurchases are identified from deal source/imported source and associated contact source. Sales and CS counts are separate; CS sales do not contribute to Sales new treatments.
- Seller average and highest: completed business reporting weeks since September 28, 2026 through the selected week, including zero-sales weeks and excluding future weeks.
- Refunds: same cohort as the existing Refunds dashboard: refund amounts on deals whose Paid date is in the selected week, grouped by HubSpot deal owner. Refund counts count deals with nonzero refund value. This is not a refund-processing-date cash-flow report.
- Performance: injection units sold divided by finalized, answered Aircall calls with more than 60 seconds of connected time, matching Daily. Doxy does not enter this denominator. Agents with no valid calls have an undefined ratio and are excluded from the agent mean.
- Average ticket: agent revenue divided by paid deals with an amount. The Average bar is the mean of defined agent tickets; revenue divided by all paid deals is labelled separately as the team ticket.
- No-show: a canceled/no-show HubSpot outcome or a corresponding meeting title, including Canceled, Cancelled, Cancelado and Cancelada. A meeting is counted once. All scheduled meetings form the denominator. Weekday charts filter the selected team's owners. Unmarked meetings are not assumed to be missed; records with unknown outcomes are flagged.
- Calls: the shared API/webhook ledger for Aircall and the uploaded Weekly meeting history for Doxy. Total and channel bars are separate, not stacked together. Exact HH:MM:SS values and an active-agent average are provided. Combined time remains Pending until Doxy is uploaded.

## Refresh and storage

Weekly snapshots use version 12. Older snapshots are upgraded from HubSpot once. Refresh HubSpot rebuilds sales, meetings, source metrics, and historical seller revenue for the selected and comparison periods. The merge RPC preserves uploaded Doxy data and the other team's upload when refreshing or uploading concurrently. Aircall CSV corrections go directly to the shared ledger.

For a new installation, apply `scripts/create-weekly-report-merge.sql` in addition to the existing weekly/ledger schemas, or use the complete `supabase-schema.sql`. Existing live storage has this function installed. Runtime still uses the existing environment credentials.

Validation:

```powershell
node --test scripts/weekly-summary.test.mjs scripts/weekly-contact.test.mjs scripts/aircall-ledger.test.mjs scripts/aircall-ledger-api.test.mjs
node scripts/weekly-report-db-test.mjs
npm run build
```

The database merge test rolls back its synthetic data. Source audits and reference-PDF renders remain in the ignored migration-backups directory, not in the deployed client.

Revenue by Seller includes total Weight Loss Injection quantities (including repurchases) by seller and team total for last week versus two weeks ago, alongside existing new units and paid deals. Each individual product section also compares product quantities by seller and team total for the same two weeks. Both Sales and Customer Service use these quantity tables.

Injection quantity comparisons and performance count standard Weight Loss Injections only; Microdose has its own product category and retains its revenue and units. New Treatments continues to include Microdose. For October 19?24, 2026, Carlos has 2 standard injections and 3 Microdose units, rather than 5 standard injections.

Confirmed HubSpot installment fees appear as Installment fee below product revenue. Only fees covered by the deal/line-item difference are classified; remaining differences retain the Unallocated revenue label. Version 9 and 10 snapshots upgrade only sales data, preserving uploaded calls and other report sections.

Per the requested presentation, Sales Revenue displays all deal/product reconciliation differences together under Installment fee, without a separate Unallocated revenue row. The stored data retains confirmed fee versus residual amounts for audit purposes.

Export PDF prints the selected team and week, including the prior-week comparison, using an A4 landscape layout. Choose Save as PDF in the print dialog. Navigation, uploads, and refresh controls are excluded; report warnings and pending-data labels remain visible.

CS Revenue by Seller also provides a HubSpot injection comparison combining standard injections and Microdose product net revenue and quantities. All-product seller revenue remains based on deal amounts. Alice F and Aline Strelow are one canonical seller. Standard injection quantity tables explicitly exclude Microdose.

CS lists use unique HubSpot deals by Imported Source, grouped by current deal owner and Create date in the Monday?Saturday New York reporting week. Blank Lead Classification is excluded. Repurchase No-answer counts No Response classifications, including product-specific No Response variants. Each list shows classification and stage breakdowns plus sales (PAID or MEDICALLY APPROVED (WON) stage, or Completed Purchase classification), counted once per deal. Pending Payment is not a sale. Version 11 upgrades only CS source metrics and preserves uploaded calls and sales data.

CS main Total injections sold matches the HubSpot comparison cohort: associated standard injection, Microdose, and Lipo Mino quantities on positive-value deals by Paid date. Negative-value refund deals do not count as sales units. Other treatment/performance definitions retain their existing standard-injection basis. Snapshot version 13 refreshes HubSpot sales and CS source metrics while preserving uploads. Verified October 26?31 totals: Alice/Aline 13, Arles 5, Brayam 17 (35). October 19?24: Alice/Aline 19, Arles 18, Brayam 10 (47).

Snapshot version 14 changes CS list week filtering to deal Create date (createdate), including Repurchase No-answer. Selected and comparison weeks each use their own Monday-Saturday New York boundaries. Version 13 upgrades only CS source metrics, preserving all other report data.

## Bigin source migration (December 2026)

Daily and Weekly now read CRM records from Bigin through `api/_lib/bigin-reporting.js`. The adapter preserves the existing aggregate response keys so saved call data and report components remain compatible. Names such as `hubSpot` in stored JSON and `hubspot_owner_id` in the roster schema are legacy storage keys; new roster IDs come from Bigin users.

Revenue follows Bigin Finance: Total Amount Payable on PAID deals, with Refund-stage amounts deducted once and the same reconciled-record exclusions. Items use linked Bigin products; a product without quantities causes an explicit error rather than an invented unit count. Sales and refunds are separate positive amounts in Daily, with refunds deducted from balance. Weekly reports net revenue and separate refund outflows.

Events supply bookings. No-shows use canceled/no-show markers in event titles because this workspace has no event outcome field. Calls come from Bigin activity records where used by the activity overview; the Sales/CS call ledger remains Aircall, and uploaded Doxy data remains in place. Message totals continue to use saved respond.io reports because Bigin has no communications module.

Weekly storage version 19 rebuilds previous CRM aggregates from Bigin while merging existing Doxy/call fields. Daily saved reports require `crmSource: bigin`; reports without `crmVersion: 3` reload CRM metrics while retaining saved Doxy values. Daily browser cache v3 discards the earlier zero-sales copies. Search requests must include `Sub_Pipeline` for Bigin to return `Pipeline`; associated products are read from full deal records rather than search projections. Daily saved reports require `crmSource: bigin`, and the browser cache has a new prefix, preventing old HubSpot results from being relabeled. Refreshing requires the server's existing Bigin credentials and read access to users, contacts, pipelines, events, and calls. Search ranges are split when they exceed Bigin's 2,000-record search limit.

Validation: `node scripts/bigin-reporting.test.mjs`, `node scripts/bigin-transactions.test.mjs`, `node scripts/weekly-summary.test.mjs`, and `npm run build`.

Daily-only historical attribution: the November 30, 2026 deals `7692472000003150583` ($499) and `7692472000003150572` ($599), recorded under Carolina Fernandes in Bigin, are credited to Carlos Vargas at the user's direction. The exception is restricted to these deal IDs and Paid Date. Products, sales and balance follow the same Daily attribution; Finance and Weekly retain CRM ownership. Saved Daily CRM version 3 refreshes earlier attribution while preserving Doxy uploads.

Weekly product details include linked catalog items and imported product names/descriptions. Empty product arrays in search projections trigger a full-deal read. Missing quantities no longer block Weekly: unknown counts remain unestimated, with a warning for the affected week and seller. Recorded quantities in imported descriptions are used when linked product rows are unavailable. Item amounts and deal revenue are displayed separately.

The Weekly product-revenue display separates recorded installment fees from unallocated revenue. Missing imported item amounts remain unallocated and are never labeled as fees; the product chart includes only allocated product revenue.

Weekly LM/CC Messages now means unique deals whose Channel (or legacy Chanel) is Message, attributed to the deal's Agent Lead Management and grouped by Created Time in America/New_York. Each deal contributes one, regardless of chat volume or current deal owner. Saved respond.io message totals no longer override this metric. Weekly storage version 19 refreshes prior snapshots to this definition.

Weekly Lead Management and Customer Care calls and connected talk time now read directly from the shared Aircall ledger for both selected and comparison weeks on every request, including cached weekly snapshots. Bigin call activity and saved agent reports no longer supply these metrics. Agent aliases and Eastern call-start dates determine attribution; each captured call is counted once, and unfinished calls contribute no talk time. Refresh Aircall reconciles both weeks through the Aircall API. Deal-channel message counts and Bigin bookings are preserved.

Weekly roster update: Lead Management includes Laura Sanchez and William Carcamo; Customer Care includes Kathering Silva. Ivan Baez, Belizabett Gonzalez, and Zara Meza are excluded from these Weekly teams and their selected/prior-week totals. Snapshot version 20 rebuilds cached team activity using this roster. Other report rosters remain independent.
