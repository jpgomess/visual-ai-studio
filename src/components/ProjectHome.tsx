import {
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Boxes,
  ChevronRight,
  Clock,
  Database,
  Download,
  Folder,
  FolderPlus,
  GitBranch,
  Layers,
  PlayCircle,
  Plus,
  Search,
  X,
} from 'lucide-react';
import type {
  FlowKind,
  ProjectEntry,
  ProjectTreeItem,
  PythonStatus,
  RunRecord,
  TrainingEpochEvent,
} from '../types/pipeline';
import { RunCompareChart, TrainingCurves, TrainingLogs } from './TrainingPanel';
import { InferenceTester } from './InferenceTester';
import { useResizableWidth } from '../hooks/useResizableWidth';

interface ProjectHomeProps {
  project: ProjectEntry;
  tree: ProjectTreeItem[];
  runs: RunRecord[];
  pythonStatus: PythonStatus | null;
  isTraining: boolean;
  liveEpochs: TrainingEpochEvent[];
  liveLogs: string[];
  onBackToWelcome: () => void;
  onOpenFlow: (relativePath: string) => void;
  onCreateFlow: (parentRel: string, name: string, kind: FlowKind) => void;
  onCreateFolder: (parentRel: string, name: string) => void;
}

type JobDetailTab = 'info' | 'logs' | 'curvas' | 'runs' | 'inferencia';

const DRAWER_MIN_HEIGHT = 104;
const DRAWER_DEFAULT_HEIGHT = 280;
const DRAWER_HEIGHT_STORAGE_KEY = 'visual-ai:job-drawer-height';

function loadDrawerHeight(): number {
  try {
    const raw = localStorage.getItem(DRAWER_HEIGHT_STORAGE_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) return Math.max(DRAWER_MIN_HEIGHT, parsed);
    }
  } catch {
    // Storage unavailable (e.g. non-Electron preview): fall back to default.
  }
  return DRAWER_DEFAULT_HEIGHT;
}

function saveDrawerHeight(height: number) {
  try {
    localStorage.setItem(DRAWER_HEIGHT_STORAGE_KEY, String(Math.round(height)));
  } catch {
    // Ignore: persistence is best-effort.
  }
}

const JOB_DETAIL_TABS: Array<{ id: JobDetailTab; label: string }> = [
  { id: 'info', label: 'Info' },
  { id: 'logs', label: 'Logs' },
  { id: 'curvas', label: 'Curvas' },
  { id: 'runs', label: 'Runs' },
  { id: 'inferencia', label: 'Inferência' },
];

type Area = 'jobs' | 'models' | 'datasets';

const AREA_META: Record<
  Area,
  { label: string; icon: typeof GitBranch; emptyIcon: typeof Database }
> = {
  jobs: { label: 'Jobs', icon: GitBranch, emptyIcon: PlayCircle },
  models: { label: 'Modelos', icon: Boxes, emptyIcon: Boxes },
  datasets: { label: 'Datasets', icon: Database, emptyIcon: Database },
};

const SHARED_PATH = 'shared/models';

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

function itemIcon(item: ProjectTreeItem) {
  if (item.type === 'folder') return <Folder size={14} color="var(--accent)" />;
  if (item.type === 'model') return <Boxes size={14} color="var(--node-conv)" />;
  return <GitBranch size={14} color="var(--node-pooling)" />;
}

function itemTypeLabel(item: ProjectTreeItem) {
  if (item.type === 'folder') return 'Pasta';
  if (item.type === 'model') return 'Arquitetura';
  return 'Job de Treino';
}

function statusLabel(status: RunRecord['status']) {
  if (status === 'completed') return 'Concluído';
  if (status === 'running') return 'Em execução';
  if (status === 'failed') return 'Falhou';
  return 'Parado';
}

function formatDuration(ms: number) {
  const seconds = Math.round(ms / 1000);
  if (seconds >= 3600)
    return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  if (seconds >= 60) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${seconds}s`;
}

export function ProjectHome({
  project,
  tree,
  runs,
  pythonStatus,
  isTraining,
  liveEpochs,
  liveLogs,
  onBackToWelcome,
  onOpenFlow,
  onCreateFlow,
  onCreateFolder,
}: ProjectHomeProps) {
  const [activeArea, setActiveArea] = useState<Area>('jobs');
  const [searchQuery, setSearchQuery] = useState('');
  const [drillPath, setDrillPath] = useState<string | null>(null);
  const [selectedJobPath, setSelectedJobPath] = useState<string | null>(null);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<JobDetailTab>('info');
  const [drawerHeight, setDrawerHeight] = useState(loadDrawerHeight);
  const [sidebarWidth, handleSidebarResize] = useResizableWidth(
    'visual-ai:home-sidebar-width',
    256,
    180,
    520,
  );
  const homeMainRef = useRef<HTMLElement>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);

  const [newPrompt, setNewPrompt] = useState<{
    mode: 'folder' | 'dataset' | 'model' | 'training';
    parentRel: string;
  } | null>(null);
  const [newName, setNewName] = useState('');

  const sectionPath = drillPath ?? activeArea;
  const drillNode = drillPath ? findNodeByPath(tree, drillPath) : null;
  const sectionItems = useMemo(
    () => (drillNode ? drillNode.children : findNodeByPath(tree, sectionPath)?.children) ?? [],
    [drillNode, tree, sectionPath],
  );
  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return sectionItems;
    return sectionItems.filter(
      (item) =>
        item.name.toLowerCase().includes(query) || item.relativePath.toLowerCase().includes(query),
    );
  }, [searchQuery, sectionItems]);

  const scopedRuns = useMemo(() => {
    if (!drillPath) {
      return runs.filter((r) => r.flowRelativePath.startsWith(`${activeArea}/`));
    }
    const prefix = `${drillPath}/`;
    return runs.filter((r) => r.flowRelativePath.startsWith(prefix));
  }, [activeArea, drillPath, runs]);

  const lastRunByFlow = useMemo(() => {
    const map = new Map<string, RunRecord>();
    const sorted = [...scopedRuns].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    for (const run of sorted) {
      if (!map.has(run.flowRelativePath)) map.set(run.flowRelativePath, run);
    }
    return map;
  }, [scopedRuns]);

  // Bottom detail panel (like the reference jobs board): single click selects
  // a job; its runs/logs/curves/inference are inspected here, not in the
  // job canvas. Double-click still opens the job for parameterization.
  // No job is selected by default: the bottom detail drawer only exists
  // after the user clicks a job row (and disappears when deselected).
  const selectedJob =
    sectionItems.find((i) => i.type === 'training' && i.relativePath === selectedJobPath) ?? null;
  const jobRuns = useMemo(() => {
    if (!selectedJob) return [];
    return runs
      .filter((r) => r.flowRelativePath === selectedJob.relativePath)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [runs, selectedJob]);
  const selectedRun = jobRuns.find((r) => r.id === selectedRunId) ?? jobRuns[0] ?? null;
  const compareRuns = jobRuns.filter((r) => compareIds.includes(r.id));
  const toggleCompare = (id: string) => {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.slice(-1), id],
    );
  };
  const bestJobRun = jobRuns.reduce<RunRecord | null>((best, run) => {
    if (run.finalAccuracy === null) return best;
    return !best || (best.finalAccuracy ?? 0) < run.finalAccuracy ? run : best;
  }, null);
  const selectedDatasetNode = selectedRun?.snapshot.nodes.find((n) => n.data.kind === 'dataset');

  const completedRuns = scopedRuns.filter((r) => r.status === 'completed');
  const bestRun = completedRuns.reduce<RunRecord | null>((best, run) => {
    if (run.finalAccuracy === null) return best;
    return !best || (best.finalAccuracy ?? 0) < run.finalAccuracy ? run : best;
  }, null);
  const totalDuration = completedRuns.reduce((sum, run) => sum + run.durationMs, 0);

  const counts = useMemo(
    () => ({
      jobs: findNodeByPath(tree, 'jobs')?.children?.length ?? 0,
      models: findNodeByPath(tree, 'models')?.children?.length ?? 0,
      datasets: findNodeByPath(tree, 'datasets')?.children?.length ?? 0,
    }),
    [tree],
  );

  const sharedModels = findNodeByPath(tree, SHARED_PATH)?.children ?? [];

  const clearJobSelection = () => {
    setSelectedJobPath(null);
    setSelectedRunId(null);
    setCompareIds([]);
    // Drawer height intentionally persists across selections.
  };

  // Drag the drawer's top edge to resize it; content is clipped by the
  // current height (no reflow) and the drawer overlays the jobs table.
  const handleDrawerDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = drawerHeight;
    const maxHeight = Math.max(
      DRAWER_MIN_HEIGHT,
      (homeMainRef.current?.clientHeight ?? window.innerHeight) - 96,
    );
    let latestHeight = startHeight;
    const onMove = (ev: PointerEvent) => {
      const next = startHeight + (startY - ev.clientY);
      latestHeight = Math.min(maxHeight, Math.max(DRAWER_MIN_HEIGHT, next));
      setDrawerHeight(latestHeight);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      saveDrawerHeight(latestHeight);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  };

  const handleSelectArea = (area: Area) => {
    setActiveArea(area);
    setDrillPath(null);
    setSearchQuery('');
    clearJobSelection();
  };

  // Clicking empty space on the home main area deselects the job (and thus
  // removes the bottom detail drawer). Interactive elements keep their own
  // click behavior.
  const handleHomeMainClick = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('tr, button, a, input, textarea, select, label, .job-detail-panel')) {
      return;
    }
    clearJobSelection();
  };

  const handleConfirmNew = () => {
    const trimmed = newName.trim();
    if (!trimmed || !newPrompt) return;
    if (newPrompt.mode === 'folder' || newPrompt.mode === 'dataset') {
      onCreateFolder(newPrompt.parentRel, trimmed);
    } else {
      onCreateFlow(newPrompt.parentRel, trimmed, newPrompt.mode);
    }
    setNewName('');
    setNewPrompt(null);
  };

  const closeNewPrompt = () => {
    setNewPrompt(null);
    setNewName('');
  };

  const newPromptTitle =
    newPrompt?.mode === 'folder'
      ? 'Nova Pasta'
      : newPrompt?.mode === 'dataset'
        ? 'Novo Dataset'
        : newPrompt?.mode === 'model'
          ? 'Novo Modelo'
          : 'Novo Job';

  const openItem = (item: ProjectTreeItem) => {
    if (item.type === 'folder') {
      setDrillPath(item.relativePath);
      setSearchQuery('');
      clearJobSelection();
    } else {
      onOpenFlow(item.relativePath);
    }
  };

  const renderRows = (kind: 'jobs' | 'models' | 'datasets') => {
    if (filteredItems.length === 0) {
      return (
        <tr>
          <td colSpan={4}>
            <p className="empty-state">
              {drillNode
                ? 'Pasta vazia.'
                : kind === 'jobs'
                  ? 'Nenhum job neste projeto. Crie o primeiro para começar a treinar.'
                  : kind === 'models'
                    ? 'Nenhuma arquitetura salva. Crie um modelo reutilizável.'
                    : 'Nenhum dataset registrado. Crie uma pasta de dados.'}
            </p>
          </td>
        </tr>
      );
    }

    return filteredItems.map((item) => {
      const lastRun = lastRunByFlow.get(item.relativePath) ?? null;
      const handleDoubleClick = () => {
        if (item.type === 'folder') {
          openItem(item);
        } else {
          onOpenFlow(item.relativePath);
        }
      };
      const isSelectedJob =
        kind === 'jobs' &&
        item.type === 'training' &&
        selectedJob?.relativePath === item.relativePath;
      return (
        <tr
          key={item.relativePath}
          onDoubleClick={handleDoubleClick}
          onClick={() => {
            if (kind === 'jobs' && item.type === 'training') {
              if (selectedJob?.relativePath !== item.relativePath) {
                setSelectedRunId(null);
                setCompareIds([]);
                setDetailTab('info');
                // Drawer height persists when switching jobs directly.
              }
              setSelectedJobPath(item.relativePath);
            }
          }}
          className={isSelectedJob ? 'job-row-selected' : undefined}
          style={{ cursor: 'pointer' }}
        >
          <td>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {itemIcon(item)}
              <div style={{ minWidth: 0 }}>
                <div className="cell-title">{item.name}</div>
                <div className="cell-sub">{item.relativePath}</div>
              </div>
            </div>
          </td>
          {kind === 'jobs' ? (
            <>
              <td>
                {lastRun ? (
                  <>
                    <span className={`status-badge ${lastRun.status}`}>
                      {statusLabel(lastRun.status)}
                    </span>
                    <div className="cell-sub">
                      {new Date(lastRun.createdAt).toLocaleString('pt-BR')}
                    </div>
                  </>
                ) : (
                  <span style={{ color: 'var(--muted)' }}>Nunca executado</span>
                )}
              </td>
              <td className="num">
                {lastRun?.finalAccuracy != null
                  ? `${(lastRun.finalAccuracy * 100).toFixed(1)}%`
                  : '—'}
              </td>
              <td className="num">
                {lastRun?.finalLoss != null ? lastRun.finalLoss.toFixed(4) : '—'}
              </td>
            </>
          ) : (
            <>
              <td>{itemTypeLabel(item)}</td>
              <td className="cell-sub">{item.children?.length ?? 0} item(ns)</td>
              <td className="cell-sub">
                {item.type === 'model'
                  ? '.model.vai.json'
                  : item.type === 'training'
                    ? '.train.vai.json'
                    : 'pasta'}
              </td>
            </>
          )}
        </tr>
      );
    });
  };

  const jobTableHeaders = (
    <tr>
      <th>Job &amp; Pipeline</th>
      <th>Último run</th>
      <th>Val Accuracy</th>
      <th>Val Loss</th>
    </tr>
  );

  const otherTableHeaders = (
    <tr>
      <th>Nome</th>
      <th>Tipo</th>
      <th>Conteúdo</th>
      <th>Formato</th>
    </tr>
  );

  return (
    <div className="home-layout">
      <header className="topbar">
        <div className="topbar-brand">
          <span className="brand-mark">
            <Layers size={16} />
          </span>
          <strong>Visual AI Studio</strong>
          <span className="topbar-divider" />
          <nav className="topbar-crumb" aria-label="Breadcrumb">
            <button className="crumb-link" onClick={onBackToWelcome}>
              Projetos
            </button>
            <ChevronRight size={12} className="crumb-sep" />
            <strong>{project.name}</strong>
          </nav>
        </div>

        <div className="topbar-actions">
          {pythonStatus && (
            <span className="status-pill" title={pythonStatus.message}>
              <span
                className="status-dot"
                style={{ background: pythonStatus.hasTorch ? 'var(--success)' : 'var(--warning)' }}
              />
              {pythonStatus.hasTorch ? 'PyTorch ativo' : 'Modo simulação'}
            </span>
          )}
        </div>
      </header>

      <div
        className="home-body"
        style={{ gridTemplateColumns: `${sidebarWidth}px minmax(0, 1fr)` }}
      >
        <aside className="home-sidebar" aria-label="Projeto">
          <div className="sidebar-head">
            <h2 className="sidebar-label">Projeto</h2>
            <button
              className="btn btn-primary"
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={onBackToWelcome}
              title="Voltar aos projetos"
            >
              <Folder size={12} />
              Fechar
            </button>
          </div>

          <nav className="project-tabs" aria-label="Áreas do projeto">
            {(['jobs', 'models', 'datasets'] as const).map((area) => {
              const Icon = AREA_META[area].icon;
              const isActive = activeArea === area && !drillPath;
              const count = counts[area];
              return (
                <button
                  key={area}
                  className={`project-tab ${isActive ? 'active' : ''}`}
                  onClick={() => handleSelectArea(area)}
                  role="tab"
                  aria-selected={isActive}
                  title={AREA_META[area].label}
                >
                  <Icon size={16} />
                  <span>{AREA_META[area].label}</span>
                  <span className="count-pill">{count}</span>
                </button>
              );
            })}
            <button
              className={`project-tab ${activeArea === 'models' && drillPath === null ? 'active' : ''}`}
              onClick={() => handleSelectArea('models')}
              role="tab"
              title="Biblioteca Compartilhada"
            >
              <Layers size={16} />
              <span>Compartilhada</span>
              <span className="count-pill">{sharedModels.length}</span>
            </button>
          </nav>

          <div className="sidebar-search">
            <div className="search-input-wrap">
              <Search size={13} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Filtrar ${AREA_META[activeArea].label.toLowerCase()}...`}
                aria-label={`Filtrar ${AREA_META[activeArea].label.toLowerCase()}`}
              />
            </div>
          </div>

          <div className="sidebar-create">
            {activeArea === 'jobs' && !drillPath && (
              <button
                className="btn btn-primary"
                onClick={() => setNewPrompt({ mode: 'training', parentRel: 'jobs' })}
                style={{ width: '100%' }}
              >
                <Plus size={12} />
                Novo Job
              </button>
            )}
            {activeArea === 'models' && !drillPath && (
              <button
                className="btn btn-primary"
                onClick={() => setNewPrompt({ mode: 'model', parentRel: 'models' })}
                style={{ width: '100%' }}
              >
                <Plus size={12} />
                Novo Modelo
              </button>
            )}
            {activeArea === 'datasets' && !drillPath && (
              <button
                className="btn btn-primary"
                onClick={() => setNewPrompt({ mode: 'dataset', parentRel: 'datasets' })}
                style={{ width: '100%' }}
              >
                <Plus size={12} />
                Novo Dataset
              </button>
            )}
            {drillPath && (
              <button
                className="btn"
                onClick={() => setNewPrompt({ mode: 'folder', parentRel: drillPath! })}
                style={{ width: '100%' }}
              >
                <FolderPlus size={12} />
                Nova Pasta
              </button>
            )}
          </div>

          <div className="sidebar-footer">
            <span className="sidebar-label">Projeto</span>
            <strong>{project.name}</strong>
            <span className="mono">{project.path}</span>
            <span>
              {runs.length} runs · {counts.jobs} jobs · {counts.models} modelos · {counts.datasets}{' '}
              datasets
            </span>
          </div>
          <div
            className="panel-resize-handle"
            style={{ right: 0 }}
            onPointerDown={handleSidebarResize(1)}
            role="separator"
            aria-orientation="vertical"
            aria-label="Arraste para redimensionar a barra lateral"
            aria-valuenow={Math.round(sidebarWidth)}
            title="Arraste para redimensionar"
          />
        </aside>

        <main className="home-main" ref={homeMainRef} onClick={handleHomeMainClick}>
          <div className="home-main-scroll">
            <header className="page-header">
              <div style={{ minWidth: 0 }}>
                <div className="page-title-row">
                  <h1 className="page-title">
                    {drillNode
                      ? `${drillNode.name} / ${AREA_META[activeArea].label}`
                      : AREA_META[activeArea].label}
                  </h1>
                  {pythonStatus && (
                    <span className="badge">
                      {pythonStatus.hasTorch ? 'PyTorch backend' : 'Simulação'}
                    </span>
                  )}
                </div>
                <p className="page-desc">
                  {drillNode
                    ? `${drillNode.relativePath} · ${filteredItems.length} item(s)`
                    : `${counts.jobs} jobs · ${counts.models} modelos · ${counts.datasets} datasets`}
                </p>
              </div>
            </header>

            {activeArea === 'jobs' && !drillPath && (
              <div className="summary-grid">
                <article className="summary-card">
                  <div className="summary-label">
                    Jobs no projeto
                    <PlayCircle size={16} color="var(--accent)" />
                  </div>
                  <div className="summary-value">
                    {counts.jobs} {counts.jobs === 1 ? 'job' : 'jobs'}
                  </div>
                  <div className="summary-sub">{scopedRuns.length} run(s) registrados</div>
                </article>

                <article className="summary-card">
                  <div className="summary-label">
                    Melhor Acurácia (Val)
                    <Layers size={16} color="var(--success)" />
                  </div>
                  <div className="summary-value">
                    {bestRun?.finalAccuracy != null
                      ? `${(bestRun.finalAccuracy * 100).toFixed(1)}%`
                      : '—'}
                  </div>
                  <div className="summary-sub">{bestRun?.flowName ?? 'Nenhum run concluído'}</div>
                </article>

                <article className="summary-card">
                  <div className="summary-label">
                    Computação Registrada
                    <Clock size={16} color="var(--muted)" />
                  </div>
                  <div className="summary-value">{formatDuration(totalDuration)}</div>
                  <div className="summary-sub">{completedRuns.length} run(s) concluídos</div>
                </article>
              </div>
            )}

            <div className="data-table-wrap">
              <div className="table-toolbar">
                <span className="table-toolbar-meta">
                  {drillPath
                    ? `${filteredItems.length} itens em ${drillNode?.name}`
                    : `${filteredItems.length} de ${counts[activeArea]} ${AREA_META[activeArea].label.toLowerCase()}`}
                </span>
              </div>
              <table className="data-table">
                <thead>{activeArea === 'jobs' ? jobTableHeaders : otherTableHeaders}</thead>
                <tbody>{renderRows(activeArea)}</tbody>
              </table>
            </div>
          </div>

          {activeArea === 'jobs' && !drillPath && selectedJob && (
            <section
              className="job-detail-panel"
              aria-label={`Detalhes de ${selectedJob.name}`}
              style={{ height: drawerHeight, maxHeight: 'calc(100% - 96px)' }}
            >
              <div
                className="job-detail-resize-handle"
                onPointerDown={handleDrawerDragStart}
                role="separator"
                aria-orientation="horizontal"
                aria-label="Arraste para redimensionar o painel"
                aria-valuenow={Math.round(drawerHeight)}
                aria-valuemin={DRAWER_MIN_HEIGHT}
                title="Arraste para redimensionar"
              />
              <div className="job-detail-head">
                <div style={{ minWidth: 0 }}>
                  <strong>{selectedJob.name}</strong>
                  <div className="cell-sub mono">{selectedJob.relativePath}</div>
                  {isTraining && (
                    <div className="cell-sub">Treino em execução — logs/curvas ao vivo abaixo.</div>
                  )}
                </div>
                <button
                  className="btn btn-primary"
                  onClick={() => onOpenFlow(selectedJob.relativePath)}
                  style={{ flexShrink: 0 }}
                >
                  <PlayCircle size={13} />
                  Abrir job
                </button>
              </div>

              <div className="job-detail-tabs" role="tablist" aria-label="Detalhes do job">
                {JOB_DETAIL_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={detailTab === tab.id}
                    className={`btn job-detail-tab ${detailTab === tab.id ? 'active' : ''}`}
                    onClick={() => setDetailTab(tab.id)}
                  >
                    {tab.label}
                    {tab.id === 'runs' ? ` (${jobRuns.length})` : ''}
                  </button>
                ))}
              </div>

              <div className="job-detail-content">
                {detailTab === 'info' && (
                  <div className="job-detail-info-grid">
                    <div>
                      <span className="cell-sub">Tipo</span>
                      <div>Job de Treino</div>
                    </div>
                    <div>
                      <span className="cell-sub">Runs registrados</span>
                      <div>{jobRuns.length}</div>
                    </div>
                    <div>
                      <span className="cell-sub">Melhor acurácia (Val)</span>
                      <div>
                        {bestJobRun?.finalAccuracy != null
                          ? `${(bestJobRun.finalAccuracy * 100).toFixed(1)}%`
                          : '—'}
                      </div>
                    </div>
                    <div>
                      <span className="cell-sub">Último run</span>
                      <div>
                        {jobRuns[0]
                          ? `${statusLabel(jobRuns[0].status)} · ${new Date(jobRuns[0].createdAt).toLocaleString('pt-BR')}`
                          : 'Nunca executado'}
                      </div>
                    </div>
                    {selectedRun && (
                      <>
                        <div>
                          <span className="cell-sub">Run selecionado</span>
                          <div className="mono">{selectedRun.id}</div>
                        </div>
                        <div>
                          <span className="cell-sub">Duração</span>
                          <div>{formatDuration(selectedRun.durationMs)}</div>
                        </div>
                        <div>
                          <span className="cell-sub">Loss final / Acurácia final</span>
                          <div>
                            {selectedRun.finalLoss?.toFixed(4) ?? '—'} /{' '}
                            {selectedRun.finalAccuracy != null
                              ? `${(selectedRun.finalAccuracy * 100).toFixed(1)}%`
                              : '—'}
                          </div>
                        </div>
                      </>
                    )}
                    {selectedDatasetNode && selectedDatasetNode.data.kind === 'dataset' && (
                      <div>
                        <span className="cell-sub">Dataset da run selecionada</span>
                        <div>
                          {selectedDatasetNode.data.sourceType} · alvo:{' '}
                          {selectedDatasetNode.data.targetColumn} · tarefa:{' '}
                          {selectedDatasetNode.data.taskType}
                        </div>
                        {selectedDatasetNode.data.filePath && (
                          <div className="cell-sub mono">{selectedDatasetNode.data.filePath}</div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {detailTab === 'logs' && (
                  <TrainingLogs
                    logs={
                      isTraining
                        ? liveLogs.length > 0
                          ? liveLogs
                          : ['Aguardando saída do backend...']
                        : (selectedRun?.logs ?? [])
                    }
                  />
                )}

                {detailTab === 'curvas' && (
                  <>
                    <TrainingCurves
                      epochs={isTraining ? liveEpochs : (selectedRun?.epochs ?? [])}
                    />
                    {selectedRun && !isTraining && (
                      <p className="cell-sub" style={{ marginTop: 8 }}>
                        Run {selectedRun.id} ·{' '}
                        {new Date(selectedRun.createdAt).toLocaleString('pt-BR')}
                      </p>
                    )}
                  </>
                )}

                {detailTab === 'runs' && (
                  <>
                    {compareRuns.length > 0 && (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '1fr 1fr',
                          gap: 12,
                          marginBottom: 12,
                        }}
                      >
                        <div>
                          <div className="sidebar-title">Val Loss</div>
                          <RunCompareChart runs={compareRuns} metric="valLoss" />
                        </div>
                        <div>
                          <div className="sidebar-title">Val Acurácia</div>
                          <RunCompareChart runs={compareRuns} metric="valAccuracy" />
                        </div>
                      </div>
                    )}
                    {jobRuns.length === 0 ? (
                      <p className="empty-state">Nenhuma execução salva para este job.</p>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {jobRuns.map((r) => {
                          const checked = compareIds.includes(r.id);
                          const isSelected = selectedRun?.id === r.id;
                          return (
                            <div
                              key={r.id}
                              className="hub-project-item"
                              style={{
                                padding: '9px 12px',
                                borderColor: isSelected ? 'var(--accent)' : 'var(--border)',
                              }}
                              onClick={() => setSelectedRunId(r.id)}
                            >
                              <label
                                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleCompare(r.id)}
                                  aria-label={`Comparar run ${r.id}`}
                                />
                                <span className="mono" style={{ fontSize: 11 }}>
                                  {r.id}
                                </span>
                              </label>
                              <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                                {new Date(r.createdAt).toLocaleString('pt-BR')} ·{' '}
                                <span className={`status-badge ${r.status}`}>
                                  {statusLabel(r.status)}
                                </span>{' '}
                                · {r.epochs.length} épocas · {formatDuration(r.durationMs)}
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
                                      window.electronAPI?.saveModelFile(r.bestCheckpointPath!);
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
                        <p className="cell-sub">
                          Marque até 2 runs para comparar curvas acima. Clique em um run para
                          selecioná-lo nas outras abas.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {detailTab === 'inferencia' && (
                  <InferenceTester
                    key={selectedRun?.id ?? 'none'}
                    runs={jobRuns}
                    initialRunId={selectedRun?.id}
                  />
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {newPrompt && (
        <div className="modal-backdrop" onClick={closeNewPrompt}>
          <div
            className="modal-panel home-new-modal"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') closeNewPrompt();
            }}
          >
            <div className="modal-header">
              <strong>{newPromptTitle}</strong>
              <button className="btn icon-btn" onClick={closeNewPrompt} title="Fechar">
                <X size={13} />
              </button>
            </div>
            <div className="modal-body">
              <p className="home-new-desc">
                Será criado em <code>{newPrompt.parentRel}</code>
              </p>
              <div className="field" style={{ marginBottom: 0 }}>
                <label>Nome</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleConfirmNew()}
                  placeholder="Digite o nome..."
                  autoFocus
                />
              </div>
              <div className="home-new-actions">
                <button className="btn" onClick={closeNewPrompt}>
                  Cancelar
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleConfirmNew}
                  disabled={!newName.trim()}
                >
                  Criar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
