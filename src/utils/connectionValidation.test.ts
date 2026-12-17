import { describe, expect, it } from 'vitest';
import type { PipelineNodeData } from '../types/pipeline';
import { canConnect, findFreeSourceHandle, type ConnectableEdge } from './connectionValidation';
import type { ConnectableNode } from './connectionValidation';

function node(id: string, data: PipelineNodeData): ConnectableNode {
  return { id, data };
}

const dense = (id: string) => node(id, { kind: 'dense', label: id, units: 8, activation: 'relu', dropout: 0 });
const flatten = (id: string) => node(id, { kind: 'flatten', label: id });
const replicate = (id: string, outputs: number) => node(id, { kind: 'replicate', label: id, outputs });
const edge = (partial: ConnectableEdge) => partial;

describe('canConnect', () => {
  it('allows a first connection between free handles', () => {
    const nodes = [dense('a'), flatten('b')];
    expect(canConnect({ source: 'a', target: 'b' }, nodes, [])).toBe(true);
  });

  it('rejects a second outgoing link on a single-output handle', () => {
    const nodes = [dense('a'), flatten('b'), flatten('c')];
    const edges = [edge({ source: 'a', target: 'b' })];
    expect(canConnect({ source: 'a', target: 'c' }, nodes, edges)).toBe(false);
  });

  it('rejects a second incoming link on a single-input handle', () => {
    const nodes = [dense('a'), dense('b'), flatten('c')];
    const edges = [edge({ source: 'a', target: 'c' })];
    expect(canConnect({ source: 'b', target: 'c' }, nodes, edges)).toBe(false);
  });

  it('allows replicate outputs on different handles, rejects the same handle twice', () => {
    const nodes = [replicate('r', 2), dense('a'), dense('b'), dense('c')];
    const edges = [edge({ source: 'r', target: 'a', sourceHandle: 'out-0' })];
    expect(canConnect({ source: 'r', target: 'b', sourceHandle: 'out-1' }, nodes, edges)).toBe(true);
    expect(canConnect({ source: 'r', target: 'c', sourceHandle: 'out-0' }, nodes, edges)).toBe(false);
  });

  it('rejects self-connections and unknown nodes', () => {
    const nodes = [dense('a')];
    expect(canConnect({ source: 'a', target: 'a' }, nodes, [])).toBe(false);
    expect(canConnect({ source: 'a', target: 'missing' }, nodes, [])).toBe(false);
  });
});

describe('findFreeSourceHandle', () => {
  it('returns the unnamed handle for a free standard node', () => {
    expect(findFreeSourceHandle(dense('a'), [])).toEqual({ handle: undefined });
  });

  it('returns null for a standard node that already has an outgoing link', () => {
    const edges = [edge({ source: 'a', target: 'b' })];
    expect(findFreeSourceHandle(dense('a'), edges)).toBeNull();
  });

  it('walks replicate handles and returns null when all are busy', () => {
    const r = replicate('r', 2);
    expect(findFreeSourceHandle(r, [edge({ source: 'r', target: 'a', sourceHandle: 'out-0' })])).toEqual({
      handle: 'out-1',
    });
    const full = [
      edge({ source: 'r', target: 'a', sourceHandle: 'out-0' }),
      edge({ source: 'r', target: 'b', sourceHandle: 'out-1' }),
    ];
    expect(findFreeSourceHandle(r, full)).toBeNull();
  });
});
