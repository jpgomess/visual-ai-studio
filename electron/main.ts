import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveBackendScript } from './backendPath';
import { broadcastToWindows } from './windowBroadcast';
import type {
  FlowDocument,
  FlowKind,
  InferenceResult,
  PipelineSpec,
  PythonStatus,
  RunRecord,
  TrainingEvent,
} from '../src/types/pipeline';
import {
  createFlow,
  createFolder,
  createProject,
  getRecentProjects,
  listRuns,
  openProject,
  readFlow,
  saveFlow,
  saveRunRecord,
} from './projectStore';

// This app only loads local resources (Vite dev server or packaged files),
// so the HTTP disk cache is unnecessary. Disabling it avoids Chromium
// disk-cache corruption errors (e.g. "Critical error found -8" in
// net\disk_cache\blockfile\backend_impl.cc) caused by a locked or
// partially-written Cache folder under userData.
app.commandLine.appendSwitch('disable-http-cache');

// Prevent a second process from sharing the same userData directory
// (and therefore the same on-disk caches) concurrently.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow: BrowserWindow | null = null;
const flowWindows = new Map<string, BrowserWindow>();
let trainingProcess: ChildProcessWithoutNullStreams | null = null;
let simulationTimer: NodeJS.Timeout | null = null;

async function waitForServer(url: string, maxRetries = 60): Promise<void> {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await fetch(url, { method: 'GET' });
      if (response.ok || response.status < 500) return;
    } catch {
      // ignore, retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server not ready after ${maxRetries} retries: ${url}`);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1180,
    minHeight: 720,
    backgroundColor: '#0b0f17',
    title: 'Visual AI Studio',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  if (process.env.VITE_DEV_SERVER_URL || !app.isPackaged) {
    waitForServer(devUrl)
      .then(() => mainWindow!.loadURL(devUrl))
      .catch((err) => {
        console.error('Failed to load dev server:', err);
        mainWindow!.loadURL(devUrl); // fallback
      });
  } else {
    mainWindow!.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
}

async function createFlowWindow(projectPath: string, flowRelativePath: string, flowName: string) {
  const key = `${projectPath}|${flowRelativePath}`;
  const existing = flowWindows.get(key);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    return existing;
  }

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#f9f9ff',
    title: `Visual AI Studio — ${flowName}`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    show: false,
  });

  win.once('ready-to-show', () => {
    win.show();
    win.focus();
  });

  win.on('closed', () => {
    flowWindows.delete(key);
  });

  const hash = `/flow/${encodeURIComponent(projectPath)}|${encodeURIComponent(flowRelativePath)}`;
  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  const useDevServer = Boolean(process.env.VITE_DEV_SERVER_URL) || !app.isPackaged;

  if (useDevServer) {
    const url = new URL(devUrl);
    url.hash = hash;
    await waitForServer(devUrl);
    win.loadURL(url.toString());
  } else {
    const baseUrl = `file://${path.join(__dirname, '../../dist/index.html').replace(/\\/g, '/')}`;
    win.loadURL(`${baseUrl}#${hash}`);
  }

  flowWindows.set(key, win);
  return win;
}

if (gotSingleInstanceLock) {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

function sendTrainingEvent(event: TrainingEvent) {
  // Training is started from flow windows, not the main window: broadcast to
  // every live window so the originating window receives epochs/logs/done.
  broadcastToWindows(BrowserWindow.getAllWindows(), 'training:event', event);
}

function backendScript(scriptName: string): string {
  return resolveBackendScript(scriptName, __dirname, process.resourcesPath);
}

interface PythonCandidate {
  cmd: string;
  prefix: string[];
}

interface PythonProbe {
  exe: string;
  version: string;
  torch: string | null;
}

const PYTHON_PROBE_SCRIPT = [
  'import sys, json',
  "d = {'exe': sys.executable, 'version': sys.version.split()[0], 'torch': None}",
  'try:',
  '    import torch',
  "    d['torch'] = torch.__version__",
  'except Exception:',
  '    pass',
  'print(json.dumps(d))',
].join('\n');

function pythonCandidates(): PythonCandidate[] {
  const candidates: PythonCandidate[] = [];
  const seen = new Set<string>();
  const add = (cmd: string, prefix: string[] = []) => {
    const key = `${cmd}|${prefix.join(' ')}`;
    if (!cmd || seen.has(key)) return;
    seen.add(key);
    candidates.push({ cmd, prefix });
  };

  const override = process.env.VISUAL_AI_PYTHON;
  if (override) add(override);

  if (process.platform !== 'win32') {
    add('python3');
    add('python');
    return candidates;
  }

  add('py', ['-3']);
  add('python');

  const home = os.homedir();
  const condaRoots = [
    path.join(home, 'miniconda3'),
    path.join(home, 'miniforge3'),
    path.join(home, 'anaconda3'),
    path.join(home, '.miniconda3'),
    path.join(home, 'AppData', 'Local', 'miniconda3'),
    path.join(home, 'scoop', 'apps', 'miniconda3', 'current'),
    'C:\\ProgramData\\miniconda3',
    'C:\\ProgramData\\anaconda3',
  ];
  for (const root of condaRoots) {
    add(path.join(root, 'python.exe'));
    try {
      for (const entry of fs.readdirSync(path.join(root, 'envs'), { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const envDir = path.join(root, 'envs', entry.name);
        // Conda envs expose python.exe at the root; venvs under envs/ use Scripts\.
        add(path.join(envDir, 'python.exe'));
        add(path.join(envDir, 'Scripts', 'python.exe'));
      }
    } catch {
      // Root/envs folder does not exist on this machine; keep scanning others.
    }
  }
  return candidates;
}

function isStoreStub(exe: string): boolean {
  const normalized = exe.toLowerCase().replace(/\//g, '\\');
  return normalized.includes('\\windowsapps\\');
}

function probePython(candidate: PythonCandidate): Promise<PythonProbe | null> {
  return new Promise((resolve) => {
    execFile(
      candidate.cmd,
      [...candidate.prefix, '-c', PYTHON_PROBE_SCRIPT],
      { timeout: 20000 },
      (err, stdout) => {
        if (err) {
          resolve(null);
          return;
        }
        const lines = stdout
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        for (let i = lines.length - 1; i >= 0; i--) {
          try {
            resolve(JSON.parse(lines[i]) as PythonProbe);
            return;
          } catch {
            // Keep scanning lines for the JSON payload.
          }
        }
        resolve(null);
      },
    );
  });
}

let cachedPythonStatus: PythonStatus | null = null;

async function detectPython(): Promise<PythonStatus> {
  if (cachedPythonStatus) return cachedPythonStatus;

  const probes: Array<{ candidate: PythonCandidate; probe: PythonProbe }> = [];
  for (const candidate of pythonCandidates()) {
    const probe = await probePython(candidate);
    if (probe && !isStoreStub(probe.exe)) {
      probes.push({ candidate, probe });
      // First real Python with PyTorch wins; keep scanning only until found.
      if (probe.torch) break;
    }
  }

  const withTorch = probes.find((p) => p.probe.torch);
  if (withTorch) {
    cachedPythonStatus = {
      available: true,
      pythonCmd: withTorch.probe.exe,
      hasTorch: true,
      message: `PyTorch ${withTorch.probe.torch} pronto (${withTorch.probe.exe})`,
    };
    return cachedPythonStatus;
  }

  const firstReal = probes[0];
  if (firstReal) {
    cachedPythonStatus = {
      available: true,
      pythonCmd: firstReal.probe.exe,
      hasTorch: false,
      message: `Python ${firstReal.probe.version} encontrado (${firstReal.probe.exe}), mas PyTorch não está instalado. Execute: pip install -r backend/requirements.txt`,
    };
    return cachedPythonStatus;
  }

  cachedPythonStatus = {
    available: false,
    pythonCmd: null,
    hasTorch: false,
    message:
      'Python real não encontrado (o "python" do PATH pode ser apenas o atalho da Microsoft Store). Instale Python + PyTorch ou defina VISUAL_AI_PYTHON com o caminho do python.exe. Modo de simulação ativo.',
  };
  return cachedPythonStatus;
}

ipcMain.handle('python:check', () => detectPython());

ipcMain.handle('dialog:selectCsv', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Selecionar Dataset CSV',
    filters: [{ name: 'CSV', extensions: ['csv'] }],
    properties: ['openFile'],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('dialog:selectFolder', async (_event, title?: string) => {
  const result = await dialog.showOpenDialog({
    title: title || 'Selecionar Pasta',
    properties: ['openDirectory', 'createDirectory'],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('dialog:saveModel', async (_event, defaultPath: string) => {
  const result = await dialog.showSaveDialog({
    title: 'Exportar Modelo Treinado',
    defaultPath: defaultPath || 'modelo_visual_ai.pt',
    filters: [{ name: 'PyTorch Model', extensions: ['pt'] }],
  });
  if (result.canceled || !result.filePath) return null;
  if (defaultPath && fs.existsSync(defaultPath)) {
    fs.copyFileSync(defaultPath, result.filePath);
  }
  return result.filePath;
});

ipcMain.handle('dialog:savePython', async (_event, defaultName: string, content: string) => {
  const result = await dialog.showSaveDialog({
    title: 'Exportar Código PyTorch (.py)',
    defaultPath: defaultName || 'model.py',
    filters: [{ name: 'Python Script', extensions: ['py'] }],
  });
  if (result.canceled || !result.filePath) return null;
  fs.writeFileSync(result.filePath, content, 'utf-8');
  return result.filePath;
});

// Project & Flow Persistence
ipcMain.handle('project:recent', () => getRecentProjects());
ipcMain.handle('project:create', (_e, parentDir: string, name: string) =>
  createProject(parentDir, name),
);
ipcMain.handle('project:open', (_e, projectPath: string) => openProject(projectPath));
ipcMain.handle('project:createFolder', (_e, projectPath: string, parentRel: string, name: string) =>
  createFolder(projectPath, parentRel, name),
);
ipcMain.handle(
  'project:createFlow',
  (_e, projectPath: string, parentRel: string, name: string, kind: FlowKind) =>
    createFlow(projectPath, parentRel, name, kind),
);
ipcMain.handle('project:readFlow', (_e, projectPath: string, relativePath: string) =>
  readFlow(projectPath, relativePath),
);
ipcMain.handle(
  'project:saveFlow',
  (_e, projectPath: string, relativePath: string, doc: FlowDocument) =>
    saveFlow(projectPath, relativePath, doc),
);

ipcMain.handle(
  'flow:open',
  async (_e, projectPath: string, flowRelativePath: string, flowName: string) => {
    await createFlowWindow(projectPath, flowRelativePath, flowName);
    return { success: true };
  },
);

// Runs Persistence
ipcMain.handle('runs:list', (_e, projectPath: string, flowRel?: string) =>
  listRuns(projectPath, flowRel),
);
ipcMain.handle('runs:save', (_e, projectPath: string, run: RunRecord) =>
  saveRunRecord(projectPath, run),
);

function stopActiveTraining() {
  if (trainingProcess) {
    trainingProcess.kill();
    trainingProcess = null;
  }
  if (simulationTimer) {
    clearInterval(simulationTimer);
    simulationTimer = null;
  }
}

ipcMain.handle('training:stop', () => {
  stopActiveTraining();
  sendTrainingEvent({ type: 'log', message: 'Treinamento interrompido pelo usuário.' });
});

ipcMain.handle('training:start', async (_event, spec: PipelineSpec) => {
  stopActiveTraining();

  const status = await detectPython();
  const outputDir = path.join(spec.projectPath, 'runs', spec.runId);
  fs.mkdirSync(outputDir, { recursive: true });
  const specWithDir: PipelineSpec = { ...spec, outputDir };

  if (status.available && status.hasTorch && status.pythonCmd) {
    const specPath = path.join(outputDir, 'pipeline.json');
    fs.writeFileSync(specPath, JSON.stringify(specWithDir, null, 2), 'utf-8');
    const scriptPath = backendScript('train.py');

    sendTrainingEvent({
      type: 'log',
      message: `Executando backend PyTorch (${status.pythonCmd})...`,
    });

    trainingProcess = spawn(status.pythonCmd, [scriptPath, '--spec', specPath]);
    let buffer = '';

    trainingProcess.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as TrainingEvent;
          sendTrainingEvent(parsed);
        } catch {
          sendTrainingEvent({ type: 'log', message: trimmed });
        }
      }
    });

    trainingProcess.stderr.on('data', (chunk: Buffer) => {
      const msg = chunk.toString().trim();
      if (msg) sendTrainingEvent({ type: 'log', message: msg });
    });

    trainingProcess.on('close', (code) => {
      trainingProcess = null;
      if (code !== 0 && code !== null) {
        sendTrainingEvent({
          type: 'error',
          message: `Processo Python encerrou com código ${code}`,
        });
      }
    });
    return;
  }

  // Fallback de simulação quando Python/PyTorch não está instalado
  const trainerNode = spec.nodes.find((n) => n.data.kind === 'trainer');
  const totalEpochs =
    trainerNode && trainerNode.data.kind === 'trainer' ? trainerNode.data.epochs : 15;

  sendTrainingEvent({
    type: 'log',
    message: 'PyTorch não detectado — executando treinamento simulado (salvando Run no projeto).',
  });

  let epoch = 0;
  simulationTimer = setInterval(() => {
    epoch += 1;
    const progress = epoch / totalEpochs;
    const noise = (Math.random() - 0.5) * 0.04;
    const loss = Math.max(0.04, Number((0.95 * Math.exp(-2.6 * progress) + noise).toFixed(4)));
    const valLoss = Math.max(
      0.06,
      Number((1.02 * Math.exp(-2.3 * progress) + noise * 1.2).toFixed(4)),
    );
    const accuracy = Math.min(
      0.99,
      Number((0.45 + 0.52 * (1 - Math.exp(-3.0 * progress)) + noise * 0.5).toFixed(4)),
    );
    const valAccuracy = Math.min(
      0.98,
      Number((0.42 + 0.51 * (1 - Math.exp(-2.7 * progress)) + noise * 0.6).toFixed(4)),
    );

    sendTrainingEvent({
      type: 'epoch',
      epoch,
      totalEpochs,
      loss,
      accuracy,
      valLoss,
      valAccuracy,
    });

    if (epoch >= totalEpochs) {
      if (simulationTimer) {
        clearInterval(simulationTimer);
        simulationTimer = null;
      }
      const bestPath = path.join(outputDir, 'best.pt');
      const lastPath = path.join(outputDir, 'last.pt');
      fs.writeFileSync(bestPath, 'SIMULATED_PYTORCH_BEST_CHECKPOINT', 'utf-8');
      fs.writeFileSync(lastPath, 'SIMULATED_PYTORCH_LAST_CHECKPOINT', 'utf-8');
      sendTrainingEvent({
        type: 'done',
        bestCheckpointPath: bestPath,
        lastCheckpointPath: lastPath,
        finalLoss: valLoss,
        finalAccuracy: valAccuracy,
      });
    }
  }, 150);
});

ipcMain.handle(
  'inference:run',
  async (_e, checkpointPath: string, sampleInput: string): Promise<InferenceResult> => {
    const status = await detectPython();
    if (!status.available || !status.hasTorch || !status.pythonCmd) {
      // Simulação de inferência quando PyTorch não está instalado
      const rows = sampleInput
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const count = Math.max(1, rows.length);
      return {
        predictions: Array.from({ length: count }, (_, idx) => ({
          index: idx,
          predicted: idx % 2 === 0 ? 'Classe 0' : 'Classe 1',
          confidence: Number((0.78 + Math.random() * 0.19).toFixed(3)),
        })),
        message: 'Inferência simulada concluída (PyTorch não detectado).',
      };
    }

    const scriptPath = backendScript('infer.py');
    return new Promise((resolve) => {
      execFile(
        status.pythonCmd!,
        [scriptPath, '--checkpoint', checkpointPath, '--input', sampleInput],
        (err, stdout, stderr) => {
          if (err) {
            resolve({
              predictions: [],
              message: stderr || err.message,
            });
            return;
          }
          try {
            resolve(JSON.parse(stdout) as InferenceResult);
          } catch {
            resolve({ predictions: [], message: stdout || 'Erro ao interpretar saída.' });
          }
        },
      );
    });
  },
);
