import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
  type Edge,
  type Node,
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
  }
}

const DEMO_MODEL: FlowDocument = {
  id: 'demo-model',
  name: 'MLP_Base',
  kind: 'model',
  updatedAt: new Date().toISOString(),
  nodes: [
    {
      id: 'm-in',
      type: 'pipeline',
      position: { x: 60, y: 180 },
      data: createDefaultNodeData('input'),
    },
    {
      id: 'm-d1',
      type: 'pipeline',
      position: { x: 320, y: 180 },
      data: createDefaultNodeData('dense'),
    },
    {
      id: 'm-out',
      type: 'pipeline',
      position: { x: 580, y: 180 },
      data: createDefaultNodeData('output'),
    },
  ],
  edges: [
    { id: 'me1', source: 'm-in', target: 'm-d1', animated: true },
    { id: 'me2', source: 'm-d1', target: 'm-out', animated: true },
  ],
};

const DEMO_FLOW: FlowDocument = {
  id: 'demo-flow',
  name: 'Treino_Inicial',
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
  const [viewMode, setViewMode] = useState<'home' | 'editor'>('home');
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTabPath, setActiveTabPath] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunRecord[]>([]);
  const [showRunsModal, setShowRunsModal] = useState(false);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<PipelineNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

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
        }
      } else if (event.type === 'error') {
        setIsTraining(false);
        setLogs((prev) => [...prev, `ERRO: ${event.message}`]);
      }
    });
    return () => unsub?.();
  }, [project]);

  const syncCanvasFromTab = useCallback(
    (tab: EditorTab | null) => {
      if (!tab) {
        setNodes([]);
        setEdges([]);
        return;
      }
      setNodes(
        tab.doc.nodes.map((n) => ({
          id: n.id,
          type: 'pipeline',
          position: n.position,
          data: n.data,
        })),
      );
      setEdges(
        tab.doc.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          animated: e.animated ?? true,
        })),
      );
    },
    [setEdges, setNodes],
  );

  const openFlowInEditor = useCallback(
    async (relativePath: string) => {
      const existing = tabs.find((t) => t.relativePath === relativePath);
      if (existing) {
        setActiveTabPath(relativePath);
        syncCanvasFromTab(existing);
        setViewMode('editor');
        return;
      }
      if (!project) return;
      if (!window.electronAPI) {
        const doc = relativePath.endsWith('.model.vai.json') ? DEMO_MODEL : DEMO_FLOW;
        const tab: EditorTab = { relativePath, doc };
        setTabs((prev) => [...prev, tab]);
        setActiveTabPath(relativePath);
        syncCanvasFromTab(tab);
        setViewMode('editor');
        return;
      }
      const doc = await window.electronAPI.readFlow(project.path, relativePath);
      const newTab: EditorTab = { relativePath, doc };
      setTabs((prev) => [...prev, newTab]);
      setActiveTabPath(relativePath);
      syncCanvasFromTab(newTab);
      setViewMode('editor');
    },
    [project, syncCanvasFromTab, tabs],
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
      prev.map((t) => (t.relativePath === activeTab.relativePath ? { ...t, doc: updatedDoc } : t)),
    );
  }, [activeTab, edges, nodes, project]);

  const handleCreateFlow = async (parentRel: string, name: string, kind: FlowKind) => {
    if (!project || !window.electronAPI) return;
    const res = await window.electronAPI.createFlow(project.path, parentRel, name, kind);
    setTree(res.tree);
    const tab: EditorTab = { relativePath: res.relativePath, doc: res.doc };
    setTabs((prev) => [...prev, tab]);
    setActiveTabPath(res.relativePath);
    syncCanvasFromTab(tab);
    setViewMode('editor');
  };

  const handleCreateFolder = async (parentRel: string, name: string) => {
    if (!project || !window.electronAPI) return;
    const newTree = await window.electronAPI.createFolder(project.path, parentRel, name);
    setTree(newTree);
  };

  const closeTab = (relPath: string) => {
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
    (connection: Connection) => setEdges((eds) => addEdge({ ...connection, animated: true }, eds)),
    [setEdges],
  );

  const addNode = (kind: NodeKind, presetModel?: { name: string; relativePath: string }) => {
    const id = `n-${kind}-${Date.now()}`;
    const newNode: Node<PipelineNodeData> = {
      id,
      type: 'pipeline',
      position: { x: 220 + Math.random() * 160, y: 120 + Math.random() * 140 },
      data: createDefaultNodeData(kind, presetModel),
    };
    setNodes((nds) => [...nds, newNode]);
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
          onOpenFlow={openFlowInEditor}
          onCreateFlow={handleCreateFlow}
          onCreateFolder={handleCreateFolder}
          onOpenRunsModal={() => setShowRunsModal(true)}
          onExportCheckpoint={(ckpt) => window.electronAPI?.saveModelFile(ckpt)}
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
          onSelectTab={(rel) => {
            const tab = tabs.find((t) => t.relativePath === rel) ?? null;
            setActiveTabPath(rel);
            syncCanvasFromTab(tab);
          }}
          onCloseTab={closeTab}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onAddNode={addNode}
          onUpdateNodeData={updateNodeData}
          onDeleteNode={deleteNode}
          onOpenModelRef={openFlowInEditor}
          onSave={saveActiveTab}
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
