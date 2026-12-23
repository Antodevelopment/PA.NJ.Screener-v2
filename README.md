# Matt's Deal Screener — Netlify version

This folder is the Netlify-ready version of Matt's Deal Screener.

## Deploy

1. Upload the contents of this folder to the root of the GitHub repository.
2. In Netlify, connect the repository or trigger a new deployment.
3. Netlify uses `npm run build` and publishes `.next` automatically from `netlify.toml`.

Outreach entries, workflow stages, and scoring weights are saved in the Netlify
Blobs store named `matts-deal-screener`. The app reads public/inventory.bin, a gzip-compressed JSON array of public assessment records. The original 278 parcels in app/data/real-parcels.json are the migration baseline.


## Screen and owner details

Screen searches across all stages. Click a card to select it or its address to open Google Maps. Open a result to copy its tax
mailing label, check records, or add a sourced contact. Shared addresses are
research leads only. Check the current deed and parcel identifiers before use.
Saved names, phones, emails and sources stay in localStorage for this browser
profile and origin. They are excluded from screening CSV exports. Clearing
site data removes them. Do not put private contacts in shared outreach notes.
The existing model API has no application-level login. Restrict site access
before using sensitive workflow information.

## Optional paid lookups

Leave both variables unset for manual research only. For automatic lookup,
configure these server environment variables in Netlify (Functions scope)
and redeploy. Never add them to the repository or use NEXT_PUBLIC_.

- REALESTATE_API_KEY is a RealEstateAPI key with PropertyDetail access.
- OWNER_LOOKUP_SECRET is a separate random passphrase of at least 24 characters.
  Enter this passphrase in Paid owner lookup. Never enter the API key here.

Each lookup sends the selected site address for an exact PropertyDetail
request. The checkbox permits an additional SkipTrace v2 request for the
first individual owner with first and last names. Both requests can incur
charges. Set provider spending limits. Entity contacts require manual research.
A unique first and last name match is still a lead. Only phones with an
explicit negative DNC flag are shown. Review the result before saving.
Provider response formats and coverage must be validated with a live account.
Run node tests/owner.cjs for offline tests.

## Updating an existing deployment

Compare the files with the live repository first. Retain newer app/data files
and any live-only changes. The bundled snapshot was checked December 23, 2026 UTC.
The main screen is now app/screener.tsx, with a server wrapper in app/page.tsx.
Deploy through the connected Git repository. This package is Next.js source,
not a static drag-and-drop build.


## Dates and ranking

The importer saves addedOn for new lots and preserves it by parcel ID.
Legacy records display Added by using their earliest available snapshot
date. The CSV keeps these dates in separate added_on and added_by columns.
Underutilization combines land share (60%) with county lot-size percentile
(40%). Relative affordability reverses the county total assessment percentile.
All tracked sites in each county form its comparison group, including passed
and kept sites. Scores can shift when that group changes. Run the offline
ranking test with node tests/ranking.cjs on Node 24.


## Keep List and navigation

New Sites opens by default and shows unreviewed sites. Review saves a
Reviewed decision before opening details. Maps links do not change a stage.
Screen ranks the top five eligible unreviewed lots. Keep List filters include
Kept, Reviewed, Passed and All. Change the stage to New to return a site.
The Keep List badge counts kept sites only. The Kept filter reads pipeline entries from the existing Netlify Blobs store
matts-deal-screener, key state. Deploy to the same Netlify site to keep
the existing workflow. This source archive excludes all private workflow
snapshots. Local testing can use LOCAL_SCREENER_STATE pointing to a private
writable JSON file with a workflows array. Do not set this in production.

## Expanded screening

Run python scripts/import_real_data.py with openpyxl. The importer selects the
newest NJ MOD-IV archive on the state index and pages through Chester County.
It retains existing parcel IDs, preserves addition dates and marks records
outside the latest results as historical. Publish public/inventory.bin and
app/data/refresh-status.json together. Use a current browser with gzip
DecompressionStream support. The inventory is loaded into memory once.
The New Sites view displays 50 rows at a time.

NJ scope includes class 1 and low-improvement 4A, 4B and 4C sites assessed
at $75,000–$750,000. Chester County uses six use classes, 0.1–10 acres and
$25,000–$750,000. Both require a location. Incomplete street locations
can map to a street instead of a parcel. Check block and lot or UPI.
A two-digit NJ deed year is interpreted relative to the assessment year.
The assessment's deed and sale fields are historical clues. Confirm them
with the recorder. The raw NJ delinquency code alone never increases rank.

Unverified feasibility starts at 40. Document permitted use, environmental
conditions and access locally for 20 points per clear check. A constraint
sets the factor to 5 and excludes the site from the default Screen shortlist.
Manual tax arrears confirmation adds 15 to motivation. Reviews persist in
the current browser only. Revisit reviews if conditions or ownership change.
Similar sale examples use only screened properties. These are not appraisals.
The recorder directory comes from NJ SCI's county directory and county
land records offices. Registry and map links assist manual review.

Run node tests/inventory.cjs, node tests/ranking.cjs and node tests/owner.cjs
with Node 24 from the project folder. Paid APIs are mocked in tests.
