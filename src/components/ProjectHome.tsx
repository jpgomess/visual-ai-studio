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
  Layers,
  Play,
  Plus,
  Search,
  X,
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

function itemIcon(item: ProjectTreeItem) {
  if (item.type === 'folder') return <Folder size={13} color="#94a3b8" />;
  if (item.type === 'model') return <Boxes size={13} color="#a78bfa" />;
  return <GitBranch size={13} color="#34d399" />;
}

function itemTypeLabel(item: ProjectTreeItem) {
  if (item.type === 'folder') return 'Pasta';
  if (item.type === 'model') return 'Arquitetura';
  return 'Job de Treino';
}

function runStatusColor(status: RunRecord['status']) {
  if (status === 'completed') return 'var(--success)';
  if (status === 'failed') return 'var(--danger)';
  if (status === 'running') return '#3b82f6';
  return 'var(--warning)';
}

export function ProjectHome({
  project,
  tree,
  runs,
  onBackToWelcome,
  onOpenFlow,
  onCreateFlow,
  onCreateFolder,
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
  const [selectedItemPath, setSelectedItemPath] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [jobViewFilter, setJobViewFilter] = useState<'all' | 'completed' | 'failed'>('all');

  const [newPrompt, setNewPrompt] = useState<{
    mode: 'workarea' | 'folder' | 'dataset' | 'model' | 'training';
    parentRel: string;
  } | null>(null);
  const [newName, setNewName] = useState('');

  // Fall back to the first work area if the selected section no longer exists.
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

  const filteredSectionItems = useMemo(() => {
    const sectionItems = effectiveSectionNode?.children ?? [];
    const query = searchQuery.trim().toLowerCase();
    if (!query) return sectionItems;
    return sectionItems.filter(
      (item) =>
        item.name.toLowerCase().includes(query) || item.relativePath.toLowerCase().includes(query),
    );
  }, [effectiveSectionNode, searchQuery]);

  const selectedItem = useMemo(
    () => (selectedItemPath ? findNodeByPath(tree, selectedItemPath) : null),
    [selectedItemPath, tree],
  );
  const selectedFlowItem = selectedItem && selectedItem.type !== 'folder' ? selectedItem : null;
  const selectedFolderItem = selectedItem?.type === 'folder' ? selectedItem : null;

  // Runs follow the selection: a single flow, a folder, or the current section.
  const scopePath =
    selectedFlowItem?.relativePath ?? selectedFolderItem?.relativePath ?? effectiveSectionPath;
  const scopedRuns = useMemo(() => {
    const prefix = `${scopePath}/`;
    return runs.filter(
      (r) => r.flowRelativePath === scopePath || r.flowRelativePath.startsWith(prefix),
    );
  }, [runs, scopePath]);

  const selectedFlowRuns = useMemo(() => {
    if (!selectedFlowItem) return [];
    return runs.filter((r) => r.flowRelativePath === selectedFlowItem.relativePath);
  }, [runs, selectedFlowItem]);
  const lastRun = selectedFlowRuns[0] ?? null;

  const filteredRuns = useMemo(() => {
    return scopedRuns.filter((r) => {
      if (jobViewFilter === 'completed' && r.status !== 'completed') return false;
      if (jobViewFilter === 'failed' && r.status === 'completed') return false;
      return true;
    });
  }, [jobViewFilter, scopedRuns]);

  const handleSelectSection = (path: string) => {
    setSelectedSectionPath(path);
    setSelectedItemPath(null);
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
          {selectedFlowItem && (
            <button
              className="btn btn-primary"
              onClick={() => onOpenFlow(selectedFlowItem.relativePath)}
            >
              <Play size={13} />
              Abrir no Editor
            </button>
          )}
        </div>
      </header>

      <div className="home-body">
        {/* Left Sidebar: Library, Work Areas, Job Views */}
        <aside className="home-sidebar">
          <div className="sidebar-section">
            <div className="sidebar-title">Biblioteca Compartilhada</div>
            <div
              className={`tree-row ${effectiveSectionPath === 'shared/models' ? 'active' : ''}`}
              onClick={() => handleSelectSection('shared/models')}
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
                Projetos
              </span>
              <button
                className="btn"
                style={{ padding: '2px 6px', fontSize: 11 }}
                onClick={() => setNewPrompt({ mode: 'workarea', parentRel: 'workareas' })}
                title="Novo Projeto"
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
                        className={`tree-row section-row ${
                          effectiveSectionPath === jobsPath ? 'active' : ''
                        }`}
                        onClick={() => handleSelectSection(jobsPath)}
                      >
                        <GitBranch size={13} color="#34d399" />
                        <span className="tree-label">Jobs</span>
                        <button
                          type="button"
                          className="section-add"
                          title="Novo Job"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNewPrompt({ mode: 'training', parentRel: jobsPath });
                          }}
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      <div
                        className={`tree-row section-row ${
                          effectiveSectionPath === modelsPath ? 'active' : ''
                        }`}
                        onClick={() => handleSelectSection(modelsPath)}
                      >
                        <Boxes size={13} color="#a78bfa" />
                        <span className="tree-label">Modelos</span>
                        <button
                          type="button"
                          className="section-add"
                          title="Novo Modelo"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNewPrompt({ mode: 'model', parentRel: modelsPath });
                          }}
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      <div
                        className={`tree-row section-row ${
                          effectiveSectionPath === datasetsPath ? 'active' : ''
                        }`}
                        onClick={() => handleSelectSection(datasetsPath)}
                      >
                        <Database size={13} color="#38bdf8" />
                        <span className="tree-label">Datasets</span>
                        <button
                          type="button"
                          className="section-add"
                          title="Novo Dataset"
                          onClick={(e) => {
                            e.stopPropagation();
                            setNewPrompt({ mode: 'dataset', parentRel: datasetsPath });
                          }}
                        >
                          <Plus size={12} />
                        </button>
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

        {/* Main Area: Master-detail on top, runs table on the bottom */}
        <main className="home-main">
          {/* Filter Bar */}
          <div className="home-filter-bar">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                color: 'var(--muted)',
                minWidth: 0,
              }}
            >
              <Folder size={13} />
              <span className="home-path-label">{effectiveSectionPath}</span>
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

          {/* Master-detail: item list + selected item detail */}
          <div className="home-browser">
            <section className="home-browser-list">
              <div className="home-pane-header">
                <span>Itens</span>
                <span>{filteredSectionItems.length}</span>
              </div>
              <div className="home-list-scroll">
                {filteredSectionItems.length === 0 ? (
                  <p className="home-empty">
                    Pasta vazia. Use o botão + na aba do projeto para criar um item.
                  </p>
                ) : (
                  filteredSectionItems.map((item) => {
                    const isSelected = selectedItemPath === item.relativePath;
                    return (
                      <div
                        key={item.relativePath}
                        className={`home-item ${isSelected ? 'selected' : ''}`}
                        onClick={() => setSelectedItemPath(item.relativePath)}
                        onDoubleClick={() => {
                          if (item.type === 'folder') {
                            handleSelectSection(item.relativePath);
                          } else {
                            onOpenFlow(item.relativePath);
                          }
                        }}
                        title={`${itemTypeLabel(item)} — ${item.relativePath}`}
                      >
                        <div className="home-item-main">
                          {itemIcon(item)}
                          <span className="home-item-name">{item.name}</span>
                        </div>
                        <span className="home-item-type">{itemTypeLabel(item)}</span>
                        {item.type === 'folder' && <ChevronRight size={13} color="var(--muted)" />}
                      </div>
                    );
                  })
                )}
              </div>
            </section>

            <section className="home-browser-detail">
              <div className="home-pane-header">
                <span>Detalhe</span>
              </div>
              <div className="home-detail-scroll">
                {!selectedItem ? (
                  <p className="home-empty">
                    Selecione um item à esquerda para ver os detalhes e os runs.
                  </p>
                ) : selectedItem.type === 'folder' ? (
                  <div className="home-detail">
                    <div className="home-detail-title">
                      <Folder size={16} color="#3b82f6" />
                      <strong>{selectedItem.name}</strong>
                    </div>
                    <div className="home-detail-sub">Pasta</div>
                    <div className="home-detail-path">{selectedItem.relativePath}</div>

                    <div className="home-detail-actions">
                      <button
                        className="btn"
                        onClick={() => handleSelectSection(selectedItem.relativePath)}
                      >
                        <Folder size={13} />
                        Abrir Pasta
                      </button>
                      <button
                        className="btn"
                        onClick={() =>
                          setNewPrompt({ mode: 'folder', parentRel: selectedItem.relativePath })
                        }
                      >
                        <FolderPlus size={13} />
                        Nova Subpasta
                      </button>
                    </div>

                    <div className="home-detail-kv">
                      <div>
                        <span>Itens</span>
                        <strong>{selectedItem.children?.length ?? 0}</strong>
                      </div>
                      <div>
                        <span>Runs abaixo desta pasta</span>
                        <strong>{scopedRuns.length}</strong>
                      </div>
                    </div>

                    {(selectedItem.children?.length ?? 0) > 0 && (
                      <div className="home-detail-list">
                        {selectedItem.children!.map((child) => (
                          <div
                            key={child.relativePath}
                            className="home-detail-list-item"
                            onClick={() => setSelectedItemPath(child.relativePath)}
                            onDoubleClick={() => {
                              if (child.type === 'folder') {
                                handleSelectSection(child.relativePath);
                              } else {
                                onOpenFlow(child.relativePath);
                              }
                            }}
                          >
                            {itemIcon(child)}
                            <span>{child.name}</span>
                            <span className="home-item-type">{itemTypeLabel(child)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="home-detail">
                    <div className="home-detail-title">
                      {selectedItem.type === 'model' ? (
                        <Boxes size={16} color="#a78bfa" />
                      ) : (
                        <GitBranch size={16} color="#34d399" />
                      )}
                      <strong>{selectedItem.name}</strong>
                    </div>
                    <div className="home-detail-sub">{itemTypeLabel(selectedItem)}</div>
                    <div className="home-detail-path">{selectedItem.relativePath}</div>

                    <div className="home-detail-actions">
                      <button
                        className="btn btn-primary"
                        onClick={() => onOpenFlow(selectedItem.relativePath)}
                      >
                        <Play size={13} />
                        Abrir no Editor
                      </button>
                      {lastRun?.bestCheckpointPath && (
                        <button
                          className="btn"
                          onClick={() => onExportCheckpoint(lastRun.bestCheckpointPath!)}
                        >
                          <Download size={13} />
                          Exportar best.pt
                        </button>
                      )}
                    </div>

                    <div className="home-detail-kv">
                      <div>
                        <span>Runs</span>
                        <strong>{selectedFlowRuns.length}</strong>
                      </div>
                      <div>
                        <span>Último status</span>
                        <strong
                          style={{ color: lastRun ? runStatusColor(lastRun.status) : undefined }}
                        >
                          {lastRun ? lastRun.status : '—'}
                        </strong>
                      </div>
                      <div>
                        <span>Acurácia (Val)</span>
                        <strong>
                          {lastRun?.finalAccuracy != null
                            ? `${(lastRun.finalAccuracy * 100).toFixed(1)}%`
                            : '—'}
                        </strong>
                      </div>
                      <div>
                        <span>Loss (Val)</span>
                        <strong>
                          {lastRun?.finalLoss != null ? lastRun.finalLoss.toFixed(4) : '—'}
                        </strong>
                      </div>
                    </div>

                    {selectedItem.type === 'model' && (
                      <p className="home-empty" style={{ padding: 0, marginTop: 12 }}>
                        Arquiteturas reutilizáveis não executam sozinhas; conecte esta referência em
                        um Job de Treino.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* Bottom Table: runs for the selected flow/folder/section */}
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
                            style={{ background: runStatusColor(r.status) }}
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
              <button className="btn" onClick={closeNewPrompt} title="Fechar">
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
