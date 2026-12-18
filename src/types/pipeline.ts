export type FlowKind = 'model' | 'training';

export type NodeKind =
  | 'input'
  | 'dataset'
  | 'preprocess'
  | 'dense'
  | 'conv2d'
  | 'batchnorm'
  | 'dropout'
  | 'flatten'
  | 'add'
  | 'concat'
  | 'output'
  | 'model_ref'
  | 'trainer'
  | 'replicate';

export type ActivationType = 'relu' | 'gelu' | 'silu' | 'sigmoid' | 'tanh' | 'softmax' | 'none';

export interface InputNodeData extends Record<string, unknown> {
  kind: 'input';
  label: string;
  shapeText: string; // e.g. "8" or "3, 64, 64"
}

export interface DatasetNodeData extends Record<string, unknown> {
  kind: 'dataset';
  label: string;
  sourceType: 'csv' | 'images' | 'synthetic';
  filePath: string;
  targetColumn: string;
  taskType: 'classification' | 'regression';
  trainSplit: number;
  imageSize: number;
  numFeatures: number;
  numClasses: number;
}

export interface PreprocessNodeData extends Record<string, unknown> {
  kind: 'preprocess';
  label: string;
  normalize: boolean;
  randomFlip: boolean;
  randomRotation: number;
}

export interface DenseNodeData extends Record<string, unknown> {
  kind: 'dense';
  label: string;
  units: number;
  activation: ActivationType;
  dropout: number;
}

export interface Conv2dNodeData extends Record<string, unknown> {
  kind: 'conv2d';
  label: string;
  filters: number;
  kernelSize: number;
  stride: number;
  padding: number;
  activation: ActivationType;
  poolSize: number;
}

export interface BatchNormNodeData extends Record<string, unknown> {
  kind: 'batchnorm';
  label: string;
  mode: '1d' | '2d';
}

export interface DropoutNodeData extends Record<string, unknown> {
  kind: 'dropout';
  label: string;
  rate: number;
}

export interface FlattenNodeData extends Record<string, unknown> {
  kind: 'flatten';
  label: string;
}

export interface AddNodeData extends Record<string, unknown> {
  kind: 'add';
  label: string;
}

export interface ConcatNodeData extends Record<string, unknown> {
  kind: 'concat';
  label: string;
  dim: number;
}

export interface OutputNodeData extends Record<string, unknown> {
  kind: 'output';
  label: string;
  units: number;
  activation: ActivationType;
}

export interface ModelRefNodeData extends Record<string, unknown> {
  kind: 'model_ref';
  label: string;
  modelRelativePath: string;
  modelName: string;
}

export interface TrainerNodeData extends Record<string, unknown> {
  kind: 'trainer';
  label: string;
  optimizer: 'adam' | 'adamw' | 'sgd';
  learningRate: number;
  scheduler: 'none' | 'cosine' | 'step';
  epochs: number;
  batchSize: number;
  loss: 'cross_entropy' | 'mse';
  earlyStoppingPatience: number;
  device: 'auto' | 'cpu' | 'cuda';
}

export interface ReplicateNodeData extends Record<string, unknown> {
  kind: 'replicate';
  label: string;
  outputs: number; // number of output handles (1-8)
}

export type PipelineNodeData = (
  | InputNodeData
  | DatasetNodeData
  | PreprocessNodeData
  | DenseNodeData
  | Conv2dNodeData
  | BatchNormNodeData
  | DropoutNodeData
  | FlattenNodeData
  | AddNodeData
  | ConcatNodeData
  | OutputNodeData
  | ModelRefNodeData
  | TrainerNodeData
  | ReplicateNodeData
) & {
  /**
   * Disabled nodes stay visible (dimmed) and keep their edges in the canvas,
   * but are bypassed in shape inference, codegen and training specs:
   * enabled predecessors connect directly to enabled successors.
   * ADR/workflow: see `src/utils/effectiveGraph.ts`.
   */
  enabled?: boolean;
};

export interface FlowNode {
  id: string;
  type: 'pipeline';
  position: { x: number; y: number };
  data: PipelineNodeData;
}

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  animated?: boolean;
}

export interface FlowDocument {
  id: string;
  name: string;
  kind: FlowKind;
  nodes: FlowNode[];
  edges: FlowEdge[];
  updatedAt: string;
}

export interface ProjectEntry {
  name: string;
  path: string;
  lastOpenedAt: string;
}

export interface ProjectTreeItem {
  name: string;
  relativePath: string;
  type: 'folder' | 'model' | 'training';
  children?: ProjectTreeItem[];
}

export interface RunRecord {
  id: string;
  flowRelativePath: string;
  flowName: string;
  createdAt: string;
  durationMs: number;
  status: 'running' | 'completed' | 'failed' | 'stopped';
  epochs: TrainingEpochEvent[];
  logs: string[];
  finalLoss: number | null;
  finalAccuracy: number | null;
  bestCheckpointPath: string | null;
  lastCheckpointPath: string | null;
  snapshot: {
    nodes: FlowNode[];
    edges: FlowEdge[];
    resolvedModel?: FlowDocument | null;
  };
}

export interface PipelineSpec {
  projectPath: string;
  flowRelativePath: string;
  flowName: string;
  runId: string;
  outputDir: string;
  nodes: Array<{
    id: string;
    data: PipelineNodeData;
  }>;
  edges: Array<{
    source: string;
    target: string;
    targetHandle?: string | null;
  }>;
  resolvedModels: Record<
    string,
    {
      name: string;
      nodes: Array<{ id: string; data: PipelineNodeData }>;
      edges: Array<{ source: string; target: string; targetHandle?: string | null }>;
    }
  >;
}

export interface TrainingEpochEvent {
  type: 'epoch';
  epoch: number;
  totalEpochs: number;
  loss: number;
  accuracy: number;
  valLoss: number;
  valAccuracy: number;
}

export interface TrainingLogEvent {
  type: 'log';
  message: string;
}

export interface TrainingDoneEvent {
  type: 'done';
  bestCheckpointPath: string;
  lastCheckpointPath: string;
  finalLoss: number;
  finalAccuracy: number;
}

export interface TrainingErrorEvent {
  type: 'error';
  message: string;
}

export type TrainingEvent =
  TrainingEpochEvent | TrainingLogEvent | TrainingDoneEvent | TrainingErrorEvent;

export interface PythonStatus {
  available: boolean;
  pythonCmd: string | null;
  hasTorch: boolean;
  message: string;
}

export interface InferenceResult {
  predictions: Array<{
    index: number;
    predicted: string | number;
    confidence?: number;
  }>;
  message: string;
}
