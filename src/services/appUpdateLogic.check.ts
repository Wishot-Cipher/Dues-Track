// Run with: npx tsx src/services/appUpdateLogic.check.ts
import { decideStatus, parseVersionInfo, isSafeToReload, planApply } from './appUpdateLogic';

let pass = 0, fail = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  if (JSON.stringify(got) === JSON.stringify(want)) pass++;
  else { fail++; console.error(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); }
};

eq('same build', decideStatus(100, { build: 100, min: 0 }), 'current');
eq('newer build', decideStatus(100, { build: 200, min: 0 }), 'available');
eq('below minimum', decideStatus(100, { build: 300, min: 150 }), 'required');
eq('at minimum is fine', decideStatus(150, { build: 300, min: 150 }), 'available');
eq('no info', decideStatus(100, null), 'current');
eq('dev build NaN', decideStatus(NaN, { build: 1, min: 0 }), 'current');

eq('parse ok', parseVersionInfo({ build: 5, min: 2 }), { build: 5, min: 2 });
eq('parse string numbers', parseVersionInfo({ build: '5' }), { build: 5, min: 0 });
eq('parse junk', parseVersionInfo({ build: 'x' }), null);
eq('parse html fallback', parseVersionInfo('<!doctype html>'), null);
eq('parse negative min', parseVersionInfo({ build: 5, min: -3 }), { build: 5, min: 0 });

eq('home is safe', isSafeToReload({ pathname: '/', typing: false }), true);
eq('dashboard is safe', isSafeToReload({ pathname: '/unn/dashboard', typing: false }), true);
eq('payment is busy', isSafeToReload({ pathname: '/payment/abc', typing: false }), false);
eq('add dept is busy', isSafeToReload({ pathname: '/unn/f/eng/new', typing: false }), false);
eq('typing is busy', isSafeToReload({ pathname: '/unn/dashboard', typing: true }), false);
eq('payment-history is safe', isSafeToReload({ pathname: '/unn/payments', typing: false }), true);

eq('first try', planApply(null, 200, 1000), 'normal');
eq('retry -> hard', planApply({ target: 200, tries: 1, at: 1000 }, 200, 2000), 'hard');
eq('third -> manual', planApply({ target: 200, tries: 2, at: 1500 }, 200, 2000), 'manual');
eq('new target resets', planApply({ target: 200, tries: 2, at: 1500 }, 300, 2000), 'normal');
eq('old attempt expires', planApply({ target: 200, tries: 2, at: 0 }, 200, 10 * 60 * 1000), 'normal');

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
