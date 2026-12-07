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
  Play,
  Save,
  Search,
  Square,
  X,
} from 'lucide-react';
import { NodeInspector } from './NodeInspector';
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
  category: 'Dados' | 'Camadas' | 'Topologia' | 'Treino';
  color: string;
}

const CATALOG_ITEMS: CatalogItem[] = [
  { kind: 'dataset', label: 'Dataset', category: 'Dados', color: '#0284c7' },
  { kind: 'preprocess', label: 'Preprocess', category: 'Dados', color: '#0ea5e9' },
  { kind: 'input', label: 'Input', category: 'Dados', color: '#0284c7' },
  { kind: 'dense', label: 'Dense (Linear)', category: 'Camadas', color: '#7c3aed' },
  { kind: 'conv2d', label: 'Conv2D', category: 'Camadas', color: '#0d9488' },
  { kind: 'batchnorm', label: 'BatchNorm', category: 'Camadas', color: '#6366f1' },
  { kind: 'dropout', label: 'Dropout', category: 'Camadas', color: '#ec4899' },
  { kind: 'flatten', label: 'Flatten', category: 'Camadas', color: '#64748b' },
  { kind: 'add', label: 'Add (Skip)', category: 'Topologia', color: '#f97316' },
  { kind: 'concat', label: 'Concat', category: 'Topologia', color: '#eab308' },
  { kind: 'model_ref', label: 'Model Ref', category: 'Topologia', color: '#9333ea' },
  { kind: 'output', label: 'Output', category: 'Treino', color: '#d97706' },
  { kind: 'trainer', label: 'Trainer', category: 'Treino', color: '#059669' },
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
    if (!flowInstance) return;
    const frame = requestAnimationFrame(() =>
      flowInstance.fitView({ padding: 0.2, duration: 200 }),
    );
    return () => cancelAnimationFrame(frame);
  }, [activeTabPath, flowInstance]);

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
    return allowedForKind.filter(
      (i) => i.label.toLowerCase().includes(q) || i.category.toLowerCase().includes(q),
    );
  }, [activeTab?.doc.kind, filterText]);

  const categories = ['Dados', 'Camadas', 'Topologia', 'Treino'] as const;
  const selectedDoc = selectedNode ? NODE_DOCS[selectedNode.data.kind] : null;

  return (
    <div className="studio-layout">
      <header className="topbar">
        <div className="topbar-brand">
          <button className="btn" onClick={onBackToHome}>
            <ArrowLeft size={14} />
            Home ({projectName})
          </button>
          <span className="status-pill">
            {activeTab?.doc.kind === 'model'
              ? 'Flow Editor — Arquitetura'
              : 'Flow Editor — Job de Treino'}
          </span>
          {pythonStatus && (
            <span className="status-pill" title={pythonStatus.message}>
              <span
                className="status-dot"
                style={{
                  background: pythonStatus.hasTorch ? 'var(--success)' : 'var(--warning)',
                }}
              />
              {pythonStatus.hasTorch ? 'PyTorch Ativo' : 'Modo Simulação'}
            </span>
          )}
        </div>

        <div className="topbar-actions">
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
            Runs & Inferência
          </button>
          {activeTab?.doc.kind === 'training' &&
            (!isTraining ? (
              <button className="btn btn-primary" onClick={onStartTraining}>
                <Play size={13} />
                Submeter / Treinar
              </button>
            ) : (
              <button className="btn btn-danger" onClick={onStopTraining}>
                <Square size={13} />
                Parar
              </button>
            ))}
        </div>
      </header>

      <div className="tabs-bar">
        {tabs.map((t) => (
          <div
            key={t.relativePath}
            className={`tab-item ${t.relativePath === activeTabPath ? 'active' : ''}`}
            onClick={() => {
              setSelectedNodeId(null);
              onSelectTab(t.relativePath);
            }}
          >
            {t.doc.kind === 'model' ? (
              <Boxes size={12} color="#a78bfa" />
            ) : (
              <GitBranch size={12} color="#34d399" />
            )}
            <span>{t.doc.name}</span>
            <span
              className="tab-close"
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

      {/* 3-Column Job Editor Layout: Left Catalog | Center Canvas | Right Params + Docs + Metrics */}
      <div className="workspace">
        <aside className="sidebar-left">
          <div className="catalog-tabs">
            <button
              className={`catalog-tab ${catalogTab === 'modules' ? 'active' : ''}`}
              onClick={() => setCatalogTab('modules')}
            >
              Módulos
            </button>
            <button
              className={`catalog-tab ${catalogTab === 'models' ? 'active' : ''}`}
              onClick={() => setCatalogTab('models')}
            >
              Modelos ({availableModels.length})
            </button>
          </div>

          <div style={{ padding: '8px 10px', borderBottom: '1px solid var(--border)' }}>
            <div className="search-input-wrap" style={{ width: '100%' }}>
              <Search size={12} color="var(--muted)" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter..."
              />
            </div>
          </div>

          <div style={{ padding: 10, overflowY: 'auto', flex: 1 }}>
            {catalogTab === 'modules' ? (
              categories.map((cat) => {
                const items = visibleCatalog.filter((i) => i.category === cat);
                if (items.length === 0) return null;
                return (
                  <div key={cat} style={{ marginBottom: 12 }}>
                    <div className="catalog-category">{cat}</div>
                    <div className="catalog-chips">
                      {items.map((item) => (
                        <button
                          key={item.kind}
                          className="catalog-chip"
                          style={{ borderLeft: `3px solid ${item.color}` }}
                          onClick={() => onAddNode(item.kind)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {availableModels.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                    Nenhuma arquitetura salva ainda.
                  </div>
                ) : (
                  availableModels.map((m) => (
                    <button
                      key={m.relativePath}
                      className="catalog-chip"
                      style={{
                        borderLeft: '3px solid #9333ea',
                        width: '100%',
                        justifyContent: 'space-between',
                      }}
                      onClick={() => onAddNode('model_ref', m)}
                      disabled={activeTab?.doc.kind === 'model'}
                      title={
                        activeTab?.doc.kind === 'model'
                          ? 'Modelos podem ser importados em Fluxos de Treinamento'
                          : `Importar ${m.name}`
                      }
                    >
                      <span>{m.name}</span>
                      <span style={{ fontSize: 10, color: 'var(--muted)' }}>+ Ref</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>

        <main className="canvas-wrap">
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
            colorMode="dark"
          >
            <Background gap={18} size={1} color="#1e293b" />
            <Controls />
            <MiniMap
              nodeColor="#3b82f6"
              maskColor="rgba(11, 15, 23, 0.75)"
              style={{ background: '#121826', border: '1px solid #263147' }}
            />
          </ReactFlow>
        </main>

        <aside className="sidebar-right">
          <div className="flow-level-section">
            <label className="toggle-row">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) =>
                  setEnabledByPath((prev) => ({ ...prev, [activeTabPath]: e.target.checked }))
                }
              />
              <span>Enabled</span>
            </label>

            <div className="sidebar-title" style={{ marginBottom: 8 }}>
              Flow Level Parameters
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
                style={{ width: '100%', justifyContent: 'space-between', marginTop: 8 }}
                onClick={() => setSelectedNodeId(trainerNode!.id)}
                title="Selecionar o nó Trainer no canvas"
              >
                <span>Trainer</span>
                <span style={{ fontSize: 10, color: 'var(--muted)' }}>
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
              <div
                className="sidebar-title"
                style={{ display: 'flex', alignItems: 'center', gap: 5 }}
              >
                <BookOpen size={12} />
                Guia do Nó
              </div>
              {selectedDoc ? (
                <div style={{ fontSize: 12, lineHeight: 1.45 }}>
                  <strong style={{ display: 'block', marginBottom: 4 }}>{selectedDoc.title}</strong>
                  <p style={{ margin: '0 0 6px 0', color: 'var(--muted)' }}>
                    {selectedDoc.summary}
                  </p>
                  <div className="shape-badge">{selectedDoc.shapeTip}</div>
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
                Job Options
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
                  style={{ width: '100%', justifyContent: 'center' }}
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
                  style={{ width: '100%', justifyContent: 'center' }}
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
