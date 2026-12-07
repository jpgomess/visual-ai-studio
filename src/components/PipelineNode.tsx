import { Handle, Position, type NodeProps } from '@xyflow/react';
import {
  Activity,
  ArrowRightCircle,
  Boxes,
  Database,
  GitMerge,
  Grid3x3,
  Layers,
  Minimize2,
  PlayCircle,
  Plus,
  Scissors,
  Sliders,
  Target,
} from 'lucide-react';
import type { NodeKind, PipelineNodeData } from '../types/pipeline';

const HEADER_COLORS: Record<NodeKind, string> = {
  input: '#0284c7',
  dataset: '#0284c7',
  preprocess: '#0ea5e9',
  dense: '#7c3aed',
  conv2d: '#0d9488',
  batchnorm: '#6366f1',
  dropout: '#ec4899',
  flatten: '#64748b',
  add: '#f97316',
  concat: '#eab308',
  output: '#d97706',
  model_ref: '#9333ea',
  trainer: '#059669',
};

function NodeIcon({ kind }: { kind: NodeKind }) {
  const props = { size: 13 };
  switch (kind) {
    case 'input':
      return <ArrowRightCircle {...props} />;
    case 'dataset':
      return <Database {...props} />;
    case 'preprocess':
      return <Sliders {...props} />;
    case 'dense':
      return <Layers {...props} />;
    case 'conv2d':
      return <Grid3x3 {...props} />;
    case 'batchnorm':
      return <Activity {...props} />;
    case 'dropout':
      return <Scissors {...props} />;
    case 'flatten':
      return <Minimize2 {...props} />;
    case 'add':
      return <Plus {...props} />;
    case 'concat':
      return <GitMerge {...props} />;
    case 'output':
      return <Target {...props} />;
    case 'model_ref':
      return <Boxes {...props} />;
    case 'trainer':
      return <PlayCircle {...props} />;
  }
}

function getSummaryLines(data: PipelineNodeData): string[] {
  switch (data.kind) {
    case 'input':
      return [`Shape entrada: [${data.shapeText}]`];
    case 'dataset':
      return [
        `Fonte: ${data.sourceType.toUpperCase()}`,
        `Tarefa: ${data.taskType === 'classification' ? 'Classificação' : 'Regressão'}`,
        `Split: ${Math.round(data.trainSplit * 100)}% treino`,
      ];
    case 'preprocess':
      return [
        data.normalize ? 'Normalize: Sim' : 'Normalize: Não',
        data.randomFlip ? 'Flip Horizontal: Sim' : 'Sem Flip',
      ];
    case 'dense':
      return [`${data.units} neurônios • ${data.activation.toUpperCase()}`];
    case 'conv2d':
      return [
        `${data.filters} filtros (${data.kernelSize}x${data.kernelSize})`,
        `Pool: ${data.poolSize}x${data.poolSize} • ${data.activation.toUpperCase()}`,
      ];
    case 'batchnorm':
      return [`BatchNorm ${data.mode.toUpperCase()}`];
    case 'dropout':
      return [`Rate: ${data.rate}`];
    case 'flatten':
      return ['Achata tensor para 1D'];
    case 'add':
      return ['Soma tensores (Skip Connection)'];
    case 'concat':
      return [`Concatena no eixo ${data.dim}`];
    case 'output':
      return [`${data.units} saídas • ${data.activation.toUpperCase()}`];
    case 'model_ref':
      return [
        data.modelName ? `Ref: ${data.modelName}` : 'Selecione um modelo',
        'Duplo-clique para abrir arquitetura',
      ];
    case 'trainer':
      return [
        `${data.optimizer.toUpperCase()} (lr=${data.learningRate})`,
        `${data.epochs} épocas • batch ${data.batchSize}`,
        `Loss: ${data.loss}`,
      ];
  }
}

export function PipelineNode({ data, selected }: NodeProps) {
  const nodeData = data as PipelineNodeData & {
    _shapeLabel?: string;
    _shapeError?: string;
  };
  const showTarget = nodeData.kind !== 'dataset' && nodeData.kind !== 'input';
  const showSource = nodeData.kind !== 'trainer';

  return (
    <div
      className={`pipeline-node ${selected ? 'selected' : ''} ${
        nodeData._shapeError ? 'has-error' : ''
      }`}
    >
      {showTarget && <Handle type="target" position={Position.Left} />}
      <div
        className="pipeline-node-header"
        style={{ background: HEADER_COLORS[nodeData.kind] }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <NodeIcon kind={nodeData.kind} />
          <span>{nodeData.label}</span>
        </div>
      </div>
      <div className="pipeline-node-body">
        {getSummaryLines(nodeData).map((line, i) => (
          <div key={i}>{line}</div>
        ))}
        {nodeData._shapeLabel && (
          <span className="shape-badge">{nodeData._shapeLabel}</span>
        )}
        {nodeData._shapeError && (
          <div className="shape-error">{nodeData._shapeError}</div>
        )}
      </div>
      {showSource && <Handle type="source" position={Position.Right} />}
    </div>
  );
}
