/**
 * UpdateNotification — the visible side of the app-update system
 * (logic lives in services/appUpdate.ts).
 *
 *  - Newer version, user is mid-task: a top banner with "Update now".
 *    It is not dismissible, because an old build is the thing we are fixing.
 *    When the user reaches a safe moment the app updates itself.
 *  - Version below the minimum: full-screen "Updating Payvexo".
 *  - Right after an update: a short "up to date" confirmation.
 */

import { useEffect, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { RefreshCw, CheckCircle2 } from 'lucide-react';
import { colors } from '@/config/colors';
import {
  applyUpdate, getUpdateState, noteRouteChange, startUpdateWatcher, subscribeUpdate,
} from '@/services/appUpdate';

export default function UpdateNotification() {
  const s = useSyncExternalStore(subscribeUpdate, getUpdateState, getUpdateState);
  const { pathname } = useLocation();

  useEffect(() => { startUpdateWatcher(); }, []);
  // Moving to a new screen is a natural moment to switch versions.
  useEffect(() => { noteRouteChange(); }, [pathname]);

  const showBanner = s.status !== 'current' && !s.applying;
  // A required update takes over the screen, except mid-task (payments, typing): there it waits as a banner.
  const blocking = s.applying || (s.status === 'required' && !s.deferred);

  return (
    <>
      <AnimatePresence>
        {blocking && (
          <motion.div
            key="blocking"
            role="alert"
            className="fixed inset-0 z-[200] flex flex-col items-center justify-center gap-4 px-8 text-center"
            style={{ background: '#0F0703' }}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          >
            <RefreshCw className="h-8 w-8 animate-spin" style={{ color: colors.primary }} />
            <p className="text-lg font-extrabold text-white">Updating Payvexo</p>
            <p className="max-w-xs text-sm text-white/70">Getting the latest version. This takes a few seconds.</p>
            {s.manualOnly && (
              <button
                type="button"
                onClick={() => applyUpdate(true)}
                className="mt-2 rounded-xl px-5 py-3 text-sm font-bold"
                style={{ background: '#fff', color: colors.primary }}
              >
                Tap to update
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showBanner && !blocking && (
          <motion.div
            key="banner"
            role="status"
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ type: 'spring', damping: 30, stiffness: 400 }}
            className="fixed left-1/2 top-3 z-[100] w-[calc(100%-2rem)] max-w-sm -translate-x-1/2"
          >
            <div
              className="flex items-center gap-3 rounded-xl px-4 py-3 shadow-lg"
              style={{
                background: 'linear-gradient(135deg, rgba(255,107,53,0.97) 0%, rgba(255,140,80,0.97) 100%)',
                border: '1px solid rgba(255,255,255,0.2)',
                boxShadow: '0 4px 20px rgba(255,107,53,0.4)',
              }}
            >
              <p className="min-w-0 flex-1 text-sm font-semibold text-white">
                {s.status === 'required' ? 'Update required. Finish up, then tap Update.' : s.manualOnly ? 'Update needed to keep going' : 'A new version is ready'}
              </p>
              <button
                type="button"
                onClick={() => applyUpdate(true)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold"
                style={{ background: 'rgba(255,255,255,0.95)', color: colors.primary }}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Update now
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {s.justUpdated && !blocking && (
          <motion.div
            key="updated"
            role="status"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="fixed left-1/2 top-3 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2.5 text-sm font-bold shadow-lg"
            style={{ background: '#0B7A45', color: '#fff' }}
          >
            <CheckCircle2 className="h-4 w-4" />
            Payvexo is up to date
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
