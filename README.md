# PipeBid AI MVP Demo

This is a client-tryable browser MVP demo for the AI System for Underground Pipe Estimation job submission.

It presents a working estimating workflow for underground utility contractors:

- Create and save a project in the browser
- Upload a tender package with multiple files
- Run a simulated AI analysis
- Review detected scope, quantities, construction methods, estimate items, and risks
- Edit quantities and rates directly in the estimate
- Recalculate direct cost, contingency, markup, recommended bid, and bid decision
- Export a formatted Excel estimate workbook, quantity CSV, executive summary JSON, and learning feedback JSON
- Deploy on Vercel with API routes for BOQ import, workbook export, and optional Supabase project storage

## How to open

For the local Python version with CSV/XLSX BOQ import and Excel workbook export, run:

```bash
/Users/fmfuko/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3 server.py
```

Then open:

```text
http://127.0.0.1:4180/
```

You can also open `index.html` directly in a browser, but spreadsheet import/export will fall back to the simpler browser-only mode.

## Deploy on Vercel

1. Push this folder to GitHub.
2. Create a new Vercel project from the GitHub repo.
3. Vercel will install `package.json` dependencies and serve `index.html` with the API routes in `/api`.
4. Add Supabase environment variables in Vercel when you want cloud project storage:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
5. In Supabase, run `supabase/schema.sql` in the SQL editor to create the `projects` table.

Without Supabase variables, the deployed app still supports BOQ import, editable estimates, simulated AI analysis, and Excel workbook export. Project storage stays in the browser until Supabase is connected.

## Suggested client trial

1. Enter a project name and due date.
2. Upload `sample_boq.csv` as the bill of quantities.
3. Click the play button to run analysis.
4. Review the takeoff, risk register, and estimate.
5. Change a quantity or rate in the estimate and watch totals update.
6. Export the Excel workbook from the top button or the Final Package tab.

The document and drawing analysis is still simulated for this MVP, but BOQ spreadsheet import and formatted Excel workbook export are functional. The backend is structured for real document extraction, drawing takeoff, company rates, risk rules, historical project learning, and template-based exports.

## Current cloud-ready API routes

- `GET /api/health`
- `POST /api/import-boq`
- `POST /api/export-workbook`
- `POST /api/save-project`
