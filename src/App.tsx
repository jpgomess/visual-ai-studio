import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
} from '@xyflow/react';
import {
  Boxes,
  BrainCircuit,
  Code2,
  FolderKanban,
  GitBranch,
  History,
  Play,
  Save,
  Square,
  X,
} from 'lucide-react';
import { NodeInspector, collectModelsFromTree } from './components/NodeInspector';
import { PipelineNode } from './components/PipelineNode';
import { ProjectHub } from './components/ProjectHub';
import { ProjectSidebar } from './components/ProjectSidebar';
import { RunsModal } from './components/RunsModal';
import { TrainingPanel } from './components/TrainingPanel';
import type {
  FlowDocument,
  FlowKind,
  NodeKind,
  PipelineNodeData,
  ProjectEntry,
  ProjectTreeItem,
  PythonStatus,
  RunRecord,
  TrainingEpochEvent,
} from './types/pipeline';
import { generatePyTorchCode } from './utils/pytorchCodegen';
import { inferFlowShapes } from './utils/shapeInference';

const nodeTypes = { pipeline: PipelineNode };

interface OpenTab {
  relativePath: string;
  doc: FlowDocument;
  dirty: boolean;
}

function createDefaultNodeData(kind: NodeKind): PipelineNodeData {
  switch (kind) {
    case 'input':
      return { kind: 'input', label: 'Input', shapeText: '8' };
    case 'dataset':
      return {
        kind: 'dataset',
        label: 'Dataset',
        sourceType: 'synthetic',
        filePath: '',
        targetColumn: 'target',
        taskType: 'classification',
        trainSplit: 0.8,
        imageSize: 64,
        numFeatures: 8,
        numClasses: 2,
      };
    case 'preprocess':
      return {
        kind: 'preprocess',
        label: 'Preprocess',
        normalize: true,
        randomFlip: false,
        randomRotation: 0,
      };
    case 'dense':
      return { kind: 'dense', label: 'Dense (64)', units: 64, activation: 'relu', dropout: 0 };
    case 'conv2d':
      return {
        kind: 'conv2d',
        label: 'Conv2D',
        filters: 16,
        kernelSize: 3,
        stride: 1,
        padding: 1,
        activation: 'relu',
        poolSize: 2,
      };
    case 'batchnorm':
      return { kind: 'batchnorm', label: 'BatchNorm', mode: '1d' };
    case 'dropout':
      return { kind: 'dropout', label: 'Dropout', rate: 0.2 };
    case 'flatten':
      return { kind: 'flatten', label: 'Flatten' };
    case 'add':
      return { kind: 'add', label: 'Add (Skip)' };
    case 'concat':
      return { kind: 'concat', label: 'Concat', dim: 1 };
    case 'output':
      return { kind: 'output', label: 'Output', units: 2, activation: 'none' };
    case 'model_ref':
      return {
        kind: 'model_ref',
        label: 'Modelo Referenciado',
        modelRelativePath: '',
        modelName: '',
      };
    case 'trainer':
      return {
        kind: 'trainer',
        label: 'Trainer',
        optimizer: 'adam',
        learningRate: 0.001,
        scheduler: 'none',
        epochs: 15,
        batchSize: 32,
        loss: 'cross_entropy',
        earlyStoppingPatience: 0,
        device: 'auto',
      };
  }
}

const DEMO_FLOW: FlowDocument = {
  id: 'demo-flow',
  name: 'Demo_Pipeline',
  kind: 'training',
  updatedAt: new Date().toISOString(),
  nodes: [
    {
      id: 'd-ds',
      type: 'pipeline',
      position: { x: 60, y: 180 },
      data: createDefaultNodeData('dataset'),
    },
    {
      id: 'd-l1',
      type: 'pipeline',
      position: { x: 330, y: 180 },
      data: createDefaultNodeData('dense'),
    },
    {
      id: 'd-out',
      type: 'pipeline',
      position: { x: 600, y: 180 },
      data: createDefaultNodeData('output'),
    },
    {
      id: 'd-tr',
      type: 'pipeline',
      position: { x: 860, y: 180 },
      data: createDefaultNodeData('trainer'),
    },
  ],
  edges: [
    { id: 'de1', source: 'd-ds', target: 'd-l1', animated: true },
    { id: 'de2', source: 'd-l1', target: 'd-out', animated: true },
    { id: 'de3', source: 'd-out', target: 'd-tr', animated: true },
  ],
};

export default function App() {
  const [project, setProject] = useState<ProjectEntry | null>(null);
  const [tree, setTree] = useState<ProjectTreeItem[]>([]);
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [showRunsModal, setShowRunsModal] = useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<PipelineNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const [pythonStatus, setPythonStatus] = useState<PythonStatus | null>(null);
  const [isTraining, setIsTraining] = useState(false);
  const [epochs, setEpochs] = useState<TrainingEpochEvent[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [exportedModelPath, setExportedModelPath] = useState<string | null>(null);

  const activeRunRef = useRef<{
    runId: string;
    startedAt: number;
    flowRelativePath: string;
    flowName: string;
    epochs: TrainingEpochEvent[];
    logs: string[];
    snapshotNodes: Node<PipelineNodeData>[];
    snapshotEdges: Edge[];
  } | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.relativePath === activeTabPath) ?? null,
    [tabs, activeTabPath]
  );

  const availableModels = useMemo(() => collectModelsFromTree(tree), [tree]);

  useEffect(() => {
    window.electronAPI?.checkPython().then(setPythonStatus);
    const unsub = window.electronAPI?.onTrainingEvent((event) => {
      if (event.type === 'epoch') {
        setEpochs((prev) => [...prev, event]);
        activeRunRef.current?.epochs.push(event);
      } else if (event.type === 'log') {
        setLogs((prev) => [...prev, event.message]);
        activeRunRef.current?.logs.push(event.message);
      } else if (event.type === 'done') {
        setIsTraining(false);
        setExportedModelPath(event.bestCheckpointPath);
        const doneMsg = `Treinamento concluído! Acurácia: ${(event.finalAccuracy * 100).toFixed(1)}%`;
        setLogs((prev) => [...prev, doneMsg]);

        const cur = activeRunRef.current;
        if (cur && project && window.electronAPI) {
          cur.logs.push(doneMsg);
          const record: RunRecord = {
            id: cur.runId,
            flowRelativePath: cur.flowRelativePath,
            flowName: cur.flowName,
            createdAt: new Date(cur.startedAt).toISOString(),
            durationMs: Date.now() - cur.startedAt,
            status: 'completed',
            epochs: cur.epochs,
            logs: cur.logs,
            finalLoss: event.finalLoss,
            finalAccuracy: event.finalAccuracy,
            bestCheckpointPath: event.bestCheckpointPath,
            lastCheckpointPath: event.lastCheckpointPath,
            snapshot: {
              nodes: cur.snapshotNodes.map((n) => ({
                id: n.id,
                type: 'pipeline',
                position: n.position,
                data: n.data,
              })),
              edges: cur.snapshotEdges.map((e) => ({
                id: e.id,
                source: e.source,
                target: e.target,
                animated: e.animated,
              })),
            },
          };
          window.electronAPI.saveRun(project.path, record).then(() => {
            window.electronAPI?.listRuns(project.path).then(setRuns);
          });
          activeRunRef.current = null;
        }
      } else if (event.type === 'error') {
        setIsTraining(false);
        setLogs((prev) => [...prev, `ERRO: ${event.message}`]);
      }
    });
    return () => unsub?.();
  }, [project]);

  const syncCanvasFromTab = useCallback(
    (tab: OpenTab | null) => {
      if (!tab) {
        setNodes([]);
        setEdges([]);
        setSelectedNodeId(null);
        return;
      }
      setNodes(
        tab.doc.nodes.map((n) => ({
          id: n.id,
          type: 'pipeline',
          position: n.position,
          data: n.data,
        }))
      );
      setEdges(
        tab.doc.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          animated: e.animated ?? true,
        }))
      );
      setSelectedNodeId(null);
    },
    [setEdges, setNodes]
  );

  const openFlowInTab = useCallback(
    async (relativePath: string) => {
      const existing = tabs.find((t) => t.relativePath === relativePath);
      if (existing) {
        setActiveTabPath(relativePath);
        syncCanvasFromTab(existing);
        return;
      }
      if (!project || !window.electronAPI) return;
      const doc = await window.electronAPI.readFlow(project.path, relativePath);
      const newTab: OpenTab = { relativePath, doc, dirty: false };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabPath(relativePath);
      syncCanvasFromTab(newTab);
    },
    [project, syncCanvasFromTab, tabs]
  );

  const handleOpenProject = async (projectPath: string) => {
    if (!window.electronAPI) return;
    const res = await window.electronAPI.openProject(projectPath);
    setProject(res.project);
    setTree(res.tree);
    setTabs([]);
    setActiveTabPath(null);
    const runList = await window.electronAPI.listRuns(projectPath);
    setRuns(runList);

    // Abre o primeiro fluxo encontrado automaticamente
    const findFirstFlow = (items: ProjectTreeItem[]): string | null => {
      for (const it of items) {
        if (it.type === 'training' || it.type === 'model') return it.relativePath;
        if (it.children) {
          const found = findFirstFlow(it.children);
          if (found) return found;
        }
      }
      return null;
    };
    const first = findFirstFlow(res.tree);
    if (first) {
      const doc = await window.electronAPI.readFlow(projectPath, first);
      const tab: OpenTab = { relativePath: first, doc, dirty: false };
      setTabs([tab]);
      setActiveTabPath(first);
      syncCanvasFromTab(tab);
    }
  };

  const handleEnterDemoMode = () => {
    setProject({
      name: 'Demo Preview',
      path: '/demo',
      lastOpenedAt: new Date().toISOString(),
    });
    setTree([
      { name: 'Demo_Pipeline', relativePath: 'pipelines/Demo.train.vai.json', type: 'training' },
    ]);
    const tab: OpenTab = {
      relativePath: 'pipelines/Demo.train.vai.json',
      doc: DEMO_FLOW,
      dirty: false,
    };
    setTabs([tab]);
    setActiveTabPath(tab.relativePath);
    syncCanvasFromTab(tab);
  };

  const saveActiveTab = useCallback(async () => {
    if (!activeTab || !project) return;
    const updatedDoc: FlowDocument = {
      ...activeTab.doc,
      updatedAt: new Date().toISOString(),
      nodes: nodes.map((n) => ({
        id: n.id,
        type: 'pipeline',
        position: n.position,
        data: n.data,
      })),
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        animated: e.animated,
      })),
    };
    if (window.electronAPI) {
      await window.electronAPI.saveFlow(project.path, activeTab.relativePath, updatedDoc);
    }
    setTabs((prev) =>
      prev.map((t) =>
        t.relativePath === activeTab.relativePath ? { ...t, doc: updatedDoc, dirty: false } : t
      )
    );
  }, [activeTab, edges, nodes, project]);

  const handleCreateFlow = async (parentRel: string, name: string, kind: FlowKind) => {
    if (!project || !window.electronAPI) return;
    const res = await window.electronAPI.createFlow(project.path, parentRel, name, kind);
    setTree(res.tree);
    const tab: OpenTab = { relativePath: res.relativePath, doc: res.doc, dirty: false };
    setTabs((prev) => [...prev, tab]);
    setActiveTabPath(res.relativePath);
    syncCanvasFromTab(tab);
  };

  const handleCreateFolder = async (parentRel: string, name: string) => {
    if (!project || !window.electronAPI) return;
    const newTree = await window.electronAPI.createFolder(project.path, parentRel, name);
    setTree(newTree);
  };

  const closeTab = (relPath: string) => {
    const remaining = tabs.filter((t) => t.relativePath !== relPath);
    setTabs(remaining);
    if (activeTabPath === relPath) {
      const next = remaining[remaining.length - 1] ?? null;
      setActiveTabPath(next?.relativePath ?? null);
      syncCanvasFromTab(next);
    }
  };

  // Shape inference em tempo real
  const shapeInfo = useMemo(
    () =>
      inferFlowShapes(
        nodes.map((n) => ({ id: n.id, type: 'pipeline', position: n.position, data: n.data })),
        edges.map((e) => ({ id: e.id, source: e.source, target: e.target }))
      ),
    [nodes, edges]
  );

  const decoratedNodes = useMemo(
    () =>
      nodes.map((n) => ({
        ...n,
        data: {
          ...n.data,
          _shapeLabel: shapeInfo[n.id]?.label,
          _shapeError: shapeInfo[n.id]?.error,
        },
      })),
    [nodes, shapeInfo]
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) ?? null,
    [nodes, selectedNodeId]
  );

  const onConnect = useCallback(
    (connection: Connection) =>
      setEdges((eds) => addEdge({ ...connection, animated: true }, eds)),
    [setEdges]
  );

  const addNode = (kind: NodeKind) => {
    const id = `n-${kind}-${Date.now()}`;
    const newNode: Node<PipelineNodeData> = {
      id,
      type: 'pipeline',
      position: { x: 220 + Math.random() * 160, y: 120 + Math.random() * 140 },
      data: createDefaultNodeData(kind),
    };
    setNodes((nds) => [...nds, newNode]);
    setSelectedNodeId(id);
  };

  const updateNodeData = (id: string, patch: Partial<PipelineNodeData>) => {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, ...patch } as PipelineNodeData } : n
      )
    );
  };

  const deleteNode = (id: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
    if (selectedNodeId === id) setSelectedNodeId(null);
  };

  const resolveModelsForFlow = useCallback(async (): Promise<Record<string, FlowDocument>> => {
    const map: Record<string, FlowDocument> = {};
    if (!project || !window.electronAPI) return map;
    for (const n of nodes) {
      if (n.data.kind === 'model_ref' && n.data.modelRelativePath) {
        const doc = await window.electronAPI.readFlow(project.path, n.data.modelRelativePath);
        map[n.data.modelRelativePath] = doc;
      }
    }
    return map;
  }, [nodes, project]);

  const handleStartTraining = async () => {
    if (!activeTab || !project) return;
    await saveActiveTab();
    const resolvedModels = await resolveModelsForFlow();

    const runId = `run-${Date.now()}`;
    setEpochs([]);
    setLogs([]);
    setExportedModelPath(null);
    setIsTraining(true);

    activeRunRef.current = {
      runId,
      startedAt: Date.now(),
      flowRelativePath: activeTab.relativePath,
      flowName: activeTab.doc.name,
      epochs: [],
      logs: [],
      snapshotNodes: nodes,
      snapshotEdges: edges,
    };

    const resolvedSpecModels: Record<
      string,
      {
        name: string;
        nodes: Array<{ id: string; data: PipelineNodeData }>;
        edges: Array<{ source: string; target: string }>;
      }
    > = {};
    for (const [k, v] of Object.entries(resolvedModels)) {
      resolvedSpecModels[k] = {
        name: v.name,
        nodes: v.nodes.map((n) => ({ id: n.id, data: n.data })),
        edges: v.edges.map((e) => ({ source: e.source, target: e.target })),
      };
    }

    await window.electronAPI?.startTraining({
      projectPath: project.path,
      flowRelativePath: activeTab.relativePath,
      flowName: activeTab.doc.name,
      runId,
      outputDir: '',
      nodes: nodes.map((n) => ({ id: n.id, data: n.data })),
      edges: edges.map((e) => ({ source: e.source, target: e.target })),
      resolvedModels: resolvedSpecModels,
    });
  };

  const handleStopTraining = async () => {
    await window.electronAPI?.stopTraining();
    setIsTraining(false);
  };

  const handleExportPy = async () => {
    if (!activeTab) return;
    const resolved = await resolveModelsForFlow();
    const currentDoc: FlowDocument = {
      ...activeTab.doc,
      nodes: nodes.map((n) => ({ id: n.id, type: 'pipeline', position: n.position, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    };
    const code = generatePyTorchCode(currentDoc, resolved);
    await window.electronAPI?.savePythonFile(`${activeTab.doc.name}.py`, code);
  };

  const generatedCode = useMemo(() => {
    if (!activeTab) return '';
    const currentDoc: FlowDocument = {
      ...activeTab.doc,
      nodes: nodes.map((n) => ({ id: n.id, type: 'pipeline', position: n.position, data: n.data })),
      edges: edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
    };
    return generatePyTorchCode(currentDoc, {});
  }, [activeTab, edges, nodes]);

  if (!project) {
    return (
      <ProjectHub
        onOpenProject={handleOpenProject}
        onEnterDemoMode={handleEnterDemoMode}
      />
    );
  }

  const paletteKinds: Array<{ kind: NodeKind; label: string }> =
    activeTab?.doc.kind === 'model'
      ? [
          { kind: 'input', label: 'Input' },
          { kind: 'dense', label: 'Dense' },
          { kind: 'conv2d', label: 'Conv2D' },
          { kind: 'batchnorm', label: 'BatchNorm' },
          { kind: 'dropout', label: 'Dropout' },
          { kind: 'flatten', label: 'Flatten' },
          { kind: 'add', label: 'Add (Skip)' },
          { kind: 'concat', label: 'Concat' },
          { kind: 'output', label: 'Output' },
        ]
      : [
          { kind: 'dataset', label: 'Dataset' },
          { kind: 'preprocess', label: 'Preprocess' },
          { kind: 'model_ref', label: 'Modelo Ref' },
          { kind: 'dense', label: 'Dense' },
          { kind: 'conv2d', label: 'Conv2D' },
          { kind: 'batchnorm', label: 'BatchNorm' },
          { kind: 'flatten', label: 'Flatten' },
          { kind: 'output', label: 'Output' },
          { kind: 'trainer', label: 'Trainer' },
        ];

  return (
    <div className="studio-layout">
      <header className="topbar">
        <div className="topbar-brand">
          <button
            className="btn"
            style={{ padding: '4px 8px' }}
            onClick={() => setProject(null)}
            title="Voltar ao Hub de Projetos"
          >
            <FolderKanban size={14} />
            Projetos
          </button>
          <BrainCircuit size={18} color="#3b82f6" />
          <span>{project.name}</span>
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
          <button className="btn" onClick={saveActiveTab} disabled={!activeTab}>
            <Save size={13} />
            Salvar
          </button>
          <button className="btn" onClick={handleExportPy} disabled={!activeTab}>
            <Code2 size={13} />
            Exportar .py
          </button>
          <button className="btn" onClick={() => setShowRunsModal(true)}>
            <History size={13} />
            Runs & Inferência
          </button>
          {activeTab?.doc.kind === 'training' &&
            (!isTraining ? (
              <button className="btn btn-primary" onClick={handleStartTraining}>
                <Play size={13} />
                Treinar
              </button>
            ) : (
              <button className="btn btn-danger" onClick={handleStopTraining}>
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
              setActiveTabPath(t.relativePath);
              syncCanvasFromTab(t);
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
                closeTab(t.relativePath);
              }}
            >
              <X size={12} />
            </span>
          </div>
        ))}
      </div>

      <div className="workspace">
        <ProjectSidebar
          projectName={project.name}
          tree={tree}
          activeFlowPath={activeTabPath}
          runs={runs}
          onSelectFlow={openFlowInTab}
          onCreateFlow={handleCreateFlow}
          onCreateFolder={handleCreateFolder}
          onOpenRunsModal={() => setShowRunsModal(true)}
        />

        <main className="canvas-wrap">
          {!activeTab ? (
            <div
              style={{
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--muted)',
                fontSize: 14,
              }}
            >
              Selecione ou crie um fluxo na barra lateral para começar.
            </div>
          ) : (
            <ReactFlow
              nodes={decoratedNodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
              onNodeDoubleClick={(_e, node) => {
                if (node.data.kind === 'model_ref' && node.data.modelRelativePath) {
                  openFlowInTab(node.data.modelRelativePath);
                }
              }}
              onPaneClick={() => setSelectedNodeId(null)}
              fitView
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
          )}
        </main>

        <aside className="sidebar-right">
          {activeTab && (
            <div className="sidebar-section" style={{ maxHeight: 155 }}>
              <div className="sidebar-title">
                Adicionar Nó ({activeTab.doc.kind === 'model' ? 'Arquitetura' : 'Treinamento'})
              </div>
              <div className="palette-grid">
                {paletteKinds.map((item) => (
                  <button
                    key={item.kind}
                    className="palette-chip"
                    onClick={() => addNode(item.kind)}
                  >
                    + {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          <NodeInspector
            node={selectedNode}
            availableModels={availableModels}
            onChange={updateNodeData}
            onDelete={deleteNode}
          />

          <TrainingPanel
            isTraining={isTraining}
            epochs={epochs}
            logs={logs}
            exportedModelPath={exportedModelPath}
            onExportModel={() => {
              if (exportedModelPath) window.electronAPI?.saveModelFile(exportedModelPath);
            }}
          />
        </aside>
      </div>

      {showRunsModal && (
        <RunsModal
          runs={runs}
          generatedCode={generatedCode}
          onClose={() => setShowRunsModal(false)}
          onExportCode={handleExportPy}
          onExportCheckpoint={(ckpt) => window.electronAPI?.saveModelFile(ckpt)}
        />
      )}
    </div>
  );
}
