import type { FlowEdge, FlowNode } from '../types/pipeline';
import { effectiveGraph, enabledPredecessors, isNodeEnabled } from './effectiveGraph';

export interface NodeShapeInfo {
  shape: number[] | null;
  label: string;
  error?: string;
}

function parseShapeText(text: string): number[] | null {
  const parts = text
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return parts.length > 0 ? parts : null;
}

export function formatShape(shape: number[] | null): string {
  if (!shape) return '?';
  return `[B, ${shape.join(', ')}]`;
}

function inferShapesForEnabledGraph(
  nodes: FlowNode[],
  edges: FlowEdge[],
): Record<string, NodeShapeInfo> {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  const inDegree = new Map<string, number>();

  for (const n of nodes) {
    incoming.set(n.id, []);
    outgoing.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  for (const e of edges) {
    if (nodeMap.has(e.source) && nodeMap.has(e.target)) {
      incoming.get(e.target)!.push(e.source);
      outgoing.get(e.source)!.push(e.target);
      inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
    }
  }

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const result: Record<string, NodeShapeInfo> = {};
  const visited = new Set<string>();

  while (queue.length > 0) {
    const id = queue.shift()!;
    visited.add(id);
    const node = nodeMap.get(id)!;
    const preds = incoming.get(id)!;
    const predShapes = preds.map((p) => result[p]?.shape ?? null).filter(Boolean) as number[][];
    const inShape = predShapes[0] ?? null;

    let outShape: number[] | null = inShape;
    let error: string | undefined;

    const d = node.data;
    switch (d.kind) {
      case 'input':
        outShape = parseShapeText(d.shapeText);
        break;
      case 'dataset':
        outShape =
          d.sourceType === 'images'
            ? [3, d.imageSize || 64, d.imageSize || 64]
            : [d.numFeatures || 8];
        break;
      case 'preprocess':
        outShape = inShape;
        break;
      case 'conv2d': {
        if (!inShape) {
          outShape = null;
        } else if (inShape.length !== 3) {
          error = `Conv2D espera 3D [C,H,W], recebeu ${formatShape(inShape)}`;
          outShape = null;
        } else {
          const [, h, w] = inShape;
          const k = d.kernelSize || 3;
          const s = d.stride || 1;
          const p = d.padding ?? 1;
          let nh = Math.floor((h + 2 * p - k) / s) + 1;
          let nw = Math.floor((w + 2 * p - k) / s) + 1;
          const pool = d.poolSize || 1;
          if (pool > 1) {
            nh = Math.floor(nh / pool);
            nw = Math.floor(nw / pool);
          }
          if (nh <= 0 || nw <= 0) {
            error = 'Dimensão espacial <= 0 após Conv2D/Pool';
            outShape = null;
          } else {
            outShape = [d.filters || 16, nh, nw];
          }
        }
        break;
      }
      case 'batchnorm':
        if (inShape && d.mode === '2d' && inShape.length !== 3) {
          error = 'BatchNorm2d espera tensor 3D [C,H,W]';
        }
        outShape = inShape;
        break;
      case 'dropout':
        outShape = inShape;
        break;
      case 'flatten':
        if (inShape) {
          const flat = inShape.reduce((acc, v) => acc * v, 1);
          outShape = [flat];
        } else {
          outShape = null;
        }
        break;
      case 'dense':
        if (inShape && inShape.length > 1) {
          error = `Dense espera 1D [F], use Flatten antes (recebeu ${formatShape(inShape)})`;
          outShape = [d.units];
        } else {
          outShape = [d.units];
        }
        break;
      case 'output':
        if (inShape && inShape.length > 1) {
          error = `Output espera 1D [F], use Flatten antes`;
        }
        outShape = [d.units];
        break;
      case 'add':
        if (predShapes.length >= 2) {
          const first = predShapes[0];
          const mismatch = predShapes.some(
            (s) => s.length !== first.length || s.some((v, i) => v !== first[i]),
          );
          if (mismatch) {
            error = `Add requer shapes iguais: ${predShapes.map(formatShape).join(' vs ')}`;
            outShape = null;
          } else {
            outShape = first;
          }
        } else {
          outShape = inShape;
        }
        break;
      case 'concat':
        if (predShapes.length >= 2) {
          const first = predShapes[0];
          const axis = Math.max(0, (d.dim ?? 1) - 1);
          const sameRank = predShapes.every((s) => s.length === first.length);
          if (!sameRank || axis >= first.length) {
            error = 'Concat requer tensores de mesmo rank';
            outShape = null;
          } else {
            const sumDim = predShapes.reduce((acc, s) => acc + s[axis], 0);
            outShape = first.map((v, i) => (i === axis ? sumDim : v));
          }
        } else {
          outShape = inShape;
        }
        break;
      case 'model_ref':
        outShape = inShape;
        break;
      case 'trainer':
        outShape = inShape;
        break;
    }

    result[id] = {
      shape: outShape,
      label: formatShape(outShape),
      error,
    };

    for (const nxt of outgoing.get(id) ?? []) {
      const deg = (inDegree.get(nxt) ?? 1) - 1;
      inDegree.set(nxt, deg);
      if (deg === 0) queue.push(nxt);
    }
  }

  for (const n of nodes) {
    if (!visited.has(n.id)) {
      result[n.id] = {
        shape: null,
        label: 'Ciclo',
        error: 'Ciclo detectado no grafo',
      };
    }
  }

  return result;
}

/**
 * Shape inference over the effective graph: disabled nodes are bypassed
 * (predecessors feed successors directly) and only report the shape they
 * pass through.
 */
export function inferFlowShapes(
  nodes: FlowNode[],
  edges: FlowEdge[],
): Record<string, NodeShapeInfo> {
  const eff = effectiveGraph(nodes, edges);
  const effEdges: FlowEdge[] = eff.edges.map((e, i) => ({ id: `eff-${i}`, ...e }));
  const result = inferShapesForEnabledGraph(eff.nodes, effEdges);

  for (const n of nodes) {
    if (isNodeEnabled(n.data)) continue;
    const preds = enabledPredecessors(n.id, nodes, edges).filter((p) => result[p]);
    const shape = preds.length > 0 ? result[preds[0]].shape : null;
    result[n.id] = {
      shape,
      label: formatShape(shape),
      error: shape ? undefined : 'Nó desabilitado sem predecessor habilitado',
    };
  }

  return result;
}
