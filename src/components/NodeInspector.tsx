import type { Node } from '@xyflow/react';
import { FolderOpen, Trash2 } from 'lucide-react';
import type { ActivationType, PipelineNodeData, ProjectTreeItem } from '../types/pipeline';

interface NodeInspectorProps {
  node: Node<PipelineNodeData> | null;
  availableModels: Array<{ name: string; relativePath: string }>;
  onChange: (id: string, patch: Partial<PipelineNodeData>) => void;
  onDelete: (id: string) => void;
}

const ACTIVATIONS: ActivationType[] = [
  'relu',
  'gelu',
  'silu',
  'sigmoid',
  'tanh',
  'softmax',
  'none',
];

export function collectModelsFromTree(
  items: ProjectTreeItem[],
): Array<{ name: string; relativePath: string }> {
  const res: Array<{ name: string; relativePath: string }> = [];
  for (const item of items) {
    if (item.type === 'model') {
      res.push({ name: item.name, relativePath: item.relativePath });
    } else if (item.children) {
      res.push(...collectModelsFromTree(item.children));
    }
  }
  return res;
}

export function NodeInspector({ node, availableModels, onChange, onDelete }: NodeInspectorProps) {
  if (!node) {
    return (
      <div className="inspector-section">
        <div className="inspector-head">
          <div>
            <span className="inspector-kind">Nenhum nó</span>
            <strong className="inspector-title">Inspetor</strong>
          </div>
        </div>
        <p style={{ color: 'var(--muted)', fontSize: 12, margin: 0 }}>
          Selecione um nó no canvas para editar seus parâmetros.
        </p>
      </div>
    );
  }

  const data = node.data;
  const shapeLabel = (data as PipelineNodeData & { _shapeLabel?: string })._shapeLabel;

  const handleSelectCsv = async () => {
    const filePath = await window.electronAPI?.selectCsvFile();
    if (filePath) onChange(node.id, { filePath, sourceType: 'csv' });
  };

  const handleSelectImageFolder = async () => {
    const filePath = await window.electronAPI?.selectFolder(
      'Selecionar Pasta de Imagens (ImageFolder)',
    );
    if (filePath) onChange(node.id, { filePath, sourceType: 'images' });
  };

  return (
    <div className="inspector-section">
      <div className="inspector-head">
        <div>
          <span className="inspector-kind">{data.kind}</span>
          <strong className="inspector-title">{data.label}</strong>
          {shapeLabel && <span className="shape-badge">{shapeLabel}</span>}
        </div>
        <button
          className="btn btn-danger icon-btn"
          onClick={() => onDelete(node.id)}
          title="Remover nó"
        >
          <Trash2 size={13} />
        </button>
      </div>

      <div className="inspector-grid">
        {data.kind === 'input' && (
          <div className="field">
            <label>Shape de Entrada (ex: 8 ou 3, 64, 64)</label>
            <input
              type="text"
              value={data.shapeText}
              onChange={(e) => onChange(node.id, { shapeText: e.target.value })}
            />
          </div>
        )}

        {data.kind === 'model_ref' && (
          <div className="field">
            <label>Arquitetura do Projeto</label>
            <select
              value={data.modelRelativePath}
              onChange={(e) => {
                const found = availableModels.find((m) => m.relativePath === e.target.value);
                onChange(node.id, {
                  modelRelativePath: e.target.value,
                  modelName: found?.name ?? '',
                  label: found ? `Modelo: ${found.name}` : 'Modelo Referenciado',
                });
              }}
            >
              <option value="">-- Selecione um modelo --</option>
              {availableModels.map((m) => (
                <option key={m.relativePath} value={m.relativePath}>
                  {m.name} ({m.relativePath})
                </option>
              ))}
            </select>
          </div>
        )}

        {data.kind === 'dataset' && (
          <>
            <div className="field">
              <label>Fonte de Dados</label>
              <select
                value={data.sourceType}
                onChange={(e) =>
                  onChange(node.id, {
                    sourceType: e.target.value as 'csv' | 'images' | 'synthetic',
                  })
                }
              >
                <option value="synthetic">Sintético (Teste Rápido)</option>
                <option value="csv">Arquivo CSV Tabular</option>
                <option value="images">Pasta de Imagens (ImageFolder)</option>
              </select>
            </div>

            {data.sourceType === 'csv' && (
              <>
                <div className="field">
                  <label>Arquivo CSV</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input type="text" value={data.filePath} readOnly style={{ flex: 1 }} />
                    <button className="btn" onClick={handleSelectCsv}>
                      <FolderOpen size={13} />
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label>Coluna Alvo (Target)</label>
                  <input
                    type="text"
                    value={data.targetColumn}
                    onChange={(e) => onChange(node.id, { targetColumn: e.target.value })}
                  />
                </div>
              </>
            )}

            {data.sourceType === 'images' && (
              <>
                <div className="field">
                  <label>Pasta Raiz (subpastas por classe)</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input type="text" value={data.filePath} readOnly style={{ flex: 1 }} />
                    <button className="btn" onClick={handleSelectImageFolder}>
                      <FolderOpen size={13} />
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label>Tamanho da Imagem (px)</label>
                  <input
                    type="number"
                    min={16}
                    max={512}
                    value={data.imageSize}
                    onChange={(e) => onChange(node.id, { imageSize: Number(e.target.value) })}
                  />
                </div>
              </>
            )}

            {data.sourceType === 'synthetic' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div className="field">
                  <label>Features</label>
                  <input
                    type="number"
                    min={1}
                    max={512}
                    value={data.numFeatures}
                    onChange={(e) => onChange(node.id, { numFeatures: Number(e.target.value) })}
                  />
                </div>
                <div className="field">
                  <label>Classes</label>
                  <input
                    type="number"
                    min={2}
                    max={100}
                    value={data.numClasses}
                    onChange={(e) => onChange(node.id, { numClasses: Number(e.target.value) })}
                  />
                </div>
              </div>
            )}

            <div className="field">
              <label>Tipo de Tarefa</label>
              <select
                value={data.taskType}
                onChange={(e) =>
                  onChange(node.id, { taskType: e.target.value as 'classification' | 'regression' })
                }
              >
                <option value="classification">Classificação</option>
                <option value="regression">Regressão</option>
              </select>
            </div>
            <div className="field">
              <label>Split Treino ({Math.round(data.trainSplit * 100)}%)</label>
              <input
                type="range"
                min={0.5}
                max={0.95}
                step={0.05}
                value={data.trainSplit}
                onChange={(e) => onChange(node.id, { trainSplit: Number(e.target.value) })}
              />
            </div>
          </>
        )}

        {data.kind === 'preprocess' && (
          <>
            <div className="field">
              <label>
                <input
                  type="checkbox"
                  checked={data.normalize}
                  onChange={(e) => onChange(node.id, { normalize: e.target.checked })}
                />{' '}
                Normalizar Tensores
              </label>
            </div>
            <div className="field">
              <label>
                <input
                  type="checkbox"
                  checked={data.randomFlip}
                  onChange={(e) => onChange(node.id, { randomFlip: e.target.checked })}
                />{' '}
                Random Horizontal Flip (Imagens)
              </label>
            </div>
            <div className="field">
              <label>Rotação Aleatória (graus)</label>
              <input
                type="number"
                min={0}
                max={180}
                value={data.randomRotation}
                onChange={(e) => onChange(node.id, { randomRotation: Number(e.target.value) })}
              />
            </div>
          </>
        )}

        {data.kind === 'dense' && (
          <>
            <div className="field">
              <label>Neurônios (Units)</label>
              <input
                type="number"
                min={1}
                max={4096}
                value={data.units}
                onChange={(e) =>
                  onChange(node.id, {
                    units: Number(e.target.value),
                    label: `Dense (${e.target.value})`,
                  })
                }
              />
            </div>
            <div className="field">
              <label>Ativação</label>
              <select
                value={data.activation}
                onChange={(e) =>
                  onChange(node.id, { activation: e.target.value as ActivationType })
                }
              >
                {ACTIVATIONS.map((act) => (
                  <option key={act} value={act}>
                    {act.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Dropout ({data.dropout})</label>
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.05}
                value={data.dropout}
                onChange={(e) => onChange(node.id, { dropout: Number(e.target.value) })}
              />
            </div>
          </>
        )}

        {data.kind === 'conv2d' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="field">
                <label>Filtros</label>
                <input
                  type="number"
                  min={1}
                  max={512}
                  value={data.filters}
                  onChange={(e) => onChange(node.id, { filters: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Kernel</label>
                <input
                  type="number"
                  min={1}
                  max={11}
                  value={data.kernelSize}
                  onChange={(e) => onChange(node.id, { kernelSize: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Stride</label>
                <input
                  type="number"
                  min={1}
                  max={4}
                  value={data.stride}
                  onChange={(e) => onChange(node.id, { stride: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Padding</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={data.padding}
                  onChange={(e) => onChange(node.id, { padding: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="field">
              <label>Ativação</label>
              <select
                value={data.activation}
                onChange={(e) =>
                  onChange(node.id, { activation: e.target.value as ActivationType })
                }
              >
                {ACTIVATIONS.map((act) => (
                  <option key={act} value={act}>
                    {act.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>MaxPool Size (1 = sem pool)</label>
              <input
                type="number"
                min={1}
                max={4}
                value={data.poolSize}
                onChange={(e) => onChange(node.id, { poolSize: Number(e.target.value) })}
              />
            </div>
          </>
        )}

        {data.kind === 'batchnorm' && (
          <div className="field">
            <label>Modo BatchNorm</label>
            <select
              value={data.mode}
              onChange={(e) => onChange(node.id, { mode: e.target.value as '1d' | '2d' })}
            >
              <option value="1d">BatchNorm1d (Tabular / Linear)</option>
              <option value="2d">BatchNorm2d (Imagens / Conv2D)</option>
            </select>
          </div>
        )}

        {data.kind === 'dropout' && (
          <div className="field">
            <label>Taxa de Dropout ({data.rate})</label>
            <input
              type="range"
              min={0.05}
              max={0.8}
              step={0.05}
              value={data.rate}
              onChange={(e) => onChange(node.id, { rate: Number(e.target.value) })}
            />
          </div>
        )}

        {data.kind === 'concat' && (
          <div className="field">
            <label>Dimensão (dim)</label>
            <input
              type="number"
              min={1}
              max={3}
              value={data.dim}
              onChange={(e) => onChange(node.id, { dim: Number(e.target.value) })}
            />
          </div>
        )}

        {data.kind === 'output' && (
          <>
            <div className="field">
              <label>Unidades de Saída</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={data.units}
                onChange={(e) => onChange(node.id, { units: Number(e.target.value) })}
              />
            </div>
            <div className="field">
              <label>Ativação</label>
              <select
                value={data.activation}
                onChange={(e) =>
                  onChange(node.id, { activation: e.target.value as ActivationType })
                }
              >
                {ACTIVATIONS.map((act) => (
                  <option key={act} value={act}>
                    {act.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {data.kind === 'trainer' && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="field">
                <label>Otimizador</label>
                <select
                  value={data.optimizer}
                  onChange={(e) =>
                    onChange(node.id, { optimizer: e.target.value as 'adam' | 'adamw' | 'sgd' })
                  }
                >
                  <option value="adam">Adam</option>
                  <option value="adamw">AdamW</option>
                  <option value="sgd">SGD</option>
                </select>
              </div>
              <div className="field">
                <label>Learning Rate</label>
                <input
                  type="number"
                  step={0.0001}
                  min={0.00001}
                  max={1}
                  value={data.learningRate}
                  onChange={(e) => onChange(node.id, { learningRate: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Épocas</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={data.epochs}
                  onChange={(e) => onChange(node.id, { epochs: Number(e.target.value) })}
                />
              </div>
              <div className="field">
                <label>Batch Size</label>
                <input
                  type="number"
                  min={1}
                  max={512}
                  value={data.batchSize}
                  onChange={(e) => onChange(node.id, { batchSize: Number(e.target.value) })}
                />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <div className="field">
                <label>Scheduler</label>
                <select
                  value={data.scheduler}
                  onChange={(e) =>
                    onChange(node.id, { scheduler: e.target.value as 'none' | 'cosine' | 'step' })
                  }
                >
                  <option value="none">Nenhum</option>
                  <option value="cosine">Cosine</option>
                  <option value="step">StepLR</option>
                </select>
              </div>
              <div className="field">
                <label>Device</label>
                <select
                  value={data.device}
                  onChange={(e) =>
                    onChange(node.id, { device: e.target.value as 'auto' | 'cpu' | 'cuda' })
                  }
                >
                  <option value="auto">Auto</option>
                  <option value="cpu">CPU</option>
                  <option value="cuda">CUDA (GPU)</option>
                </select>
              </div>
            </div>
            <div className="field">
              <label>Função de Perda (Loss)</label>
              <select
                value={data.loss}
                onChange={(e) =>
                  onChange(node.id, { loss: e.target.value as 'cross_entropy' | 'mse' })
                }
              >
                <option value="cross_entropy">Cross Entropy</option>
                <option value="mse">MSE (Mean Squared Error)</option>
              </select>
            </div>
            <div className="field">
              <label>Early Stopping (0 = desativado)</label>
              <input
                type="number"
                min={0}
                max={50}
                value={data.earlyStoppingPatience}
                onChange={(e) =>
                  onChange(node.id, { earlyStoppingPatience: Number(e.target.value) })
                }
              />
            </div>
          </>
        )}

        {data.kind === 'replicate' && (
          <div className="field">
            <label>Número de Saídas</label>
            <select
              value={data.outputs}
              onChange={(e) => onChange(node.id, { outputs: Number(e.target.value) })}
            >
              {Array.from({ length: 7 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>
                  {n} saídas
                </option>
              ))}
            </select>
            <span style={{ fontSize: 11, color: 'var(--muted)' }}>
              Cada saída pode conectar a um nó diferente. Preserva o shape do tensor.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
