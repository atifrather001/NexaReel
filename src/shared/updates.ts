// What Check for Updates shows. Sent from the main process to About and Settings.
export interface UpdateState {
  status: 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'error';
  /** The version that is running. */
  current: string;
  text: string;
  button: string;
  action: UpdateAction;
}

export type UpdateAction = 'run' | 'cancel' | 'quit';
