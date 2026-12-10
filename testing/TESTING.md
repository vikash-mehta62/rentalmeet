# RentalMeet test setup

This setup is isolated from the normal development server. Do not use `npm run dev:backend` for test runs: it regenerates `backend/swagger-output.json` and starts production-style cron jobs.

## Database safety

- The API test launcher and dummy-data seed require the exact database name `Rentalmeet-testing-db` in `MONGODB_URI`.
- Create a fresh MongoDB user with `readWrite` on that database only. A URI path check cannot restrict a cluster user's Atlas permissions.
- Copy `backend/.env.test.example` to the ignored `backend/.env.test`, then enter a rotated, test-only URI locally. Never commit or paste credentials into chat.
- No test setup command drops the database. The guarded seed inserts owner/vendor/admin/customer accounts, venues, and vendor services. Booking scenarios are created through the app during E2E checks.

## Start commands — wait for the user's explicit start instruction

Backend terminal, from the repo root:

```powershell
npm --prefix backend run dev:test
```

Frontend terminal, from the repo root:

```powershell
.\testing\start-test-frontend.ps1
```

The API binds only to `127.0.0.1:5001`; the UI uses `http://localhost:3003` and points to that API. The test launchers skip cron jobs and isolate Razorpay, SMTP, SMS, Firebase, S3, and analytics tags. The browser payment shim generates local test signatures; it does not load Razorpay Checkout or contact a payment provider.

## Test data and checks

```powershell
npm --prefix backend run seed:test
npm --prefix backend test
```

The first command writes only the guarded test database. The second uses Node's built-in test runner for the database-target guard; it does not connect to MongoDB. Do not run either command until explicitly asked to start testing.

## A-to-Z end-to-end checklist

- Customer, owner, vendor, ambassador, employee, and admin registration/login; OTP, password reset, role access, and invalid credentials.
- Venue owner onboarding steps, validation, image/document upload, submit, admin approve/reject, owner resubmit, public listing, search/filter/map/details.
- Vendor profile and service onboarding, edit, submit, admin approve/reject, active/inactive state, categories, search, and service details.
- Venue and service bookings: pricing, availability, conflicting slot/hold, coupon, local payment success/failure/cancel, confirmation, completion, cancellation, refund/settlement records.
- Offline booking creation/edit/payment/cancel; customer enquiries; owner/vendor booking dashboards and customer history.
- Admin users, venues, services, bookings, payments, commissions, coupons, reviews, expenses, reports, and exports.
- Notifications, invoices/quotations, media upload validation, and responsive UI states. External delivery/storage stays mocked.
- Negative/security checks: malformed data, duplicate submission, unauthorized role, cross-user record access, expired booking date, invalid IDs, and unavailable slots.

The core customer, venue owner, vendor, online/offline booking and mock payment/refund flows have been exercised. See [E2E-RESULTS.md](E2E-RESULTS.md) for the sanitized request/response record, findings and remaining coverage. The full A-to-Z UI/admin acceptance pass is still pending.
