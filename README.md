# GoVyapar

Independent mobile attendance, payroll, and employee management platform for Android, iPhone, and Desktop Web Administration. Built with zero vendor branding and no demo subscription limits.

## Monorepo Layout

```
apps/
  server/       Real Node.js HTTP API + node:sqlite database + PDF & XLSX generators
  mobile/       Mobile staff app (EN + Telugu, PWA + Expo/EAS native Android/iOS configs)
  web/          Desktop administration console (1280–1440px, Reports, Payslip List, 3-col XLSX modal)
packages/
  shared/       Shared types, exact paise/decimal payroll calculator, formatters, i18n (EN/TE), GV logo
supabase/
  migrations/   Production PostgreSQL DDL + Row-Level Security (RLS) policies
tests/
  acceptance.test.ts  10 automated acceptance, reconciliation, PDF/XLSX & security tests
samples/        Generated sample PDF and XLSX outputs for owner verification
docs/           Progress tracker and store release checklist
```

## Quick Start (Local Development)

Requires **Node.js >= 22** (tested on Node `v26.14.0`). No Docker, paid SMS provider, or external database required for local testing.

1. **Install dependencies** (already installed if running in this workspace):
   ```bash
   npm install
   ```
2. **Reset & seed the synthetic demo database** (fixed clock `2026-12-23`):
   ```bash
   npm run seed
   ```
3. **Run the API backend** (port `4000`):
   ```bash
   npm run dev:server
   ```
4. **Run the Mobile Staff App** (port `5173`, proxies `/api` to `:4000`):
   ```bash
   npm run dev:mobile
   ```
5. **Run the Desktop Admin Web App** (port `5174`, proxies `/api` to `:4000`):
   ```bash
   npm run dev:web
   ```

> **Windows PowerShell note:** If `npm.ps1` is blocked by execution policy, use `npm.cmd` (e.g. `npm.cmd run dev:server`).

## Demo Role Logins (Disabled in Production)

Password for all seeded demo accounts: `GoVyapar@2026`

| Role | Email | Phone | Access |
|---|---|---|---|
| **Admin** | `admin@govyapar.local` | `+919876510000` | Full company, staff, payroll, approvals & exports |
| **Manager** | `manager@govyapar.local` | `+919876510009` | Team attendance, approvals & granted payroll |
| **Employee** | `ravi@govyapar.local` | `+919876510013` | Personal punch, own calendar, own payslips (Ravi Kumar) |

## First Flow to Try

1. Open Mobile App (`http://localhost:5173`) and click **Demo Admin (Full Access)**.
2. Verify the **Attendance Statistics** card for **23 Dec 2026**: `17 Not marked`, `13 Present`, `12 Absence`, `5 Late`, `5 Early`, `0 Leave`, `0 Not Marked Out`, `42 Heads`, `28 Archived`, `9 Admin`, `4 Manager`, `29 Employee`.
3. Tap **Present** → tap **Ravi Kumar** → review **Attendance** calendar (20 attended dates, 2 punch pairs on Dec 23).
4. Tap **Monthly Report** to preview the zoomable real PDF (with download & share controls) → tap **Back**.
5. Switch to the **Salary** tab → verify exact figures (`₹17,916.67` earned base, `₹500.00` benefit, `₹200.00` incentive, `₹400.00` overtime, `₹19,016.67` gross, `₹125.00` deduction, `₹18,891.67` net, `₹10,000.00` settled paid, `₹8,891.67` remaining balance).
6. Tap **Generate Payslip** to open the real print-ready A4 PDF viewer.

## Verification & Build Commands

```bash
# Run all 10 acceptance, PDF, XLSX, RBAC & security tests
npm test

# Build mobile and desktop production bundles
npm run build
```

## Production Supabase Deployment

Apply [supabase/migrations/001_initial_schema.sql](supabase/migrations/001_initial_schema.sql) to your Supabase PostgreSQL database, configure `.env` from `.env.example` (never commit real secrets), and disable demo mode (`GOVYAPAR_DEMO_MODE=false`, `GOVYAPAR_ENABLE_TEST_LOGINS=false`, `NODE_ENV=production`).
