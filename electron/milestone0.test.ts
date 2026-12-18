import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { backendScriptCandidates, resolveBackendScript } from './backendPath';
import { broadcastToWindows, type SendableWindow } from './windowBroadcast';

const tempDirs: string[] = [];

function makeLayout(): { baseDir: string; backendDir: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vai-backend-path-'));
  tempDirs.push(root);
  const baseDir = path.join(root, 'dist-electron', 'electron');
  const backendDir = path.join(root, 'backend');
  fs.mkdirSync(baseDir, { recursive: true });
  fs.mkdirSync(backendDir, { recursive: true });
  return { baseDir, backendDir };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('resolveBackendScript', () => {
  it('resolves <root>/backend from dist-electron/electron (two levels up)', () => {
    const { baseDir, backendDir } = makeLayout();
    const script = path.join(backendDir, 'train.py');
    fs.writeFileSync(script, '# stub');

    expect(resolveBackendScript('train.py', baseDir)).toBe(script);
  });

  it('prefers an existing packaged-resources copy over a missing canonical path', () => {
    const { baseDir } = makeLayout();
    const resources = fs.mkdtempSync(path.join(os.tmpdir(), 'vai-resources-'));
    tempDirs.push(resources);
    const packaged = path.join(resources, 'backend', 'infer.py');
    fs.mkdirSync(path.dirname(packaged), { recursive: true });
    fs.writeFileSync(packaged, '# stub');

    expect(resolveBackendScript('infer.py', baseDir, resources)).toBe(packaged);
  });

  it('falls back to the canonical two-levels-up path when nothing exists', () => {
    const { baseDir } = makeLayout();
    const candidates = backendScriptCandidates('train.py', baseDir);
    expect(resolveBackendScript('train.py', baseDir)).toBe(candidates[0]);
    expect(candidates[0]).toContain(path.join('backend', 'train.py'));
    expect(candidates[0]).not.toContain(path.join('dist-electron', 'backend', 'train.py'));
  });
});

function fakeWindow(destroyed = false, failSend = false): SendableWindow & { sent: unknown[][] } {
  const sent: unknown[][] = [];
  return {
    sent,
    isDestroyed: () => destroyed,
    webContents: {
      send: (channel: string, payload: unknown) => {
        if (failSend) throw new Error('window gone');
        sent.push([channel, payload]);
      },
    },
  };
}

describe('broadcastToWindows', () => {
  it('delivers to every live window, not just the main one', () => {
    const main = fakeWindow();
    const flow = fakeWindow();
    const event = { type: 'epoch', epoch: 1 };

    const delivered = broadcastToWindows([main, flow], 'training:event', event);

    expect(delivered).toBe(2);
    expect(flow.sent).toEqual([['training:event', event]]);
  });

  it('skips destroyed windows and survives a window throwing on send', () => {
    const dead = fakeWindow(true);
    const broken = fakeWindow(false, true);
    const alive = fakeWindow();

    const delivered = broadcastToWindows([dead, broken, alive], 'training:event', {});

    expect(delivered).toBe(1);
    expect(alive.sent).toHaveLength(1);
    expect(dead.sent).toHaveLength(0);
  });
});
