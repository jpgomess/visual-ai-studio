import type { FlowDocument, FlowEdge, FlowNode } from '../types/pipeline';
import { effectiveGraph } from './effectiveGraph';

function toFlowEdges(
  edges: ReturnType<typeof effectiveGraph<FlowNode, FlowEdge>>['edges'],
): FlowEdge[] {
  return edges.map((e, i) => ({ id: `eff-${i}`, source: e.source, target: e.target }));
}

function activationExpr(name: string): string | null {
  switch (name) {
    case 'relu':
      return 'nn.ReLU()';
    case 'gelu':
      return 'nn.GELU()';
    case 'silu':
      return 'nn.SiLU()';
    case 'sigmoid':
      return 'nn.Sigmoid()';
    case 'tanh':
      return 'nn.Tanh()';
    case 'softmax':
      return 'nn.Softmax(dim=-1)';
    default:
      return null;
  }
}

function topoSort(nodes: FlowNode[], edges: FlowEdge[]): FlowNode[] {
  const map = new Map(nodes.map((n) => [n.id, n]));
  const adj = new Map<string, string[]>();
  const deg = new Map<string, number>();
  for (const n of nodes) {
    adj.set(n.id, []);
    deg.set(n.id, 0);
  }
  for (const e of edges) {
    if (map.has(e.source) && map.has(e.target)) {
      adj.get(e.source)!.push(e.target);
      deg.set(e.target, (deg.get(e.target) ?? 0) + 1);
    }
  }
  const q: string[] = [];
  for (const [id, d] of deg.entries()) {
    if (d === 0) q.push(id);
  }
  const res: FlowNode[] = [];
  while (q.length > 0) {
    const id = q.shift()!;
    res.push(map.get(id)!);
    for (const nxt of adj.get(id) ?? []) {
      const nd = (deg.get(nxt) ?? 1) - 1;
      deg.set(nxt, nd);
      if (nd === 0) q.push(nxt);
    }
  }
  return res;
}

export function generatePyTorchCode(
  flow: FlowDocument,
  resolvedModels: Record<string, FlowDocument> = {},
): string {
  // Disabled nodes are bypassed: generated code wires enabled predecessors
  // directly to enabled successors.
  const effFlow = effectiveGraph(flow.nodes, flow.edges);
  const effNodes = effFlow.nodes;
  const effEdges = toFlowEdges(effFlow.edges);
  const ordered = topoSort(effNodes, effEdges);
  const incoming = new Map<string, string[]>();
  for (const n of effNodes) incoming.set(n.id, []);
  for (const e of effEdges) {
    incoming.get(e.target)?.push(e.source);
  }

  const lines: string[] = [
    `# Gerado automaticamente pelo Visual AI Studio — Fluxo: ${flow.name}`,
    'import torch',
    'import torch.nn as nn',
    'from torch.utils.data import DataLoader, TensorDataset, random_split',
    '',
  ];

  // Se houver modelos referenciados, gera uma classe nn.Module para cada um
  const modelClassNames = new Map<string, string>();
  Object.entries(resolvedModels).forEach(([relPath, mod], idx) => {
    const clsName = `CustomModel${idx + 1}`;
    modelClassNames.set(relPath, clsName);
    lines.push(...emitDagModule(clsName, mod.nodes, mod.edges));
    lines.push('');
  });

  // Se for um fluxo de arquitetura puro, gera apenas o nn.Module
  if (flow.kind === 'model') {
    lines.push(...emitDagModule('VisualModel', flow.nodes, flow.edges));
    lines.push('');
    lines.push('if __name__ == "__main__":');
    lines.push('    model = VisualModel()');
    lines.push('    print(model)');
    return lines.join('\n');
  }

  // Fluxo de treinamento
  const trainerNode = ordered.find((n) => n.data.kind === 'trainer');
  const datasetNode = ordered.find((n) => n.data.kind === 'dataset');

  lines.push(...emitDagModule('TrainingPipelineModel', flow.nodes, flow.edges, modelClassNames));
  lines.push('');
  lines.push('def train():');
  lines.push('    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")');
  lines.push('    model = TrainingPipelineModel().to(device)');

  if (datasetNode && datasetNode.data.kind === 'dataset') {
    const d = datasetNode.data;
    if (d.sourceType === 'images') {
      lines.push(`    # Dataset de imagens: ${d.filePath || '<pasta_de_imagens>'}`);
    } else if (d.sourceType === 'csv') {
      lines.push(`    # Dataset CSV: ${d.filePath || '<arquivo.csv>'} (alvo: ${d.targetColumn})`);
    }
    lines.push(
      `    x = torch.randn(400, ${d.sourceType === 'images' ? `3, ${d.imageSize}, ${d.imageSize}` : d.numFeatures})`,
    );
    lines.push(
      d.taskType === 'classification'
        ? `    y = torch.randint(0, ${d.numClasses}, (400,))`
        : '    y = torch.randn(400, 1)',
    );
    lines.push('    ds = TensorDataset(x, y)');
    lines.push(`    train_len = int(len(ds) * ${d.trainSplit})`);
    lines.push('    train_ds, val_ds = random_split(ds, [train_len, len(ds) - train_len])');
  }

  const batchSize =
    trainerNode && trainerNode.data.kind === 'trainer' ? trainerNode.data.batchSize : 32;
  const lr =
    trainerNode && trainerNode.data.kind === 'trainer' ? trainerNode.data.learningRate : 0.001;
  const epochs = trainerNode && trainerNode.data.kind === 'trainer' ? trainerNode.data.epochs : 20;
  const opt =
    trainerNode && trainerNode.data.kind === 'trainer' ? trainerNode.data.optimizer : 'adam';
  const loss =
    trainerNode && trainerNode.data.kind === 'trainer' ? trainerNode.data.loss : 'cross_entropy';

  lines.push(`    train_loader = DataLoader(train_ds, batch_size=${batchSize}, shuffle=True)`);
  lines.push(
    `    optimizer = torch.optim.${opt === 'adamw' ? 'AdamW' : opt === 'sgd' ? 'SGD' : 'Adam'}(model.parameters(), lr=${lr})`,
  );
  lines.push(`    criterion = ${loss === 'mse' ? 'nn.MSELoss()' : 'nn.CrossEntropyLoss()'}`);
  lines.push('');
  lines.push(`    for epoch in range(1, ${epochs} + 1):`);
  lines.push('        model.train()');
  lines.push('        for bx, by in train_loader:');
  lines.push('            bx, by = bx.to(device), by.to(device)');
  lines.push('            optimizer.zero_grad()');
  lines.push('            out = model(bx)');
  lines.push('            loss_val = criterion(out, by)');
  lines.push('            loss_val.backward()');
  lines.push('            optimizer.step()');
  lines.push('        print(f"Epoch {epoch}: loss={loss_val.item():.4f}")');
  lines.push('');
  lines.push('if __name__ == "__main__":');
  lines.push('    train()');
  return lines.join('\n');
}

function emitDagModule(
  className: string,
  nodes: FlowNode[],
  edges: FlowEdge[],
  modelClassNames: Map<string, string> = new Map(),
): string[] {
  const eff = effectiveGraph(nodes, edges);
  nodes = eff.nodes;
  edges = toFlowEdges(eff.edges);
  const ordered = topoSort(nodes, edges);
  const incoming = new Map<string, string[]>();
  for (const n of nodes) incoming.set(n.id, []);
  for (const e of edges) incoming.get(e.target)?.push(e.source);

  const initLines: string[] = [];
  const fwdLines: string[] = [];
  const varName = (id: string) => `t_${id.replace(/[^a-zA-Z0-9_]/g, '_')}`;
  const modName = (id: string) => `m_${id.replace(/[^a-zA-Z0-9_]/g, '_')}`;

  let lastVar = 'x';
  for (const n of ordered) {
    const d = n.data;
    const preds = incoming.get(n.id) ?? [];
    const inVar = preds.length > 0 ? varName(preds[0]) : 'x';
    const outVar = varName(n.id);
    const mName = modName(n.id);

    if (d.kind === 'input' || d.kind === 'dataset' || d.kind === 'preprocess') {
      fwdLines.push(`        ${outVar} = ${inVar}`);
      lastVar = outVar;
      continue;
    }
    if (d.kind === 'trainer') continue;

    if (d.kind === 'add') {
      const expr = preds.map(varName).join(' + ') || inVar;
      fwdLines.push(`        ${outVar} = ${expr}`);
      lastVar = outVar;
      continue;
    }

    if (d.kind === 'concat') {
      const expr =
        preds.length > 1
          ? `torch.cat([${preds.map(varName).join(', ')}], dim=${d.dim ?? 1})`
          : inVar;
      fwdLines.push(`        ${outVar} = ${expr}`);
      lastVar = outVar;
      continue;
    }

    if (d.kind === 'model_ref') {
      const refCls = modelClassNames.get(d.modelRelativePath) ?? 'nn.Identity';
      initLines.push(`        self.${mName} = ${refCls}()`);
      fwdLines.push(`        ${outVar} = self.${mName}(${inVar})`);
      lastVar = outVar;
      continue;
    }

    const seqItems: string[] = [];
    if (d.kind === 'dense') {
      seqItems.push(`nn.LazyLinear(${d.units})`);
      const act = activationExpr(d.activation);
      if (act) seqItems.push(act);
      if (d.dropout > 0) seqItems.push(`nn.Dropout(${d.dropout})`);
    } else if (d.kind === 'conv2d') {
      seqItems.push(
        `nn.LazyConv2d(${d.filters}, kernel_size=${d.kernelSize}, stride=${d.stride ?? 1}, padding=${d.padding ?? 1})`,
      );
      const act = activationExpr(d.activation);
      if (act) seqItems.push(act);
      if ((d.poolSize ?? 1) > 1) seqItems.push(`nn.MaxPool2d(${d.poolSize})`);
    } else if (d.kind === 'batchnorm') {
      seqItems.push(d.mode === '2d' ? 'nn.LazyBatchNorm2d()' : 'nn.LazyBatchNorm1d()');
    } else if (d.kind === 'dropout') {
      seqItems.push(`nn.Dropout(${d.rate})`);
    } else if (d.kind === 'flatten') {
      seqItems.push('nn.Flatten()');
    } else if (d.kind === 'output') {
      seqItems.push(`nn.LazyLinear(${d.units})`);
      const act = activationExpr(d.activation);
      if (act) seqItems.push(act);
    }

    if (seqItems.length === 1) {
      initLines.push(`        self.${mName} = ${seqItems[0]}`);
    } else if (seqItems.length > 1) {
      initLines.push(`        self.${mName} = nn.Sequential(${seqItems.join(', ')})`);
    } else {
      initLines.push(`        self.${mName} = nn.Identity()`);
    }

    fwdLines.push(`        ${outVar} = self.${mName}(${inVar})`);
    lastVar = outVar;
  }

  return [
    `class ${className}(nn.Module):`,
    '    def __init__(self):',
    '        super().__init__()',
    ...(initLines.length > 0 ? initLines : ['        pass']),
    '',
    '    def forward(self, x):',
    ...(fwdLines.length > 0 ? fwdLines : ['        return x']),
    ...(fwdLines.length > 0 ? [`        return ${lastVar}`] : []),
  ];
}
