import { useMemo, useState } from 'react';
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Folder,
  FolderKanban,
  FolderPlus,
  GitBranch,
  History,
  Layers,
  Play,
  Plus,
  Search,
} from 'lucide-react';
import type { FlowKind, ProjectEntry, ProjectTreeItem, RunRecord } from '../types/pipeline';

interface ProjectHomeProps {
  project: ProjectEntry;
  tree: ProjectTreeItem[];
  runs: RunRecord[];
  onBackToWelcome: () => void;
  onOpenFlow: (relativePath: string) => void;
  onCreateFlow: (parentRel: string, name: string, kind: FlowKind) => void;
  onCreateFolder: (parentRel: string, name: string) => void;
  onOpenRunsModal: () => void;
  onExportCheckpoint: (checkpointPath: string) => void;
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

export function ProjectHome({
  project,
  tree,
  runs,
  onBackToWelcome,
  onOpenFlow,
  onCreateFlow,
  onCreateFolder,
  onOpenRunsModal,
  onExportCheckpoint,
}: ProjectHomeProps) {
  const workareasRoot = useMemo(
    () => tree.find((t) => t.type === 'folder' && t.relativePath === 'workareas'),
    [tree],
  );
  const workAreas = useMemo(
    () => (workareasRoot?.children ?? []).filter((c) => c.type === 'folder'),
    [workareasRoot],
  );

  const [expandedWAs, setExpandedWAs] = useState<Record<string, boolean>>({});
  const [selectedSectionPath, setSelectedSectionPath] = useState<string>(() => {
    const firstWA = workAreas[0];
    return firstWA ? `${firstWA.relativePath}/jobs` : 'shared/models';
  });
  const [columnSelection, setColumnSelection] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [jobViewFilter, setJobViewFilter] = useState<'all' | 'completed' | 'failed'>('all');

  const [newPrompt, setNewPrompt] = useState<{
    mode: 'workarea' | 'folder' | 'model' | 'training';
    parentRel: string;
  } | null>(null);
  const [newName, setNewName] = useState('');

  // If the tree changes (new/deleted folders), fall back to the first work area without an effect.
  const fallbackSectionPath = workAreas[0] ? `${workAreas[0].relativePath}/jobs` : 'shared/models';
  const sectionNode = useMemo(
    () => findNodeByPath(tree, selectedSectionPath),
    [tree, selectedSectionPath],
  );
  const effectiveSectionPath = sectionNode ? selectedSectionPath : fallbackSectionPath;
  const effectiveSectionNode = useMemo(
    () => sectionNode ?? findNodeByPath(tree, fallbackSectionPath),
    [sectionNode, tree, fallbackSectionPath],
  );

  const millerColumns = useMemo(() => {
    const cols: ProjectTreeItem[][] = [];
    const rootItems = effectiveSectionNode?.children ?? [];
    const filteredRoot = searchQuery.trim()
      ? rootItems.filter((i) => i.name.toLowerCase().includes(searchQuery.toLowerCase()))
      : rootItems;
    cols.push(filteredRoot);

    let currentItems = rootItems;
    for (const selRel of columnSelection) {
      const found = currentItems.find((i) => i.relativePath === selRel && i.type === 'folder');
      if (found && found.children) {
        cols.push(found.children);
        currentItems = found.children;
      } else {
        break;
      }
    }
    return cols;
  }, [columnSelection, searchQuery, effectiveSectionNode]);

  const selectedFlowItem = useMemo(() => {
    const lastSel = columnSelection[columnSelection.length - 1];
    if (!lastSel) return null;
    const node = findNodeByPath(tree, lastSel);
    return node && node.type !== 'folder' ? node : null;
  }, [columnSelection, tree]);

  const activeFolderForCreate = useMemo(() => {
    const lastSel = columnSelection[columnSelection.length - 1];
    if (lastSel) {
      const node = findNodeByPath(tree, lastSel);
      if (node?.type === 'folder') return node.relativePath;
    }
    return effectiveSectionPath;
  }, [columnSelection, effectiveSectionPath, tree]);

  // The active work area drives where "Novo Modelo" and "Novo Job" create files.
  const activeWorkAreaPath = useMemo(() => {
    const candidates = [columnSelection[columnSelection.length - 1], effectiveSectionPath].filter(
      (p): p is string => Boolean(p),
    );
    for (const candidate of candidates) {
      const parts = candidate.split('/');
      if (parts[0] === 'workareas' && parts.length >= 2) return `${parts[0]}/${parts[1]}`;
      if (parts[0] === 'shared') return null;
    }
    return workAreas[0]?.relativePath ?? null;
  }, [columnSelection, effectiveSectionPath, workAreas]);

  const modelParent = activeWorkAreaPath ? `${activeWorkAreaPath}/models` : 'shared/models';
  const trainingParent = activeWorkAreaPath
    ? `${activeWorkAreaPath}/jobs`
    : workAreas[0]
      ? `${workAreas[0].relativePath}/jobs`
      : 'workareas';

  // Runs follow the selection: a single flow, a folder, or the current section.
  const scopePath = useMemo(() => {
    if (selectedFlowItem) return selectedFlowItem.relativePath;
    const lastSelected = columnSelection[columnSelection.length - 1];
    if (lastSelected) {
      const node = findNodeByPath(tree, lastSelected);
      if (node?.type === 'folder') return node.relativePath;
    }
    return effectiveSectionPath;
  }, [columnSelection, selectedFlowItem, effectiveSectionPath, tree]);

  const scopedRuns = useMemo(() => {
    const prefix = `${scopePath}/`;
    return runs.filter(
      (r) => r.flowRelativePath === scopePath || r.flowRelativePath.startsWith(prefix),
    );
  }, [runs, scopePath]);

  const filteredRuns = useMemo(() => {
    return scopedRuns.filter((r) => {
      if (jobViewFilter === 'completed' && r.status !== 'completed') return false;
      if (jobViewFilter === 'failed' && r.status === 'completed') return false;
      return true;
    });
  }, [jobViewFilter, scopedRuns]);

  const handleConfirmNew = () => {
    const trimmed = newName.trim();
    if (!trimmed || !newPrompt) return;
    if (newPrompt.mode === 'workarea' || newPrompt.mode === 'folder') {
      onCreateFolder(newPrompt.parentRel, trimmed);
    } else {
      onCreateFlow(newPrompt.parentRel, trimmed, newPrompt.mode);
    }
    setNewName('');
    setNewPrompt(null);
  };

  return (
    <div className="home-layout">
      {/* Top Menu / Toolbar */}
      <header className="topbar">
        <div className="topbar-brand">
          <button className="btn" onClick={onBackToWelcome} title="Voltar para Tela Inicial">
            <FolderKanban size={14} />
            Projetos
          </button>
          <span style={{ color: 'var(--muted)' }}>/</span>
          <strong>{project.name}</strong>
          <span className="status-pill">Project Home</span>
        </div>

        <div className="topbar-actions">
          <button
            className="btn"
            onClick={() => setNewPrompt({ mode: 'folder', parentRel: activeFolderForCreate })}
          >
            <FolderPlus size={13} />
            Nova Pasta
          </button>
          <button
            className="btn"
            onClick={() => setNewPrompt({ mode: 'model', parentRel: modelParent })}
          >
            <Boxes size={13} color="#a78bfa" />
            Novo Modelo
          </button>
          <button
            className="btn"
            onClick={() => setNewPrompt({ mode: 'training', parentRel: trainingParent })}
          >
            <GitBranch size={13} color="#34d399" />
            Novo Job (Treino)
          </button>
          {selectedFlowItem && (
            <button
              className="btn btn-primary"
              onClick={() => onOpenFlow(selectedFlowItem.relativePath)}
            >
              <Play size={13} />
              Abrir no Editor
            </button>
          )}
          <button className="btn" onClick={onOpenRunsModal}>
            <History size={13} />
            Comparar / Inferência
          </button>
        </div>
      </header>

      <div className="home-body">
        {/* Left Sidebar: Library, Work Areas, Job Views */}
        <aside className="home-sidebar">
          <div className="sidebar-section">
            <div className="sidebar-title">Biblioteca Compartilhada</div>
            <div
              className={`tree-row ${effectiveSectionPath === 'shared/models' ? 'active' : ''}`}
              onClick={() => {
                setSelectedSectionPath('shared/models');
                setColumnSelection([]);
              }}
            >
              <Layers size={13} color="#a78bfa" />
              <span>Model Library</span>
            </div>
          </div>

          <div className="sidebar-section" style={{ flex: 1 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 8,
              }}
            >
              <span className="sidebar-title" style={{ margin: 0 }}>
                Work Areas
              </span>
              <button
                className="btn"
                style={{ padding: '2px 6px', fontSize: 11 }}
                onClick={() => setNewPrompt({ mode: 'workarea', parentRel: 'workareas' })}
                title="Nova Work Area"
              >
                <Plus size={12} />
              </button>
            </div>

            {workAreas.map((wa) => {
              const isExpanded = expandedWAs[wa.relativePath] ?? true;
              const jobsPath = `${wa.relativePath}/jobs`;
              const modelsPath = `${wa.relativePath}/models`;
              const datasetsPath = `${wa.relativePath}/datasets`;

              return (
                <div key={wa.relativePath} style={{ marginBottom: 6 }}>
                  <div
                    className="tree-row"
                    style={{ fontWeight: 600 }}
                    onClick={() =>
                      setExpandedWAs((prev) => ({
                        ...prev,
                        [wa.relativePath]: !isExpanded,
                      }))
                    }
                  >
                    {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    <Folder size={13} color="#3b82f6" />
                    <span>{wa.name}</span>
                  </div>

                  {isExpanded && (
                    <div style={{ paddingLeft: 16 }}>
                      <div
                        className={`tree-row ${effectiveSectionPath === jobsPath ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedSectionPath(jobsPath);
                          setColumnSelection([]);
                        }}
                      >
                        <GitBranch size={13} color="#34d399" />
                        <span>Jobs (Treinos)</span>
                      </div>
                      <div
                        className={`tree-row ${effectiveSectionPath === modelsPath ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedSectionPath(modelsPath);
                          setColumnSelection([]);
                        }}
                      >
                        <Boxes size={13} color="#a78bfa" />
                        <span>Models (Arquiteturas)</span>
                      </div>
                      <div
                        className={`tree-row ${effectiveSectionPath === datasetsPath ? 'active' : ''}`}
                        onClick={() => {
                          setSelectedSectionPath(datasetsPath);
                          setColumnSelection([]);
                        }}
                      >
                        <Database size={13} color="#38bdf8" />
                        <span>Datasets</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="sidebar-section">
            <div className="sidebar-title">Job Views</div>
            <div
              className={`tree-row ${jobViewFilter === 'all' ? 'active' : ''}`}
              onClick={() => setJobViewFilter('all')}
            >
              <span className="status-dot" style={{ background: '#3b82f6' }} />
              <span>Todos ({runs.length})</span>
            </div>
            <div
              className={`tree-row ${jobViewFilter === 'completed' ? 'active' : ''}`}
              onClick={() => setJobViewFilter('completed')}
            >
              <span className="status-dot" style={{ background: 'var(--success)' }} />
              <span>Concluídos ({runs.filter((r) => r.status === 'completed').length})</span>
            </div>
            <div
              className={`tree-row ${jobViewFilter === 'failed' ? 'active' : ''}`}
              onClick={() => setJobViewFilter('failed')}
            >
              <span className="status-dot" style={{ background: 'var(--warning)' }} />
              <span>Outros / Parados</span>
            </div>
          </div>
        </aside>

        {/* Main Area: Top Miller Columns + Bottom Jobs/Runs Table */}
        <main className="home-main">
          {newPrompt && (
            <div className="home-inline-prompt">
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                {newPrompt.mode === 'workarea'
                  ? 'Nova Work Area:'
                  : newPrompt.mode === 'folder'
                    ? `Nova Pasta em ${newPrompt.parentRel}:`
                    : newPrompt.mode === 'model'
                      ? `Nova Arquitetura em ${newPrompt.parentRel}:`
                      : `Novo Job de Treinamento em ${newPrompt.parentRel}:`}
              </span>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleConfirmNew()}
                placeholder="Digite o nome..."
                autoFocus
              />
              <button className="btn btn-primary" onClick={handleConfirmNew}>
                Criar
              </button>
              <button className="btn" onClick={() => setNewPrompt(null)}>
                Cancelar
              </button>
            </div>
          )}

          {/* Filter Bar */}
          <div className="home-filter-bar">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: 'var(--muted)',
              }}
            >
              <Folder size={13} />
              <span>{effectiveSectionPath}</span>
            </div>
            <div className="search-input-wrap">
              <Search size={13} color="var(--muted)" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar fluxos e pastas..."
              />
            </div>
          </div>

          {/* Miller Columns Browser */}
          <div className="miller-columns">
            {[0, 1, 2].map((colIdx) => {
              const items = millerColumns[colIdx] ?? [];
              return (
                <div key={colIdx} className="miller-col">
                  {items.length === 0 && colIdx === 0 ? (
                    <div style={{ padding: 14, fontSize: 12, color: 'var(--muted)' }}>
                      Pasta vazia. Use os botões acima para criar um Modelo ou Job.
                    </div>
                  ) : (
                    items.map((item) => {
                      const isSel = columnSelection[colIdx] === item.relativePath;
                      return (
                        <div
                          key={item.relativePath}
                          className={`miller-item ${isSel ? 'selected' : ''}`}
                          onClick={() => {
                            const next = columnSelection.slice(0, colIdx);
                            next[colIdx] = item.relativePath;
                            setColumnSelection(next);
                          }}
                          onDoubleClick={() => {
                            if (item.type !== 'folder') {
                              onOpenFlow(item.relativePath);
                            }
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 7,
                              overflow: 'hidden',
                            }}
                          >
                            {item.type === 'folder' ? (
                              <Folder size={13} color="#94a3b8" />
                            ) : item.type === 'model' ? (
                              <Boxes size={13} color="#a78bfa" />
                            ) : (
                              <GitBranch size={13} color="#34d399" />
                            )}
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {item.name}
                            </span>
                          </div>
                          {item.type === 'folder' && (
                            <ChevronRight size={13} color="var(--muted)" />
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              );
            })}
          </div>

          {/* Bottom Table: Jobs / Runs Status */}
          <div className="runs-table-wrap">
            <div className="runs-scope-bar">
              <span>
                {selectedFlowItem ? `Runs de ${selectedFlowItem.name}` : `Runs em ${scopePath}`}
              </span>
              <span>{filteredRuns.length} run(s)</span>
            </div>
            <table className="runs-table">
              <thead>
                <tr>
                  <th>Job / Fluxo</th>
                  <th>Status</th>
                  <th>Épocas</th>
                  <th>Loss (Val)</th>
                  <th>Acurácia (Val)</th>
                  <th>Duração</th>
                  <th>Data</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filteredRuns.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      style={{ textAlign: 'center', color: 'var(--muted)', padding: 24 }}
                    >
                      Nenhum Run em {scopePath}. Dê duplo-clique em um Job acima para abrir no
                      Editor e treinar.
                    </td>
                  </tr>
                ) : (
                  filteredRuns.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.flowName}</strong>
                        <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                          {r.flowRelativePath}
                        </div>
                      </td>
                      <td>
                        <span className="status-pill">
                          <span
                            className="status-dot"
                            style={{
                              background:
                                r.status === 'completed' ? 'var(--success)' : 'var(--warning)',
                            }}
                          />
                          {r.status}
                        </span>
                      </td>
                      <td>{r.epochs.length}</td>
                      <td>{r.finalLoss !== null ? r.finalLoss.toFixed(4) : '—'}</td>
                      <td style={{ color: 'var(--success)' }}>
                        {r.finalAccuracy !== null ? `${(r.finalAccuracy * 100).toFixed(1)}%` : '—'}
                      </td>
                      <td>{(r.durationMs / 1000).toFixed(1)}s</td>
                      <td style={{ color: 'var(--muted)' }}>
                        {new Date(r.createdAt).toLocaleString()}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            className="btn"
                            style={{ padding: '3px 7px', fontSize: 11 }}
                            onClick={() => onOpenFlow(r.flowRelativePath)}
                          >
                            Abrir Fluxo
                          </button>
                          {r.bestCheckpointPath && (
                            <button
                              className="btn"
                              style={{ padding: '3px 7px', fontSize: 11 }}
                              onClick={() => onExportCheckpoint(r.bestCheckpointPath!)}
                              title="Exportar best.pt"
                            >
                              <Download size={11} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </main>
      </div>
    </div>
  );
}
