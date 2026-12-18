# Smoke test manual na GUI — classificação Iris

Objetivo: provar, **na interface**, o caminho quebrado até o Milestone 0:
importar um dataset real → montar o modelo → treinar → ver métricas → run salvo.
O mesmo fixture é treinado automaticamente em `backend/tests/test_train_smoke.py::test_iris_fixture_trains`.

- Dataset: `iris.csv` (150 flores, 4 features numéricas, 3 espécies balanceadas: `setosa`, `versicolor`, `virginica`; fonte: UCI Iris, Fisher 1936)
- Modelo: `Dense(16, relu) -> Output(3)`
- Referência verificada no backend (2026-12-17): loss 0,92 → 0,057, acurácia de validação 1.0 na época 30

## Antes de começar

1. Suba o app em modo dev (recompila o Electron a cada start):

   ```bash
   npm run dev
   ```

2. Na janela principal, confirme o selo **PyTorch ativo** no topo. Ele deve vir do venv dedicado fora do repo (`C:\Users\JPG\miniconda3\envs\visual-ai`, torch CPU). Se mostrar **Modo simulação**, feche o app, defina a variável de ambiente `VISUAL_AI_PYTHON=C:\Users\JPG\miniconda3\envs\visual-ai\Scripts\python.exe` e suba de novo. (Na janela do flow o selo não aparece — isso é cosmético, não bloqueia o treino.)
3. **Não use o "Demo Preview"**: ele é uma árvore fake com caminho `/demo` e o treino não tem onde gravar. Crie um projeto real.

## Roteiro (≈ 3 minutos)

### 1. Criar projeto e job

1. **Novo Projeto**: escolha uma pasta qualquer (ex.: `C:\Users\JPG\Projetos`) e nomeie `SmokeIris`.
2. Na home do projeto, área **Jobs** → **Novo Job** → nome `Iris_Smoke`. Isso cria `projetos/Experimentos_Base/jobs/Iris_Smoke.train.vai.json` e abre a janela do flow.

### 2. Montar o fluxo no canvas

Adicione pela biblioteca de componentes e conecte nesta ordem:

```
Dataset → Dense (Linear) → Output → Trainer
```

### 3. Configurar os nós (painel direito, ao selecionar cada nó)

| Nó          | Campo               | Valor                                                    |
| ----------- | ------------------- | -------------------------------------------------------- |
| **Dataset** | Fonte de Dados      | Arquivo CSV Tabular                                      |
|             | Arquivo CSV         | botão de pasta → `examples/iris-classification/iris.csv` |
|             | Coluna Alvo         | `species` (atenção: o padrão é `target`)                 |
|             | Tipo de Tarefa      | Classificação                                            |
|             | Split Treino        | 80%                                                      |
| **Dense**   | Neurônios           | 16                                                       |
|             | Ativação            | RELU                                                     |
|             | Dropout             | 0                                                        |
| **Output**  | Unidades            | 3 (uma por espécie)                                      |
|             | Ativação            | NONE                                                     |
| **Trainer** | Otimizador          | Adam                                                     |
|             | Taxa de Aprendizado | 0.01                                                     |
|             | Épocas              | 30                                                       |
|             | Batch Size          | 16                                                       |
|             | Loss                | Cross Entropy                                            |
|             | Device              | CPU                                                      |

### 4. Treinar e observar

Clique em **Executar Treino** (barra superior da janela do flow). Passos esperados:

- [ ] Log `Executando backend PyTorch (...visual-ai\Scripts\python.exe)...`
- [ ] Log `Carregando dataset (csv)...` e `Treinando em cpu por 30 épocas...`
- [ ] A seção **Treinamento & Métricas** (sidebar direita) abre sozinha e mostra logs/épocas ao vivo. Observação histórica: num primeiro teste manual (2026-12-17) o treino rodou de verdade no backend (5 runs com `best.pt` e acurácia 1.0 no disco), mas a UI não mostrava nada — painel recolhido, botão Runs era no-op na janela do flow e a home não recarregava. Esses três pontos foram corrigidos; se você estiver com o app aberto de antes, **reinicie com `npm run dev`** (há single-instance lock: subir de novo só foca a janela antiga)
- [ ] Loss caindo (≈0,9 → <0,15) e acurácia subindo
- [ ] Log final `Treinamento concluído! Acurácia: ...`

### 5. Conferir o artefato

- [ ] No disco: `SmokeIris/runs/run-<timestamp>/` contém `pipeline.json`, `best.pt`, `last.pt` e `run.json` com `status: completed`
- [ ] Na home do projeto, o job `Iris_Smoke` mostra a acurácia final na tabela de runs

### 6. (Opcional) Inferência

Abra **Runs** no topo do flow, use o testador de inferência com a linha `5.1,3.5,1.4,0.2` (uma setosa clássica). Esperado: `Classe 0` com confiança alta (a ordenação alfabética das classes é setosa=0, versicolor=1, virginica=2). Se o selo da janela principal for **Modo simulação**, a inferência será simulada e este passo só prova a fiação da UI.

## Critério de aceite

| Verificação                                | Passa se                                               |
| ------------------------------------------ | ------------------------------------------------------ |
| Épocas/loss visíveis **na janela do flow** | Sim (este era o bug principal)                         |
| Acurácia final exibida                     | ≥ 0,85 (referência do backend: 1.0; split é aleatório) |
| `best.pt`/`last.pt` reais no disco         | Existem e têm tamanho > 0 (não são texto `SIMULATED`)  |
| Run salvo e listado                        | Sim em `runs/<runId>/run.json` e na home               |

## Se algo falhar

- **Nada acontece ao clicar Executar Treino** → você está numa build anterior aos fixes do Milestone 0. Confira `git log --oneline -1` (esperado: commits `fix(electron)`/`feat(flow-window)`) e reinicie com `npm run dev`.
- **O botão vira "Parar" mas nenhum log aparece** → confira se a seção **Treinamento & Métricas** está expandida e, principalmente, se há runs em `<projeto>/runs/` — no primeiro teste manual o treino estava rodando por baixo (runs completos no disco) enquanto a UI não exibia nada. Se os runs existirem, o problema é só de exibição; reinicie o app atualizado.
- **Log diz "PyTorch não detectado" / modo simulação** → defina `VISUAL_AI_PYTHON` (passo "Antes de começar", item 2) e reinicie o app. O treino simulado é um resultado válido para este smoke test, mas marque o critério do `best.pt` como "simulado" no reporte.
- **`Arquivo CSV não encontrado`** → o caminho salvo no nó não existe mais; reabra o inspetor do Dataset e selecione o arquivo de novo pelo botão de pasta.
- **Erro "O grafo contém um ciclo"** → alguma conexão foi ligada ao contrário; a ordem certa é `Dataset → Dense → Output → Trainer`.
