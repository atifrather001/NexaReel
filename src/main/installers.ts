// The installer file names in a NexaReel release, as set by "artifactName" in package.json.
// Change both together, or Check for Updates won't find the file (tests/updates.test.ts checks this).
export function installerName(version: string, platform: string, arch: string): string | null {
  if (platform === 'darwin') return `NexaReel-${version}-mac-${arch === 'arm64' ? 'arm64' : 'x64'}.dmg`;
  if (platform === 'win32') return `NexaReel-${version}-windows-x64-setup.exe`;
  return null;
}
