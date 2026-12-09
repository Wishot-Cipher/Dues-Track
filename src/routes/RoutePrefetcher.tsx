import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { preloadCurrentRoute, prefetchNextRoutes } from '@/routes/routePrefetch';

/** Renders nothing. Warms the chunks for the current page and the likely next ones. */
export default function RoutePrefetcher() {
  const { pathname } = useLocation();
  useEffect(() => {
    preloadCurrentRoute(pathname);
    return prefetchNextRoutes(pathname);
  }, [pathname]);
  return null;
}
