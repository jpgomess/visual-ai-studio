import { useMemo, useState } from 'react';
import {
  Boxes,
  ChevronRight,
  Clock,
  Database,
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
} from '../types/pipeline';

interface ProjectHomeProps {
  project: ProjectEntry;
  tree: ProjectTreeItem[];
  runs: RunRecord[];
  pythonStatus: PythonStatus | null;
  onBackToWelcome: () => void;
  onOpenFlow: (relativePath: string) => void;
  onCreateFlow: (parentRel: string, name: string, kind: FlowKind) => void;
  onCreateFolder: (parentRel: string, name: string) => void;
}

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
  onBackToWelcome,
  onOpenFlow,
  onCreateFlow,
  onCreateFolder,
}: ProjectHomeProps) {
  const [activeArea, setActiveArea] = useState<Area>('jobs');
  const [searchQuery, setSearchQuery] = useState('');
  const [drillPath, setDrillPath] = useState<string | null>(null);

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

  const handleSelectArea = (area: Area) => {
    setActiveArea(area);
    setDrillPath(null);
    setSearchQuery('');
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
      return (
        <tr key={item.relativePath} onDoubleClick={handleDoubleClick} style={{ cursor: 'pointer' }}>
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

      <div className="home-body">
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
        </aside>

        <main className="home-main">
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
