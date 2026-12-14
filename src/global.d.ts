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
} from './types/pipeline';

declare global {
  interface Window {
    electronAPI?: {
      selectCsvFile: () => Promise<string | null>;
      selectFolder: (title?: string) => Promise<string | null>;
      saveModelFile: (defaultPath: string) => Promise<string | null>;
      savePythonFile: (defaultName: string, content: string) => Promise<string | null>;
      checkPython: () => Promise<PythonStatus>;

      getRecentProjects: () => Promise<ProjectEntry[]>;
      createProject: (parentDir: string, name: string) => Promise<ProjectEntry>;
      openProject: (
        projectPath: string,
      ) => Promise<{ project: ProjectEntry; tree: ProjectTreeItem[] }>;
      createFolder: (
        projectPath: string,
        parentRel: string,
        folderName: string,
      ) => Promise<ProjectTreeItem[]>;
      createFlow: (
        projectPath: string,
        parentRel: string,
        name: string,
        kind: FlowKind,
      ) => Promise<{ relativePath: string; doc: FlowDocument; tree: ProjectTreeItem[] }>;
      readFlow: (projectPath: string, relativePath: string) => Promise<FlowDocument>;
      saveFlow: (projectPath: string, relativePath: string, doc: FlowDocument) => Promise<void>;

      openFlowWindow: (
        projectPath: string,
        flowRelativePath: string,
        flowName: string,
      ) => Promise<{ success: boolean }>;

      listRuns: (projectPath: string, flowRelativePath?: string) => Promise<RunRecord[]>;
      saveRun: (projectPath: string, run: RunRecord) => Promise<void>;

      startTraining: (spec: PipelineSpec) => Promise<void>;
      stopTraining: () => Promise<void>;
      runInference: (checkpointPath: string, sampleInput: string) => Promise<InferenceResult>;
      onTrainingEvent: (callback: (event: TrainingEvent) => void) => () => void;
    };
  }
}

export {};
