import { lazy, Suspense, useEffect, useSyncExternalStore } from 'react';
import { usePath } from './lib/router.js';
import { settingsStore, toastStore, useStore } from './lib/store.js';
import Home from './components/Home.jsx';
import { Loader } from './components/ui.jsx';

const RoomPage = lazy(() => import('./components/RoomPage.jsx'));
const LocalGame = lazy(() => import('./components/LocalGame.jsx'));

function Toasts() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.get);
  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 pointer-events-none" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="glass pop-in rounded-full px-4 py-2 text-sm font-extrabold">
          {t.text}
        </div>
      ))}
    </div>
  );
}

export default function App() {
  const path = usePath();
  const settings = useStore(settingsStore);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.dataset.board = settings.board;
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', settings.theme === 'dark' ? '#120f2a' : '#f6f2ff');
  }, [settings.theme, settings.board]);

  const room = path.match(/^\/room\/([A-Za-z0-9]{4,10})\/?$/);
  let page;
  if (room) page = <RoomPage key={room[1].toUpperCase()} roomId={room[1].toUpperCase()} />;
  else if (path === '/local') page = <LocalGame />;
  else page = <Home />;

  return (
    <>
      <Suspense fallback={<Loader />}>{page}</Suspense>
      <Toasts />
    </>
  );
}
