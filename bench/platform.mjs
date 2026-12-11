// Process handling that differs between Windows and POSIX systems (macOS, Linux).
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { spawn as crossSpawn } from 'cross-spawn';

export const IS_WINDOWS = process.platform === 'win32';

// Detached: its own process group on POSIX, so killTree can stop its children too; hidden console on Windows.
const DETACHED = { detached: true, windowsHide: true };

/** Runs a program with arguments; on Windows, cross-spawn also finds `.cmd` shims and escapes the arguments. */
export const spawnProgram = (cmd, args, options = {}) => crossSpawn(cmd, args, { ...DETACHED, ...options });

/** Runs one command line in the system shell: /bin/sh on POSIX, cmd.exe on Windows. */
export const spawnShell = (commandLine, options = {}) => spawn(commandLine, { ...DETACHED, ...options, shell: true });

/** Stops a process and every process it started. */
export function killTree(pid) {
  try {
    if (IS_WINDOWS) spawnSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else process.kill(-pid, 'SIGKILL');
  } catch {
    // already gone
  }
}

/** Asks a run's worker to stop its agent sessions and exit. */
export function stopWorker(pid) {
  // Windows has no catchable SIGTERM (process.kill terminates at once), so the whole tree is stopped from outside.
  if (IS_WINDOWS) killTree(pid);
  else process.kill(pid, 'SIGTERM');
}

export const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export function onPath(bin) {
  try { execFileSync(IS_WINDOWS ? 'where' : 'which', [bin], { stdio: 'ignore', windowsHide: true }); return true; } catch { return false; }
}

/** Opens a URL in the default browser. */
export function openUrl(url) {
  const [cmd, ...args] = process.platform === 'darwin' ? ['open'] : IS_WINDOWS ? ['cmd', '/c', 'start', '""'] : ['xdg-open'];
  // Verbatim on Windows: cmd.exe reads `start "" <url>` itself and Node's MSVCRT-style quoting would break the empty title.
  spawn(cmd, [...args, url], { ...DETACHED, stdio: 'ignore', windowsVerbatimArguments: true }).on('error', () => {}).unref();
}
