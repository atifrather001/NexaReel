import { useEffect } from 'react';
import { Button } from '../components/ui';
import { useUpdates } from '../lib/updates';

/** The small window opened by Check for Updates in the menus. */
export function Updates() {
  const s = useUpdates();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && window.api.closeUpdateWindow();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!s) return <div className="h-full bg-ink-950" />;

  // Nothing left to do when it's up to date: the one button closes the window.
  const done = s.status === 'current' || s.status === 'idle';
  const act = () => {
    if (!done) window.api.updateAct(s.action);
    if (done || s.action === 'cancel') window.api.closeUpdateWindow();
  };
  return (
    <div className="drag flex h-full gap-4 bg-ink-950 px-6 pb-5 pt-10">
      <img src="./icon.png" alt="" className="h-14 w-14 shrink-0" draggable={false} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div role="status">
          <h1 className="text-[15px] font-semibold text-white">{s.title}</h1>
          {s.text !== s.title && <p className={`mt-1 text-[13px] leading-5 ${s.status === 'error' ? 'text-rose-400' : 'text-ink-300'}`}>{s.text}</p>}
        </div>
        {(s.status === 'checking' || s.status === 'downloading') && (
          <progress
            aria-label="Download progress"
            className="mt-3 h-2 w-full accent-accent-500"
            {...(s.status === 'downloading' ? { max: s.total || 1, value: s.received ?? 0 } : {})}
          />
        )}
        <div className="no-drag mt-auto flex justify-end gap-2">
          {(s.status === 'ready' || s.status === 'error') && (
            <Button onClick={() => window.api.closeUpdateWindow()}>{s.status === 'ready' ? 'Later' : 'Close'}</Button>
          )}
          <Button variant={s.action === 'cancel' ? 'secondary' : 'primary'} onClick={act}>
            {done ? 'OK' : s.button}
          </Button>
        </div>
      </div>
    </div>
  );
}
