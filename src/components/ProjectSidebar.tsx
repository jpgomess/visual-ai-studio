import { useState } from 'react';
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  GitBranch,
  History,
  Plus,
} from 'lucide-react';
import type { FlowKind, ProjectTreeItem, RunRecord } from '../types/pipeline';

interface ProjectSidebarProps {
  projectName: string;
  tree: ProjectTreeItem[];
  activeFlowPath: string | null;
  runs: RunRecord[];
  onSelectFlow: (relativePath: string) => void;
  onCreateFlow: (parentRel: string, name: string, kind: FlowKind) => void;
  onCreateFolder: (parentRel: string, name: string) => void;
  onOpenRunsModal: () => void;
}

function TreeNode({
  item,
  depth,
  activeFlowPath,
  onSelectFlow,
}: {
  item: ProjectTreeItem;
  depth: number;
  activeFlowPath: string | null;
  onSelectFlow: (rel: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);

  if (item.type === 'folder') {
    return (
      <div>
        <div
          className="tree-row"
          style={{ paddingLeft: 8 + depth * 12 }}
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Folder size={13} color="#94a3b8" />
          <span>{item.name}</span>
        </div>
        {expanded &&
          item.children?.map((child) => (
            <TreeNode
              key={child.relativePath}
              item={child}
              depth={depth + 1}
              activeFlowPath={activeFlowPath}
              onSelectFlow={onSelectFlow}
            />
          ))}
      </div>
    );
  }

  const isActive = activeFlowPath === item.relativePath;
  return (
    <div
      className={`tree-row ${isActive ? 'active' : ''}`}
      style={{ paddingLeft: 22 + depth * 12 }}
      onClick={() => onSelectFlow(item.relativePath)}
      title={item.type === 'model' ? 'Fluxo de Arquitetura (Modelo)' : 'Fluxo de Treinamento'}
    >
      {item.type === 'model' ? (
        <Boxes size={13} color="#a78bfa" />
      ) : (
        <GitBranch size={13} color="#34d399" />
      )}
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {item.name}
      </span>
    </div>
  );
}

export function ProjectSidebar({
  projectName,
  tree,
  activeFlowPath,
  runs,
  onSelectFlow,
  onCreateFlow,
  onCreateFolder,
  onOpenRunsModal,
}: ProjectSidebarProps) {
  const [newMode, setNewMode] = useState<'model' | 'training' | 'folder' | null>(null);
  const [inputName, setInputName] = useState('');

  const submitNew = () => {
    const trimmed = inputName.trim();
    if (!trimmed || !newMode) return;
    if (newMode === 'folder') {
      onCreateFolder('', trimmed);
    } else if (newMode === 'model') {
      onCreateFlow('models', trimmed, 'model');
    } else {
      onCreateFlow('pipelines', trimmed, 'training');
    }
    setInputName('');
    setNewMode(null);
  };

  return (
    <aside className="sidebar-left">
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
            {projectName}
          </span>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              className="btn"
              style={{ padding: '3px 6px' }}
              title="Nova Arquitetura (Modelo)"
              onClick={() => setNewMode('model')}
            >
              <Plus size={12} color="#a78bfa" />
            </button>
            <button
              className="btn"
              style={{ padding: '3px 6px' }}
              title="Novo Treinamento"
              onClick={() => setNewMode('training')}
            >
              <Plus size={12} color="#34d399" />
            </button>
            <button
              className="btn"
              style={{ padding: '3px 6px' }}
              title="Nova Pasta"
              onClick={() => setNewMode('folder')}
            >
              <FolderPlus size={12} />
            </button>
          </div>
        </div>

        {newMode && (
          <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
            <input
              type="text"
              value={inputName}
              onChange={(e) => setInputName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submitNew()}
              placeholder={
                newMode === 'model'
                  ? 'Nome da arquitetura...'
                  : newMode === 'training'
                    ? 'Nome do treino...'
                    : 'Nome da pasta...'
              }
              autoFocus
              style={{
                flex: 1,
                background: 'var(--bg)',
                border: '1px solid var(--accent)',
                borderRadius: 5,
                color: 'var(--text)',
                padding: '4px 6px',
                fontSize: 11,
              }}
            />
            <button className="btn btn-primary" style={{ padding: '4px 8px' }} onClick={submitNew}>
              OK
            </button>
          </div>
        )}

        {tree.map((item) => (
          <TreeNode
            key={item.relativePath}
            item={item}
            depth={0}
            activeFlowPath={activeFlowPath}
            onSelectFlow={onSelectFlow}
          />
        ))}
      </div>

      <div className="sidebar-section" style={{ maxHeight: 200 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
          }}
        >
          <span className="sidebar-title" style={{ margin: 0 }}>
            Runs Salvos ({runs.length})
          </span>
          <button
            className="btn"
            style={{ padding: '3px 7px', fontSize: 11 }}
            onClick={onOpenRunsModal}
          >
            <History size={12} />
            Comparar / Avaliar
          </button>
        </div>

        {runs.length === 0 ? (
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>Nenhuma execução salva ainda.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {runs.slice(0, 5).map((r) => (
              <div
                key={r.id}
                className="tree-row"
                onClick={onOpenRunsModal}
                style={{ justifyContent: 'space-between' }}
              >
                <span
                  style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                >
                  {r.flowName}
                </span>
                <span style={{ fontSize: 10, color: 'var(--success)' }}>
                  {r.finalAccuracy !== null ? `${(r.finalAccuracy * 100).toFixed(1)}%` : r.status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
