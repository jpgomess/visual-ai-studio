import { useEffect, useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type ReactFlowInstance,
} from '@xyflow/react';
import {
  ArrowLeft,
  BookOpen,
  Boxes,
  Code2,
  GitBranch,
  History,
  Maximize2,
  Play,
  Plus,
  Save,
  Search,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { NodeInspector } from './NodeInspector';
import { NodeIcon } from './NodeIcon';
import { CATEGORY_DOT_COLORS } from './nodeVisuals';
import { PipelineNode } from './PipelineNode';
import { TrainingPanel } from './TrainingPanel';
import type {
  FlowDocument,
  NodeKind,
  PipelineNodeData,
  PythonStatus,
  TrainingEpochEvent,
} from '../types/pipeline';

const nodeTypes = { pipeline: PipelineNode };

export interface EditorTab {
  relativePath: string;
  doc: FlowDocument;
}

interface CatalogItem {
  kind: NodeKind;
  label: string;
}

const CATALOG_ITEMS: CatalogItem[] = [
  { kind: 'input', label: 'Input' },
  { kind: 'dataset', label: 'Dataset' },
  { kind: 'preprocess', label: 'Preprocess' },
  { kind: 'model_ref', label: 'Model Ref' },
  { kind: 'conv2d', label: 'Conv2D' },
  { kind: 'dense', label: 'Dense (Linear)' },
  { kind: 'flatten', label: 'Flatten' },
  { kind: 'batchnorm', label: 'BatchNorm' },
  { kind: 'dropout', label: 'Dropout' },
  { kind: 'add', label: 'Add (Skip)' },
  { kind: 'concat', label: 'Concat' },
  { kind: 'output', label: 'Output' },
  { kind: 'trainer', label: 'Trainer' },
];

const CATEGORIES: Array<{
  id: keyof typeof CATEGORY_DOT_COLORS;
  label: string;
  kinds: NodeKind[];
}> = [
  {
    id: 'io',
    label: 'IO & Data',
    kinds: ['input', 'dataset', 'preprocess', 'model_ref'],
  },
  {
    id: 'conv',
    label: 'Convolution & Linear',
    kinds: ['conv2d', 'dense', 'flatten'],
  },
  {
    id: 'activation',
    label: 'Activation & Merge',
    kinds: ['batchnorm', 'dropout', 'add', 'concat'],
  },
  {
    id: 'pooling',
    label: 'Pooling & Loss',
    kinds: ['output', 'trainer'],
  },
];

const NODE_DOCS: Record<NodeKind, { title: string; summary: string; shapeTip: string }> = {
  input: {
    title: 'Input (Entrada da Arquitetura)',
    summary: 'Define o tensor de entrada esperado por um fluxo de arquitetura reutilizável.',
    shapeTip: 'Ex: "8" para tabular 1D ou "3, 64, 64" para imagens RGB.',
  },
  dataset: {
    title: 'Dataset',
    summary:
      'Carrega dados tabulares (.csv), pastas de imagens (ImageFolder) ou dados sintéticos para teste rápido.',
    shapeTip: 'Emite [B, features] ou [B, 3, H, W].',
  },
  preprocess: {
    title: 'Preprocess / Augmentation',
    summary: 'Aplica normalização e transformações aleatórias (flip, rotação) antes do modelo.',
    shapeTip: 'Preserva o mesmo shape do tensor de entrada.',
  },
  dense: {
    title: 'Dense (nn.LazyLinear)',
    summary: 'Camada totalmente conectada com função de ativação e dropout opcional.',
    shapeTip: 'Espera tensor 1D [B, F]. Use Flatten após Conv2D.',
  },
  conv2d: {
    title: 'Conv2D (nn.LazyConv2d)',
    summary: 'Extrai mapas de características espaciais de imagens com MaxPool2d opcional.',
    shapeTip: 'Espera tensor 3D [B, C, H, W].',
  },
  batchnorm: {
    title: 'BatchNorm',
    summary: 'Normaliza ativações por batch para estabilizar e acelerar o treinamento.',
    shapeTip: 'Use 1d após Dense e 2d após Conv2D.',
  },
  dropout: {
    title: 'Dropout',
    summary:
      'Zera aleatoriamente uma fração dos neurônios durante o treino para reduzir overfitting.',
    shapeTip: 'Preserva o shape de entrada.',
  },
  flatten: {
    title: 'Flatten (nn.Flatten)',
    summary: 'Achata um tensor multidimensional [B, C, H, W] em vetor 1D [B, C*H*W].',
    shapeTip: 'Obrigatório entre Conv2D e Dense/Output.',
  },
  add: {
    title: 'Add (Skip Connection)',
    summary: 'Soma elemento a elemento dois ou mais tensores (estilo ResNet).',
    shapeTip: 'Todas as entradas conectadas devem ter exatamente o mesmo shape.',
  },
  concat: {
    title: 'Concat (torch.cat)',
    summary: 'Concatena tensores ao longo da dimensão especificada (estilo DenseNet/U-Net).',
    shapeTip: 'As dimensões fora do eixo de concatenação devem coincidir.',
  },
  model_ref: {
    title: 'Model Ref (Componente Reutilizável)',
    summary:
      'Importa um Fluxo de Arquitetura (.model.vai.json) do projeto dentro do pipeline de treino.',
    shapeTip: 'Dê duplo-clique no nó para abrir a arquitetura em uma aba.',
  },
  output: {
    title: 'Output (Camada Final)',
    summary: 'Projeta para o número de classes (classificação) ou valores (regressão).',
    shapeTip: 'Com CrossEntropyLoss, mantenha ativação NONE (logits).',
  },
  trainer: {
    title: 'Trainer (Loop de Otimização)',
    summary:
      'Configura otimizador (Adam/AdamW/SGD), scheduler, loss, épocas, early stopping e device.',
    shapeTip: 'Salva automaticamente best.pt, last.pt e métricas no histórico de Runs.',
  },
};

interface FlowEditorProps {
  projectName: string;
  tabs: EditorTab[];
  activeTabPath: string;
  nodes: Node<PipelineNodeData>[];
  edges: Edge[];
  availableModels: Array<{ name: string; relativePath: string }>;
  pythonStatus: PythonStatus | null;
  isTraining: boolean;
  epochs: TrainingEpochEvent[];
  logs: string[];
  exportedModelPath: string | null;
  onBackToHome: () => void;
  onSelectTab: (relPath: string) => void;
  onCloseTab: (relPath: string) => void;
  onNodesChange: (changes: NodeChange<Node<PipelineNodeData>>[]) => void;
  onEdgesChange: (changes: EdgeChange<Edge>[]) => void;
  onConnect: (connection: Connection) => void;
  onAddNode: (kind: NodeKind, presetModel?: { name: string; relativePath: string }) => void;
  onUpdateNodeData: (id: string, patch: Partial<PipelineNodeData>) => void;
  onDeleteNode: (id: string) => void;
  onOpenModelRef: (relativePath: string) => void;
  onSave: () => void;
  onExportPy: () => void;
  onOpenRunsModal: () => void;
  onStartTraining: () => void;
  onStopTraining: () => void;
  onExportModel: () => void;
}

export function FlowEditor({
  projectName,
  tabs,
  activeTabPath,
  nodes,
  edges,
  availableModels,
  pythonStatus,
  isTraining,
  epochs,
  logs,
  exportedModelPath,
  onBackToHome,
  onSelectTab,
  onCloseTab,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onAddNode,
  onUpdateNodeData,
  onDeleteNode,
  onOpenModelRef,
  onSave,
  onExportPy,
  onOpenRunsModal,
  onStartTraining,
  onStopTraining,
  onExportModel,
}: FlowEditorProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance<
    Node<PipelineNodeData>,
    Edge
  > | null>(null);
  const [catalogTab, setCatalogTab] = useState<'modules' | 'models'>('modules');
  const [filterText, setFilterText] = useState('');
  const [enabledByPath, setEnabledByPath] = useState<Record<string, boolean>>({});

  const activeTab = tabs.find((t) => t.relativePath === activeTabPath) ?? tabs[0];
  const enabled = enabledByPath[activeTabPath] ?? true;

  useEffect(() => {
    if (!flowInstance || nodes.length === 0) return;
    const frame = requestAnimationFrame(() =>
      flowInstance.fitView({ padding: 0.2, duration: 200 }),
    );
    const timer = window.setTimeout(() => flowInstance.fitView({ padding: 0.2, duration: 0 }), 260);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [activeTabPath, flowInstance, nodes.length]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId],
  );

  const trainerNode = useMemo(() => nodes.find((n) => n.data.kind === 'trainer') ?? null, [nodes]);
  const trainer = trainerNode?.data.kind === 'trainer' ? trainerNode.data : null;

  const visibleCatalog = useMemo(() => {
    const allowedForKind =
      activeTab?.doc.kind === 'model'
        ? CATALOG_ITEMS.filter(
            (i) =>
              i.kind !== 'dataset' &&
              i.kind !== 'preprocess' &&
              i.kind !== 'trainer' &&
              i.kind !== 'model_ref',
          )
        : CATALOG_ITEMS.filter((i) => i.kind !== 'input');

    if (!filterText.trim()) return allowedForKind;
    const q = filterText.toLowerCase();
    return allowedForKind.filter((i) => i.label.toLowerCase().includes(q));
  }, [activeTab?.doc.kind, filterText]);

  const visibleModels = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return availableModels;
    return availableModels.filter((m) => m.name.toLowerCase().includes(q));
  }, [availableModels, filterText]);

  const selectedDoc = selectedNode ? NODE_DOCS[selectedNode.data.kind] : null;

  return (
    <div className="studio-layout">
      <header className="topbar">
        <div className="topbar-brand">
          <button className="crumb-link" onClick={onBackToHome}>
            <ArrowLeft size={14} />
            Projetos
          </button>
          <span className="topbar-divider" />
          <span className="flow-mark">
            {activeTab?.doc.kind === 'model' ? <Boxes size={15} /> : <GitBranch size={15} />}
          </span>
          <div className="topbar-flow">
            <strong>{activeTab?.doc.name ?? 'Fluxo'}</strong>
            <span className="topbar-flow-sub">
              {projectName} · {activeTab?.doc.kind === 'model' ? 'Arquitetura' : 'Job de Treino'}
            </span>
          </div>
        </div>

        <div className="topbar-actions">
          {pythonStatus && (
            <span className="status-pill" title={pythonStatus.message}>
              <span
                className="status-dot"
                style={{ background: pythonStatus.hasTorch ? '#3fbf70' : '#f2b25c' }}
              />
              {pythonStatus.hasTorch ? 'PyTorch ativo' : 'Modo simulação'}
            </span>
          )}
          <button className="btn" onClick={onSave}>
            <Save size={13} />
            Salvar
          </button>
          <button className="btn" onClick={onExportPy}>
            <Code2 size={13} />
            Exportar .py
          </button>
          <button className="btn" onClick={onOpenRunsModal}>
            <History size={13} />
            Runs
          </button>
          {activeTab?.doc.kind === 'training' &&
            (!isTraining ? (
              <button className="btn btn-primary" onClick={onStartTraining} disabled={!enabled}>
                <Play size={13} />
                Executar Treino
              </button>
            ) : (
              <button className="btn btn-danger" onClick={onStopTraining}>
                <Square size={13} />
                Parar
              </button>
            ))}
        </div>
      </header>

      <div className="tabs-bar" role="tablist" aria-label="Fluxos abertos">
        {tabs.map((t) => (
          <div
            key={t.relativePath}
            role="tab"
            aria-selected={t.relativePath === activeTabPath}
            className={`tab-item ${t.relativePath === activeTabPath ? 'active' : ''}`}
            onClick={() => {
              setSelectedNodeId(null);
              onSelectTab(t.relativePath);
            }}
          >
            {t.doc.kind === 'model' ? (
              <Boxes size={12} color="var(--node-conv)" />
            ) : (
              <GitBranch size={12} color="var(--node-pooling)" />
            )}
            <span>{t.doc.name}</span>
            <span
              className="tab-close"
              role="button"
              aria-label={`Fechar ${t.doc.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onCloseTab(t.relativePath);
              }}
            >
              <X size={12} />
            </span>
          </div>
        ))}
      </div>

      <div className="workspace">
        <aside className="sidebar-left" aria-label="Biblioteca de componentes">
          <div className="sidebar-head">
            <h2 className="sidebar-label">Componentes</h2>
          </div>

          <div className="catalog-tabs" role="tablist" aria-label="Catálogo">
            <button
              role="tab"
              aria-selected={catalogTab === 'modules'}
              className={`catalog-tab ${catalogTab === 'modules' ? 'active' : ''}`}
              onClick={() => setCatalogTab('modules')}
            >
              Módulos
            </button>
            <button
              role="tab"
              aria-selected={catalogTab === 'models'}
              className={`catalog-tab ${catalogTab === 'models' ? 'active' : ''}`}
              onClick={() => setCatalogTab('models')}
            >
              Modelos ({availableModels.length})
            </button>
          </div>

          <div className="sidebar-filter" style={{ paddingTop: 12 }}>
            <div className="search-input-wrap">
              <Search size={12} />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filtrar camadas e operações..."
                aria-label="Filtrar camadas e operações"
              />
            </div>
          </div>

          <div className="library-scroll">
            {catalogTab === 'modules' ? (
              CATEGORIES.map((category) => {
                const items = visibleCatalog.filter((item) => category.kinds.includes(item.kind));
                if (items.length === 0) return null;
                return (
                  <section key={category.id} className="library-group">
                    <h3 className="library-category">
                      <span
                        className="category-dot"
                        style={{ background: CATEGORY_DOT_COLORS[category.id] }}
                      />
                      {category.label}
                    </h3>
                    {items.map((item) => (
                      <button
                        key={item.kind}
                        className="library-item"
                        onClick={() => onAddNode(item.kind)}
                        title={`Adicionar ${item.label}`}
                      >
                        <NodeIcon kind={item.kind} size={14} />
                        <span>{item.label}</span>
                        <Plus size={12} color="var(--outline)" />
                      </button>
                    ))}
                  </section>
                );
              })
            ) : (
              <section className="library-group">
                <h3 className="library-category">
                  <span className="category-dot" style={{ background: CATEGORY_DOT_COLORS.conv }} />
                  Arquiteturas do projeto
                </h3>
                {visibleModels.length === 0 ? (
                  <p className="empty-state" style={{ padding: '16px 0' }}>
                    Nenhuma arquitetura salva ainda. Crie um modelo na home do projeto.
                  </p>
                ) : (
                  visibleModels.map((model) => (
                    <button
                      key={model.relativePath}
                      className="library-item"
                      onClick={() => onAddNode('model_ref', model)}
                      disabled={activeTab?.doc.kind === 'model'}
                      title={
                        activeTab?.doc.kind === 'model'
                          ? 'Modelos podem ser importados em Jobs de Treino'
                          : `Importar ${model.name}`
                      }
                    >
                      <Boxes size={14} color="var(--node-conv)" />
                      <span>{model.name}</span>
                      <small>+ Ref</small>
                    </button>
                  ))
                )}
              </section>
            )}
          </div>
        </aside>

        <main className="canvas-wrap">
          <div className="canvas-toolbar">
            <div className="canvas-toolbar-group">
              <button
                className="btn icon-btn"
                onClick={() => flowInstance?.zoomOut({ duration: 150 })}
                disabled={!flowInstance}
                title="Reduzir zoom"
              >
                <ZoomOut size={14} />
              </button>
              <button
                className="btn icon-btn"
                onClick={() => flowInstance?.zoomIn({ duration: 150 })}
                disabled={!flowInstance}
                title="Aumentar zoom"
              >
                <ZoomIn size={14} />
              </button>
              <button
                className="btn icon-btn"
                onClick={() => flowInstance?.fitView({ padding: 0.2, duration: 200 })}
                disabled={!flowInstance}
                title="Ajustar à tela"
              >
                <Maximize2 size={14} />
              </button>
            </div>
            <div className="canvas-toolbar-meta">
              <span>{nodes.length} nós</span>
              <span>{edges.length} conexões</span>
            </div>
          </div>

          <div className="canvas-flow">
            <ReactFlow<Node<PipelineNodeData>, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
              onNodeDoubleClick={(_e, node) => {
                if (node.data.kind === 'model_ref' && node.data.modelRelativePath) {
                  onOpenModelRef(node.data.modelRelativePath);
                }
              }}
              onPaneClick={() => setSelectedNodeId(null)}
              onInit={setFlowInstance}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.2}
              colorMode="light"
            >
              <Background gap={20} size={1} color="#c3c6d2" />
              <Controls />
              <MiniMap
                nodeColor="#1e4d8c"
                maskColor="rgba(249, 249, 255, 0.7)"
                style={{ background: '#ffffff', border: '1px solid #c3c6d2' }}
              />
            </ReactFlow>
          </div>
        </main>

        <aside className="sidebar-right" aria-label="Inspetor do job">
          <div className="flow-level-section">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 10,
              }}
            >
              <h2 className="sidebar-label">Parâmetros do Fluxo</h2>
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(e) =>
                    setEnabledByPath((prev) => ({ ...prev, [activeTabPath]: e.target.checked }))
                  }
                />
                <span>Habilitado</span>
              </label>
            </div>

            <div className="flow-level-grid">
              <div>
                <span>Fluxo</span>
                <strong>{activeTab?.doc.name ?? '—'}</strong>
              </div>
              <div>
                <span>Tipo</span>
                <strong>{activeTab?.doc.kind === 'model' ? 'Arquitetura' : 'Treino'}</strong>
              </div>
              <div>
                <span>Nós</span>
                <strong>{nodes.length}</strong>
              </div>
              <div>
                <span>Conexões</span>
                <strong>{edges.length}</strong>
              </div>
            </div>

            {trainer ? (
              <button
                className="btn"
                style={{ width: '100%', justifyContent: 'space-between', marginTop: 10 }}
                onClick={() => setSelectedNodeId(trainerNode!.id)}
                title="Selecionar o nó Trainer no canvas"
              >
                <span>Trainer</span>
                <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>
                  {trainer.epochs} ép. · bs {trainer.batchSize} · {trainer.optimizer}
                </span>
              </button>
            ) : activeTab?.doc.kind === 'training' ? (
              <p className="flow-level-note">Sem nó Trainer: adicione um para configurar o job.</p>
            ) : null}
          </div>

          <div className="sidebar-right-scroll">
            <NodeInspector
              node={selectedNode}
              availableModels={availableModels}
              onChange={onUpdateNodeData}
              onDelete={(id) => {
                onDeleteNode(id);
                if (selectedNodeId === id) setSelectedNodeId(null);
              }}
            />

            <div className="node-docs-section">
              <div className="sidebar-title">
                <BookOpen size={12} />
                Instruções &amp; Documentação
              </div>
              {selectedDoc ? (
                <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                  <strong style={{ display: 'block', marginBottom: 4 }}>{selectedDoc.title}</strong>
                  <p style={{ margin: 0 }}>{selectedDoc.summary}</p>
                  <div className="tip-card">
                    <span>Dica de pesquisa</span>
                    {selectedDoc.shapeTip}
                  </div>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                  Selecione um nó no canvas para ver os parâmetros e a documentação técnica PyTorch.
                </p>
              )}
            </div>

            {activeTab?.doc.kind === 'training' && (
              <details className="training-collapsible">
                <summary>Treinamento &amp; Métricas</summary>
                <TrainingPanel
                  isTraining={isTraining}
                  epochs={epochs}
                  logs={logs}
                  exportedModelPath={exportedModelPath}
                  onExportModel={onExportModel}
                />
              </details>
            )}
          </div>

          {activeTab?.doc.kind === 'training' && (
            <div className="job-options-section">
              <div className="sidebar-title" style={{ marginBottom: 8 }}>
                Opções do Job
              </div>
              {trainer ? (
                <div className="flow-level-grid" style={{ marginBottom: 10 }}>
                  <div>
                    <span>Épocas</span>
                    <strong>{trainer.epochs}</strong>
                  </div>
                  <div>
                    <span>Batch</span>
                    <strong>{trainer.batchSize}</strong>
                  </div>
                  <div>
                    <span>LR</span>
                    <strong>{trainer.learningRate}</strong>
                  </div>
                  <div>
                    <span>Device</span>
                    <strong>{trainer.device}</strong>
                  </div>
                </div>
              ) : null}
              {!isTraining ? (
                <button
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  onClick={onStartTraining}
                  disabled={!enabled}
                  title={enabled ? 'Submeter este job para treino' : 'Fluxo desabilitado'}
                >
                  <Play size={13} />
                  Submeter
                </button>
              ) : (
                <button
                  className="btn btn-danger"
                  style={{ width: '100%' }}
                  onClick={onStopTraining}
                >
                  <Square size={13} />
                  Parar Treinamento
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
