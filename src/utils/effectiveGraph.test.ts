import { describe, expect, it } from 'vitest';
import type { FlowDocument, FlowEdge, FlowNode, PipelineNodeData } from '../types/pipeline';
import { effectiveGraph } from './effectiveGraph';
import { inferFlowShapes } from './shapeInference';
import { generatePyTorchCode } from './pytorchCodegen';

function node(id: string, data: PipelineNodeData): FlowNode {
  return { id, type: 'pipeline', position: { x: 0, y: 0 }, data };
}

function edge(source: string, target: string): FlowEdge {
  return { id: `${source}-${target}`, source, target };
}

const dataset = (id: string) =>
  node(id, {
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
  });

const dense = (id: string, units: number, enabled?: boolean) =>
  node(id, {
    kind: 'dense',
    label: `Dense (${units})`,
    units,
    activation: 'relu',
    dropout: 0,
    enabled,
  });

const output = (id: string, units = 3) =>
  node(id, { kind: 'output', label: 'Output', units, activation: 'none' });

describe('effectiveGraph', () => {
  it('bypasses a disabled node: predecessors feed successors directly', () => {
    const nodes = [dataset('ds'), dense('mid', 99, false), output('out')];
    const edges = [edge('ds', 'mid'), edge('mid', 'out')];

    const eff = effectiveGraph(nodes, edges);

    expect(eff.nodes.map((n) => n.id)).toEqual(['ds', 'out']);
    expect(eff.edges).toMatchObject([{ source: 'ds', target: 'out' }]);
  });

  it('bypasses transitively through consecutive disabled nodes', () => {
    const nodes = [dataset('ds'), dense('a', 99, false), dense('b', 98, false), output('out')];
    const edges = [edge('ds', 'a'), edge('a', 'b'), edge('b', 'out')];

    const eff = effectiveGraph(nodes, edges);

    expect(eff.nodes.map((n) => n.id)).toEqual(['ds', 'out']);
    expect(eff.edges).toMatchObject([{ source: 'ds', target: 'out' }]);
  });

  it('keeps enabled nodes and edges untouched', () => {
    const nodes = [dataset('ds'), dense('d1', 16), output('out')];
    const edges = [edge('ds', 'd1'), edge('d1', 'out')];

    const eff = effectiveGraph(nodes, edges);

    expect(eff.nodes.map((n) => n.id)).toEqual(['ds', 'd1', 'out']);
    expect(eff.edges).toMatchObject([
      { source: 'ds', target: 'd1' },
      { source: 'd1', target: 'out' },
    ]);
  });
});

describe('inferFlowShapes with disabled nodes', () => {
  it('passes the predecessor shape through a disabled node without errors downstream', () => {
    const nodes = [
      dataset('ds'),
      dense('mid', 99, false),
      node('out', { kind: 'output', label: 'Output', units: 4, activation: 'none' }),
    ];
    const edges = [edge('ds', 'mid'), edge('mid', 'out')];

    const result = inferFlowShapes(nodes, edges);

    expect(result.ds.shape).toEqual([8]);
    expect(result.mid.shape).toEqual([8]);
    expect(result.mid.error).toBeUndefined();
    expect(result.out.shape).toEqual([4]);
    expect(result.out.error).toBeUndefined();
  });
});

describe('generatePyTorchCode with disabled nodes', () => {
  it('omits disabled layers and wires predecessors to successors directly', () => {
    const flow: FlowDocument = {
      id: 'f1',
      name: 'BypassModel',
      kind: 'model',
      nodes: [
        node('input', { kind: 'input', label: 'Input', shapeText: '8' }),
        dense('off', 99, false),
        output('out', 2),
      ],
      edges: [edge('input', 'off'), edge('off', 'out')],
      updatedAt: new Date().toISOString(),
    };

    const code = generatePyTorchCode(flow);

    expect(code).not.toContain('LazyLinear(99)');
    expect(code).toContain('LazyLinear(2)');
    expect(code).toContain('t_out = self.m_out(t_input)');
  });
});
