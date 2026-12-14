import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { PipelineNodeData } from '../types/pipeline';
import { NodeIcon } from './NodeIcon';
import { nodeAccent, nodeSpec } from './nodeVisuals';

function getSummaryLines(data: PipelineNodeData): string[] {
  switch (data.kind) {
    case 'input':
      return ['Entrada da arquitetura'];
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
      {showTarget && <Handle type="target" position={Position.Top} />}
      <div className="pipeline-node-header" style={{ background: nodeAccent(nodeData.kind) }}>
        <span className="pipeline-node-title">
          <NodeIcon kind={nodeData.kind} />
          <span>{nodeData.label}</span>
        </span>
        <span className="pipeline-node-spec">{nodeSpec(nodeData)}</span>
      </div>
      <div className="pipeline-node-body">
        <div className="pipeline-node-rows">
          {getSummaryLines(nodeData).map((line, i) => (
            <div key={i}>{line}</div>
          ))}
          {nodeData._shapeError && <div className="shape-error">{nodeData._shapeError}</div>}
        </div>
        {nodeData._shapeLabel && (
          <span className="pipeline-node-shape">[{nodeData._shapeLabel}]</span>
        )}
      </div>
      {showSource && <Handle type="source" position={Position.Bottom} />}
    </div>
  );
}
