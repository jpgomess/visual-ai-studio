import type { NodeKind, PipelineNodeData } from '../types/pipeline';

const NODE_CATEGORY: Record<NodeKind, 'io' | 'conv' | 'activation' | 'pooling'> = {
  input: 'io',
  dataset: 'io',
  preprocess: 'io',
  dense: 'conv',
  conv2d: 'conv',
  flatten: 'conv',
  model_ref: 'conv',
  batchnorm: 'activation',
  dropout: 'activation',
  add: 'activation',
  concat: 'activation',
  replicate: 'activation',
  output: 'pooling',
  trainer: 'pooling',
};

const CATEGORY_COLORS = {
  io: 'var(--node-io)',
  conv: 'var(--node-conv)',
  activation: 'var(--node-activation)',
  pooling: 'var(--node-pooling)',
};

export const CATEGORY_DOT_COLORS = {
  io: '#1a1c20',
  conv: '#1e4d8c',
  activation: '#b54937',
  pooling: '#2d7a5e',
} as const;

export function nodeAccent(kind: NodeKind) {
  return CATEGORY_COLORS[NODE_CATEGORY[kind]];
}

export function nodeSpec(data: PipelineNodeData): string {
  switch (data.kind) {
    case 'input':
      return `[${data.shapeText}]`;
    case 'dataset':
      return data.sourceType.toUpperCase();
    case 'preprocess':
      return data.normalize ? 'norm' : 'raw';
    case 'dense':
      return `${data.units}u · ${data.activation}`;
    case 'conv2d':
      return `${data.filters}f · ${data.kernelSize}×${data.kernelSize}`;
    case 'batchnorm':
      return data.mode.toUpperCase();
    case 'dropout':
      return `p=${data.rate}`;
    case 'flatten':
      return '→ 1D';
    case 'add':
      return 'skip';
    case 'concat':
      return `dim ${data.dim}`;
    case 'output':
      return `${data.units} out`;
    case 'model_ref':
      return data.modelName || 'ref';
    case 'replicate':
      return `${data.outputs}× out`;
    case 'trainer':
      return `${data.epochs} ep · bs ${data.batchSize}`;
  }
}
