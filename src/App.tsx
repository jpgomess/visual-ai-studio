import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
  type ReactFlowInstance,
} from '@xyflow/react';
import { FlowEditor, type EditorTab } from './components/FlowEditor';
import { collectModelsFromTree } from './components/NodeInspector';
import { ProjectHome } from './components/ProjectHome';
import { ProjectHub } from './components/ProjectHub';
import { RunsModal } from './components/RunsModal';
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
import { canConnect, findFreeSourceHandle } from './utils/connectionValidation';

function createDefaultNodeData(
  kind: NodeKind,
  presetModel?: { name: string; relativePath: string },
): PipelineNodeData {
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
        label: presetModel ? `Modelo: ${presetModel.name}` : 'Modelo Referenciado',
        modelRelativePath: presetModel?.relativePath ?? '',
        modelName: presetModel?.name ?? '',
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
    case 'replicate':
      return { kind: 'replicate', label: 'Replicate (2×)', outputs: 2 };
  }
}

// Canonical, persistable representations of the canvas. Strips the
// shape-inference annotations injected into decorated nodes and preserves
// edge handles (needed by replicate nodes with multiple outputs).
function serializeFlowNodes(nodes: Node<PipelineNodeData>[]) {
  return nodes.map((n) => {
    const data = { ...n.data } as Record<string, unknown>;
    delete data._shapeLabel;
    delete data._shapeError;
    return {
      id: n.id,
      type: 'pipeline' as const,
      position: n.position,
      data: data as PipelineNodeData,
    };
  });
}

function serializeFlowEdges(edges: Edge[]) {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    ...(e.sourceHandle ? { sourceHandle: e.sourceHandle } : {}),
    ...(e.targetHandle ? { targetHandle: e.targetHandle } : {}),
    animated: e.animated,
  }));
}

function canvasSnapshot(nodes: Node<PipelineNodeData>[], edges: Edge[]): string {
  return JSON.stringify({
    nodes: serializeFlowNodes(nodes),
    edges: serializeFlowEdges(edges),
  });
}

const AUTOSAVE_DELAY_MS = 600;

// Vertical gap between the bottom edge of the previously selected node
// and the top edge of a newly added node. Anchoring to the bottom edge
// (instead of a fixed offset from the top) keeps the link length
// constant regardless of the previous node's height.
const NEW_NODE_GAP_Y = 24;

// Fixed width of .pipeline-node in index.css. ReactFlow positions nodes
// by their top-left corner, so centering a new node in the viewport
// means subtracting half of this width (and half of its height).
const NODE_WIDTH = 256;

// Height of a rendered pipeline node: measured by ReactFlow when
// available, otherwise estimated from the number of summary lines
// (header ~30px + body padding 16px + ~15.4px per row).
function getNodeHeight(node: Node<PipelineNodeData>): number {
  const measuredHeight = node.measured?.height;
  if (measuredHeight) return measuredHeight;
  const lineCounts: Record<NodeKind, number> = {
    input: 1,
    dataset: 3,
    preprocess: 2,
    dense: 1,
    conv2d: 2,
    batchnorm: 1,
    dropout: 1,
    flatten: 1,
    add: 1,
    concat: 1,
    output: 1,
    model_ref: 2,
    trainer: 3,
    replicate: 1,
  };
  const lines = lineCounts[node.data.kind] ?? 1;
  return 30 + 16 + lines * 15.4 + Math.max(0, lines - 1) * 2;
}

type ViewMode = 'home' | 'editor' | 'flow-window';

interface FlowWindowParams {
  projectPath: string;
  flowRelativePath: string;
}

function parseFlowWindowHash(): FlowWindowParams | null {
  const hash = window.location.hash;
  if (!hash.startsWith('#/flow/')) return null;
  const encoded = hash.slice('#/flow/'.length);
  try {
    const decoded = decodeURIComponent(encoded);
    const [projectPath, flowRelativePath] = decoded.split('|', 2);
    if (projectPath && flowRelativePath) {
      return { projectPath, flowRelativePath };
    }
  } catch {
    // ignore
  }
  return null;
}

function findNodeByPath(items: ProjectTreeItem[], relPath: string): ProjectTreeItem | null {
  for (const item of items) {
    if (item.relativePath === relPath) return item;
    if (item.children) {
      const found = findNodeByPath(item.children, relPath);
      if (found) return found;
    }
  }
  return null;
}

function FlowWindowView({
  projectPath,
  flowRelativePath,
  onClose,
}: {
  projectPath: string;
  flowRelativePath: string;
  onClose: () => void;
}) {
  const [flowDoc, setFlowDoc] = useState<FlowDocument | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<PipelineNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [_selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const lastSavedRef = useRef<{ path: string; json: string } | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  const [isTraining, setIsTraining] = useState(false);
  const [epochs, setEpochs] = useState<TrainingEpochEvent[]>([]);
  const [logs, setLogs] = useState<string[]>([]);
  const [exportedModelPath, setExportedModelPath] = useState<string | null>(null);
  const [showRunsModal, setShowRunsModal] = useState(false);
  const [runs, setRuns] = useState<RunRecord[]>([]);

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

  useEffect(() => {
    let cancelled = false;
    window.electronAPI
      ?.readFlow(projectPath, flowRelativePath)
      .then((doc) => {
        if (cancelled) return;
        setFlowDoc(doc);
        const loadedNodes: Node<PipelineNodeData>[] = doc.nodes.map((n) => ({
          id: n.id,
          type: 'pipeline',
          position: n.position,
          data: n.data,
        }));
        const loadedEdges: Edge[] = doc.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle ?? undefined,
          targetHandle: e.targetHandle ?? undefined,
          animated: e.animated ?? true,
        }));
        setNodes(loadedNodes);
        setEdges(loadedEdges);
        lastSavedRef.current = {
          path: flowRelativePath,
          json: canvasSnapshot(loadedNodes, loadedEdges),
        };
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err.message || 'Falha ao carregar fluxo');
      });
    return () => {
      cancelled = true;
    };
  }, [projectPath, flowRelativePath]);

  // Training events are broadcast to all windows; this view must listen in
  // its own window or a job started here appears to do nothing.
  useEffect(() => {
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
        if (cur && window.electronAPI) {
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
          void window.electronAPI.saveRun(projectPath, record);
          activeRunRef.current = null;
        }
      } else if (event.type === 'error') {
        setIsTraining(false);
        setLogs((prev) => [...prev, `ERRO: ${event.message}`]);
      }
    });
    return () => unsub?.();
  }, [projectPath]);

  const shapeInfo = useMemo(
    () =>
      inferFlowShapes(
        nodes.map((n) => ({ id: n.id, type: 'pipeline', position: n.position, data: n.data })),
        edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
      ),
    [nodes, edges],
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
    [nodes, shapeInfo],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      // Each input/output handle carries a single link.
      if (!canConnect(connection, nodes, edges)) return;
      setEdges((eds) => addEdge({ ...connection, animated: true }, eds));
    },
    [setEdges, nodes, edges],
  );

  const addNode = (
    kind: NodeKind,
    presetModel?: { name: string; relativePath: string },
    selectedNodeIds?: string[],
    viewportCenter?: { x: number; y: number },
    onSetSelection?: (ids: string[]) => void,
    flowInstance?: ReactFlowInstance<Node<PipelineNodeData>, Edge> | null,
  ) => {
    const id = `n-${kind}-${Date.now()}`;
    const newNodeData = createDefaultNodeData(kind, presetModel);

    // Calculate position based on selection and viewport
    let position = { x: 220 + Math.random() * 160, y: 120 + Math.random() * 140 };
    let anchorNode: Node<PipelineNodeData> | null = null;

    if (selectedNodeIds && selectedNodeIds.length > 0) {
      // Find the "last" selected node (the one with no outgoing edges to other selected nodes)
      // or the one furthest down/right in the chain
      const selectedNodes = nodes.filter((n) => selectedNodeIds.includes(n.id));
      let targetNode = selectedNodes[0];

      // Try to find the last node in a chain (no outgoing edges to other selected nodes)
      for (const node of selectedNodes) {
        const hasOutgoingToSelected = edges.some(
          (e) => e.source === node.id && selectedNodeIds.includes(e.target),
        );
        if (!hasOutgoingToSelected) {
          targetNode = node;
          break;
        }
      }

      anchorNode = targetNode;

      // Position below the target node, anchored to its bottom edge so
      // the link length is the same for every node height
      position = {
        x: targetNode.position.x + (Math.random() - 0.5) * 40, // slight horizontal randomness
        y: targetNode.position.y + getNodeHeight(targetNode) + NEW_NODE_GAP_Y,
      };
    } else if (viewportCenter) {
      // Center the new node by its middle (not its top-left corner, which
      // is what ReactFlow positions) in the visible viewport, with some
      // randomness
      const newNodeHeight = getNodeHeight({
        id,
        type: 'pipeline',
        position: { x: 0, y: 0 },
        data: newNodeData,
      });
      position = {
        x: viewportCenter.x - NODE_WIDTH / 2 + (Math.random() - 0.5) * 100,
        y: viewportCenter.y - newNodeHeight / 2 + (Math.random() - 0.5) * 100,
      };
    }

    const newNode: Node<PipelineNodeData> = {
      id,
      type: 'pipeline',
      position,
      data: newNodeData,
    };
    setNodes((nds) => [...nds, newNode]);
    // Auto-connect from the anchor (last selected) node, but only onto a
    // still-free output handle: each handle carries a single link, so a
    // node whose output(s) are already connected stays unconnected.
    if (anchorNode && selectedNodeIds && selectedNodeIds.length > 0) {
      const freeHandle = findFreeSourceHandle(anchorNode, edges);
      if (freeHandle) {
        const edge = {
          id: `e-${anchorNode.id}-${id}`,
          source: anchorNode.id,
          target: id,
          animated: true,
        } as any;
        if (freeHandle.handle) edge.sourceHandle = freeHandle.handle;
        setEdges((eds) => addEdge(edge, eds));
      }
      // Change selection to the new node - update both local state and ReactFlow
      onSetSelection?.([id]);
      // Wait for node to be rendered in ReactFlow before updating selection
      queueMicrotask(() => {
        flowInstance?.updateNode(id, { selected: true });
        // Deselect the previously selected node(s)
        selectedNodeIds.forEach((sid) => {
          if (sid !== id) {
            flowInstance?.updateNode(sid, { selected: false });
          }
        });
      });
    }
  };

  const updateNodeData = (id: string, patch: Partial<PipelineNodeData>) => {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, ...patch } as PipelineNodeData } : n,
      ),
    );
  };

  const deleteNode = (id: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
  };

  const addPastedNodes = (
    items: Array<{ data: PipelineNodeData; position: { x: number; y: number } }>,
    pastedEdges: Array<{
      sourceIndex: number;
      targetIndex: number;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    }>,
    onCreated?: (ids: string[]) => void,
  ) => {
    if (items.length === 0) return;
    const base = Date.now();
    const createdIds = items.map((item, i) => `n-${item.data.kind}-${base}-${i}`);
    const newNodes: Node<PipelineNodeData>[] = items.map((item, i) => ({
      id: createdIds[i],
      type: 'pipeline',
      position: { ...item.position },
      data: JSON.parse(JSON.stringify(item.data)) as PipelineNodeData,
    }));
    setNodes((nds) => [...nds, ...newNodes]);
    const newEdges: Edge[] = pastedEdges.map((e, i) => ({
      id: `e-${createdIds[e.sourceIndex]}-${createdIds[e.targetIndex]}-${base}-${i}`,
      source: createdIds[e.sourceIndex],
      target: createdIds[e.targetIndex],
      sourceHandle: e.sourceHandle ?? undefined,
      targetHandle: e.targetHandle ?? undefined,
      animated: true,
    }));
    if (newEdges.length > 0) {
      setEdges((eds) => [...eds, ...newEdges]);
    }
    onCreated?.(createdIds);
  };

  const resolveModelsForFlow = useCallback(async (): Promise<Record<string, FlowDocument>> => {
    const map: Record<string, FlowDocument> = {};
    if (!window.electronAPI) return map;
    for (const n of nodes) {
      if (n.data.kind === 'model_ref' && n.data.modelRelativePath) {
        const doc = await window.electronAPI.readFlow(projectPath, n.data.modelRelativePath);
        map[n.data.modelRelativePath] = doc;
      }
    }
    return map;
  }, [nodes, projectPath]);

  const handleStartTraining = async () => {
    const resolvedModels = await resolveModelsForFlow();
    const runId = `run-${Date.now()}`;
    setEpochs([]);
    setLogs([]);
    setExportedModelPath(null);
    setIsTraining(true);

    activeRunRef.current = {
      runId,
      startedAt: Date.now(),
      flowRelativePath,
      flowName: flowDoc?.name ?? 'Fluxo',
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
      projectPath,
      flowRelativePath,
      flowName: flowDoc?.name ?? 'Fluxo',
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
    if (!flowDoc) return;
    const resolved = await resolveModelsForFlow();
    const currentDoc: FlowDocument = {
      ...flowDoc,
      nodes: serializeFlowNodes(nodes),
      edges: serializeFlowEdges(edges),
    };
    const code = generatePyTorchCode(currentDoc, resolved);
    await window.electronAPI?.savePythonFile(`${flowDoc.name}.py`, code);
  };

  const persistFlow = async () => {
    if (!flowDoc || !window.electronAPI) return;
    const serNodes = serializeFlowNodes(nodes);
    const serEdges = serializeFlowEdges(edges);
    const json = JSON.stringify({ nodes: serNodes, edges: serEdges });
    if (lastSavedRef.current?.path === flowRelativePath && lastSavedRef.current.json === json) {
      return;
    }
    const updatedDoc: FlowDocument = {
      ...flowDoc,
      updatedAt: new Date().toISOString(),
      nodes: serNodes,
      edges: serEdges,
    };
    try {
      await window.electronAPI.saveFlow(projectPath, flowRelativePath, updatedDoc);
    } catch (err) {
      console.error('Autosave failed:', err);
      return;
    }
    lastSavedRef.current = { path: flowRelativePath, json };
    setFlowDoc(updatedDoc);
  };

  const persistFlowRef = useRef(persistFlow);
  useEffect(() => {
    persistFlowRef.current = persistFlow;
  });

  const flushAutosave = useCallback(async () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    await persistFlowRef.current();
  }, []);

  // Autosave: any canvas modification (nodes, edges, parameters) is
  // persisted automatically after a short debounce.
  useEffect(() => {
    if (!flowDoc || !window.electronAPI) return;
    const json = canvasSnapshot(nodes, edges);
    if (lastSavedRef.current?.path === flowRelativePath && lastSavedRef.current.json === json) {
      return;
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void persistFlowRef.current();
    }, AUTOSAVE_DELAY_MS);
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [nodes, edges, flowDoc, flowRelativePath]);

  if (!flowDoc) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          background: '#f9f9ff',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>Carregando fluxo...</div>
          <div style={{ color: '#434750' }}>{flowRelativePath}</div>
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          background: '#f9f9ff',
        }}
      >
        <div
          style={{
            textAlign: 'center',
            padding: 24,
            background: '#fff',
            borderRadius: 8,
            boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
          }}
        >
          <h2 style={{ color: '#ba1a1a', marginBottom: 8 }}>Erro ao carregar fluxo</h2>
          <p style={{ color: '#434750' }}>{error}</p>
          <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    );
  }
  if (!flowDoc) {
    return null;
  }

  const currentDocForCode: FlowDocument = {
    ...flowDoc,
    nodes: serializeFlowNodes(nodes),
    edges: serializeFlowEdges(edges),
  };
  const generatedCodePreview = generatePyTorchCode(currentDocForCode, {});

  const openRunsModal = async () => {
    if (window.electronAPI) {
      const list = await window.electronAPI.listRuns(projectPath, flowRelativePath);
      setRuns(list);
    }
    setShowRunsModal(true);
  };

  return (
    <>
      <FlowEditor
        projectName={flowDoc.name}
        tabs={[{ relativePath: flowRelativePath, doc: flowDoc }]}
        activeTabPath={flowRelativePath}
        nodes={decoratedNodes}
        edges={edges}
        availableModels={[]}
        pythonStatus={null}
        isTraining={isTraining}
        epochs={epochs}
        logs={logs}
        exportedModelPath={exportedModelPath}
        onBackToHome={async () => {
          await flushAutosave();
          onClose();
        }}
        onSelectTab={() => {}}
        onCloseTab={onClose}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onAddNode={addNode}
        onPasteNodes={addPastedNodes}
        onUpdateNodeData={updateNodeData}
        onDeleteNode={deleteNode}
        onSetSelection={(ids) => setSelectedNodeIds(ids)}
        onOpenModelRef={(rel) =>
          window.electronAPI?.openFlowWindow(projectPath, rel, 'Modelo Referenciado')
        }
        onExportPy={handleExportPy}
        onOpenRunsModal={() => void openRunsModal()}
        onStartTraining={handleStartTraining}
        onStopTraining={handleStopTraining}
        onExportModel={() => {}}
      />
      {showRunsModal && (
        <RunsModal
          runs={runs}
          generatedCode={generatedCodePreview}
          onClose={() => setShowRunsModal(false)}
          onExportCode={handleExportPy}
          onExportCheckpoint={(ckpt) => window.electronAPI?.saveModelFile(ckpt)}
        />
      )}
    </>
  );
}

export default function App() {
  const flowWindowParams = parseFlowWindowHash();
  const isFlowWindow = flowWindowParams !== null;

  const [project, setProject] = useState<ProjectEntry | null>(null);
  const [tree, setTree] = useState<ProjectTreeItem[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>(isFlowWindow ? 'flow-window' : 'home');
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [showRunsModal, setShowRunsModal] = useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<PipelineNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [_selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const lastSavedRef = useRef<{ path: string; json: string } | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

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
    [tabs, activeTabPath],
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
        } else if (project && window.electronAPI) {
          // Run started in a flow window: its own view saved the record.
          // Refresh this window's list so the home reflects it.
          window.electronAPI.listRuns(project.path).then(setRuns);
        }
      } else if (event.type === 'error') {
        setIsTraining(false);
        setLogs((prev) => [...prev, `ERRO: ${event.message}`]);
      }
    });
    // Runs saved from flow windows are not pushed here; refresh on focus.
    const handleFocus = () => {
      if (project && window.electronAPI) {
        window.electronAPI.listRuns(project.path).then(setRuns);
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      unsub?.();
      window.removeEventListener('focus', handleFocus);
    };
  }, [project]);

  const syncCanvasFromTab = useCallback(
    (tab: EditorTab | null) => {
      if (!tab) {
        lastSavedRef.current = null;
        setNodes([]);
        setEdges([]);
        return;
      }
      const loadedNodes: Node<PipelineNodeData>[] = tab.doc.nodes.map((n) => ({
        id: n.id,
        type: 'pipeline',
        position: n.position,
        data: n.data,
      }));
      const loadedEdges: Edge[] = tab.doc.edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? undefined,
        targetHandle: e.targetHandle ?? undefined,
        animated: e.animated ?? true,
      }));
      lastSavedRef.current = {
        path: tab.relativePath,
        json: canvasSnapshot(loadedNodes, loadedEdges),
      };
      setNodes(loadedNodes);
      setEdges(loadedEdges);
    },
    [setEdges, setNodes],
  );

  const openFlowInNewWindow = useCallback(
    async (relativePath: string, flowName?: string) => {
      if (!project || !window.electronAPI) return;
      const name = flowName ?? findNodeByPath(tree, relativePath)?.name ?? 'Fluxo';
      await window.electronAPI.openFlowWindow(project.path, relativePath, name);
    },
    [project, tree],
  );

  const handleOpenProject = async (projectPath: string) => {
    if (!window.electronAPI) return;
    const res = await window.electronAPI.openProject(projectPath);
    setProject(res.project);
    setTree(res.tree);
    setTabs([]);
    setActiveTabPath(null);
    setViewMode('home');
    const runList = await window.electronAPI.listRuns(projectPath);
    setRuns(runList);
  };

  const handleEnterDemoMode = () => {
    setProject({
      name: 'Demo Preview',
      path: '/demo',
      lastOpenedAt: new Date().toISOString(),
    });
    setTree([
      {
        name: 'projetos',
        relativePath: 'projetos',
        type: 'folder',
        children: [
          {
            name: 'Experimentos_Base',
            relativePath: 'projetos/Experimentos_Base',
            type: 'folder',
            children: [
              {
                name: 'models',
                relativePath: 'projetos/Experimentos_Base/models',
                type: 'folder',
                children: [
                  {
                    name: 'MLP_Base',
                    relativePath: 'projetos/Experimentos_Base/models/MLP_Base.model.vai.json',
                    type: 'model',
                  },
                ],
              },
              {
                name: 'jobs',
                relativePath: 'projetos/Experimentos_Base/jobs',
                type: 'folder',
                children: [
                  {
                    name: 'Treino_Inicial',
                    relativePath: 'projetos/Experimentos_Base/jobs/Treino_Inicial.train.vai.json',
                    type: 'training',
                  },
                ],
              },
              {
                name: 'datasets',
                relativePath: 'projetos/Experimentos_Base/datasets',
                type: 'folder',
                children: [],
              },
            ],
          },
        ],
      },
      {
        name: 'shared',
        relativePath: 'shared',
        type: 'folder',
        children: [{ name: 'models', relativePath: 'shared/models', type: 'folder', children: [] }],
      },
    ]);
    setViewMode('home');
  };

  const saveActiveTab = useCallback(async () => {
    if (!activeTab || !project) return;
    const serNodes = serializeFlowNodes(nodes);
    const serEdges = serializeFlowEdges(edges);
    const json = JSON.stringify({ nodes: serNodes, edges: serEdges });
    if (
      lastSavedRef.current?.path === activeTab.relativePath &&
      lastSavedRef.current.json === json
    ) {
      return;
    }
    const updatedDoc: FlowDocument = {
      ...activeTab.doc,
      updatedAt: new Date().toISOString(),
      nodes: serNodes,
      edges: serEdges,
    };
    if (window.electronAPI) {
      try {
        await window.electronAPI.saveFlow(project.path, activeTab.relativePath, updatedDoc);
      } catch (err) {
        console.error('Autosave failed:', err);
        return;
      }
    }
    lastSavedRef.current = { path: activeTab.relativePath, json };
    setTabs((prev) =>
      prev.map((t) => (t.relativePath === activeTab.relativePath ? { ...t, doc: updatedDoc } : t)),
    );
  }, [activeTab, edges, nodes, project]);

  const saveActiveTabRef = useRef(saveActiveTab);
  useEffect(() => {
    saveActiveTabRef.current = saveActiveTab;
  });

  const flushAutosave = useCallback(async () => {
    if (autosaveTimerRef.current !== null) {
      window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
    await saveActiveTabRef.current();
  }, []);

  // Autosave: any modification to the active job/model flow (nodes, edges,
  // node parameters such as dataset settings) is persisted automatically
  // after a short debounce. onBackToHome / training start also flush it.
  useEffect(() => {
    if (!activeTab || !project || !window.electronAPI) return;
    const json = canvasSnapshot(nodes, edges);
    if (
      lastSavedRef.current?.path === activeTab.relativePath &&
      lastSavedRef.current.json === json
    ) {
      return;
    }
    autosaveTimerRef.current = window.setTimeout(() => {
      autosaveTimerRef.current = null;
      void saveActiveTabRef.current();
    }, AUTOSAVE_DELAY_MS);
    return () => {
      if (autosaveTimerRef.current !== null) {
        window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [nodes, edges, activeTab, project]);

  const handleCreateFlow = async (parentRel: string, name: string, kind: FlowKind) => {
    if (!project || !window.electronAPI) return;
    const res = await window.electronAPI.createFlow(project.path, parentRel, name, kind);
    setTree(res.tree);
  };

  const handleCreateFolder = async (parentRel: string, name: string) => {
    if (!project || !window.electronAPI) return;
    const newTree = await window.electronAPI.createFolder(project.path, parentRel, name);
    setTree(newTree);
  };

  const closeTab = async (relPath: string) => {
    if (relPath === activeTabPath) {
      await flushAutosave();
    }
    const remaining = tabs.filter((t) => t.relativePath !== relPath);
    setTabs(remaining);
    if (remaining.length === 0) {
      setActiveTabPath(null);
      setViewMode('home');
    } else if (activeTabPath === relPath) {
      const next = remaining[remaining.length - 1];
      setActiveTabPath(next.relativePath);
      syncCanvasFromTab(next);
    }
  };

  const shapeInfo = useMemo(
    () =>
      inferFlowShapes(
        nodes.map((n) => ({ id: n.id, type: 'pipeline', position: n.position, data: n.data })),
        edges.map((e) => ({ id: e.id, source: e.source, target: e.target })),
      ),
    [nodes, edges],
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
    [nodes, shapeInfo],
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      // Each input/output handle carries a single link.
      if (!canConnect(connection, nodes, edges)) return;
      setEdges((eds) => addEdge({ ...connection, animated: true }, eds));
    },
    [setEdges, nodes, edges],
  );

  const addNode = (
    kind: NodeKind,
    presetModel?: { name: string; relativePath: string },
    selectedNodeIds?: string[],
    viewportCenter?: { x: number; y: number },
    onSetSelection?: (ids: string[]) => void,
    flowInstance?: ReactFlowInstance<Node<PipelineNodeData>, Edge> | null,
  ) => {
    const id = `n-${kind}-${Date.now()}`;
    const newNodeData = createDefaultNodeData(kind, presetModel);

    // Calculate position based on selection and viewport
    let position = { x: 220 + Math.random() * 160, y: 120 + Math.random() * 140 };
    let anchorNode: Node<PipelineNodeData> | null = null;

    if (selectedNodeIds && selectedNodeIds.length > 0) {
      // Find the "last" selected node (the one with no outgoing edges to other selected nodes)
      // or the one furthest down/right in the chain
      const selectedNodes = nodes.filter((n) => selectedNodeIds.includes(n.id));
      let targetNode = selectedNodes[0];

      // Try to find the last node in a chain (no outgoing edges to other selected nodes)
      for (const node of selectedNodes) {
        const hasOutgoingToSelected = edges.some(
          (e) => e.source === node.id && selectedNodeIds.includes(e.target),
        );
        if (!hasOutgoingToSelected) {
          targetNode = node;
          break;
        }
      }

      anchorNode = targetNode;

      // Position below the target node, anchored to its bottom edge so
      // the link length is the same for every node height
      position = {
        x: targetNode.position.x + (Math.random() - 0.5) * 40, // slight horizontal randomness
        y: targetNode.position.y + getNodeHeight(targetNode) + NEW_NODE_GAP_Y,
      };
    } else if (viewportCenter) {
      // Center the new node by its middle (not its top-left corner, which
      // is what ReactFlow positions) in the visible viewport, with some
      // randomness
      const newNodeHeight = getNodeHeight({
        id,
        type: 'pipeline',
        position: { x: 0, y: 0 },
        data: newNodeData,
      });
      position = {
        x: viewportCenter.x - NODE_WIDTH / 2 + (Math.random() - 0.5) * 100,
        y: viewportCenter.y - newNodeHeight / 2 + (Math.random() - 0.5) * 100,
      };
    }

    const newNode: Node<PipelineNodeData> = {
      id,
      type: 'pipeline',
      position,
      data: newNodeData,
    };
    setNodes((nds) => [...nds, newNode]);
    // Auto-connect from the anchor (last selected) node, but only onto a
    // still-free output handle: each handle carries a single link, so a
    // node whose output(s) are already connected stays unconnected.
    if (anchorNode && selectedNodeIds && selectedNodeIds.length > 0) {
      const freeHandle = findFreeSourceHandle(anchorNode, edges);
      if (freeHandle) {
        const edge = {
          id: `e-${anchorNode.id}-${id}`,
          source: anchorNode.id,
          target: id,
          animated: true,
        } as any;
        if (freeHandle.handle) edge.sourceHandle = freeHandle.handle;
        setEdges((eds) => addEdge(edge, eds));
      }
      // Change selection to the new node - update both local state and ReactFlow
      onSetSelection?.([id]);
      // Wait for node to be rendered in ReactFlow before updating selection
      queueMicrotask(() => {
        flowInstance?.updateNode(id, { selected: true });
        // Deselect the previously selected node(s)
        selectedNodeIds.forEach((sid) => {
          if (sid !== id) {
            flowInstance?.updateNode(sid, { selected: false });
          }
        });
      });
    }
  };

  const updateNodeData = (id: string, patch: Partial<PipelineNodeData>) => {
    setNodes((nds) =>
      nds.map((n) =>
        n.id === id ? { ...n, data: { ...n.data, ...patch } as PipelineNodeData } : n,
      ),
    );
  };

  const deleteNode = (id: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== id));
    setEdges((eds) => eds.filter((e) => e.source !== id && e.target !== id));
  };

  const addPastedNodes = (
    items: Array<{ data: PipelineNodeData; position: { x: number; y: number } }>,
    pastedEdges: Array<{
      sourceIndex: number;
      targetIndex: number;
      sourceHandle?: string | null;
      targetHandle?: string | null;
    }>,
    onCreated?: (ids: string[]) => void,
  ) => {
    if (items.length === 0) return;
    const base = Date.now();
    const createdIds = items.map((item, i) => `n-${item.data.kind}-${base}-${i}`);
    const newNodes: Node<PipelineNodeData>[] = items.map((item, i) => ({
      id: createdIds[i],
      type: 'pipeline',
      position: { ...item.position },
      data: JSON.parse(JSON.stringify(item.data)) as PipelineNodeData,
    }));
    setNodes((nds) => [...nds, ...newNodes]);
    const newEdges: Edge[] = pastedEdges.map((e, i) => ({
      id: `e-${createdIds[e.sourceIndex]}-${createdIds[e.targetIndex]}-${base}-${i}`,
      source: createdIds[e.sourceIndex],
      target: createdIds[e.targetIndex],
      sourceHandle: e.sourceHandle ?? undefined,
      targetHandle: e.targetHandle ?? undefined,
      animated: true,
    }));
    if (newEdges.length > 0) {
      setEdges((eds) => [...eds, ...newEdges]);
    }
    onCreated?.(createdIds);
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
      nodes: serializeFlowNodes(nodes),
      edges: serializeFlowEdges(edges),
    };
    const code = generatePyTorchCode(currentDoc, resolved);
    await window.electronAPI?.savePythonFile(`${activeTab.doc.name}.py`, code);
  };

  const generatedCode = useMemo(() => {
    if (!activeTab) return '';
    const currentDoc: FlowDocument = {
      ...activeTab.doc,
      nodes: serializeFlowNodes(nodes),
      edges: serializeFlowEdges(edges),
    };
    return generatePyTorchCode(currentDoc, {});
  }, [activeTab, edges, nodes]);

  // Render Flow Window
  if (isFlowWindow && flowWindowParams) {
    return (
      <FlowWindowView
        projectPath={flowWindowParams.projectPath}
        flowRelativePath={flowWindowParams.flowRelativePath}
        onClose={() => window.close()}
      />
    );
  }

  if (!project) {
    return <ProjectHub onOpenProject={handleOpenProject} onEnterDemoMode={handleEnterDemoMode} />;
  }

  return (
    <>
      {viewMode === 'home' || !activeTabPath ? (
        <ProjectHome
          project={project}
          tree={tree}
          runs={runs}
          pythonStatus={pythonStatus}
          onBackToWelcome={() => setProject(null)}
          onOpenFlow={openFlowInNewWindow}
          onCreateFlow={handleCreateFlow}
          onCreateFolder={handleCreateFolder}
        />
      ) : (
        <FlowEditor
          projectName={project.name}
          tabs={tabs}
          activeTabPath={activeTabPath}
          nodes={decoratedNodes}
          edges={edges}
          availableModels={availableModels}
          pythonStatus={pythonStatus}
          isTraining={isTraining}
          epochs={epochs}
          logs={logs}
          exportedModelPath={exportedModelPath}
          onBackToHome={async () => {
            await saveActiveTab();
            setViewMode('home');
          }}
          onSelectTab={async (rel) => {
            await flushAutosave();
            const tab = tabs.find((t) => t.relativePath === rel) ?? null;
            setActiveTabPath(rel);
            syncCanvasFromTab(tab);
          }}
          onCloseTab={closeTab}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onAddNode={addNode}
          onPasteNodes={addPastedNodes}
          onUpdateNodeData={updateNodeData}
          onDeleteNode={deleteNode}
          onSetSelection={(ids) => setSelectedNodeIds(ids)}
          onOpenModelRef={(rel) => {
            const model = availableModels.find((m) => m.relativePath === rel);
            openFlowInNewWindow(rel, model?.name ?? 'Modelo Referenciado');
          }}
          onExportPy={handleExportPy}
          onOpenRunsModal={() => setShowRunsModal(true)}
          onStartTraining={handleStartTraining}
          onStopTraining={handleStopTraining}
          onExportModel={() => {
            if (exportedModelPath) window.electronAPI?.saveModelFile(exportedModelPath);
          }}
        />
      )}

      {showRunsModal && (
        <RunsModal
          runs={runs}
          generatedCode={generatedCode}
          onClose={() => setShowRunsModal(false)}
          onExportCode={handleExportPy}
          onExportCheckpoint={(ckpt) => window.electronAPI?.saveModelFile(ckpt)}
        />
      )}
    </>
  );
}
