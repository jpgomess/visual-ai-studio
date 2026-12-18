import fs from 'node:fs';
import path from 'node:path';

/**
 * Canonical locations of the Python backend scripts, in priority order.
 *
 * The Electron main process is compiled to `dist-electron/electron/`, so the
 * repo-root `backend/` folder is two levels up from `__dirname`. The legacy
 * `../backend/` entry covers layouts where main sits directly in
 * `dist-electron/`; the resources entry covers packaged builds that ship the
 * backend via electron-builder `extraResources`.
 */
export function backendScriptCandidates(
  scriptName: string,
  baseDir: string,
  resourcesPath?: string,
): string[] {
  const candidates = [
    path.join(baseDir, '..', '..', 'backend', scriptName),
    path.join(baseDir, '..', 'backend', scriptName),
  ];
  if (resourcesPath) {
    candidates.push(path.join(resourcesPath, 'backend', scriptName));
  }
  return candidates;
}

export function resolveBackendScript(
  scriptName: string,
  baseDir: string,
  resourcesPath?: string,
): string {
  const candidates = backendScriptCandidates(scriptName, baseDir, resourcesPath);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  // Nothing exists yet (e.g. packaged incorrectly): return the canonical
  // location so the spawn error points at the expected path.
  return candidates[0];
}
