import { Download } from 'lucide-react';
import type { TrainingEpochEvent } from '../types/pipeline';

interface TrainingPanelProps {
  isTraining: boolean;
  epochs: TrainingEpochEvent[];
  logs: string[];
  exportedModelPath: string | null;
  onExportModel: () => void;
}

function MiniChart({
  values,
  color,
  maxVal,
}: {
  values: number[];
  color: string;
  maxVal?: number;
}) {
  if (values.length < 2) {
    return (
      <div
        style={{
          height: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--muted)',
          fontSize: 11,
          background: 'var(--bg)',
          borderRadius: 6,
          border: '1px solid var(--border)',
        }}
      >
        Aguardando métricas...
      </div>
    );
  }

  const width = 280;
  const height = 64;
  const max = maxVal ?? Math.max(...values, 0.01);
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - Math.min(1, Math.max(0, v / max)) * (height - 8) - 4;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{
        width: '100%',
        height: 64,
        background: 'var(--bg)',
        borderRadius: 6,
        border: '1px solid var(--border)',
      }}
    >
      <polyline fill="none" stroke={color} strokeWidth="2" points={points} />
    </svg>
  );
}

export function TrainingPanel({
  isTraining,
  epochs,
  logs,
  exportedModelPath,
  onExportModel,
}: TrainingPanelProps) {
  const latest = epochs[epochs.length - 1];

  return (
    <div className="training-section">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="sidebar-title" style={{ margin: 0 }}>
          Treinamento & Métricas
        </div>
        {latest && (
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            Época {latest.epoch}/{latest.totalEpochs}
          </span>
        )}
      </div>

      <div className="metrics-grid">
        <div className="metric-card">
          <span>Loss (Val)</span>
          <strong>{latest ? latest.valLoss.toFixed(4) : '—'}</strong>
        </div>
        <div className="metric-card">
          <span>Acurácia (Val)</span>
          <strong>{latest ? `${(latest.valAccuracy * 100).toFixed(1)}%` : '—'}</strong>
        </div>
      </div>

      <div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>Loss por Época</div>
        <MiniChart values={epochs.map((e) => e.valLoss)} color="#f59e0b" />
      </div>

      <div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>
          Acurácia por Época
        </div>
        <MiniChart values={epochs.map((e) => e.valAccuracy)} color="#10b981" maxVal={1} />
      </div>

      {exportedModelPath && !isTraining && (
        <button
          className="btn btn-success"
          onClick={onExportModel}
          style={{ width: '100%', justifyContent: 'center' }}
        >
          <Download size={14} />
          Exportar Modelo (.pt)
        </button>
      )}

      <div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>Logs</div>
        <div className="log-box">
          {logs.length === 0 ? 'Pronto para treinar.' : logs.join('\n')}
        </div>
      </div>
    </div>
  );
}
