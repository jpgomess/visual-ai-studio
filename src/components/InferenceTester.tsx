import { useState } from 'react';
import { Play } from 'lucide-react';
import type { InferenceResult, RunRecord } from '../types/pipeline';

interface InferenceTesterProps {
  runs: RunRecord[];
  /** Run preselected when the component mounts (parent remounts via `key`). */
  initialRunId?: string;
}

export function InferenceTester({ runs, initialRunId }: InferenceTesterProps) {
  const [inferRunId, setInferRunId] = useState<string>(initialRunId ?? runs[0]?.id ?? '');
  const [sampleInput, setSampleInput] = useState('0.5, -0.2, 1.1, 0.0, 0.3, -0.8, 0.4, 0.9');
  const [inferResult, setInferResult] = useState<InferenceResult | null>(null);

  const inferRun = runs.find((r) => r.id === inferRunId) ?? runs[0];
  const checkpoint = inferRun?.bestCheckpointPath || inferRun?.lastCheckpointPath;

  const handleRunInference = async () => {
    if (!checkpoint) return;
    const res = await window.electronAPI?.runInference(checkpoint, sampleInput);
    if (res) setInferResult(res);
  };

  if (runs.length === 0) {
    return (
      <p style={{ color: 'var(--muted)', fontSize: 13 }}>
        Nenhuma execução salva para inferir. Treine o job primeiro.
      </p>
    );
  }

  return (
    <>
      <div className="field">
        <label>Selecionar Run / Checkpoint</label>
        <select value={inferRun?.id ?? ''} onChange={(e) => setInferRunId(e.target.value)}>
          {runs.map((r) => (
            <option key={r.id} value={r.id}>
              {r.flowName} — {new Date(r.createdAt).toLocaleString()} (Acc:{' '}
              {r.finalAccuracy !== null ? `${(r.finalAccuracy * 100).toFixed(1)}%` : '—'})
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label>Amostras de Entrada (1 amostra por linha, valores separados por vírgula)</label>
        <textarea rows={4} value={sampleInput} onChange={(e) => setSampleInput(e.target.value)} />
      </div>
      <div>
        <button className="btn btn-primary" disabled={!checkpoint} onClick={handleRunInference}>
          <Play size={13} />
          Executar Inferência
        </button>
      </div>
      {inferResult && (
        <div
          style={{
            background: 'var(--panel-2)',
            border: '1px solid var(--border)',
            borderRadius: 8,
            padding: 12,
          }}
        >
          <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>
            {inferResult.message}
          </div>
          {inferResult.predictions.map((p) => (
            <div key={p.index} style={{ fontSize: 13, marginBottom: 4 }}>
              Amostra #{p.index + 1}: <strong>{p.predicted}</strong>
              {p.confidence !== undefined && (
                <span style={{ color: 'var(--success)', marginLeft: 8 }}>
                  (confiança: {(p.confidence * 100).toFixed(1)}%)
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
