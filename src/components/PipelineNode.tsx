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
    case 'replicate':
      return [`${data.outputs} saídas`];
  }
}

function getSourceHandleCount(data: PipelineNodeData): number {
  if (data.kind === 'replicate') {
    return (data as any).outputs ?? 2;
  }
  // Most nodes have 1 output, except trainer (0) and input/dataset (1)
  if (data.kind === 'trainer') return 0;
  return 1;
}

function getHandleStyle(count: number, index: number): React.CSSProperties {
  if (count <= 1) return { left: '50%', transform: 'translateX(-50%)' };
  if (count === 2) {
    const positions = [40, 60];
    return { left: `${positions[index]}%`, transform: 'translateX(-50%)' };
  }
  if (count === 3) {
    const positions = [30, 50, 70];
    return { left: `${positions[index]}%`, transform: 'translateX(-50%)' };
  }
  // 4+ handles: equal spacing from 10% to 90%
  const firstPos = 10;
  const lastPos = 90;
  const step = (lastPos - firstPos) / (count - 1);
  const left = firstPos + index * step;
  return { left: `${left}%`, transform: 'translateX(-50%)' };
}

export function PipelineNode({ data, selected }: NodeProps) {
  const nodeData = data as PipelineNodeData & {
    _shapeLabel?: string;
    _shapeError?: string;
  };
  const showTarget = nodeData.kind !== 'dataset' && nodeData.kind !== 'input';
  const sourceHandleCount = getSourceHandleCount(nodeData);
  const displayTitle = nodeData.kind === 'replicate' ? 'Replicate' : nodeData.label;

  return (
    <div
      className={`pipeline-node ${selected ? 'selected' : ''} ${nodeData._shapeError ? 'has-error' : ''} ${nodeData.enabled === false ? 'node-disabled' : ''}`}
      style={{ position: 'relative' }}
    >
      {showTarget && <Handle type="target" position={Position.Top} />}
      <div className="pipeline-node-header" style={{ background: nodeAccent(nodeData.kind) }}>
        <span className="pipeline-node-title">
          <NodeIcon kind={nodeData.kind} />
          <span>{displayTitle}</span>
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
      {sourceHandleCount > 0 && (
        <div
          className="pipeline-node-handles"
          style={{
            position: 'absolute',
            bottom: -4,
            left: 0,
            right: 0,
            display: 'flex',
            justifyContent: 'space-between',
            padding: '0 8px',
            pointerEvents: 'none',
          }}
        >
          {Array.from({ length: sourceHandleCount }, (_, i) => (
            <Handle
              key={`source-${i}`}
              type="source"
              position={Position.Bottom}
              id={sourceHandleCount > 1 ? `out-${i}` : undefined}
              style={{ ...getHandleStyle(sourceHandleCount, i), pointerEvents: 'auto' }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
