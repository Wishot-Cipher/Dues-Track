import { registerSW } from 'virtual:pwa-register';
import { noteWorkerChanged } from '@/services/appUpdate';

// A new worker taking over an already-controlled page means a new deploy: re-check right away.
if (!import.meta.env.DEV && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
  navigator.serviceWorker.addEventListener('controllerchange', noteWorkerChanged);
}

const updateSW = import.meta.env.DEV
  ? () => Promise.resolve()
  : registerSW({
      immediate: true,
      onNeedRefresh() {
        // Don't auto-prompt, let UpdateNotification component handle it
        console.log('New version available');
      },
      onOfflineReady() {
        console.log('App ready to work offline');
      },
      onRegistered(registration) {
        console.log('Service Worker registered:', registration);

        // Look for a new worker every 15 minutes (version.json is checked separately).
        if (registration) {
          setInterval(() => { registration.update(); }, 15 * 60 * 1000);
        }
      },
      onRegisterError(error) {
        console.error('Service Worker registration error:', error);
      },
    });

// Export updateSW for manual updates
export { updateSW };
