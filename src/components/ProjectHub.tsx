import { useEffect, useState } from 'react';
import { BrainCircuit, FolderOpen, Plus, Clock } from 'lucide-react';
import type { ProjectEntry } from '../types/pipeline';

interface ProjectHubProps {
  onOpenProject: (projectPath: string) => void;
  onEnterDemoMode: () => void;
}

export function ProjectHub({ onOpenProject, onEnterDemoMode }: ProjectHubProps) {
  const [recent, setRecent] = useState<ProjectEntry[]>([]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('MeuProjetoIA');
  const [parentDir, setParentDir] = useState('');

  const isElectron = Boolean(window.electronAPI);

  useEffect(() => {
    window.electronAPI?.getRecentProjects().then(setRecent);
  }, []);

  const handleChooseParent = async () => {
    const dir = await window.electronAPI?.selectFolder('Escolha onde criar a pasta do projeto');
    if (dir) setParentDir(dir);
  };

  const handleCreate = async () => {
    if (!parentDir || !newName.trim()) return;
    const created = await window.electronAPI?.createProject(parentDir, newName.trim());
    if (created) {
      onOpenProject(created.path);
    }
  };

  const handleOpenExisting = async () => {
    const dir = await window.electronAPI?.selectFolder('Abrir pasta do projeto');
    if (dir) {
      onOpenProject(dir);
    }
  };

  return (
    <div className="hub-container">
      <div className="hub-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 8 }}>
          <span className="hub-mark">
            <BrainCircuit size={22} />
          </span>
          <div>
            <h1 style={{ margin: 0, fontSize: 24 }}>Visual AI Studio</h1>
            <p style={{ margin: '2px 0 0', color: 'var(--muted)', fontSize: 13 }}>
              Ambiente visual para arquiteturas de redes neurais, pipelines de treino e
              experimentos.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 20, marginBottom: 24 }}>
          {isElectron ? (
            <>
              <button className="btn btn-primary" onClick={() => setCreating((v) => !v)}>
                <Plus size={15} />
                Novo Projeto
              </button>
              <button className="btn" onClick={handleOpenExisting}>
                <FolderOpen size={15} />
                Abrir Pasta de Projeto
              </button>
            </>
          ) : (
            <button className="btn btn-primary" onClick={onEnterDemoMode}>
              Entrar no Modo Preview (Browser)
            </button>
          )}
        </div>

        {creating && isElectron && (
          <div
            style={{
              background: 'var(--panel-2)',
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: 14,
              marginBottom: 20,
            }}
          >
            <div className="field">
              <label>Nome do Projeto</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: ClassificadorRaioX"
              />
            </div>
            <div className="field">
              <label>Pasta Pai no Disco</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  value={parentDir}
                  readOnly
                  placeholder="Selecione uma pasta..."
                  style={{ flex: 1 }}
                />
                <button className="btn" onClick={handleChooseParent}>
                  Selecionar...
                </button>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button className="btn" onClick={() => setCreating(false)}>
                Cancelar
              </button>
              <button
                className="btn btn-primary"
                disabled={!parentDir || !newName.trim()}
                onClick={handleCreate}
              >
                Criar Projeto
              </button>
            </div>
          </div>
        )}

        <div className="sidebar-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Clock size={12} />
          Projetos Recentes
        </div>

        {recent.length === 0 ? (
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>
            Nenhum projeto recente encontrado. Crie um novo projeto ou abra uma pasta existente.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recent.map((proj) => (
              <div
                key={proj.path}
                className="hub-project-item"
                onClick={() => onOpenProject(proj.path)}
              >
                <div>
                  <strong style={{ fontSize: 14 }}>{proj.name}</strong>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                    {proj.path}
                  </div>
                </div>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {new Date(proj.lastOpenedAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
