import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import {
  AppWindow,
  Captions,
  Check,
  Clapperboard,
  Crop,
  FileVideo,
  FolderOpen,
  Headphones,
  Monitor,
  MoreHorizontal,
  Plus,
  Settings as SettingsIcon,
  Sparkles,
  Upload,
  Video,
} from 'lucide-react';
import type { FFmpegInfo, ProjectSummary } from '@shared/types';
import { TAGLINE } from '@shared/about';
import { useApp } from '../store/app';
import { formatTime, isMac, timeAgo } from '../lib/format';
import { importMedia, newProject, openProjectDialog, openProjectPath } from '../lib/actions';
import { recorderIntent, type RecordMode } from './Recorder';
import { openSoundCheck } from '../components/SoundCheck';

const MODES: { id: RecordMode; label: string; icon: React.ReactNode }[] = [
  { id: 'screen', label: 'Full screen', icon: <Monitor size={14} /> },
  { id: 'area', label: 'Area', icon: <Crop size={14} /> },
  { id: 'window', label: 'Window', icon: <AppWindow size={14} /> },
];

function prettyShortcut(accel: string): string {
  return accel
    .replace('CommandOrControl', isMac() ? '⌘' : 'Ctrl')
    .replace('Command', '⌘')
    .replace('Control', 'Ctrl')
    .replace('Shift', isMac() ? '⇧' : 'Shift')
    .replace('Alt', isMac() ? '⌥' : 'Alt')
    .replace(/\+/g, isMac() ? '' : '+');
}

export function Home() {
  const setView = useApp((s) => s.setView);
  const project = useApp((s) => s.project);
  const settings = useApp((s) => s.settings)!;
  const [recent, setRecent] = useState<ProjectSummary[] | null>(null);
  const [ff, setFf] = useState<FFmpegInfo | null>(null);
  const [menu, setMenu] = useState<string | null>(null);

  const refresh = () => window.api.recentProjects().then(setRecent);
  useEffect(() => {
    void refresh();
    void window.api.ffmpegInfo().then(setFf);
  }, []);

  const record = (mode: RecordMode = 'screen') => {
    recorderIntent.mode = mode;
    setView('recorder');
  };
  const hotkey = settings.hotkeys?.startStop ? prettyShortcut(settings.hotkeys.startStop) : null;

  const starts: { title: string; hint: string; icon: React.ReactNode; onClick: () => void; primary?: boolean }[] = [
    { title: 'New recording', hint: 'Screen, area or window', icon: <Video size={20} />, onClick: () => record(), primary: true },
    { title: 'New project', hint: 'Start from an empty timeline', icon: <Plus size={20} />, onClick: () => void newProject() },
    { title: 'Open project', hint: 'Pick up where you left off', icon: <FolderOpen size={20} />, onClick: () => void openProjectDialog() },
    { title: 'Import media', hint: 'Video, audio and images', icon: <Upload size={20} />, onClick: () => void importMedia() },
    project
      ? { title: 'Back to editor', hint: project.name, icon: <Clapperboard size={20} />, onClick: () => setView('editor') }
      : {
          title: 'Recordings folder',
          hint: 'Everything you have captured',
          icon: <FileVideo size={20} />,
          onClick: () => void window.api.openPath(settings.recording.outputDirectory),
        },
  ];

  return (
    <div className="home-bg flex h-full flex-col" onClick={() => setMenu(null)}>
      {/* Branded header */}
      <header className="drag flex h-14 shrink-0 items-center gap-6 border-b border-white/5 px-8">
        <div className="flex items-center gap-2.5">
          <span className="text-[15px] font-bold tracking-tight text-white">NexaReel</span>
          <span className="rounded-full border border-cyan-300/20 bg-cyan-300/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-cyan-200/90">
            by NexaSecure
          </span>
        </div>
        <nav className="no-drag mx-auto flex items-center gap-1 rounded-xl border border-white/[0.06] bg-white/[0.03] p-1" aria-label="Record">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => record(m.id)}
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium text-ink-300 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              {m.icon}
              {m.label}
            </button>
          ))}
        </nav>
        <div className="no-drag flex items-center gap-2">
          {hotkey && (
            <span className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1 text-[11.5px] text-ink-400">
              <span className="h-1.5 w-1.5 rounded-full bg-[#ff2d4a] shadow-[0_0_8px_#ff2d4a]" />
              Record
              <kbd className="rounded bg-white/[0.07] px-1.5 py-px font-sans text-[11px] text-ink-200">{hotkey}</kbd>
            </span>
          )}
          <button
            className="flex items-center gap-1.5 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2.5 py-1 text-[11.5px] text-ink-300 transition-colors hover:border-white/15 hover:text-white"
            title="Test your speaker and microphone"
            onClick={() => openSoundCheck()}
          >
            <Headphones size={13} className="text-cyan-300" />
            Sound check
          </button>
          <button
            className="rounded-lg p-2 text-ink-400 transition-colors hover:bg-white/[0.06] hover:text-white"
            title="Settings"
            onClick={() => setView('settings')}
          >
            <SettingsIcon size={16} />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-[1180px] px-10 pb-12">
          {ff && ff.source === 'missing' && (
            <div className="mt-6 rounded-xl border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-amber-200">
              ffmpeg was not found, so recordings can't be finalised or exported. Install it (for example{' '}
              <code className="text-amber-100">{isMac() ? 'brew install ffmpeg' : 'winget install ffmpeg'}</code>) or set its path in Settings.
            </div>
          )}

          {/* Hero */}
          <section className="grid grid-cols-1 items-center gap-12 pb-6 pt-12 lg:grid-cols-[1fr_1.08fr]">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.03] px-3 py-1 text-[12px] text-ink-300">
                <Sparkles size={13} className="text-cyan-300" />
                Screen recorder and editor for macOS and Windows
              </span>
              <h1 className="mt-6 text-[52px] font-extrabold leading-[1.02] tracking-[-0.035em] text-white">
                Hit record.
                <br />
                Shape the story.
                <br />
                <span className="brand-text">Ship the reel.</span>
              </h1>
              <p className="mt-5 max-w-[460px] text-[15px] leading-relaxed text-ink-400">
                Capture your screen, camera and voice, cut it on a real timeline, add captions automatically, and export a clean video, all in one
                window.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button onClick={() => record()} className="brand-btn flex items-center gap-2 rounded-xl px-5 py-3 text-[14px] font-semibold text-white">
                  <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,.8)]" />
                  New recording
                </button>
                <button
                  onClick={() => void openProjectDialog()}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-5 py-3 text-[14px] font-medium text-ink-200 transition-colors hover:border-white/20 hover:bg-white/[0.07]"
                >
                  <FolderOpen size={16} />
                  Open project
                </button>
                <button
                  onClick={() => openSoundCheck()}
                  className="flex items-center gap-2 rounded-xl px-3 py-3 text-[14px] font-medium text-ink-300 transition-colors hover:text-white"
                >
                  <Headphones size={16} className="text-cyan-300" />
                  Test speaker and mic
                </button>
              </div>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-ink-400">
                {['No account required', 'Captions made on your computer', 'Free and open source'].map((t) => (
                  <span key={t} className="flex items-center gap-1.5">
                    <Check size={14} className="text-cyan-300" />
                    {t}
                  </span>
                ))}
              </div>
            </div>
            <HeroVisual />
          </section>

          {/* Ways to start */}
          <section className="mt-14">
            <div className="flex items-end justify-between">
              <div>
                <h2 className="text-[22px] font-bold tracking-tight text-white">Start anywhere. Finish in one place.</h2>
                <p className="mt-1 text-ink-400">Every path opens in the same editor, ready for captions and export.</p>
              </div>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
              {starts.map((c) => (
                <button
                  key={c.title}
                  onClick={c.onClick}
                  className={clsx(
                    'group flex flex-col gap-4 rounded-2xl border p-4 text-left transition-all hover:-translate-y-0.5',
                    c.primary
                      ? 'brand-card border-transparent'
                      : 'border-white/[0.06] bg-white/[0.025] hover:border-white/15 hover:bg-white/[0.045]',
                  )}
                >
                  <span
                    className={clsx(
                      'flex h-10 w-10 items-center justify-center rounded-xl',
                      c.primary ? 'bg-white/15 text-white' : 'bg-white/[0.05] text-cyan-300 group-hover:text-cyan-200',
                    )}
                  >
                    {c.icon}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-semibold text-white">{c.title}</span>
                    <span className={clsx('block truncate text-[12px]', c.primary ? 'text-white/75' : 'text-ink-500')} title={c.hint}>
                      {c.hint}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Recent projects */}
          <section className="mt-14">
            <div className="flex items-end justify-between">
              <h2 className="text-[22px] font-bold tracking-tight text-white">Recent projects</h2>
              {recent && recent.length > 0 && (
                <button
                  className="text-[12.5px] text-ink-400 hover:text-white"
                  onClick={() => void window.api.openPath(settings.recording.outputDirectory)}
                >
                  Open recordings folder
                </button>
              )}
            </div>
            {recent && recent.length === 0 && (
              <div className="mt-5 flex items-center gap-4 rounded-2xl border border-dashed border-white/10 px-5 py-6 text-ink-400">
                <FileVideo size={22} className="text-ink-500" />
                Projects you record or save will show up here.
              </div>
            )}
            <div className="mt-5 grid grid-cols-2 gap-5 md:grid-cols-3 xl:grid-cols-4">
              {recent?.map((r) => (
                <div
                  key={r.path}
                  className="group relative"
                  onContextMenu={async (e) => {
                    e.preventDefault();
                    const choice = await window.api.contextMenu([
                      { id: 'open', label: 'Open' },
                      { id: 'reveal', label: window.api.platform === 'darwin' ? 'Show in Finder' : 'Show in Folder' },
                      { type: 'separator' },
                      { id: 'remove', label: 'Remove from Recent Projects' },
                    ]);
                    if (choice === 'open') void openProjectPath(r.path);
                    else if (choice === 'reveal') void window.api.revealInFolder(r.path);
                    else if (choice === 'remove') {
                      await window.api.removeRecentProject(r.path);
                      void refresh();
                    }
                  }}
                >
                  <button className="w-full text-left" onClick={() => void openProjectPath(r.path)}>
                    <div className="checker relative aspect-video overflow-hidden rounded-xl border border-white/[0.06] transition-colors group-hover:border-cyan-400/50">
                      {r.thumbnail ? (
                        <img src={`${window.api.mediaUrl(r.thumbnail)}?v=${r.updatedAt}`} className="h-full w-full object-cover" draggable={false} />
                      ) : (
                        <div className="flex h-full items-center justify-center text-ink-600">
                          <FileVideo size={28} />
                        </div>
                      )}
                      <span className="absolute bottom-2 right-2 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[11px] text-white">{formatTime(r.duration)}</span>
                    </div>
                    <div className="mt-2 truncate font-medium text-ink-200">{r.name}</div>
                    <div className="text-xs text-ink-500">{timeAgo(r.updatedAt)}</div>
                  </button>
                  <button
                    className="absolute right-2 top-2 hidden rounded-md bg-black/60 p-1 text-white group-hover:block"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenu(menu === r.path ? null : r.path);
                    }}
                    aria-label="Project options"
                  >
                    <MoreHorizontal size={16} />
                  </button>
                  {menu === r.path && (
                    <div className="absolute right-2 top-10 z-10 w-44 rounded-lg border border-ink-700 bg-ink-850 py-1 shadow-xl" onClick={(e) => e.stopPropagation()}>
                      <MenuItem onClick={() => void window.api.revealInFolder(r.path)}>Show in folder</MenuItem>
                      <MenuItem
                        onClick={async () => {
                          await window.api.removeRecentProject(r.path);
                          setMenu(null);
                          void refresh();
                        }}
                      >
                        Remove from list
                      </MenuItem>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          <footer className="mt-16 flex items-center justify-between border-t border-white/5 pt-5 text-[12px] text-ink-500">
            <span className="font-semibold text-ink-300">NexaReel</span>
            <span>{TAGLINE}. Your recordings stay on your computer.</span>
          </footer>
        </div>
      </div>
    </div>
  );
}

/** An illustrated editor window: preview with captions and webcam bubble, a timeline, and floating callouts. */
function HeroVisual() {
  const wave = [6, 10, 16, 9, 14, 20, 12, 7, 15, 22, 18, 9, 6, 12, 17, 11, 8, 14, 19, 13, 9, 16, 21, 12, 7, 10, 15, 9];
  return (
    <div className="relative">
      <div className="pointer-events-none absolute -inset-10 rounded-[40px] bg-[radial-gradient(closest-side,rgba(79,123,255,.28),transparent)] blur-2xl" />
      <div className="brand-frame relative rounded-2xl p-px">
        <div className="overflow-hidden rounded-[15px] bg-[#0a1030]">
          {/* window bar */}
          <div className="flex items-center gap-1.5 border-b border-white/5 px-3 py-2">
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
            <span className="ml-3 text-[11px] text-ink-400">Product walkthrough</span>
            <span className="ml-auto rounded bg-white/[0.06] px-1.5 py-px font-mono text-[10px] text-ink-400">1080p · 30 fps</span>
          </div>
          {/* preview */}
          <div className="p-3">
            <div className="relative aspect-video overflow-hidden rounded-lg bg-gradient-to-br from-[#121a44] to-[#0d1233]">
              {/* fake app on screen */}
              <div className="absolute inset-4 rounded-md border border-white/[0.07] bg-[#0f1640]/80">
                <div className="flex h-5 items-center gap-1 border-b border-white/5 px-2">
                  <span className="h-1 w-8 rounded bg-white/20" />
                  <span className="h-1 w-5 rounded bg-white/10" />
                  <span className="h-1 w-6 rounded bg-white/10" />
                </div>
                <div className="flex gap-3 p-3">
                  <div className="w-1/4 space-y-1.5">
                    {[70, 55, 80, 45, 60].map((w, i) => (
                      <div key={i} className={clsx('h-1.5 rounded', i === 1 ? 'bg-cyan-300/60' : 'bg-white/10')} style={{ width: `${w}%` }} />
                    ))}
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="h-2 w-1/2 rounded bg-white/25" />
                    <div className="grid grid-cols-3 gap-2">
                      <div className="h-10 rounded bg-gradient-to-br from-cyan-400/30 to-blue-500/20" />
                      <div className="h-10 rounded bg-gradient-to-br from-blue-500/30 to-violet-500/20" />
                      <div className="h-10 rounded bg-gradient-to-br from-violet-500/30 to-fuchsia-500/10" />
                    </div>
                    <div className="h-1.5 w-4/5 rounded bg-white/10" />
                    <div className="h-1.5 w-3/5 rounded bg-white/10" />
                  </div>
                </div>
              </div>
              {/* zoom focus ring */}
              <div className="absolute left-[38%] top-[40%] h-[22%] w-[26%] rounded-md border-2 border-cyan-300/80 shadow-[0_0_24px_rgba(34,230,255,.35)]" />
              {/* webcam bubble */}
              <div className="absolute bottom-3 right-3 h-[30%] w-auto aspect-square rounded-full bg-gradient-to-br from-violet-400 to-blue-500 p-[2px] shadow-lg shadow-violet-900/50">
                <div className="flex h-full w-full items-end justify-center overflow-hidden rounded-full bg-[#1a1f4a]">
                  <div className="mb-[-12%] h-[70%] w-[70%] rounded-full bg-gradient-to-b from-[#c7b8ff]/70 to-[#7a6bd6]/40" />
                </div>
              </div>
              {/* caption */}
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md bg-black/70 px-3 py-1 text-[11px] font-medium text-white">
                Now let&apos;s <span className="text-cyan-300">export</span> it in one click
              </div>
            </div>
          </div>
          {/* timeline */}
          <div className="space-y-1.5 border-t border-white/5 px-3 pb-3 pt-2">
            <div className="flex justify-between font-mono text-[9px] text-ink-500">
              <span>00:00</span>
              <span>00:15</span>
              <span>00:30</span>
              <span>00:45</span>
              <span>01:00</span>
            </div>
            <div className="relative space-y-1.5">
              <div className="flex gap-1">
                <div className="h-6 w-[38%] rounded bg-gradient-to-r from-cyan-400/80 to-blue-500/80" />
                <div className="h-6 w-[24%] rounded bg-gradient-to-r from-blue-500/80 to-indigo-500/80" />
                <div className="h-6 flex-1 rounded bg-gradient-to-r from-indigo-500/80 to-violet-500/80" />
              </div>
              <div className="flex h-5 items-center justify-between rounded bg-white/[0.04] px-2">
                {wave.map((h, i) => (
                  <span key={i} className="w-[3px] rounded-full bg-cyan-300/60" style={{ height: `${h * 4}%` }} />
                ))}
              </div>
              <div className="flex gap-1">
                {[18, 26, 14, 22, 12].map((w, i) => (
                  <div key={i} className="h-3.5 rounded-sm bg-violet-400/40" style={{ width: `${w}%` }} />
                ))}
              </div>
              <div className="absolute -top-1 bottom-0 left-[46%] w-px bg-[#ff2d4a] shadow-[0_0_6px_#ff2d4a]">
                <span className="absolute -left-[3px] -top-1 h-2 w-[7px] rounded-sm bg-[#ff2d4a]" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* floating callouts */}
      <FloatCard className="-left-8 top-10 float-a">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#ff6b80]">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff2d4a]" /> Recording
        </span>
        <span className="font-mono text-[13px] text-white">00:42 · Screen + mic</span>
      </FloatCard>
      <FloatCard className="-right-6 top-[38%] float-b">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-violet-300">
          <Captions size={12} /> Captions
        </span>
        <span className="text-[13px] text-white">128 words, on-device</span>
      </FloatCard>
      <FloatCard className="-bottom-5 left-10 float-a">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">Export</span>
        <span className="text-[13px] text-white">MP4 · 1080p ready</span>
      </FloatCard>
    </div>
  );
}

function FloatCard({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div className={clsx('absolute flex flex-col gap-0.5 rounded-xl border border-white/10 bg-[#0d1338]/85 px-3.5 py-2.5 shadow-2xl shadow-black/50 backdrop-blur-md', className)}>
      {children}
    </div>
  );
}

function MenuItem({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button className="block w-full px-3 py-1.5 text-left text-[13px] text-ink-200 hover:bg-ink-700" onClick={onClick}>
      {children}
    </button>
  );
}
