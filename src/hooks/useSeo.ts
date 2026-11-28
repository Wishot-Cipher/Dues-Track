import { useEffect } from 'react';

/**
 * useSeo — per-route title, description and canonical URL for a
 * client-rendered app.
 *
 * Why this exists: index.html is served for every route, so a static
 * <link rel="canonical" href="https://payvexo.ng"> told Google that
 * /how-it-works, /privacy and /terms were all duplicates of the home
 * page. Each public page now declares its own canonical here, and the
 * previous values are restored when the page unmounts so private or
 * org-scoped routes never inherit a public page's canonical.
 */

export const SITE_ORIGIN = 'https://payvexo.ng';

interface SeoOptions {
  /** Route path, e.g. "/" or "/privacy". Used to build the canonical URL. */
  path: string;
  /** Optional. When omitted, the existing <title> is left alone. */
  title?: string;
  /** Optional. When omitted, the existing meta description is left alone. */
  description?: string;
}

function upsert(selector: string, create: () => HTMLElement): HTMLElement {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  return el;
}

function metaByName(name: string): HTMLElement {
  return upsert(`meta[name="${name}"]`, () => {
    const m = document.createElement('meta');
    m.setAttribute('name', name);
    return m;
  });
}

function metaByProperty(property: string): HTMLElement {
  return upsert(`meta[property="${property}"]`, () => {
    const m = document.createElement('meta');
    m.setAttribute('property', property);
    return m;
  });
}

export function useSeo({ path, title, description }: SeoOptions): void {
  useEffect(() => {
    const url = path === '/' ? SITE_ORIGIN : `${SITE_ORIGIN}${path}`;

    const prevTitle = document.title;
    const descEl = metaByName('description');
    const prevDesc = descEl.getAttribute('content');
    const ogUrlEl = metaByProperty('og:url');
    const prevOgUrl = ogUrlEl.getAttribute('content');
    const ogTitleEl = metaByProperty('og:title');
    const prevOgTitle = ogTitleEl.getAttribute('content');
    const ogDescEl = metaByProperty('og:description');
    const prevOgDesc = ogDescEl.getAttribute('content');

    const hadCanonical = !!document.head.querySelector('link[rel="canonical"]');
    const canonicalEl = upsert('link[rel="canonical"]', () => {
      const l = document.createElement('link');
      l.setAttribute('rel', 'canonical');
      return l;
    });
    const prevCanonical = canonicalEl.getAttribute('href');

    canonicalEl.setAttribute('href', url);
    ogUrlEl.setAttribute('content', url);
    if (title) {
      document.title = title;
      ogTitleEl.setAttribute('content', title);
    }
    if (description) {
      descEl.setAttribute('content', description);
      ogDescEl.setAttribute('content', description);
    }

    return () => {
      document.title = prevTitle;
      if (prevDesc !== null) descEl.setAttribute('content', prevDesc);
      if (prevOgUrl !== null) ogUrlEl.setAttribute('content', prevOgUrl);
      if (prevOgTitle !== null) ogTitleEl.setAttribute('content', prevOgTitle);
      if (prevOgDesc !== null) ogDescEl.setAttribute('content', prevOgDesc);
      if (hadCanonical && prevCanonical !== null) {
        canonicalEl.setAttribute('href', prevCanonical);
      } else {
        canonicalEl.remove();
      }
    };
  }, [path, title, description]);
}
