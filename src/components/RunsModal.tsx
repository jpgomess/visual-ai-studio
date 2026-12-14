import { useState } from 'react';
import { Code2, Download, Play, X } from 'lucide-react';
import type { InferenceResult, RunRecord } from '../types/pipeline';

interface RunsModalProps {
  runs: RunRecord[];
  generatedCode: string;
  onClose: () => void;
  onExportCode: () => void;
  onExportCheckpoint: (checkpointPath: string) => void;
}

function CompareChart({ runs, metric }: { runs: RunRecord[]; metric: 'valLoss' | 'valAccuracy' }) {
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
            strokeWidth="2.2"
            points={pts}
          />
        );
      })}
    </svg>
  );
}

export function RunsModal({
  runs,
  generatedCode,
  onClose,
  onExportCode,
  onExportCheckpoint,
}: RunsModalProps) {
  const [tab, setTab] = useState<'compare' | 'infer' | 'code'>('compare');
  const [selectedIds, setSelectedIds] = useState<string[]>(() => runs.slice(0, 2).map((r) => r.id));
  const [inferRunId, setInferRunId] = useState<string>(runs[0]?.id ?? '');
  const [sampleInput, setSampleInput] = useState('0.5, -0.2, 1.1, 0.0, 0.3, -0.8, 0.4, 0.9');
  const [inferResult, setInferResult] = useState<InferenceResult | null>(null);

  const toggleRun = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id],
    );
  };

  const selectedRuns = runs.filter((r) => selectedIds.includes(r.id));
  const inferRun = runs.find((r) => r.id === inferRunId) ?? runs[0];

  const handleRunInference = async () => {
    const ckpt = inferRun?.bestCheckpointPath || inferRun?.lastCheckpointPath;
    if (!ckpt) return;
    const res = await window.electronAPI?.runInference(ckpt, sampleInput);
    if (res) setInferResult(res);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              className={`btn ${tab === 'compare' ? 'btn-primary' : ''}`}
              onClick={() => setTab('compare')}
            >
              Comparar Runs ({runs.length})
            </button>
            <button
              className={`btn ${tab === 'infer' ? 'btn-primary' : ''}`}
              onClick={() => setTab('infer')}
            >
              Avaliação & Inferência
            </button>
            <button
              className={`btn ${tab === 'code' ? 'btn-primary' : ''}`}
              onClick={() => setTab('code')}
            >
              <Code2 size={14} />
              Código PyTorch (.py)
            </button>
          </div>
          <button className="btn" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="modal-body">
          {tab === 'compare' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <div className="sidebar-title">Val Loss (Comparação)</div>
                  <CompareChart runs={selectedRuns} metric="valLoss" />
                </div>
                <div>
                  <div className="sidebar-title">Val Acurácia (Comparação)</div>
                  <CompareChart runs={selectedRuns} metric="valAccuracy" />
                </div>
              </div>

              <div className="sidebar-title" style={{ marginTop: 8 }}>
                Histórico de Execuções (selecione até 2 para comparar)
              </div>
              {runs.length === 0 ? (
                <p style={{ color: 'var(--muted)', fontSize: 13 }}>Nenhuma execução salva.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {runs.map((r) => {
                    const checked = selectedIds.includes(r.id);
                    const colorIdx = selectedIds.indexOf(r.id);
                    const badgeColor =
                      colorIdx === 0 ? '#00366f' : colorIdx === 1 ? '#2d7a5e' : 'transparent';
                    return (
                      <div
                        key={r.id}
                        className="hub-project-item"
                        style={{
                          padding: '9px 12px',
                          borderColor: checked ? badgeColor : 'var(--border)',
                        }}
                        onClick={() => toggleRun(r.id)}
                      >
                        <div>
                          <strong style={{ fontSize: 13 }}>{r.flowName}</strong>
                          <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                            {new Date(r.createdAt).toLocaleString()} • {r.epochs.length} épocas •{' '}
                            {(r.durationMs / 1000).toFixed(1)}s
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <span style={{ fontSize: 12 }}>
                            Loss: <strong>{r.finalLoss?.toFixed(4) ?? '—'}</strong>
                          </span>
                          <span style={{ fontSize: 12, color: 'var(--success)' }}>
                            Acc:{' '}
                            <strong>
                              {r.finalAccuracy !== null
                                ? `${(r.finalAccuracy * 100).toFixed(1)}%`
                                : '—'}
                            </strong>
                          </span>
                          {r.bestCheckpointPath && (
                            <button
                              className="btn"
                              style={{ padding: '4px 8px' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onExportCheckpoint(r.bestCheckpointPath!);
                              }}
                              title="Exportar best.pt"
                            >
                              <Download size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {tab === 'infer' && (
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
                <label>
                  Amostras de Entrada (1 amostra por linha, valores separados por vírgula)
                </label>
                <textarea
                  rows={4}
                  value={sampleInput}
                  onChange={(e) => setSampleInput(e.target.value)}
                />
              </div>
              <div>
                <button
                  className="btn btn-primary"
                  disabled={!inferRun?.bestCheckpointPath && !inferRun?.lastCheckpointPath}
                  onClick={handleRunInference}
                >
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
          )}

          {tab === 'code' && (
            <>
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                  Código PyTorch equivalente ao fluxo ativo
                </span>
                <button className="btn btn-primary" onClick={onExportCode}>
                  <Download size={13} />
                  Salvar arquivo .py
                </button>
              </div>
              <pre
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  padding: 12,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                  overflow: 'auto',
                  maxHeight: 420,
                  margin: 0,
                }}
              >
                {generatedCode}
              </pre>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
