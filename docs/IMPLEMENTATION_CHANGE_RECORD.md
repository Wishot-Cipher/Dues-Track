# Payvexo Implementation Change Record

**Prepared:** 2026-11-28
**Repository:** `Wishot-Cipher/Dues-Track`
**Purpose:** Record the current local implementation work and provide a safe pre-deployment checklist.
**Status:** Changes are in the local working tree. They have not been committed, deployed to Vercel, or applied to the live Supabase database.

> This record describes the working tree and the implementation work discussed in this session. It does not claim that production behavior or live database state has been verified. In particular, the payment-notification SQL diagnostics below still need to be run against the intended Supabase project before the new index migration is applied.

## 1. Release scope and terminology

“Push to the database” can refer to two different releases:

1. **Application release:** commit and deploy the React/Vite application and Vercel API handlers.
2. **Database release:** run SQL migrations in Supabase.

These are separate operations. The application build succeeding does not apply the SQL migration, and applying the migration does not deploy the application. This record covers both tracks and lists their prerequisites separately.

No live database rows were deleted or changed during this work. The only database change prepared is the new, unapplied migration `multi-tenant/migrations/150_payment_notification_idempotency.sql`.

## 2. Change summary

The current worktree contains changes in these areas:

- Local Windows development and Vite/API routing.
- Returning-user session restoration, offline auth-context hydration, and role-based startup routing.
- A redesigned student dashboard “Due next” list.
- Notification destination normalization and PWA push-click routing.
- Duplicate payment-notification/push suppression and a guarded unique-index migration.
- Local environment examples and VS Code auto-save configuration.
- Member dashboard balance and next-action prioritization, executive weekly-action surfaces, and shorter Create Due workflows (detailed in Section 12).
- Theme-aware role, dropdown, and due-form controls; role availability indicators; and scroll locking for open mobile/profile overlays (Section 12).
- Distinct department/class cards and client-side pagination on the faculty and department directory pages (Section 12).

The source changes preserve server-side Supabase/RLS authorization as the security boundary. A locally valid JWT only allows the application to make a startup navigation decision; it does not grant server-side access.

## 3. Local development and workstation setup

### 3.1 Local full-stack preview

- `vite.config.ts` binds the dev preview to IPv4 `127.0.0.1`, uses port `1455`, and proxies `/api` requests to the local API server on port `4001`.
- A local Node HTTP adapter was created at `scripts/dev-api-server.mjs`. It loads `.env.local`, resolves the Vercel-style API handlers used by the app, parses JSON/form request bodies, and supplies response helpers expected by those handlers.
- The adapter includes explicit routes for authentication, notifications, payment notifications, billing verification, keep-alive, and other local API handlers. It forwards catch-all Paystack/console and password-action routes to their corresponding API files.
- The development workflow uses `npm.cmd` on Windows because PowerShell may block the `npm.ps1` shim under the machine’s execution policy. Node/PATH changes made to the workstation are not repository changes.

**Important Git limitation:** `.gitignore` ignores the `scripts/` directory, so `scripts/dev-api-server.mjs` is currently machine-local and does not appear in the Git change list. The existing `npm run dev` command depends on that file. Before relying on `npm run dev` from a fresh clone or asking another contributor to use it, decide whether to track the adapter in a non-ignored location or adjust the ignore rule. Do not stage unrelated scripts or generated files without reviewing them.

### 3.2 Environment files

- `.env.local.example` and `.env.multitenant.example` were changed from placeholder Supabase settings to the project’s current client-side configuration.
- Their publishable client key and project endpoint are intentionally **not copied into this document**.
- `.env.local` exists locally and is ignored by Git. It may contain credentials and must not be committed or pasted into documentation.
- Server-only values such as the Supabase service-role key, `SUPABASE_JWT_SECRET`, VAPID private key, and Paystack secret must be supplied through local ignored environment files or deployment environment settings. Never put them in a `VITE_` variable, source file, or example document.
- Verify that the example files point to the intended Supabase project before committing them. A publishable client key is not a service-role key, but it should still only be included in a sample file if that is intentional.
- Commit-safety note: a pre-commit scan found a non-placeholder value under a server-only key in `.env.local.example`. That file is intentionally excluded from the commit until the value is verified or replaced with a placeholder. If it is a real credential that has been exposed, rotate it.

### 3.3 VS Code auto-save

`.vscode/settings.json` was created with `files.autoSave: "afterDelay"` and a delay of `1000` milliseconds. `.gitignore` ignores that exact workspace file, so this is a local editor preference and is not included in the repository changes unless the ignore policy is deliberately changed.

## 4. Student dashboard “Due next” redesign

`src/components/student/dashboard/DueNextList.tsx` was changed from ledger-style rows to responsive payment-slip cards.

### Behavior and presentation

- The most urgent visible due is displayed as a larger ticket/payment-slip card. A dashed perforation separates the details from a stub containing the amount and action.
- Remaining visible dues use compact cards. The layout is measured with `ResizeObserver`, so it responds to the component’s container rather than only the viewport:
  - Below approximately `600px` of container width, the lead slip stacks vertically and the remaining cards use one column.
  - At wider sizes, the slip uses a side-by-side layout and remaining cards use a two-column grid.
- The component displays up to five items, sorted by status urgency and due date. A “See all” control can show the hidden count when the caller provides `totalCount` and a callback.
- The summary line totals the unpaid/partial dues among the visible items and can show visible overdue and due-this-week counts. It only appears when there is more than one visible open due.
- Paid, waived, pending, overdue, due-today, soon, upcoming, and no-deadline states receive concise status labels and color treatments.
- Amounts respect `privacyOn`, including the summary, partial-payment progress text, and late-fee/minimum-payment hints.
- Partial payments display the remaining balance and a progress indicator. Optional item details include category icon/color, description, deadline, accepted payment rails, venue, group, late-fee information, and minimum partial amount.
- Action labels distinguish paying, paying a balance, viewing status/details/receipt, and getting an event ticket. Card activation supports click, Enter, and Space; animations respect reduced-motion settings.
- The lead card avoids repeating the same amount in multiple places. The summary no longer duplicates a single due’s amount.

The component’s richer item properties are optional to preserve compatibility with existing callers.

## 5. Returning-user session restoration

### 5.1 Local session validation

New utility files:

- `src/utils/memberSession.ts` decodes the JWT payload and validates the locally stored session. It recognizes no session, valid, expired, and invalid states.
- It checks the existing `pvx_` storage values for auth state, organization ID/slug, member ID, group ID, JWT, and active role. It checks JWT expiry locally and verifies that the token subject matches the stored member ID; when present, the token organization claim must match the stored organization.
- `src/utils/roleNavigation.ts` centralizes the destination used for startup routing and role switching. Member sessions go to the member dashboard; exec sessions use their scope/group kind to select the relevant admin dashboard.
- `src/utils/sessionEvents.ts` exports the shared invalid-member-session event name used by the API client and auth/UI layers.

The session cache adds `pvx_session_cache` to local storage so the auth context can be hydrated without waiting for a network request. This cache is only a rendering/offline aid and does not replace JWT validation or Supabase RLS.

### 5.2 App startup and navigation

`src/App.tsx` now wraps route rendering with `SessionStartupRedirect`:

- It reads the session present at startup once, and displays a full-screen loader while an expired or inconsistent session is cleared.
- A valid session at the default app-open route (including harmless tracking parameters such as `source` and UTM parameters) is redirected with replace-style navigation to the right dashboard.
- A valid session on its own organization’s login page is redirected as well. A person visiting another organization’s login page is not redirected just because a different organization is stored locally.
- Password-change-required sessions go to the organization’s change-password page.
- A `from` location is honored after sign-in, preserving a protected deep-link pathname, query, and hash.
- Expired/invalid startup cleanup only redirects to the organization login for a normal open at `/`; it does not indiscriminately replace public/reset/deep-link routes.
- Server-rejected sessions dispatch the shared invalid-session event. The handler clears storage before navigating to login, preventing the rejected JWT from sending the user straight back to the protected route.
- The import of `useMultiTenantAuth` is present where the guard uses it.

The PWA manifest’s current `start_url` is `/` (also configured in Vite’s manifest settings); it was checked and does not need a separate start URL change because the startup guard runs at that route.

### 5.3 Supabase request and auth-context handling

- `src/config/supabase.ts` now uses the shared JWT decoder in `getStoredAccessToken()`, returning a bearer token only when its local expiry is valid.
- A Supabase fetch wrapper detects HTTP 401 responses for the exact JWT sent on the request, clears app storage, and dispatches the invalid-session event. It does not clear a newer token if the failing request used an older one.
- `src/hooks/useMultiTenantAuth.tsx` hydrates member, organization, group, and admin-role context from a matching cached session, then clears context when an invalid-session event is received.
- `src/services/multiTenantAuthService.ts` saves/restores a sanitized session cache, tolerates a nullable group, distinguishes definitive authentication/JWT rejection from transient query failures, and refreshes the cache as member/profile/password state changes.
- `src/hooks/useActiveRole.ts` carries group kind through active-role state.
- `src/components/RoleSwitcher.tsx` reuses the shared exec dashboard path logic. Its existing default-role effect was retained because execs who have not manually switched roles depend on it.

The JWT lifetime remains seven days based on the existing login implementation. Automatic token renewal was not added.

## 6. Notification links, push delivery, and duplicate prevention

### 6.1 Shared app-link resolver

`src/utils/notificationLinks.ts` adds:

- `resolveNotificationPath()`, which returns a route relative to the organization for use with `useAppNav()`.
- `toAppUrl()`, which prefixes the active organization slug for push URLs opened outside the React router.
- Claim notification routing for the verified claim types when `related_type` is `claim_request` and `related_id` is present.
- Same-origin URL normalization, removal of an already-present current organization prefix, and legacy `/payments/<uuid>` and `/claims/<uuid>` normalization.
- A supported-route check. Empty, external, and unknown destinations fall back to `/notifications` rather than sending the member to an arbitrary or invalid path.

`src/pages/NotificationDetailPage.tsx` now uses the resolver for its action button. `src/pages/NotificationsPage.tsx` selects `related_type` and `related_id` and uses the same resolver rather than maintaining a separate plural-payment URL normalizer.

The bell component does not navigate directly from a notification’s stored link; it continues to open the notifications list. The detail screen remains the single surface for the full message and action destination.

### 6.2 Client and service-worker push routing

- `src/services/notificationService.ts` now posts pushes to the consolidated `/api/notifications` endpoint with `action: "send-push"` instead of the obsolete nested `/api/notifications/send-push` path.
- Client pushes include the stored access token in the `Authorization` header and use `pvx_member_id` as caller identity. Push URLs are organization-prefixed with `toAppUrl()`.
- Push creation accepts an optional shorter `pushBody`, and tags are event-specific where a payment ID is available.
- The duplicate secondary push calls in the approved, rejected, and waived payment helpers were removed. The shared `createNotification()` call now sends the single push, using the shorter body when provided.
- Payment-related notification rows now include `related_type: "payment"` and the payment’s `related_id` when available. Expected unique-index conflicts on pending payment events are treated as an already-created notification and do not send a second push.
- `src/sw.ts` copies a push payload’s top-level `url` into `event.notification.data.url`, validates that the click target is same-origin, adds an organization prefix to known org-relative routes when it can infer the active slug, and focuses/navigates an existing app window or opens a new one.
- `api/notifications.ts` also puts the URL inside the nested push data payload and now uses the versioned P-logo assets `/payvexo-p-icon-512-v2.png` and `/payvexo-p-icon-192-v2.png`.
- `api/_lib/push.ts` uses those existing root icon assets and puts the URL in the nested push data.
- `api/_lib/auth.ts` allows the `Authorization` header in CORS preflight responses for API requests that send it.
- The free-ticket push in `api/billing/verify-payment.ts` now uses the organization slug in the ticket URL and an event-specific push tag.

The app and generated service worker were built after the routing changes. Browser acceptance tests with a real push subscription are still required.

### 6.3 Approver notification idempotency

- The known app-side approver writer is `api/notify-approvers.ts`; it selects approvers according to the due’s owning group/scope.
- The API now skips payments whose status is no longer `pending`.
- Each approver row includes `related_type: "payment"` and `related_id: paymentId`.
- Inserts are handled per approver. A duplicate-key error for the new event index is treated as “already notified”; other database errors are logged.
- Email and push are sent only to approvers whose notification row was newly inserted. Repeated API calls therefore do not resend those side effects after the unique index is active.
- Push tags now include the payment ID so separate payment events do not share one generic tag.
- `multi-tenant/migrations/150_payment_notification_idempotency.sql` checks for existing duplicates in the indexed event shape and raises an exception if any exist. It creates a partial unique index on member, type, related type, and related ID for `payment_pending` / `payment` rows with a non-null related ID.
- The migration intentionally does not delete or rewrite notifications. Existing records are treated as a financial audit trail.

The Paystack verification page currently does not call `notifyApproversOfNewPayment`; the client code search found the approver API call in the manual-payment path and the reusable payment service. No notification call was added to `PaymentVerifyPage` solely to guard an effect that is not present there.

**Live database caveat:** The repository’s checked-in migrations contain other notification writers (for claims, handovers, dues, and similar flows), but no checked-in payment-notification trigger was identified. The actual Supabase project may still have manually created or older triggers/functions. The live trigger/function/duplicate diagnostics in Section 8 are required before deciding whether the API or a database trigger is the sole payment-approver writer.

## 7. File-by-file inventory

### Modified files

| File | Recorded change |
|---|---|
| `.env.local.example` | Client Supabase example configuration updated; values are intentionally omitted here. |
| `.env.multitenant.example` | Multi-tenant client Supabase example configuration updated; values are intentionally omitted here. |
| `api/_lib/auth.ts` | CORS allowed headers include `Authorization`. This does not by itself validate a bearer token. |
| `api/_lib/push.ts` | Push payload uses existing icon files and carries its URL inside notification data. |
| `api/billing/verify-payment.ts` | Free-ticket push URL includes the organization slug and uses an event-specific tag. |
| `api/notifications.ts` | Normal push handler uses valid root icons and carries its URL at top-level and nested `data`. |
| `api/notify-approvers.ts` | Pending-state guard, payment event metadata, per-approver idempotent insert handling, and side effects only for new rows. |
| `src/App.tsx` | Startup session gate, loading state, public/deep-link-aware startup decision, and invalid-session event routing. |
| `src/components/RoleSwitcher.tsx` | Shared role-to-dashboard routing helper reused; default-role behavior retained. |
| `src/components/student/dashboard/DueNextList.tsx` | Responsive, urgency-sorted payment-slip and compact due cards. |
| `src/config/supabase.ts` | Shared JWT decoding and request-specific 401 invalidation handling. |
| `src/hooks/useActiveRole.ts` | Adds group-kind information to active role state. |
| `src/hooks/useMultiTenantAuth.tsx` | Cached initial auth-context hydration and invalid-session cleanup. |
| `src/pages/NotificationDetailPage.tsx` | Shared safe link resolution for notification actions. |
| `src/pages/NotificationsPage.tsx` | Loads related fields and uses shared notification-link resolution. |
| `src/services/multiTenantAuthService.ts` | Sanitized local session cache, offline context hydration support, and auth-rejection handling. |
| `src/services/notificationService.ts` | Consolidated push endpoint, bearer header, organization-prefixed URLs, event tags, relation metadata, and removal of duplicate payment pushes. |
| `src/sw.ts` | Preserves push URL data and safely routes notification clicks into the installed/open app. |
| `vite.config.ts` | Fixed IPv4 preview address and local API proxy configuration. |

### New source and database files

| File | Purpose |
|---|---|
| `src/utils/memberSession.ts` | Local JWT/session-state decoding and validation. |
| `src/utils/roleNavigation.ts` | Shared role-based dashboard path selection. |
| `src/utils/sessionEvents.ts` | Shared event identifier for invalid member sessions. |
| `src/utils/notificationLinks.ts` | Safe notification route resolution and organization-prefix helper for push URLs. |
| `multi-tenant/migrations/150_payment_notification_idempotency.sql` | Duplicate preflight and partial unique event index; not yet applied. |

### Local files not included in the Git change list

| File | Why it is local-only |
|---|---|
| `scripts/dev-api-server.mjs` | `.gitignore` ignores `scripts/`. The local `npm run dev` workflow depends on this adapter. |
| `.vscode/settings.json` | Explicitly ignored by `.gitignore`; sets one-second delayed auto-save. |
| `.env.local` | Ignored by `.gitignore`; holds local configuration and potentially secrets. |

## 8. Required Supabase diagnostics before migration

Run these **read-only** queries in the SQL editor for the exact Supabase project intended for deployment. Review the results before applying migration 150.

### 8.1 Existing notification link shapes

```sql
select type,
       regexp_replace(coalesce(link, ''), '[0-9a-f-]{36}', ':id', 'g') as link_shape,
       related_type,
       count(*)
from notifications
group by 1, 2, 3
order by 1, 4 desc;
```

### 8.2 Payment/notification triggers

```sql
select event_object_table, trigger_name, event_manipulation,
       action_timing, action_statement
from information_schema.triggers
where event_object_table in ('payments', 'notifications', 'payment_types')
order by event_object_table, trigger_name;
```

### 8.3 SQL functions that insert notifications

```sql
select p.proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and pg_get_functiondef(p.oid) ilike '%insert into notifications%';
```

### 8.4 Duplicate notification events from the last seven days

```sql
select member_id, type, related_type, related_id,
       count(*) as copies,
       min(created_at) as first_at,
       max(created_at) as last_at,
       max(created_at) - min(created_at) as gap
from notifications
where created_at > now() - interval '7 days'
group by member_id, type, related_type, related_id
having count(*) > 1
order by last_at desc;
```

Interpret results before changing the database:

- A near-zero time gap can indicate multiple writers in one flow.
- A longer gap can indicate repeated API/effect/webhook execution.
- One database row with multiple device alerts can indicate duplicated pushes instead of duplicated rows.
- Rows for different member IDs are different recipients, not necessarily duplicate events.
- Do not delete historical notifications as part of this migration. Any cleanup requires a backup and explicit owner approval.
- Migration 150 checks duplicates only for the new key shape (`payment_pending`, `related_type = 'payment'`, non-null `related_id`). It does not repair legacy records whose related fields are null.

After review, apply migration 150 through the project’s normal migration process. Confirm it completed and the partial unique index exists:

```sql
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and indexname = 'notifications_payment_event_once';
```

## 9. Pre-deployment checklist

### Before committing or deploying application code

- [ ] Review the complete `git status`; only stage the intended source, docs, and migration files.
- [ ] Keep `.env.local`, service-role keys, JWT signing secrets, VAPID private keys, and Paystack secret keys out of Git and documentation.
- [ ] Decide whether the ignored local API adapter should be tracked or whether the development command should be changed. Verify `npm run dev` from a clean clone after resolving this.
- [ ] Decide whether the VS Code auto-save setting should remain local or be shared with contributors.
- [ ] Verify the two example environment files point to the intended project and contain only client-safe values.
- [ ] Run `npm.cmd run build`.
- [ ] Run targeted ESLint on changed files. The full repository lint had pre-existing failures; the latest targeted lint also reported an unused `_tiers` variable at line 82 of `api/billing/verify-payment.ts`, outside the hunk changed here.
- [ ] Test the app in the actual organization route, not only `/`, because dashboard and notification routes are under `/:orgSlug/...`.

### Before applying SQL or announcing duplicate prevention as live

- [ ] Run and review all diagnostics in Section 8 against the target database.
- [ ] Confirm which writer should own payment-approver notifications. The checked-in code uses `/api/notify-approvers`; do not disable a live trigger until its scope/recipient behavior is confirmed.
- [ ] Back up/review any duplicate financial notification records. Do not delete them without explicit approval.
- [ ] Apply migration 150 only after its duplicate preflight passes.
- [ ] Confirm the unique index exists.
- [ ] Deploy the API/application changes after or in a coordinated order with the migration, so duplicate handling is active when API inserts begin writing related payment IDs.

## 10. Acceptance tests still required

### Session restoration

- Sign in, close and reopen a browser tab; confirm there is no landing/search flash and the correct member or exec dashboard opens.
- Repeat with an installed PWA.
- Refresh a protected route and confirm the session remains active.
- Go offline after the session cache is populated, reopen, and confirm local routing is not blocked by a network request.
- Use an expired local JWT on a normal open; confirm the organization login appears and a successful login does not loop.
- Open reset-password/public/deep-link routes with an expired session; confirm startup logic does not replace those URLs.
- Trigger a server-side 401 for a locally unexpired token; confirm storage clears once and there is no login/dashboard loop.
- Sign out, reopen, and confirm the app does not restore the old session.
- Check the role destinations for member, org admin, unit exec, and class/group exec accounts.
- Press Back immediately after a startup redirect; it should not return to the landing/search page.

### Notification links and pushes

- Open detail pages for payment, ticket, claim voting/confirmation/contested, role, and handover notifications. Confirm the action target uses a valid organization route.
- Verify empty, external-origin, and unknown stored links resolve to the notifications list.
- Tap a push while the app is closed and confirm it opens the correct organization route. Repeat with an already-open window and confirm it is focused/navigated.
- Confirm nested `notification.data.url` is present in the service-worker notification click handler.
- Confirm the deployed icons return successfully at `/payvexo-p-icon-512-v2.png` and `/payvexo-p-icon-192-v2.png`.

### Duplicate notifications

- Submit one manual payment and one Paystack payment in a staging organization.
- Inspect the notification rows and count pushes for each approver; each payment event should produce at most one row and one push per approver.
- Repeat the manual request, refresh/re-run payment verification, and test a double-submit. The unique event index should prevent duplicate rows and the API should not resend email/push for the conflicting row.
- Approve, reject, and waive a payment; verify each helper sends only its single shared push.
- Re-run the duplicate query after testing and review newly created rows.

These manual acceptance tests and live SQL diagnostics have **not** been performed as part of creating this record.

## 11. Validation observed so far

- A production Vite/PWA build completed successfully during the session, including TypeScript compilation and service-worker generation.
- The notification link resolver passed ad hoc checks for claim ID mapping, legacy `/claims/<uuid>` mapping, organization-prefixed legacy payment links, external URL rejection, unknown-path fallback, and avoiding duplicate org prefixes.
- Targeted lint on the notification source/API files passed before the final documentation request. A later combined lint included `api/billing/verify-payment.ts` and reported the existing unused `_tiers` variable at line 82; that line is outside the ticket-link change.
- `git diff --check` completed without whitespace errors.
- Builds continue to report the existing large-chunk warning and stale `baseline-browser-mapping` data.
- No live Supabase queries, SQL migration execution, browser/PWA notification-click test, or payment duplicate acceptance test has been completed.

## 12. 2026-11-28 morning: member, executive, theme, and directory UX

This section records the additional application work made in the local working tree on November 28. It supplements the session-restoration and notification work described above; it does not replace those earlier sections.

### 12.1 Member dashboard balance and next action

**Goal:** Put the member's outstanding balance and the action to pay it ahead of secondary notices and promotional content.

**Changes:**

- Reordered the member dashboard so its greeting and balance/payment summary are reached before secondary content.
- Consolidated the top-of-dashboard notices into one next-action surface. It selects the most urgent applicable task rather than stacking several competing alerts above the balance.
- Avoided prompting for the same role verification in both a banner and a separate verification panel.
- Kept the install prompt; its purpose is still to help members return to the app quickly.
- Moved the class share-link card below the dues, contributions, and events content.
- Updated `VoteUrgencyBanner` to accept a selected claim when the parent already has one, avoiding an unnecessary second claim lookup in that flow.

**Files:**

- `src/pages/StudentDashboardPage.tsx`
- `src/components/claims/VoteUrgencyBanner.tsx`

### 12.2 Executive weekly jobs and overflow actions

**Goal:** Make the most common executive tasks apparent without removing less-frequent tools or replacing the existing role-specific dashboard cards.

**Shared weekly jobs:**

`src/components/admin/AdminWeeklyActions.tsx` provides permission-filtered cards for:

1. Create a due.
2. Review payments.
3. See unpaid members.
4. Record an expense.

The component accepts a role-specific due-creation path and secondary actions. Secondary actions are filtered by the supplied availability flags and appear behind an animated, state-aware “See more actions” control. Its count reflects how many secondary actions the current role may use. A role with no available secondary actions does not get an empty expansion.

**Dashboard integrations:**

- The generic admin dashboard now places weekly jobs first and retains its previous tools in the secondary area.
- The class executive dashboard uses the shared weekly jobs while preserving its existing class-specific tools in the secondary actions.
- Department and faculty executive dashboards use the same shared actions with scope-specific Create Due routes. Payout and Pro shortcuts are secondary and require the existing `can_manage_settings` permission.
- Existing department/faculty due-targeting panels remain available; the specialized dashboards are not replaced with the generic overview.
- Route and permission filtering remain role/scope-aware. The weekly-action cards are a presentation change, not a permission grant.

**Files:**

- `src/components/admin/AdminWeeklyActions.tsx` (new)
- `src/pages/admin/AdminDashboardPage.tsx`
- `src/pages/admin/ClassExecDashboardView.tsx`
- `src/pages/admin/DepartmentExecDashboardPage.tsx`
- `src/pages/admin/FacultyExecDashboardPage.tsx`

### 12.3 Executive navigation, role status, and overlay scrolling

**Navigation and role status:**

- Reorganized frequent executive destinations around the same weekly tasks, with other role-authorized destinations grouped under a “More” area on desktop and mobile.
- Kept permission and scope filtering in place; unavailable routes should not be exposed as actionable menu entries.
- Improved role-switcher states so users can distinguish the active role, roles they can switch to, and pending/unverified roles. Pending roles remain disabled.
- Kept role switching routed through the scope-aware dashboard navigation helper.
- Corrected the role list's animated row to use `motion.button`; this is required for its `whileHover` property to type-check as a Framer Motion control.

**Scroll behavior:**

- The mobile “More” sheet locks background document scrolling while it is open and restores the previous scroll position and inline styles on close.
- The floating profile menu opened from the circular profile control uses the same body-scroll lock behavior. The menu's own content can still scroll where needed.

**Files:**

- `src/components/layout/OrgLayout.tsx`
- `src/components/RoleSwitcher.tsx`
- `src/components/RoleSwitcherSheet.tsx`

### 12.4 Create Due progressive disclosure and theme handling

**Create Due workflow:**

- Reordered the form so the core request details are encountered first: title, amount, deadline, and scope.
- Put less-frequently used configuration under an animated advanced-options control; its text reflects whether the options are open or closed.
- Added a “Copy last due” shortcut that reuses the previous due's settings without carrying forward its old deadline.
- Kept the existing conditional fields and due-creation behavior; this is a progressive-disclosure/layout change rather than a replacement form.

**Theme handling:**

- Updated hard-coded dark surfaces/text in the Create Due page to use the current theme's tokens.
- Updated the shared `ProfessionalDropdown` trigger, search input, menu, options, selection, and footer to use theme-aware colors. This affects other pages that use that shared dropdown as well.

**Files:**

- `src/pages/admin/CreateDuePage.tsx`
- `src/components/ui/ProfessionalDropdown.tsx`

### 12.5 Faculty and department directory cards

**Correct page scope:** The directories are the public/drill-in organization pages, not the faculty executive dashboard. In particular, `/unn/f/FOE` is handled by `FacultyDetailPage`.

- On a faculty directory page, department/group rows are now separate bordered, theme-aware cards with spacing in a responsive one/two-column layout. The existing Register Department control and search remain in place.
- After opening a department, class/group rows use the same distinct-card treatment. The existing Register Class control and search remain in place.
- Hover states retain the brand accent; base surfaces and borders use theme tokens so the cards distinguish themselves in both light and dark themes.
- The earlier temporary styling change to the faculty executive dashboard's department summary list was reverted; the separate-card change belongs on the faculty directory page.

**Files:**

- `src/pages/FacultyDetailPage.tsx`
- `src/pages/DepartmentDetailPage.tsx`

### 12.6 Faculty and department directory pagination

- Both directory pages now use the shared client-side `usePagination` hook with 12 entries per page.
- Pagination is shown only when the filtered result set needs more than one page. The pager includes previous/next and page-number controls, plus a visible range/count such as “Showing 13–24 of 31 departments.”
- Search results are paginated as well. Editing the search resets the current page to page one; changing the faculty/department route resets both the query and page.
- `Pagination` gained an optional theme-token input. The faculty and department pages pass their current theme tokens for text, controls, active page, borders, and ellipses; existing callers can omit it and retain the component's previous default styling.
- This is **client-side pagination**: the pages currently call `organizationService.getGroups()` and paginate the resulting in-memory children. It limits rendered cards and scrolling, but it does not yet limit the number of groups fetched from Supabase. Server-side pagination may be appropriate if a single organization eventually has a very large group tree.

**Files:**

- `src/components/ui/Pagination.tsx`
- `src/pages/FacultyDetailPage.tsx`
- `src/pages/DepartmentDetailPage.tsx`

### 12.7 November 28 file inventory

| File | Work recorded in this addendum |
|---|---|
| `src/components/admin/AdminWeeklyActions.tsx` | New permission-filtered weekly-job cards and expandable secondary actions. |
| `src/components/claims/VoteUrgencyBanner.tsx` | Optional selected-claim input to reuse parent-loaded claim data. |
| `src/components/layout/OrgLayout.tsx` | Frequent admin navigation, “More” areas, mobile sheet scroll lock, and profile-menu scroll lock. |
| `src/components/RoleSwitcher.tsx` | Clearer role states and Framer Motion role-row control. |
| `src/components/RoleSwitcherSheet.tsx` | Clearer active/available/pending role presentation in the mobile sheet. |
| `src/components/ui/Pagination.tsx` | Reusable client-side pager supports optional theme tokens. |
| `src/components/ui/ProfessionalDropdown.tsx` | Shared dropdown now uses theme-aware surfaces and text. |
| `src/hooks/usePagination.ts` | Client-side pagination state and slicing hook, separated from the UI component. |
| `src/pages/StudentDashboardPage.tsx` | Balance/next-action ordering and secondary content placement. |
| `src/pages/admin/AdminDashboardPage.tsx` | Weekly jobs first; former dashboard actions preserved in the secondary area. |
| `src/pages/admin/ClassExecDashboardView.tsx` | Shared weekly jobs with class tools preserved as secondary actions. |
| `src/pages/admin/CreateDuePage.tsx` | Essential fields first, animated advanced options, copy-last-due shortcut, theme-aware surfaces. |
| `src/pages/admin/DepartmentExecDashboardPage.tsx` | Shared weekly jobs, scoped due creation, and permission-gated secondary shortcuts. |
| `src/pages/admin/FacultyExecDashboardPage.tsx` | Shared weekly jobs, scoped due creation, and permission-gated secondary shortcuts. |
| `src/pages/PlatformConsole.tsx` | Uses the shared client-side pagination hook. |
| `src/pages/FacultyDetailPage.tsx` | Distinct faculty-directory cards and 12-item pagination. |
| `src/pages/DepartmentDetailPage.tsx` | Distinct class-directory cards and 12-item pagination. |
| `docs/IMPLEMENTATION_CHANGE_RECORD.md` | This dated progress record and commit-readiness notes. |

`.env.local.example` is also present as modified in `git status`, but that edit predates this morning's UI work and was not changed as part of this addendum. Review it separately; do not stage it merely because it appears beside these changes.

### 12.8 Validation status for this addendum

- The initial production build error on `whileHover` attached to a native button and unused symbols was addressed by switching the role row to `motion.button` and removing the unused code.
- The final production build completed successfully after the dashboard, directory, pagination-hook, and logo changes.
- Focused ESLint completed with no errors and six hook-dependency warnings in `OrgLayout.tsx`, `AdminDashboardPage.tsx`, and `CreateDuePage.tsx`.
- `git diff --check` passed after the final changes.
- No shared browser page was available, so mobile/desktop and light/dark visual checks were not performed.
- No package manifests, dependencies, Supabase migrations, or live database state were changed for this addendum.

### 12.9 Commit preparation for the November 28 work

- [ ] Inspect the final diff and confirm the intended scope. Do not include unrelated edits.
- [ ] Review `.env.local.example` separately and decide whether its existing modification belongs in a commit. Keep credentials and secrets out of the file and out of this record.
- [ ] Run `npm run build` after the role-row type fix and pagination changes.
- [ ] Run focused ESLint on the changed TypeScript/TSX files and review the listed hook warnings.
- [ ] Run `git diff --check`.
- [ ] Visually verify the member dashboard, executive dashboards, Create Due page, profile menu, mobile “More” sheet, `/unn/f/FOE`, and a department's class directory in light and dark themes.
- [ ] Confirm the first 12 entries, later pages, search reset, route reset, and empty search results on both directory pages.
- [ ] Stage only reviewed source and documentation files. No commit was created as part of documenting this progress.

## 13. November 28: P-logo branding in exports and installed app

**Goal:** Replace the former bar/candle-style mark in PDF/print exports and application installation surfaces with the current P logo from the home-page branding.

**Changes:**

- Generated versioned 192px and 512px icon crops from the supplied source image `public/pavexoLogo.jpeg`, framing its orange tile and white P for small-size legibility. The 192px file supports Apple touch icons and notification badges; the 512px file is used for larger app/print placements.
- Refreshed the legacy `/icon-192.png` and `/icon-512.png` URLs from that same source crop for clients or installs that still request the older paths.
- Updated shared print/PDF headers and footers in `src/utils/printStyles.ts`, and the payment receipt in `src/utils/pdfExport.ts`, to render the P-logo image.
- Replaced the app manifest icons and shortcuts, install metadata, favicon links, social-preview images, structured-data logos, and push-notification icon URLs with the versioned assets.
- Kept Vite PWA `registerType: 'autoUpdate'` and included both assets so newly deployed clients can retrieve them through the app/service-worker update flow. Versioned filenames also avoid reusing the previous logo URL.
- Removed duplicate app-manifest and Apple touch icon entries where they were redundant.
- Updated the push guide and this record to document the current notification icon URLs.

**Existing-install limitation:** The app can deliver a new manifest/service worker, but the operating system controls when an installed app refreshes its icon. Android/desktop PWAs may refresh on a later launch or manifest check; iOS home-screen web apps can retain a cached icon and may require removing and reinstalling the app. This change cannot guarantee an immediate icon refresh on every already-installed device.

**Validation performed:** The production build passed and generated a PWA manifest with the new P-logo entries; the static manifest parsed successfully, the four PNG icon assets were verified at their declared dimensions, and `git diff --check` passed. Focused ESLint completed with no errors and six hook-dependency warnings in the dashboard/layout/due-form files.

**Still unverified:** The PDF/print output has not been visually checked in a browser, deployed image URLs have not been tested against production, and no physical device was used to verify when an already-installed app refreshes its icon.

## 14. November 30: manual payment screen polish

- Removed the full deadline countdown from the top of the manual payment screen and replaced its compact duplicate with a quiet, static due-date label.
- Reworked the payment summary into a calmer, responsive card that foregrounds the payment title, category, remaining balance, and due date.
- Simplified manual payment method selection into compact, theme-aware choices with a clear description for bank transfer, cash, and POS. Selecting a method now takes the student directly to its payment flow, without a separate Continue button or expanded instruction panel.
- Refined the bank/POS submission wizard with a responsive progress indicator, clearer step-specific guidance, a grouped account-details card with a prominent amount to send, accessible full/partial amount choices, improved proof guidance, and a complete review summary including optional notes.
- Kept receipt removal and the wizard's selected-file state in sync so a removed file cannot be presented as attached.
- Replaced the ambiguous final submit wording with an explicit notice that manual proof is submitted for admin review; retained the existing hold-to-confirm behavior and payment submission logic.
- Payment submission and approval behavior are unchanged.
