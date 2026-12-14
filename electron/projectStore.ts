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

const LEGACY_WORKAREAS_ROOT = 'workareas';
const LEGACY_PROJECTS_ROOT = 'projetos';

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
    if (!raw.includes(`${LEGACY_WORKAREAS_ROOT}/`) && !raw.includes(`${LEGACY_PROJECTS_ROOT}/`))
      continue;
    fs.writeFileSync(
      full,
      raw.split(`${LEGACY_WORKAREAS_ROOT}/`).join('').split(`${LEGACY_PROJECTS_ROOT}/`).join(''),
      'utf-8',
    );
  }
}

// Rename the old `workareas/` or `projetos/` root so older projects keep opening.
function migrateLegacyWorkAreas(projectPath: string): void {
  const legacyWorkareas = path.join(projectPath, LEGACY_WORKAREAS_ROOT);
  const legacyProjetos = path.join(projectPath, LEGACY_PROJECTS_ROOT);
  if (!fs.existsSync(legacyWorkareas) && !fs.existsSync(legacyProjetos)) return;
  if (fs.existsSync(path.join(projectPath, 'models'))) return;
  if (fs.existsSync(legacyWorkareas)) {
    fs.renameSync(legacyWorkareas, path.join(projectPath, 'models'));
  }
  if (fs.existsSync(legacyProjetos)) {
    // Could be multiple workareas; merge models/jobs/datasets from each
    for (const wa of fs.readdirSync(legacyProjetos, { withFileTypes: true })) {
      if (!wa.isDirectory()) continue;
      const waPath = path.join(legacyProjetos, wa.name);
      for (const sub of ['models', 'jobs', 'datasets']) {
        const src = path.join(waPath, sub);
        const dst = path.join(projectPath, sub);
        if (fs.existsSync(src)) {
          fs.mkdirSync(dst, { recursive: true });
          for (const file of fs.readdirSync(src)) {
            fs.copyFileSync(path.join(src, file), path.join(dst, file));
          }
        }
      }
    }
    fs.rmSync(legacyProjetos, { recursive: true, force: true });
  }
  rewriteLegacyFlowRefs(projectPath);
}

function ensureProjectScaffold(projectPath: string): void {
  fs.mkdirSync(path.join(projectPath, 'models'), { recursive: true });
  fs.mkdirSync(path.join(projectPath, 'jobs'), { recursive: true });
  fs.mkdirSync(path.join(projectPath, 'datasets'), { recursive: true });
  fs.mkdirSync(path.join(projectPath, 'shared', 'models'), { recursive: true });
  fs.mkdirSync(path.join(projectPath, 'runs'), { recursive: true });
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
  // Return blank whiteboard - user builds from scratch
  return {
    id,
    name,
    kind,
    updatedAt: new Date().toISOString(),
    nodes: [],
    edges: [],
  };
}

export function createProject(parentDir: string, name: string): ProjectEntry {
  const safeName = name.trim() || 'NovoProjetoAI';
  const projectPath = path.join(parentDir, safeName);
  ensureProjectScaffold(projectPath);

  fs.writeFileSync(
    path.join(projectPath, 'project.vai.json'),
    JSON.stringify({ name: safeName, createdAt: new Date().toISOString() }, null, 2),
    'utf-8',
  );

  // Create blank model
  const modelDoc = createDefaultFlowDocument('MLP_Base', 'model');
  fs.writeFileSync(
    path.join(projectPath, 'models', 'MLP_Base.model.vai.json'),
    JSON.stringify(modelDoc, null, 2),
    'utf-8',
  );

  // Create blank training job
  const trainDoc = createDefaultFlowDocument('Treino_Inicial', 'training');
  fs.writeFileSync(
    path.join(projectPath, 'jobs', 'Treino_Inicial.train.vai.json'),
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
    ensureProjectScaffold(projectPath);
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
    if (
      entry.name.startsWith('.') ||
      entry.name === 'runs' ||
      entry.name === 'project.vai.json' ||
      entry.name === 'shared'
    ) {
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
