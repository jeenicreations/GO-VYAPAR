# GoVyapar Release, Store Listing Drafts & Compliance Checklist

## Working Locally vs. Requires Owner Accounts

| Item | Status | Notes |
|---|---|---|
| Shared exact payroll calculator & tests | Done (verified) | 10/10 tests pass |
| Local SQLite backend + RBAC + audit trail | Done (verified) | Runs with zero external services |
| Mobile web/PWA UI & zoomable real PDFs | Done (verified) | Built to `apps/mobile/dist` |
| Desktop admin UI & real `.xlsx` exports | Done (verified) | Built to `apps/web/dist` |
| Production Supabase PostgreSQL + RLS SQL | Ready | `supabase/migrations/001_initial_schema.sql` |
| Android APK / Release AAB build | Requires Android SDK / EAS | Configured in `apps/mobile/app.config.ts` & `eas.json` |
| iOS build & signing | Requires macOS/Xcode/Apple acct | Bundle ID configurable via `GOVYAPAR_IOS_BUNDLE_ID` |
| Play Store / App Store submission | Owner action | Draft metadata below |
| SMS OTP provider & live secrets | Owner action | Placeholders in `.env.example` |

## Android & iOS Build Commands (Run on machine with EAS/SDK)

```bash
cd apps/mobile
# Preview Android APK
npx eas-cli build --platform android --profile preview
# Production Android AAB
npx eas-cli build --platform android --profile production
# Production iOS IPA
npx eas-cli build --platform ios --profile production
```

> Keep keystores (`.jks`, `.keystore`), `.p12`, `.mobileprovision`, and API keys strictly **out of source control**.

## Draft Store Listing Copy

- **App Name:** GoVyapar
- **Subtitle / Short Description:** Staff attendance, shifts, approvals & payroll made simple.
- **Full Description:**  
  GoVyapar helps businesses manage employee attendance, shifts, field odometer logs, leave and expense requests, tasks, and accurate monthly payroll from one unified mobile and web workspace. Supports English and Telugu, real-time role-based access, downloadable PDF attendance & payslip reports, and Excel payroll exports.
- **Keywords:** GoVyapar, attendance, payroll, payslip, staff management, employee shift, HR India

## Privacy, Permissions & Account Deletion Checklist

- [ ] **Location permission:** Requested only when company policy requires it during punch-in or active field sessions; manual review fallback on denial.
- [ ] **Live tracking disclosure:** Off by default; opt-in only during active field session with visible indicator and Stop button.
- [ ] **Camera / Photos:** Used only when user attaches avatar or expense receipt.
- [ ] **Contacts / Comms:** Call, SMS, Email, and WhatsApp buttons open native user-confirmed intents only; zero background messaging.
- [ ] **Data safety:** Disclose name, phone, email, attendance timestamps, optional location, and payroll records stored in organization-isolated database with TLS and row-level security.
- [ ] **Account deletion path:** Provide in-app request + public web URL where employees/owners can request account deletion while retaining legally required payroll audit archives.
- [ ] **Production flag check:** Ensure `NODE_ENV=production`, `GOVYAPAR_DEMO_MODE=false`, and `GOVYAPAR_ENABLE_TEST_LOGINS=false` before release.
