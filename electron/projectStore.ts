import { app } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import type {
  FlowDocument,
  FlowKind,
  ProjectEntry,
  ProjectTreeItem,
  RunRecord,
} from '../src/types/pipeline';

function getRecentFile(): string {
  return path.join(app.getPath('userData'), 'recent-projects.json');
}

const PROJECTS_ROOT = 'projetos';
const LEGACY_WORKAREAS_ROOT = 'workareas';

function rewriteLegacyFlowRefs(dir: string): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      rewriteLegacyFlowRefs(full);
      continue;
    }
    if (!entry.name.endsWith('.model.vai.json') && !entry.name.endsWith('.train.vai.json')) {
      continue;
    }
    const raw = fs.readFileSync(full, 'utf-8');
    if (!raw.includes(`${LEGACY_WORKAREAS_ROOT}/`)) continue;
    fs.writeFileSync(
      full,
      raw.split(`${LEGACY_WORKAREAS_ROOT}/`).join(`${PROJECTS_ROOT}/`),
      'utf-8',
    );
  }
}

// Rename the old `workareas/` root to `projetos/` so older projects keep opening.
function migrateLegacyWorkAreas(projectPath: string): void {
  const legacy = path.join(projectPath, LEGACY_WORKAREAS_ROOT);
  const modern = path.join(projectPath, PROJECTS_ROOT);
  if (!fs.existsSync(legacy)) return;
  if (fs.existsSync(modern)) return;
  fs.renameSync(legacy, modern);
  rewriteLegacyFlowRefs(modern);
}

export function getRecentProjects(): ProjectEntry[] {
  const file = getRecentFile();
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as ProjectEntry[];
    return raw.filter((p) => fs.existsSync(p.path));
  } catch {
    return [];
  }
}

export function touchRecentProject(name: string, projectPath: string): ProjectEntry[] {
  const list = getRecentProjects().filter((p) => p.path !== projectPath);
  const updated: ProjectEntry[] = [
    { name, path: projectPath, lastOpenedAt: new Date().toISOString() },
    ...list,
  ].slice(0, 12);
  fs.mkdirSync(path.dirname(getRecentFile()), { recursive: true });
  fs.writeFileSync(getRecentFile(), JSON.stringify(updated, null, 2), 'utf-8');
  return updated;
}

export function createDefaultFlowDocument(name: string, kind: FlowKind): FlowDocument {
  const id = `flow-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  if (kind === 'model') {
    return {
      id,
      name,
      kind: 'model',
      updatedAt: new Date().toISOString(),
      nodes: [
        {
          id: 'm-in',
          type: 'pipeline',
          position: { x: 60, y: 180 },
          data: { kind: 'input', label: 'Input', shapeText: '8' },
        },
        {
          id: 'm-d1',
          type: 'pipeline',
          position: { x: 300, y: 180 },
          data: { kind: 'dense', label: 'Dense (64)', units: 64, activation: 'relu', dropout: 0.1 },
        },
        {
          id: 'm-d2',
          type: 'pipeline',
          position: { x: 540, y: 180 },
          data: { kind: 'dense', label: 'Dense (32)', units: 32, activation: 'relu', dropout: 0 },
        },
        {
          id: 'm-out',
          type: 'pipeline',
          position: { x: 780, y: 180 },
          data: { kind: 'output', label: 'Output', units: 2, activation: 'none' },
        },
      ],
      edges: [
        { id: 'me1', source: 'm-in', target: 'm-d1', animated: true },
        { id: 'me2', source: 'm-d1', target: 'm-d2', animated: true },
        { id: 'me3', source: 'm-d2', target: 'm-out', animated: true },
      ],
    };
  }

  return {
    id,
    name,
    kind: 'training',
    updatedAt: new Date().toISOString(),
    nodes: [
      {
        id: 't-ds',
        type: 'pipeline',
        position: { x: 60, y: 180 },
        data: {
          kind: 'dataset',
          label: 'Dataset',
          sourceType: 'synthetic',
          filePath: '',
          targetColumn: 'target',
          taskType: 'classification',
          trainSplit: 0.8,
          imageSize: 64,
          numFeatures: 8,
          numClasses: 2,
        },
      },
      {
        id: 't-d1',
        type: 'pipeline',
        position: { x: 330, y: 180 },
        data: { kind: 'dense', label: 'Dense (64)', units: 64, activation: 'relu', dropout: 0.1 },
      },
      {
        id: 't-out',
        type: 'pipeline',
        position: { x: 600, y: 180 },
        data: { kind: 'output', label: 'Output', units: 2, activation: 'none' },
      },
      {
        id: 't-tr',
        type: 'pipeline',
        position: { x: 860, y: 180 },
        data: {
          kind: 'trainer',
          label: 'Trainer',
          optimizer: 'adam',
          learningRate: 0.001,
          scheduler: 'none',
          epochs: 15,
          batchSize: 32,
          loss: 'cross_entropy',
          earlyStoppingPatience: 0,
          device: 'auto',
        },
      },
    ],
    edges: [
      { id: 'te1', source: 't-ds', target: 't-d1', animated: true },
      { id: 'te2', source: 't-d1', target: 't-out', animated: true },
      { id: 'te3', source: 't-out', target: 't-tr', animated: true },
    ],
  };
}

function ensureWorkAreaScaffold(projectPath: string, workAreaName: string) {
  const waRoot = path.join(projectPath, PROJECTS_ROOT, workAreaName);
  fs.mkdirSync(path.join(waRoot, 'models'), { recursive: true });
  fs.mkdirSync(path.join(waRoot, 'jobs'), { recursive: true });
  fs.mkdirSync(path.join(waRoot, 'datasets'), { recursive: true });
}

export function createProject(parentDir: string, name: string): ProjectEntry {
  const safeName = name.trim() || 'NovoProjetoAI';
  const projectPath = path.join(parentDir, safeName);
  fs.mkdirSync(path.join(projectPath, 'shared', 'models'), { recursive: true });
  fs.mkdirSync(path.join(projectPath, 'runs'), { recursive: true });
  ensureWorkAreaScaffold(projectPath, 'Experimentos_Base');

  fs.writeFileSync(
    path.join(projectPath, 'project.vai.json'),
    JSON.stringify({ name: safeName, createdAt: new Date().toISOString() }, null, 2),
    'utf-8',
  );

  const modelDoc = createDefaultFlowDocument('MLP_Base', 'model');
  fs.writeFileSync(
    path.join(projectPath, PROJECTS_ROOT, 'Experimentos_Base', 'models', 'MLP_Base.model.vai.json'),
    JSON.stringify(modelDoc, null, 2),
    'utf-8',
  );

  const trainDoc: FlowDocument = {
    id: `flow-${Date.now() + 1}`,
    name: 'Treino_Inicial',
    kind: 'training',
    updatedAt: new Date().toISOString(),
    nodes: [
      {
        id: 't-ds',
        type: 'pipeline',
        position: { x: 60, y: 180 },
        data: {
          kind: 'dataset',
          label: 'Dataset',
          sourceType: 'synthetic',
          filePath: '',
          targetColumn: 'target',
          taskType: 'classification',
          trainSplit: 0.8,
          imageSize: 64,
          numFeatures: 8,
          numClasses: 2,
        },
      },
      {
        id: 't-mod',
        type: 'pipeline',
        position: { x: 350, y: 180 },
        data: {
          kind: 'model_ref',
          label: 'Modelo: MLP_Base',
          modelRelativePath: `${PROJECTS_ROOT}/Experimentos_Base/models/MLP_Base.model.vai.json`,
          modelName: 'MLP_Base',
        },
      },
      {
        id: 't-tr',
        type: 'pipeline',
        position: { x: 640, y: 180 },
        data: {
          kind: 'trainer',
          label: 'Trainer',
          optimizer: 'adam',
          learningRate: 0.001,
          scheduler: 'none',
          epochs: 15,
          batchSize: 32,
          loss: 'cross_entropy',
          earlyStoppingPatience: 0,
          device: 'auto',
        },
      },
    ],
    edges: [
      { id: 'te1', source: 't-ds', target: 't-mod', animated: true },
      { id: 'te2', source: 't-mod', target: 't-tr', animated: true },
    ],
  };
  fs.writeFileSync(
    path.join(
      projectPath,
      PROJECTS_ROOT,
      'Experimentos_Base',
      'jobs',
      'Treino_Inicial.train.vai.json',
    ),
    JSON.stringify(trainDoc, null, 2),
    'utf-8',
  );

  touchRecentProject(safeName, projectPath);
  return { name: safeName, path: projectPath, lastOpenedAt: new Date().toISOString() };
}

export function openProject(projectPath: string): {
  project: ProjectEntry;
  tree: ProjectTreeItem[];
} {
  const metaFile = path.join(projectPath, 'project.vai.json');
  let name = path.basename(projectPath);
  if (fs.existsSync(metaFile)) {
    try {
      const meta = JSON.parse(fs.readFileSync(metaFile, 'utf-8')) as { name?: string };
      if (meta.name) name = meta.name;
    } catch {
      // ignore
    }
  } else {
    fs.mkdirSync(path.join(projectPath, 'shared', 'models'), { recursive: true });
    fs.mkdirSync(path.join(projectPath, 'runs'), { recursive: true });
    ensureWorkAreaScaffold(projectPath, 'Experimentos_Base');
    fs.writeFileSync(
      metaFile,
      JSON.stringify({ name, createdAt: new Date().toISOString() }, null, 2),
      'utf-8',
    );
  }
  migrateLegacyWorkAreas(projectPath);
  touchRecentProject(name, projectPath);
  return {
    project: { name, path: projectPath, lastOpenedAt: new Date().toISOString() },
    tree: scanProjectTree(projectPath),
  };
}

export function scanProjectTree(projectPath: string, currentRel = ''): ProjectTreeItem[] {
  const fullDir = path.join(projectPath, currentRel);
  if (!fs.existsSync(fullDir)) return [];

  const entries = fs.readdirSync(fullDir, { withFileTypes: true });
  const items: ProjectTreeItem[] = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'runs' || entry.name === 'project.vai.json') {
      continue;
    }
    const rel = currentRel ? `${currentRel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      items.push({
        name: entry.name,
        relativePath: rel,
        type: 'folder',
        children: scanProjectTree(projectPath, rel),
      });
    } else if (entry.name.endsWith('.model.vai.json')) {
      items.push({
        name: entry.name.replace('.model.vai.json', ''),
        relativePath: rel,
        type: 'model',
      });
    } else if (entry.name.endsWith('.train.vai.json')) {
      items.push({
        name: entry.name.replace('.train.vai.json', ''),
        relativePath: rel,
        type: 'training',
      });
    }
  }

  return items.sort((a, b) => {
    if (a.type === 'folder' && b.type !== 'folder') return -1;
    if (a.type !== 'folder' && b.type === 'folder') return 1;
    return a.name.localeCompare(b.name);
  });
}

export function createFolder(
  projectPath: string,
  parentRel: string,
  folderName: string,
): ProjectTreeItem[] {
  const target = path.join(projectPath, parentRel, folderName.trim());
  fs.mkdirSync(target, { recursive: true });
  // Se estiver criando uma workarea sob 'projetos', cria subpastas models/jobs/datasets
  if (parentRel === PROJECTS_ROOT || parentRel === LEGACY_WORKAREAS_ROOT) {
    ensureWorkAreaScaffold(projectPath, folderName.trim());
  }
  return scanProjectTree(projectPath);
}

export function createFlow(
  projectPath: string,
  parentRel: string,
  name: string,
  kind: FlowKind,
): { relativePath: string; doc: FlowDocument; tree: ProjectTreeItem[] } {
  const cleanName = name.trim().replace(/[<>:"/\\|?*]/g, '_') || 'NovoFluxo';
  const ext = kind === 'model' ? '.model.vai.json' : '.train.vai.json';
  const rel = parentRel ? `${parentRel}/${cleanName}${ext}` : `${cleanName}${ext}`;
  const full = path.join(projectPath, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const doc = createDefaultFlowDocument(cleanName, kind);
  fs.writeFileSync(full, JSON.stringify(doc, null, 2), 'utf-8');
  return { relativePath: rel, doc, tree: scanProjectTree(projectPath) };
}

export function readFlow(projectPath: string, relativePath: string): FlowDocument {
  const full = path.join(projectPath, relativePath);
  return JSON.parse(fs.readFileSync(full, 'utf-8')) as FlowDocument;
}

export function saveFlow(projectPath: string, relativePath: string, doc: FlowDocument): void {
  const full = path.join(projectPath, relativePath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const updated: FlowDocument = { ...doc, updatedAt: new Date().toISOString() };
  fs.writeFileSync(full, JSON.stringify(updated, null, 2), 'utf-8');
}

export function saveRunRecord(projectPath: string, run: RunRecord): void {
  const runDir = path.join(projectPath, 'runs', run.id);
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'run.json'), JSON.stringify(run, null, 2), 'utf-8');
}

export function listRuns(projectPath: string, flowRelativePath?: string): RunRecord[] {
  const runsRoot = path.join(projectPath, 'runs');
  if (!fs.existsSync(runsRoot)) return [];

  const records: RunRecord[] = [];
  for (const dir of fs.readdirSync(runsRoot, { withFileTypes: true })) {
    if (!dir.isDirectory()) continue;
    const runFile = path.join(runsRoot, dir.name, 'run.json');
    if (!fs.existsSync(runFile)) continue;
    try {
      const rec = JSON.parse(fs.readFileSync(runFile, 'utf-8')) as RunRecord;
      if (!flowRelativePath || rec.flowRelativePath === flowRelativePath) {
        records.push(rec);
      }
    } catch {
      // ignore corrupted run
    }
  }

  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
