import { contextBridge, ipcRenderer } from 'electron';
import type {
  FlowDocument,
  FlowKind,
  InferenceResult,
  PipelineSpec,
  ProjectEntry,
  ProjectTreeItem,
  PythonStatus,
  RunRecord,
  TrainingEvent,
} from '../src/types/pipeline';

contextBridge.exposeInMainWorld('electronAPI', {
  selectCsvFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:selectCsv'),
  selectFolder: (title?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:selectFolder', title),
  saveModelFile: (defaultPath: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:saveModel', defaultPath),
  savePythonFile: (defaultName: string, content: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:savePython', defaultName, content),
  checkPython: (): Promise<PythonStatus> => ipcRenderer.invoke('python:check'),

  getRecentProjects: (): Promise<ProjectEntry[]> => ipcRenderer.invoke('project:recent'),
  createProject: (parentDir: string, name: string): Promise<ProjectEntry> =>
    ipcRenderer.invoke('project:create', parentDir, name),
  openProject: (projectPath: string): Promise<{ project: ProjectEntry; tree: ProjectTreeItem[] }> =>
    ipcRenderer.invoke('project:open', projectPath),
  createFolder: (
    projectPath: string,
    parentRel: string,
    folderName: string,
  ): Promise<ProjectTreeItem[]> =>
    ipcRenderer.invoke('project:createFolder', projectPath, parentRel, folderName),
  createFlow: (
    projectPath: string,
    parentRel: string,
    name: string,
    kind: FlowKind,
  ): Promise<{ relativePath: string; doc: FlowDocument; tree: ProjectTreeItem[] }> =>
    ipcRenderer.invoke('project:createFlow', projectPath, parentRel, name, kind),
  readFlow: (projectPath: string, relativePath: string): Promise<FlowDocument> =>
    ipcRenderer.invoke('project:readFlow', projectPath, relativePath),
  saveFlow: (projectPath: string, relativePath: string, doc: FlowDocument): Promise<void> =>
    ipcRenderer.invoke('project:saveFlow', projectPath, relativePath, doc),

  openFlowWindow: (
    projectPath: string,
    flowRelativePath: string,
    flowName: string,
  ): Promise<{ success: boolean }> =>
    ipcRenderer.invoke('flow:open', projectPath, flowRelativePath, flowName),

  listRuns: (projectPath: string, flowRelativePath?: string): Promise<RunRecord[]> =>
    ipcRenderer.invoke('runs:list', projectPath, flowRelativePath),
  saveRun: (projectPath: string, run: RunRecord): Promise<void> =>
    ipcRenderer.invoke('runs:save', projectPath, run),

  startTraining: (spec: PipelineSpec): Promise<void> => ipcRenderer.invoke('training:start', spec),
  stopTraining: (): Promise<void> => ipcRenderer.invoke('training:stop'),
  runInference: (checkpointPath: string, sampleCsvOrFeatures: string): Promise<InferenceResult> =>
    ipcRenderer.invoke('inference:run', checkpointPath, sampleCsvOrFeatures),
  onTrainingEvent: (callback: (event: TrainingEvent) => void): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: TrainingEvent) => callback(data);
    ipcRenderer.on('training:event', listener);
    return () => ipcRenderer.removeListener('training:event', listener);
  },
});
