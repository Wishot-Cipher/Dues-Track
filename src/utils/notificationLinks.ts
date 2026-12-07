export interface NotificationLinkInput {
  type?: string | null;
  link?: string | null;
  related_type?: string | null;
  related_id?: string | null;
}

const CLAIM_TYPES = new Set([
  'claim_vote_requested',
  'claim_contested_vote',
  'claim_confirm_requested',
  'claim_contested',
]);

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SUPPORTED_PATHS = [
  /^\/(?:dashboard|notifications|payments|groups|tickets|results|profile|settings|change-password|complete-profile|verify-email|confirm-delete|claim|overview|add-faculty|contribute|donate|join|forgot-password|reset-password|login)$/,
  /^\/results\/(?:upload|[^/]+)$/,
  /^\/notifications\/[^/]+$/,
  /^\/payment\/[^/]+(?:\/manual)?$/,
  /^\/payments\/verify$/,
  /^\/claim\/[^/]+\/decide$/,
  /^\/receipt\/[^/]+$/,
  /^\/ticket\/[^/]+$/,
  /^\/events\/[^/]+$/,
  /^\/(?:f\/[^/]+(?:\/new)?|d\/[^/]+(?:\/new)?|g\/[^/]+)$/,
  /^\/admin\/(?:dashboard|dept|class|faculty|groups|academic-calendar|members|create-payment|dues\/[^/]+\/edit|manage-dues|review|audit|expenses|collected|waive-payment|scan-qr|check-in|contributions|donation-settings|billing|payout)$/,
];

function isSupportedPath(pathname: string): boolean {
  return SUPPORTED_PATHS.some((pattern) => pattern.test(pathname));
}

/** Returns a safe org-relative route for use with useAppNav(). */
export function resolveNotificationPath(
  notification: NotificationLinkInput,
  orgSlug?: string | null,
): string {
  if (
    CLAIM_TYPES.has(notification.type ?? '') &&
    notification.related_type === 'claim_request' &&
    notification.related_id
  ) {
    return `/claim/${encodeURIComponent(notification.related_id)}/decide`;
  }

  let link = (notification.link ?? '').trim();
  if (!link) return '/notifications';

  try {
    const url = new URL(link, window.location.origin);
    if (url.origin !== window.location.origin) return '/notifications';
    link = `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/notifications';
  }

  if (orgSlug) {
    const orgRoot = `/${encodeURIComponent(orgSlug)}`;
    if (link === orgRoot || link.startsWith(`${orgRoot}/`)) {
      link = link.slice(orgRoot.length) || '/dashboard';
    }
  }

  const queryOrHash = link.search(/[?#]/);
  const pathname = queryOrHash === -1 ? link : link.slice(0, queryOrHash);
  const suffix = queryOrHash === -1 ? '' : link.slice(queryOrHash);
  const parts = pathname.split('/').filter(Boolean);

  if (parts[0] === 'payments' && parts.length === 2 && UUID_PATTERN.test(parts[1])) {
    link = `/payment/${parts[1]}${suffix}`;
  } else if (
    (parts[0] === 'claim' || parts[0] === 'claims') &&
    parts.length === 2 &&
    UUID_PATTERN.test(parts[1])
  ) {
    link = `/claim/${parts[1]}/decide${suffix}`;
  } else if (
    (parts[0] === 'claim' || parts[0] === 'claims') &&
    parts.length === 3 &&
    UUID_PATTERN.test(parts[1]) &&
    parts[2] === 'decide'
  ) {
    link = `/claim/${parts[1]}/decide${suffix}`;
  } else if (!pathname.startsWith('/')) {
    link = `/${link}`;
  }

  const resolvedQueryOrHash = link.search(/[?#]/);
  const resolvedPathname = resolvedQueryOrHash === -1
    ? link
    : link.slice(0, resolvedQueryOrHash);

  return isSupportedPath(resolvedPathname) ? link : '/notifications';
}

/** Adds the active organization prefix for push URLs opened outside the router. */
export function toAppUrl(path: string): string {
  const slug = localStorage.getItem('pvx_org_slug');
  const value = path.trim();
  if (!value || value.startsWith('//') || /^[a-z][a-z\d+.-]*:/i.test(value)) return '/';

  const cleanPath = value.startsWith('/') ? value : `/${value}`;
  if (!slug) return cleanPath;

  const orgRoot = `/${encodeURIComponent(slug)}`;
  return cleanPath === orgRoot || cleanPath.startsWith(`${orgRoot}/`)
    ? cleanPath
    : `${orgRoot}${cleanPath}`;
}
