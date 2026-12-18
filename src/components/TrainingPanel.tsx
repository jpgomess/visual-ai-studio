import { Download } from 'lucide-react';
import type { RunRecord, TrainingEpochEvent } from '../types/pipeline';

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

export function TrainingCurves({ epochs }: { epochs: TrainingEpochEvent[] }) {
  const latest = epochs[epochs.length - 1];

  return (
    <div className="training-section">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div className="sidebar-title" style={{ margin: 0 }}>
          Progresso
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
        <MiniChart values={epochs.map((e) => e.valLoss)} color="#8c5000" />
      </div>

      <div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>
          Acurácia por Época
        </div>
        <MiniChart values={epochs.map((e) => e.valAccuracy)} color="#2d7a5e" maxVal={1} />
      </div>
    </div>
  );
}

export function TrainingLogs({ logs }: { logs: string[] }) {
  return (
    <div>
      <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>Logs</div>
      <div className="log-box">{logs.length === 0 ? 'Pronto para treinar.' : logs.join('\n')}</div>
    </div>
  );
}

export function RunCompareChart({
  runs,
  metric,
}: {
  runs: RunRecord[];
  metric: 'valLoss' | 'valAccuracy';
}) {
  const colors = ['#00366f', '#2d7a5e', '#8c5000'];
  const width = 400;
  const height = 130;

  const allVals = runs.flatMap((r) => r.epochs.map((e) => e[metric]));
  if (allVals.length === 0) {
    return (
      <div
        style={{
          height,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          borderRadius: 8,
          color: 'var(--muted)',
          fontSize: 12,
        }}
      >
        Selecione Runs para comparar
      </div>
    );
  }

  const max = metric === 'valAccuracy' ? 1 : Math.max(...allVals, 0.01);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      style={{
        width: '100%',
        height,
        background: 'var(--bg)',
        border: '1px solid var(--border)',
        borderRadius: 8,
      }}
    >
      {runs.map((r, idx) => {
        if (r.epochs.length < 2) return null;
        const pts = r.epochs
          .map((e, i) => {
            const x = (i / (r.epochs.length - 1)) * (width - 16) + 8;
            const y = height - Math.min(1, Math.max(0, e[metric] / max)) * (height - 16) - 8;
            return `${x},${y}`;
          })
          .join(' ');
        return (
          <polyline
            key={r.id}
            fill="none"
            stroke={colors[idx % colors.length]}
            strokeWidth="2"
            points={pts}
          />
        );
      })}
    </svg>
  );
}

interface TrainingPanelProps {
  isTraining: boolean;
  epochs: TrainingEpochEvent[];
  logs: string[];
  exportedModelPath: string | null;
  onExportModel: () => void;
}

export function TrainingPanel({
  isTraining,
  epochs,
  logs,
  exportedModelPath,
  onExportModel,
}: TrainingPanelProps) {
  return (
    <div className="training-section">
      <TrainingCurves epochs={epochs} />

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

      <TrainingLogs logs={logs} />
    </div>
  );
}
