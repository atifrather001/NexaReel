import { useEffect, useState } from 'react';
import type { UpdateState } from '@shared/updates';

/** The state of Check for Updates; the work happens in the main process. */
export function useUpdates(): UpdateState | null {
  const [state, setState] = useState<UpdateState | null>(null);
  useEffect(() => {
    void window.api.updateState().then(setState);
    return window.api.onUpdateState(setState);
  }, []);
  return state;
}
