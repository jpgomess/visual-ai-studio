import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  ReactFlow,
  Background,
  MiniMap,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type ReactFlowInstance,
  type OnSelectionChangeParams,
  SelectionMode,
} from '@xyflow/react';
import CustomConnectionLine from './CustomConnectionLine';
import {
  ArrowLeft,
  BookOpen,
  Boxes,
  Code2,
  GitBranch,
  Maximize2,
  Play,
  Plus,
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
import { canConnect } from '../utils/connectionValidation';
import { useResizableWidth } from '../hooks/useResizableWidth';
import type { FlowDocument, NodeKind, PipelineNodeData, PythonStatus } from '../types/pipeline';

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
  { kind: 'replicate', label: 'Replicate' },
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
    kinds: ['batchnorm', 'dropout', 'add', 'concat', 'replicate'],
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
  replicate: {
    title: 'Replicate (Divisor de Tensor)',
    summary:
      'Duplica o tensor de entrada para múltiplas saídas, permitindo conectar o mesmo dado a vários nós.',
    shapeTip: 'Configure o número de saídas (1-8). Preserva o shape do tensor de entrada.',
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
  onBackToHome: () => void;
  onSelectTab: (relPath: string) => void;
  onCloseTab: (relPath: string) => void;
  onNodesChange: (changes: NodeChange<Node<PipelineNodeData>>[]) => void;
  onEdgesChange: (changes: EdgeChange<Edge>[]) => void;
  onConnect: (connection: Connection) => void;
  onAddNode: (
    kind: NodeKind,
    presetModel?: { name: string; relativePath: string },
    selectedNodeIds?: string[],
    viewportCenter?: { x: number; y: number },
    onSetSelection?: (ids: string[]) => void,
    flowInstance?: ReactFlowInstance<Node<PipelineNodeData>, Edge> | null,
  ) => void;
  onPasteNodes: (
    items: Array<{ data: PipelineNodeData; position: { x: number; y: number } }>,
    edges: Array<{
      sourceIndex: number;
      targetIndex: number;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    }>,
    onCreated?: (ids: string[]) => void,
  ) => void;
  onUpdateNodeData: (id: string, patch: Partial<PipelineNodeData>) => void;
  onDeleteNode: (id: string) => void;
  onSetSelection: (ids: string[]) => void;
  onOpenModelRef: (relativePath: string) => void;
  onExportPy: () => void;
  onStartTraining: () => void;
  onStopTraining: () => void;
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
  onBackToHome,
  onSelectTab,
  onCloseTab,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onAddNode,
  onPasteNodes,
  onUpdateNodeData,
  onDeleteNode,
  onOpenModelRef,
  onExportPy,
  onStartTraining,
  onStopTraining,
}: FlowEditorProps) {
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [flowInstance, setFlowInstance] = useState<ReactFlowInstance<
    Node<PipelineNodeData>,
    Edge
  > | null>(null);
  const [catalogTab, setCatalogTab] = useState<'modules' | 'models'>('modules');
  const [leftSidebarWidth, handleLeftResize] = useResizableWidth(
    'visual-ai:canvas-left-width',
    256,
    180,
    640,
  );
  const [rightSidebarWidth, handleRightResize] = useResizableWidth(
    'visual-ai:canvas-right-width',
    320,
    240,
    560,
  );
  const [filterText, setFilterText] = useState('');
  const canvasWrapRef = useRef<HTMLDivElement>(null);

  // Center of the currently visible (zoomed/panned) canvas area, in flow
  // coordinates. screenToFlowPosition expects client (window) coordinates,
  // so use the canvas element's bounding rect center.
  const getViewportCenter = useCallback((): { x: number; y: number } | undefined => {
    if (!flowInstance || !(flowInstance as any).viewportInitialized) return undefined;
    try {
      const rect = canvasWrapRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return undefined;
      return flowInstance.screenToFlowPosition({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      });
    } catch {
      return undefined;
    }
  }, [flowInstance]);

  const activeTab = tabs.find((t) => t.relativePath === activeTabPath) ?? tabs[0];
  // Handle multi-selection from ReactFlow
  const onSelectionChange = useCallback((params: OnSelectionChangeParams) => {
    setSelectedNodeIds(params.nodes.map((n) => n.id));
  }, []);

  // --- Clipboard (copy/cut/paste/duplicate) for the context menu ---
  interface ClipboardEdge {
    sourceIndex: number;
    targetIndex: number;
    sourceHandle?: string | null;
    targetHandle?: string | null;
  }
  interface ClipboardData {
    nodes: Array<{ data: PipelineNodeData; position: { x: number; y: number } }>;
    edges: ClipboardEdge[];
  }
  interface ContextMenuState {
    x: number;
    y: number;
    targetIds: string[];
    flowPos: { x: number; y: number } | null;
  }

  const clipboardRef = useRef<ClipboardData | null>(null);
  const pasteCountRef = useRef(0);
  const [hasClipboard, setHasClipboard] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const cloneJson = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

  const copyNodesToClipboard = useCallback(
    (ids: string[]) => {
      const targets = nodes.filter((n) => ids.includes(n.id));
      if (targets.length === 0) return;
      const indexById = new Map(targets.map((n, i) => [n.id, i]));
      clipboardRef.current = {
        nodes: targets.map((n) => {
          const data = cloneJson(n.data) as Record<string, unknown>;
          delete data._shapeLabel;
          delete data._shapeError;
          return {
            data: data as PipelineNodeData,
            position: { ...n.position },
          };
        }),
        edges: edges
          .filter((e) => indexById.has(e.source) && indexById.has(e.target))
          .map((e) => ({
            sourceIndex: indexById.get(e.source)!,
            targetIndex: indexById.get(e.target)!,
            sourceHandle: e.sourceHandle,
            targetHandle: e.targetHandle,
          })),
      };
      setHasClipboard(true);
    },
    [nodes, edges],
  );

  const deleteNodesById = useCallback(
    (ids: string[]) => {
      ids.forEach((id) => onDeleteNode(id));
      setSelectedNodeIds((prev) => prev.filter((id) => !ids.includes(id)));
    },
    [onDeleteNode],
  );

  const selectOnlyNodes = useCallback(
    (ids: string[]) => {
      const previouslySelected = [...selectedNodeIds];
      setSelectedNodeIds(ids);
      queueMicrotask(() => {
        ids.forEach((id) => flowInstance?.updateNode(id, { selected: true }));
        previouslySelected.forEach((id) => {
          if (!ids.includes(id)) flowInstance?.updateNode(id, { selected: false });
        });
      });
    },
    [flowInstance, selectedNodeIds],
  );

  const pasteClipboard = useCallback(
    (atFlowPos?: { x: number; y: number } | null) => {
      const clip = clipboardRef.current;
      if (!clip) return;
      let items: ClipboardData['nodes'];
      if (atFlowPos) {
        const minX = Math.min(...clip.nodes.map((n) => n.position.x));
        const minY = Math.min(...clip.nodes.map((n) => n.position.y));
        items = clip.nodes.map((n) => ({
          data: cloneJson(n.data),
          position: { x: n.position.x - minX + atFlowPos.x, y: n.position.y - minY + atFlowPos.y },
        }));
      } else {
        pasteCountRef.current += 1;
        const offset = 48 * pasteCountRef.current;
        items = clip.nodes.map((n) => ({
          data: cloneJson(n.data),
          position: { x: n.position.x + offset, y: n.position.y + offset },
        }));
      }
      const previouslySelected = [...selectedNodeIds];
      onPasteNodes(items, cloneJson(clip.edges), (createdIds) => {
        setSelectedNodeIds(createdIds);
        queueMicrotask(() => {
          createdIds.forEach((id) => flowInstance?.updateNode(id, { selected: true }));
          previouslySelected.forEach((id) => {
            if (!createdIds.includes(id)) flowInstance?.updateNode(id, { selected: false });
          });
        });
      });
    },
    [onPasteNodes, flowInstance, selectedNodeIds],
  );

  const handleNodeContextMenu = (e: ReactMouseEvent, node: Node<PipelineNodeData>) => {
    e.preventDefault();
    const targetIds = selectedNodeIds.includes(node.id) ? [...selectedNodeIds] : [node.id];
    if (!selectedNodeIds.includes(node.id)) {
      selectOnlyNodes([node.id]);
    }
    setContextMenu({ x: e.clientX, y: e.clientY, targetIds, flowPos: null });
  };

  const handlePaneContextMenu = (e: ReactMouseEvent | MouseEvent) => {
    e.preventDefault();
    let flowPos: { x: number; y: number } | null;
    try {
      flowPos = flowInstance?.screenToFlowPosition({ x: e.clientX, y: e.clientY }) ?? null;
    } catch {
      flowPos = null;
    }
    setContextMenu({ x: e.clientX, y: e.clientY, targetIds: [], flowPos });
  };

  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  useEffect(() => {
    if (!contextMenu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [contextMenu]);

  // Keyboard shortcuts: Delete removes the selection; Ctrl/Cmd+C/X/V/D
  // copy, cut, paste (at the viewport center) and duplicate it. Inputs
  // and text areas keep their native behavior.
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) =>
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      (target instanceof HTMLElement && target.isContentEditable);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;
      if (e.key === 'Delete' && selectedNodeIds.length > 0) {
        e.preventDefault();
        selectedNodeIds.forEach((id) => onDeleteNode(id));
        setSelectedNodeIds([]);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'v') {
          if (clipboardRef.current) {
            e.preventDefault();
            pasteClipboard(getViewportCenter() ?? null);
          }
        } else if (key === 'c' && selectedNodeIds.length > 0) {
          e.preventDefault();
          copyNodesToClipboard(selectedNodeIds);
        } else if (key === 'x' && selectedNodeIds.length > 0) {
          e.preventDefault();
          copyNodesToClipboard(selectedNodeIds);
          deleteNodesById(selectedNodeIds);
        } else if (key === 'd' && selectedNodeIds.length > 0) {
          e.preventDefault();
          copyNodesToClipboard(selectedNodeIds);
          pasteClipboard(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedNodeIds,
    onDeleteNode,
    copyNodesToClipboard,
    deleteNodesById,
    pasteClipboard,
    getViewportCenter,
  ]);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeIds[0]) ?? null,
    [nodes, selectedNodeIds],
  );

  // The inspector sidebar only exists for a single-node selection: with
  // none or multiple nodes selected it is unmounted and the canvas expands.
  const showRightSidebar = selectedNodeIds.length === 1 && selectedNode !== null;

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
          <button className="btn" onClick={onExportPy}>
            <Code2 size={13} />
            Exportar .py
          </button>
          {activeTab?.doc.kind === 'training' &&
            (!isTraining ? (
              <button className="btn btn-primary" onClick={onStartTraining}>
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
              setSelectedNodeIds([]);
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

      <div
        className="workspace"
        style={{
          gridTemplateColumns: showRightSidebar
            ? `${leftSidebarWidth}px minmax(0, 1fr) ${rightSidebarWidth}px`
            : `${leftSidebarWidth}px minmax(0, 1fr) 0px`,
        }}
      >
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
                        onClick={() => {
                          onAddNode(
                            item.kind,
                            undefined,
                            selectedNodeIds,
                            getViewportCenter(),
                            setSelectedNodeIds,
                            flowInstance,
                          );
                        }}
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
                      onClick={() => {
                        onAddNode(
                          'model_ref',
                          model,
                          selectedNodeIds,
                          getViewportCenter(),
                          setSelectedNodeIds,
                          flowInstance,
                        );
                      }}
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
          <div
            className="panel-resize-handle"
            style={{ right: 0 }}
            onPointerDown={handleLeftResize(1)}
            role="separator"
            aria-orientation="vertical"
            aria-label="Arraste para redimensionar a biblioteca de componentes"
            aria-valuenow={Math.round(leftSidebarWidth)}
            title="Arraste para redimensionar"
          />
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

          <div className="canvas-flow" ref={canvasWrapRef}>
            <ReactFlow<Node<PipelineNodeData>, Edge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              isValidConnection={(connection) => canConnect(connection, nodes, edges)}
              onSelectionChange={onSelectionChange}
              onNodeClick={(e, node) => {
                // If clicking on a node that's already selected and no modifier key, select only this node
                if (
                  selectedNodeIds.includes(node.id) &&
                  !e.ctrlKey &&
                  !e.metaKey &&
                  selectedNodeIds.length > 1
                ) {
                  setSelectedNodeIds([node.id]);
                }
              }}
              onNodeDoubleClick={(_e, node) => {
                if (node.data.kind === 'model_ref' && node.data.modelRelativePath) {
                  onOpenModelRef(node.data.modelRelativePath);
                }
              }}
              onPaneClick={() => setSelectedNodeIds([])}
              onNodeContextMenu={handleNodeContextMenu}
              onPaneContextMenu={handlePaneContextMenu}
              onInit={setFlowInstance}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.2}
              colorMode="light"
              selectionMode={SelectionMode.Partial}
              selectionOnDrag={true}
              panOnDrag={[1]}
              zoomOnScroll={true}
              panOnScroll={false}
              // @ts-expect-error - Type mismatch due to generic constraints, but component works at runtime
              connectionLineComponent={CustomConnectionLine}
            >
              <Background gap={20} size={1} color="#c3c6d2" />
              <MiniMap
                nodeColor="#1e4d8c"
                maskColor="rgba(249, 249, 255, 0.7)"
                style={{ background: '#ffffff', border: '1px solid #c3c6d2' }}
                pannable={true}
              />
            </ReactFlow>
          </div>
        </main>

        {showRightSidebar && (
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
                <label
                  className="toggle-row"
                  title="Desabilitar ignora o nó no treino/código (bypass)"
                >
                  <input
                    type="checkbox"
                    checked={selectedNode ? selectedNode.data.enabled !== false : false}
                    disabled={!selectedNode}
                    onChange={(e) =>
                      selectedNode &&
                      onUpdateNodeData(selectedNode.id, { enabled: e.target.checked })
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
                  onClick={() => setSelectedNodeIds([trainerNode!.id])}
                  title="Selecionar o nó Trainer no canvas"
                >
                  <span>Trainer</span>
                  <span className="mono" style={{ fontSize: 10, color: 'var(--muted)' }}>
                    {trainer.epochs} ép. · bs {trainer.batchSize} · {trainer.optimizer}
                  </span>
                </button>
              ) : activeTab?.doc.kind === 'training' ? (
                <p className="flow-level-note">
                  Sem nó Trainer: adicione um para configurar o job.
                </p>
              ) : null}
            </div>

            <div className="sidebar-right-scroll">
              <NodeInspector
                node={selectedNode}
                availableModels={availableModels}
                onChange={onUpdateNodeData}
                onDelete={(id) => {
                  onDeleteNode(id);
                  if (selectedNodeIds.includes(id)) {
                    setSelectedNodeIds((prev) => prev.filter((nid) => nid !== id));
                  }
                }}
              />

              <div className="node-docs-section">
                <div className="sidebar-title">
                  <BookOpen size={12} />
                  Instruções &amp; Documentação
                </div>
                {selectedDoc ? (
                  <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                    <strong style={{ display: 'block', marginBottom: 4 }}>
                      {selectedDoc.title}
                    </strong>
                    <p style={{ margin: 0 }}>{selectedDoc.summary}</p>
                    <div className="tip-card">
                      <span>Dica de pesquisa</span>
                      {selectedDoc.shapeTip}
                    </div>
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>
                    Selecione um nó no canvas para ver os parâmetros e a documentação técnica
                    PyTorch.
                  </p>
                )}
              </div>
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
                    title="Submeter este job para treino"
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
            <div
              className="panel-resize-handle"
              style={{ left: 0 }}
              onPointerDown={handleRightResize(-1)}
              role="separator"
              aria-orientation="vertical"
              aria-label="Arraste para redimensionar o inspetor"
              aria-valuenow={Math.round(rightSidebarWidth)}
              title="Arraste para redimensionar"
            />
          </aside>
        )}
      </div>

      {contextMenu && (
        <>
          <div
            className="canvas-context-overlay"
            onClick={closeContextMenu}
            onContextMenu={(e) => {
              e.preventDefault();
              closeContextMenu();
            }}
          />
          <div
            className="canvas-context-menu"
            role="menu"
            style={{
              left: Math.max(8, Math.min(contextMenu.x, window.innerWidth - 196)),
              top: Math.max(8, Math.min(contextMenu.y, window.innerHeight - 260)),
            }}
            onContextMenu={(e) => e.preventDefault()}
          >
            {contextMenu.targetIds.length > 0 && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="canvas-context-item"
                  onClick={() => {
                    copyNodesToClipboard(contextMenu.targetIds);
                    closeContextMenu();
                  }}
                >
                  <span>Copiar</span>
                  <kbd>Ctrl+C</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="canvas-context-item"
                  onClick={() => {
                    copyNodesToClipboard(contextMenu.targetIds);
                    deleteNodesById(contextMenu.targetIds);
                    closeContextMenu();
                  }}
                >
                  <span>Recortar</span>
                  <kbd>Ctrl+X</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="canvas-context-item"
                  onClick={() => {
                    copyNodesToClipboard(contextMenu.targetIds);
                    pasteClipboard(null);
                    closeContextMenu();
                  }}
                >
                  <span>Duplicar</span>
                  <kbd>Ctrl+D</kbd>
                </button>
                {contextMenu.targetIds.length === 1 &&
                  (() => {
                    const node = nodes.find((n) => n.id === contextMenu.targetIds[0]);
                    return node?.data.kind === 'model_ref' && node.data.modelRelativePath ? (
                      <button
                        type="button"
                        role="menuitem"
                        className="canvas-context-item"
                        onClick={() => {
                          onOpenModelRef(node.data.modelRelativePath as string);
                          closeContextMenu();
                        }}
                      >
                        <span>Abrir arquitetura</span>
                      </button>
                    ) : null;
                  })()}
                <div className="canvas-context-separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="canvas-context-item danger"
                  onClick={() => {
                    deleteNodesById(contextMenu.targetIds);
                    closeContextMenu();
                  }}
                >
                  <span>Excluir</span>
                  <kbd>Del</kbd>
                </button>
                <div className="canvas-context-separator" />
              </>
            )}
            <button
              type="button"
              role="menuitem"
              className="canvas-context-item"
              disabled={!hasClipboard}
              onClick={() => {
                pasteClipboard(contextMenu.flowPos);
                closeContextMenu();
              }}
            >
              <span>Colar</span>
              <kbd>Ctrl+V</kbd>
            </button>
            <button
              type="button"
              role="menuitem"
              className="canvas-context-item"
              disabled={nodes.length === 0}
              onClick={() => {
                selectOnlyNodes(nodes.map((n) => n.id));
                closeContextMenu();
              }}
            >
              <span>Selecionar tudo</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
