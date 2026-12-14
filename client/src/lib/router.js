import { useSyncExternalStore } from 'react';

const subs = new Set();
const notify = () => subs.forEach((f) => f());
if (typeof window !== 'undefined') window.addEventListener('popstate', notify);

export function navigate(to, { replace = false } = {}) {
  if (to === location.pathname) return;
  history[replace ? 'replaceState' : 'pushState']({}, '', to);
  window.scrollTo(0, 0);
  notify();
}

export function usePath() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => location.pathname,
  );
}
