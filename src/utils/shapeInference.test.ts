import { describe, expect, it } from 'vitest';
import type { FlowEdge, FlowNode, PipelineNodeData } from '../types/pipeline';
import { formatShape, inferFlowShapes } from './shapeInference';

function node(id: string, data: PipelineNodeData): FlowNode {
  return { id, type: 'pipeline', position: { x: 0, y: 0 }, data };
}

function edge(source: string, target: string): FlowEdge {
  return { id: `${source}-${target}`, source, target, animated: true };
}

const input = (shapeText: string) => node('in', { kind: 'input', label: 'Input', shapeText });
const dense = (units: number) =>
  node('dense', { kind: 'dense', label: 'Dense', units, activation: 'relu', dropout: 0 });
const flatten = () => node('flat', { kind: 'flatten', label: 'Flatten' });

describe('formatShape', () => {
  it('formats an unknown shape as ?', () => {
    expect(formatShape(null)).toBe('?');
  });

  it('prefixes the batch dimension', () => {
    expect(formatShape([8])).toBe('[B, 8]');
    expect(formatShape([3, 64, 64])).toBe('[B, 3, 64, 64]');
  });
});

describe('inferFlowShapes', () => {
  it('propagates the input shape through a dense layer', () => {
    const nodes = [input('8'), dense(16)];
    const result = inferFlowShapes(nodes, [edge('in', 'dense')]);

    expect(result.in.shape).toEqual([8]);
    expect(result.dense.shape).toEqual([16]);
    expect(result.dense.label).toBe('[B, 16]');
    expect(result.dense.error).toBeUndefined();
  });

  it('flattens a 3D tensor into a single feature dimension', () => {
    const nodes = [input('3, 8, 8'), flatten()];
    const result = inferFlowShapes(nodes, [edge('in', 'flat')]);

    expect(result.flat.shape).toEqual([192]);
  });

  it('reports Dense receiving a non-flat tensor', () => {
    const nodes = [input('3, 8, 8'), node('dense', dense(16).data)];
    const result = inferFlowShapes(nodes, [edge('in', 'dense')]);

    expect(result.dense.error).toContain('Flatten');
  });

  it('reports Add with mismatched input shapes', () => {
    const a = node('a', { kind: 'input', label: 'A', shapeText: '8' });
    const b = node('b', { kind: 'input', label: 'B', shapeText: '16' });
    const add = node('add', { kind: 'add', label: 'Add' });
    const result = inferFlowShapes([a, b, add], [edge('a', 'add'), edge('b', 'add')]);

    expect(result.add.error).toContain('Add requer shapes iguais');
  });

  it('marks every node in a cycle', () => {
    const a = node('a', { kind: 'add', label: 'A' });
    const b = node('b', { kind: 'add', label: 'B' });
    const result = inferFlowShapes([a, b], [edge('a', 'b'), edge('b', 'a')]);

    expect(result.a.error).toContain('Ciclo');
    expect(result.b.error).toContain('Ciclo');
  });
});
