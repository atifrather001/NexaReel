// What Check for Updates shows. Sent from the main process to the update window, About and Settings.
export interface UpdateState {
  status: 'idle' | 'checking' | 'current' | 'downloading' | 'ready' | 'error';
  /** The version that is running. */
  current: string;
  /** Heading of the update window. */
  title: string;
  text: string;
  button: string;
  action: UpdateAction;
  /** Bytes, while downloading. */
  received?: number;
  total?: number;
}

export type UpdateAction = 'run' | 'cancel' | 'quit';
