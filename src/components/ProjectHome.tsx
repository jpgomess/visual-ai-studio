import { useMemo, useState } from 'react';
import {
  Boxes,
  ChevronRight,
  Clock,
  Database,
  Download,
  Folder,
  FolderPlus,
  GitBranch,
  History,
  Layers,
  Play,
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
  onOpenRunsModal: () => void;
  onExportCheckpoint: (checkpointPath: string) => void;
}

type Area = 'jobs' | 'models' | 'datasets';

const AREA_META: Record<Area, { label: string; icon: typeof GitBranch }> = {
  jobs: { label: 'Jobs', icon: GitBranch },
  models: { label: 'Modelos', icon: Boxes },
  datasets: { label: 'Datasets', icon: Database },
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
  onOpenRunsModal,
  onExportCheckpoint,
}: ProjectHomeProps) {
  const projectsRoot = useMemo(
    () => tree.find((t) => t.type === 'folder' && t.relativePath === 'projetos'),
    [tree],
  );
  const workAreas = useMemo(
    () => (projectsRoot?.children ?? []).filter((c) => c.type === 'folder'),
    [projectsRoot],
  );

  const [selectedPath, setSelectedPath] = useState<string>(
    () => workAreas[0]?.relativePath ?? 'shared',
  );
  const [activeArea, setActiveArea] = useState<Area>('jobs');
  const [searchQuery, setSearchQuery] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [drillPath, setDrillPath] = useState<string | null>(null);

  const [newPrompt, setNewPrompt] = useState<{
    mode: 'workarea' | 'folder' | 'dataset' | 'model' | 'training';
    parentRel: string;
  } | null>(null);
  const [newName, setNewName] = useState('');

  const isShared = selectedPath === 'shared';
  const activeWorkArea = isShared ? null : findNodeByPath(tree, selectedPath);

  const countsFor = (workAreaPath: string) => ({
    jobs: findNodeByPath(tree, `${workAreaPath}/jobs`)?.children?.length ?? 0,
    models: findNodeByPath(tree, `${workAreaPath}/models`)?.children?.length ?? 0,
    datasets: findNodeByPath(tree, `${workAreaPath}/datasets`)?.children?.length ?? 0,
  });

  const sectionPath = isShared ? SHARED_PATH : `${selectedPath}/${activeArea}`;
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
    if (!activeWorkArea) return [];
    const prefix = `${activeWorkArea.relativePath}/`;
    return runs.filter((r) => r.flowRelativePath.startsWith(prefix));
  }, [activeWorkArea, runs]);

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

  const handleSelectWorkArea = (path: string, area: Area = 'jobs') => {
    setSelectedPath(path);
    setActiveArea(path === 'shared' ? 'models' : area);
    setDrillPath(null);
    setSearchQuery('');
  };

  const handleSelectArea = (area: Area) => {
    setActiveArea(area);
    setDrillPath(null);
    setSearchQuery('');
  };

  const handleConfirmNew = () => {
    const trimmed = newName.trim();
    if (!trimmed || !newPrompt) return;
    if (
      newPrompt.mode === 'workarea' ||
      newPrompt.mode === 'folder' ||
      newPrompt.mode === 'dataset'
    ) {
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
    newPrompt?.mode === 'workarea'
      ? 'Novo Projeto'
      : newPrompt?.mode === 'folder'
        ? 'Nova Pasta'
        : newPrompt?.mode === 'dataset'
          ? 'Novo Dataset'
          : newPrompt?.mode === 'model'
            ? 'Novo Modelo'
            : 'Novo Job';

  const counts = activeWorkArea
    ? countsFor(activeWorkArea.relativePath)
    : { jobs: 0, models: 0, datasets: 0 };

  const visibleWorkAreas = workAreas.filter((wa) =>
    wa.name.toLowerCase().includes(projectFilter.trim().toLowerCase()),
  );
  const sharedModels = findNodeByPath(tree, SHARED_PATH)?.children ?? [];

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
          <td colSpan={5}>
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
      return (
        <tr key={item.relativePath}>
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
          <td>
            <div className="cell-actions">
              {kind === 'jobs' && item.type !== 'folder' && (
                <>
                  <button className="btn btn-primary" onClick={() => onOpenFlow(item.relativePath)}>
                    <Play size={11} />
                    Abrir Canvas
                  </button>
                  <button
                    className="btn"
                    onClick={onOpenRunsModal}
                    title="Ver histórico de runs"
                    disabled={scopedRuns.length === 0}
                  >
                    <History size={11} />
                  </button>
                  {lastRun?.bestCheckpointPath && (
                    <button
                      className="btn"
                      onClick={() => onExportCheckpoint(lastRun.bestCheckpointPath!)}
                      title="Exportar best.pt"
                    >
                      <Download size={11} />
                    </button>
                  )}
                </>
              )}
              {item.type === 'folder' && (
                <button className="btn" onClick={() => openItem(item)}>
                  <Folder size={11} />
                  Abrir
                </button>
              )}
              {kind === 'models' && item.type !== 'folder' && (
                <button className="btn" onClick={() => onOpenFlow(item.relativePath)}>
                  <Boxes size={11} />
                  Abrir
                </button>
              )}
            </div>
          </td>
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
      <th style={{ textAlign: 'right' }}>Ações</th>
    </tr>
  );

  const otherTableHeaders = (
    <tr>
      <th>Nome</th>
      <th>Tipo</th>
      <th>Conteúdo</th>
      <th>Formato</th>
      <th style={{ textAlign: 'right' }}>Ações</th>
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
        <aside className="home-sidebar" aria-label="Projetos">
          <div className="sidebar-head">
            <h2 className="sidebar-label">Projetos</h2>
            <button
              className="btn btn-primary"
              style={{ padding: '4px 8px', fontSize: 11 }}
              onClick={() => setNewPrompt({ mode: 'workarea', parentRel: 'projetos' })}
              title="Novo Projeto"
            >
              <Plus size={12} />
              Novo
            </button>
          </div>

          <div className="sidebar-filter">
            <div className="search-input-wrap">
              <Search size={13} />
              <input
                type="text"
                value={projectFilter}
                onChange={(e) => setProjectFilter(e.target.value)}
                placeholder="Filtrar projetos..."
                aria-label="Filtrar projetos"
              />
            </div>
          </div>

          <nav className="project-list" aria-label="Lista de projetos">
            {visibleWorkAreas.map((wa) => {
              const waCounts = countsFor(wa.relativePath);
              return (
                <button
                  key={wa.relativePath}
                  className={`project-card ${selectedPath === wa.relativePath ? 'active' : ''}`}
                  onClick={() => handleSelectWorkArea(wa.relativePath)}
                >
                  <span className="project-card-top">
                    <span className="project-card-name">{wa.name}</span>
                  </span>
                  <span className="project-card-meta">
                    {waCounts.jobs} jobs · {waCounts.models} modelos · {waCounts.datasets} datasets
                  </span>
                </button>
              );
            })}

            <button
              className={`project-card shared ${isShared ? 'active' : ''}`}
              onClick={() => handleSelectWorkArea('shared')}
            >
              <span className="project-card-top">
                <span className="project-card-name">Biblioteca Compartilhada</span>
              </span>
              <span className="project-card-meta">
                {sharedModels.length} modelo(s) para todos os jobs
              </span>
            </button>
          </nav>

          <div className="sidebar-footer">
            <span className="sidebar-label">Projeto</span>
            <strong>{project.name}</strong>
            <span className="mono">{project.path}</span>
            <span>
              {runs.length} runs · {workAreas.length} área(s)
            </span>
          </div>
        </aside>

        <main className="home-main">
          <header className="page-header">
            <div style={{ minWidth: 0 }}>
              <div className="page-title-row">
                <h1 className="page-title">
                  {isShared ? 'Biblioteca Compartilhada' : activeWorkArea?.name}
                </h1>
                {pythonStatus && (
                  <span className="badge">
                    {pythonStatus.hasTorch ? 'PyTorch backend' : 'Simulação'}
                  </span>
                )}
              </div>
              <p className="page-desc">
                {isShared
                  ? 'Arquiteturas reutilizáveis disponíveis para todos os jobs do projeto.'
                  : `${activeWorkArea?.relativePath ?? ''} · ${counts.jobs} jobs · ${counts.models} modelos · ${counts.datasets} datasets`}
              </p>
            </div>

            <div className="page-actions">
              {isShared ? (
                <button
                  className="btn btn-primary"
                  onClick={() => setNewPrompt({ mode: 'model', parentRel: SHARED_PATH })}
                >
                  <Plus size={13} />
                  Novo Modelo
                </button>
              ) : (
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    setNewPrompt({ mode: 'training', parentRel: `${selectedPath}/jobs` })
                  }
                >
                  <Plus size={13} />
                  Novo Job
                </button>
              )}
            </div>
          </header>

          {isShared ? (
            <section className="area-panel">
              <div className="action-cards">
                <article className="action-card">
                  <div className="action-card-title">
                    <Boxes size={16} color="var(--node-conv)" />
                    Arquitetura reutilizável
                  </div>
                  <p className="action-card-text">
                    Um modelo salvo em <code>shared/models</code> fica disponível para todos os jobs
                    do projeto através de um nó Model Ref.
                  </p>
                  <button
                    className="btn"
                    onClick={() => setNewPrompt({ mode: 'model', parentRel: SHARED_PATH })}
                  >
                    <Plus size={12} />
                    Novo Modelo
                  </button>
                </article>

                <article className="action-card">
                  <div className="action-card-title">
                    <Layers size={16} color="var(--accent)" />
                    Áreas do projeto
                  </div>
                  <p className="action-card-text">
                    Cada área mantém seus próprios modelos, jobs e datasets, e compartilha os
                    modelos desta biblioteca.
                  </p>
                  <button
                    className="btn"
                    onClick={() => handleSelectWorkArea(workAreas[0]?.relativePath ?? 'shared')}
                  >
                    <FolderPlus size={12} />
                    Ver área do projeto
                  </button>
                </article>
              </div>

              <div className="data-table-wrap">
                <div className="table-toolbar">
                  <div className="search-input-wrap">
                    <Search size={13} />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filtrar modelos compartilhados..."
                      aria-label="Filtrar modelos compartilhados"
                    />
                  </div>
                  <span className="table-toolbar-meta">{filteredItems.length} modelo(s)</span>
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Modelo</th>
                      <th>Tipo</th>
                      <th>Caminho</th>
                      <th style={{ textAlign: 'right' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.length === 0 ? (
                      <tr>
                        <td colSpan={4}>
                          <p className="empty-state">
                            Nenhum modelo compartilhado ainda. Crie uma arquitetura para reutilizar
                            entre jobs.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      filteredItems.map((item) => (
                        <tr key={item.relativePath}>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              {itemIcon(item)}
                              <span className="cell-title">{item.name}</span>
                            </div>
                          </td>
                          <td>{itemTypeLabel(item)}</td>
                          <td className="cell-sub">{item.relativePath}</td>
                          <td>
                            <div className="cell-actions">
                              <button className="btn" onClick={() => onOpenFlow(item.relativePath)}>
                                <Boxes size={11} />
                                Abrir
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <>
              <div className="area-tabs" role="tablist" aria-label="Áreas do projeto">
                {(['jobs', 'models', 'datasets'] as const).map((area) => {
                  const Icon = AREA_META[area].icon;
                  return (
                    <button
                      key={area}
                      role="tab"
                      aria-selected={activeArea === area}
                      className={`area-tab ${activeArea === area ? 'active' : ''}`}
                      onClick={() => handleSelectArea(area)}
                    >
                      <Icon size={16} />
                      {AREA_META[area].label}
                      <span className="count-pill">{counts[area]}</span>
                    </button>
                  );
                })}
              </div>

              <section className="area-panel">
                {drillNode && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <button className="btn" onClick={() => setDrillPath(null)}>
                      ← Voltar para {AREA_META[activeArea].label}
                    </button>
                    <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {drillNode.relativePath}
                    </span>
                  </div>
                )}

                {activeArea === 'jobs' && (
                  <>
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
                        <div className="summary-sub">
                          {bestRun?.flowName ?? 'Nenhum run concluído'}
                        </div>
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

                    <div className="data-table-wrap">
                      <div className="table-toolbar">
                        <div className="search-input-wrap">
                          <Search size={13} />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filtrar jobs por nome ou caminho..."
                            aria-label="Filtrar jobs"
                          />
                        </div>
                        <span className="table-toolbar-meta">
                          {filteredItems.length} de {counts.jobs} jobs
                        </span>
                      </div>
                      <table className="data-table">
                        <thead>{jobTableHeaders}</thead>
                        <tbody>{renderRows('jobs')}</tbody>
                      </table>
                    </div>
                  </>
                )}

                {activeArea === 'models' && (
                  <>
                    <div className="action-cards">
                      <article className="action-card">
                        <div className="action-card-title">
                          <Boxes size={16} color="var(--node-conv)" />
                          Nova arquitetura
                        </div>
                        <p className="action-card-text">
                          Crie um fluxo <code>.model.vai.json</code> reutilizável e referencie-o em
                          jobs de treino.
                        </p>
                        <button
                          className="btn btn-primary"
                          onClick={() =>
                            setNewPrompt({ mode: 'model', parentRel: `${selectedPath}/models` })
                          }
                        >
                          <Plus size={12} />
                          Novo Modelo
                        </button>
                      </article>

                      <article className="action-card">
                        <div className="action-card-title">
                          <Layers size={16} color="var(--accent)" />
                          Biblioteca compartilhada
                        </div>
                        <p className="action-card-text">
                          Importe arquiteturas mantidas em <code>shared/models</code> e use-as em
                          qualquer área do projeto.
                        </p>
                        <button className="btn" onClick={() => handleSelectWorkArea('shared')}>
                          <Layers size={12} />
                          Abrir biblioteca
                        </button>
                      </article>
                    </div>

                    <div className="data-table-wrap">
                      <div className="table-toolbar">
                        <div className="search-input-wrap">
                          <Search size={13} />
                          <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filtrar modelos..."
                            aria-label="Filtrar modelos"
                          />
                        </div>
                        <span className="table-toolbar-meta">
                          {filteredItems.length} de {counts.models} modelos
                        </span>
                      </div>
                      <table className="data-table">
                        <thead>{otherTableHeaders}</thead>
                        <tbody>{renderRows('models')}</tbody>
                      </table>
                    </div>
                  </>
                )}

                {activeArea === 'datasets' && (
                  <div className="data-table-wrap">
                    <div className="table-toolbar">
                      <div className="search-input-wrap">
                        <Search size={13} />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Filtrar datasets..."
                          aria-label="Filtrar datasets"
                        />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span className="table-toolbar-meta">
                          {filteredItems.length} de {counts.datasets} datasets
                        </span>
                        <button
                          className="btn btn-primary"
                          onClick={() =>
                            setNewPrompt({ mode: 'dataset', parentRel: `${selectedPath}/datasets` })
                          }
                        >
                          <Plus size={12} />
                          Novo Dataset
                        </button>
                      </div>
                    </div>
                    <table className="data-table">
                      <thead>{otherTableHeaders}</thead>
                      <tbody>{renderRows('datasets')}</tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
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
