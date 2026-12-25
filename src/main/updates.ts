// Check for updates: one click looks up the newest GitHub release, downloads the installer for this computer into
// Downloads, checks it against the SHA-256 GitHub publishes for it, and opens it. The user finishes the install.
// Nothing runs on its own: the network is only used after a click.
// TypeScript version of electron/updates.cjs in NexaShot. Nothing here is specific to one app, and there are no
// Electron imports, so tests can run it in Node.
import { createHash } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { UpdateState } from '../shared/updates';

const STALL_MS = 60_000; // give up when nothing arrives for this long

interface ReleaseAsset {
  name: string;
  state?: string;
  size: number;
  digest?: string | null;
  browser_download_url: string;
}

type Progress =
  | { status: 'idle' | 'checking' | 'current' }
  | { status: 'downloading'; version: string; received: number; total: number }
  | { status: 'ready'; version: string; opened: boolean }
  | { status: 'error'; error: string };

export interface UpdaterOptions {
  appName: string;
  version: string;
  /** https://github.com/owner/repo, spelled exactly as GitHub does. */
  repoUrl: string;
  platform: string;
  /** The release file for this computer, or null when there is none. */
  installerName: (version: string) => string | null;
  downloadsDir: () => string;
  fetch: (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;
  /** Opens a file; resolves with an error message, or "" when it worked. */
  openPath: (file: string) => Promise<string>;
  reveal: (file: string) => void;
  onState?: (state: UpdateState) => void;
  /** Added to the "is downloaded" message, such as "Save any open project first." */
  saveHint?: string;
  stallMs?: number;
}

function parseVersion(v: unknown): number[] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(v ?? '').trim());
  return m ? m.slice(1).map(Number) : null;
}

export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return false;
}

async function sha256(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Uint8Array);
  return hash.digest('hex');
}

class UpdateError extends Error {}

export function createUpdater(opts: UpdaterOptions) {
  const app = opts.appName;
  let controller: AbortController | null = null;

  // What the button, the line beside it and the update window's title say.
  function describe(p: Progress): UpdateState {
    const mb = (n: number) => Math.round((n || 0) / 1e6);
    const base = { status: p.status, current: opts.version };
    switch (p.status) {
      case 'checking':
        return { ...base, title: 'Checking for updates…', text: 'Checking for updates…', button: 'Cancel', action: 'cancel' };
      case 'current':
        return { ...base, title: "You're up to date", text: `${app} ${opts.version} is the newest version.`, button: 'Check for Updates', action: 'run' };
      case 'downloading':
        return {
          ...base,
          title: 'A new version is available',
          text: `Downloading ${app} ${p.version}: ${mb(p.received)} of ${mb(p.total)} MB`,
          button: 'Cancel',
          action: 'cancel',
          received: p.received,
          total: p.total,
        };
      case 'ready': {
        const how = !p.opened
          ? `It's in your Downloads folder. Quit ${app}, then open it from there.`
          : opts.platform === 'darwin'
            ? `Quit ${app}, then drag the new one into Applications and choose Replace.`
            : `Quit ${app}, then follow the installer.`;
        const text = [`${app} ${p.version} is downloaded.`, how, opts.saveHint].filter(Boolean).join(' ');
        return { ...base, title: `${app} ${p.version} is ready to install`, text, button: `Quit ${app}`, action: 'quit' };
      }
      case 'error':
        return { ...base, title: "The update didn't finish", text: p.error, button: 'Try Again', action: 'run' };
      default:
        return { ...base, title: 'Check for Updates', text: '', button: 'Check for Updates', action: 'run' };
    }
  }

  let state = describe({ status: 'idle' });
  const set = (p: Progress): void => {
    state = describe(p);
    opts.onState?.(state);
  };

  // Runs one request, aborted by cancel() or when it stalls.
  async function request<T>(url: string, headers: Record<string, string>, signal: AbortSignal, consume: (res: Response, alive: () => void) => Promise<T>): Promise<T> {
    const stall = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const alive = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => stall.abort(), opts.stallMs ?? STALL_MS);
    };
    alive();
    try {
      return await consume(await opts.fetch(url, { headers, signal: AbortSignal.any([signal, stall.signal]) }), alive);
    } catch (err) {
      if (err instanceof UpdateError || signal.aborted) throw err;
      const code = (err as { code?: unknown } | null)?.code;
      if (code === 'ENOSPC' || code === 'EDQUOT') throw new UpdateError("There isn't enough free disk space for the download.");
      if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') throw new UpdateError(`${app} can't save to your Downloads folder.`);
      throw new UpdateError("Couldn't reach GitHub. Check your internet connection and try again.");
    } finally {
      clearTimeout(timer);
    }
  }

  function latestRelease(signal: AbortSignal): Promise<{ tag_name?: string; assets?: ReleaseAsset[] }> {
    const api = `${opts.repoUrl.replace('https://github.com/', 'https://api.github.com/repos/')}/releases/latest`;
    return request(api, { Accept: 'application/vnd.github+json' }, signal, async (res) => {
      if (res.status === 403 || res.status === 429) throw new UpdateError('GitHub is limiting requests from your network. Try again in an hour.');
      if (!res.ok) throw new UpdateError(`GitHub couldn't be checked (error ${res.status}). Try again later.`);
      return (await res.json()) as { tag_name?: string; assets?: ReleaseAsset[] };
    });
  }

  async function download(asset: ReleaseAsset, version: string, signal: AbortSignal): Promise<string> {
    const digest = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest ?? '')?.[1]?.toLowerCase();
    if (!digest || !String(asset.browser_download_url).startsWith(`${opts.repoUrl}/releases/download/`)) {
      throw new UpdateError(`The ${version} installer couldn't be verified, so it wasn't downloaded.`);
    }
    const dir = opts.downloadsDir();
    const ext = extname(asset.name);
    let file = join(dir, asset.name);
    // Already downloaded earlier? Use it. A different file with that name is left alone.
    for (let i = 2; existsSync(file); i++) {
      if ((await sha256(file).catch(() => '')) === digest) return file;
      file = join(dir, `${basename(asset.name, ext)} (${i})${ext}`);
    }

    const part = `${file}.download`;
    const progress = (received: number): void => set({ status: 'downloading', version, received, total: asset.size });
    progress(0);
    try {
      await request(asset.browser_download_url, {}, signal, async (res, alive) => {
        if (!res.ok || !res.body) throw new UpdateError(`The download failed (error ${res.status}). Try again later.`);
        const hash = createHash('sha256');
        const out = await open(part, 'w');
        let received = 0;
        let shown = Date.now();
        try {
          for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
            alive();
            hash.update(chunk);
            await out.writeFile(chunk);
            received += chunk.length;
            if (Date.now() - shown > 200) {
              shown = Date.now();
              progress(received);
            }
          }
        } finally {
          await out.close();
        }
        if (hash.digest('hex') !== digest) throw new UpdateError('The download was damaged, so it was deleted. Try again.');
      });
      signal.throwIfAborted();
      await rename(part, file);
    } catch (err) {
      await rm(part, { force: true }).catch(() => {});
      throw err;
    }
    return file;
  }

  async function run(): Promise<UpdateState> {
    if (controller) return state; // already checking or downloading
    controller = new AbortController();
    const { signal } = controller;
    set({ status: 'checking' });
    try {
      const release = await latestRelease(signal);
      const version = parseVersion(release.tag_name)?.join('.');
      if (!version) throw new UpdateError("GitHub's answer couldn't be read. Try again later.");
      if (!isNewer(version, opts.version)) {
        set({ status: 'current' });
        return state;
      }
      const name = opts.installerName(version);
      const asset = (release.assets ?? []).find((a) => a.name === name && a.state !== 'starter');
      if (!asset) throw new UpdateError(`${app} ${version} is out, but its installer for this computer isn't available yet. Try again later.`);
      const file = await download(asset, version, signal);
      signal.throwIfAborted();
      const failed = await opts.openPath(file);
      if (failed) opts.reveal(file);
      set({ status: 'ready', version, opened: !failed });
    } catch (err) {
      if (signal.aborted) set({ status: 'idle' });
      else {
        if (!(err instanceof UpdateError)) console.error(`${app}: update failed`, err);
        set({ status: 'error', error: err instanceof UpdateError ? err.message : "The update didn't work. Try again later." });
      }
    } finally {
      controller = null;
    }
    return state;
  }

  return { run, cancel: (): void => controller?.abort(), state: (): UpdateState => state };
}
