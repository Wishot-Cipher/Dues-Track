import type { PreloadableLazy } from '@/utils/lazyWithRetry';
import * as P from '@/routes/lazyPages';

/**
 * What to download for a URL:
 *   now  → the page itself, started immediately (runs in parallel with the app shell)
 *   idle → the pages a person most likely opens next, fetched when the browser is idle
 * Only pages the visitor can actually reach are listed (no admin chunks for plain members
 * on the member dashboard).
 */
interface PrefetchRule {
  test: RegExp;
  now: PreloadableLazy[];
  idle?: PreloadableLazy[];
}

const ORG = '^/[^/]+';

const RULES: PrefetchRule[] = [
  { test: /^\/?$/, now: [P.LandingPage], idle: [P.OrgLoginPage] },
  { test: new RegExp(`${ORG}/login/?$`), now: [P.OrgLoginPage], idle: [P.StudentDashboardPage, P.OrgCompleteProfilePage, P.OrgChangePasswordPage] },
  { test: new RegExp(`${ORG}/dashboard/?$`), now: [P.StudentDashboardPage], idle: [P.MyDuesPage, P.MakePaymentPage, P.NotificationsPage, P.ResultsPage] },
  { test: new RegExp(`${ORG}/payments/?$`), now: [P.MyDuesPage], idle: [P.MakePaymentPage, P.ReceiptPage] },
  { test: new RegExp(`${ORG}/payment/[^/]+/?$`), now: [P.MakePaymentPage], idle: [P.PaymentVerifyPage, P.ReceiptPage] },
  { test: new RegExp(`${ORG}/payments/verify/?$`), now: [P.PaymentVerifyPage], idle: [P.StudentDashboardPage, P.ReceiptPage] },
  { test: new RegExp(`${ORG}/results/?$`), now: [P.ResultsPage], idle: [P.ResultViewerPage, P.ResultsUploadPage] },
  { test: new RegExp(`${ORG}/results/[^/]+/?$`), now: [P.ResultViewerPage] },
  { test: new RegExp(`${ORG}/tickets/?$`), now: [P.MyTicketsPage], idle: [P.TicketPage] },
  { test: new RegExp(`${ORG}/notifications/?$`), now: [P.NotificationsPage], idle: [P.NotificationDetailPage] },
  { test: new RegExp(`${ORG}/profile/?$`), now: [P.ProfilePage], idle: [P.SettingsPage] },
  { test: new RegExp(`${ORG}/admin/(class|dept|faculty|dashboard)/?$`), now: [], idle: [P.CreateDuePage, P.ManageDuesPage, P.AdminReviewPage, P.OrgMembersPage] },
  { test: new RegExp(`${ORG}/admin/manage-dues/?$`), now: [P.ManageDuesPage], idle: [P.CreateDuePage] },
];

const matching = (pathname: string) => RULES.filter((rule) => rule.test.test(pathname));

type NetworkInformation = { saveData?: boolean; effectiveType?: string };

const dataSaverOn = (): boolean => {
  const connection = (navigator as Navigator & { connection?: NetworkInformation }).connection;
  return !!connection && (connection.saveData === true || /(^|-)2g$/.test(connection.effectiveType || ''));
};

/** Start the current page's chunk right away. Safe to call before React renders. */
export function preloadCurrentRoute(pathname = window.location.pathname): void {
  matching(pathname).forEach((rule) => rule.now.forEach((page) => void page.preload()));
}

/** Fetch likely next pages when idle. Skipped on data saver and 2G. Returns a cancel function. */
export function prefetchNextRoutes(pathname: string): () => void {
  if (dataSaverOn()) return () => {};
  const pages = matching(pathname).flatMap((rule) => rule.idle ?? []);
  if (!pages.length) return () => {};

  type IdleWindow = Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  const w = window as IdleWindow;
  const run = () => pages.forEach((page) => void page.preload());

  if (w.requestIdleCallback && w.cancelIdleCallback) {
    const handle = w.requestIdleCallback(run, { timeout: 4000 });
    return () => w.cancelIdleCallback?.(handle);
  }
  const timer = window.setTimeout(run, 2000);
  return () => window.clearTimeout(timer);
}
