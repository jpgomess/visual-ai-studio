import type { PipelineNodeData } from '../types/pipeline';

export interface ConnectableNode {
  id: string;
  data: PipelineNodeData;
}

export interface ConnectableEdge {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface ConnectionCandidate {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

function normalizeHandle(handle?: string | null): string | undefined {
  return handle ?? undefined;
}

function replicateOutputs(node: ConnectableNode): number {
  if (node.data.kind !== 'replicate') return 1;
  const outputs = (node.data as { outputs?: number }).outputs ?? 2;
  return Math.max(1, outputs);
}

/**
 * Finds the first free source handle of a node: a handle that does not
 * already have an outgoing link. Standard nodes have a single unnamed
 * handle; replicate nodes have `out-0`, `out-1`, ... handles.
 * Returns null when every source handle is already connected (or the
 * node has no source handle, e.g. trainer), meaning no new outgoing
 * link may be created from this node.
 */
export function findFreeSourceHandle(
  sourceNode: ConnectableNode,
  edges: ConnectableEdge[],
): { handle: string | undefined } | null {
  if (sourceNode.data.kind === 'trainer') return null;

  if (sourceNode.data.kind === 'replicate') {
    const outputs = replicateOutputs(sourceNode);
    for (let i = 0; i < outputs; i++) {
      const handle = outputs > 1 ? `out-${i}` : undefined;
      const used = edges.some(
        (e) => e.source === sourceNode.id && normalizeHandle(e.sourceHandle) === handle,
      );
      if (!used) return { handle };
    }
    return null;
  }

  const used = edges.some((e) => e.source === sourceNode.id);
  return used ? null : { handle: undefined };
}

/**
 * A connection is allowed only when both endpoints have a matching
 * handle and neither that source handle nor that target handle already
 * has a link: each input/output handle carries a single link.
 */
export function canConnect(
  connection: ConnectionCandidate,
  nodes: ConnectableNode[],
  edges: ConnectableEdge[],
): boolean {
  if (connection.source === connection.target) return false;

  const sourceNode = nodes.find((n) => n.id === connection.source);
  const targetNode = nodes.find((n) => n.id === connection.target);
  if (!sourceNode || !targetNode) return false;

  // Nodes without a target/source handle cannot be connected on that side.
  if (targetNode.data.kind === 'dataset' || targetNode.data.kind === 'input') return false;
  if (sourceNode.data.kind === 'trainer') return false;

  const sourceHandle = normalizeHandle(connection.sourceHandle);
  if (sourceNode.data.kind === 'replicate') {
    const outputs = replicateOutputs(sourceNode);
    if (outputs > 1) {
      if (!sourceHandle) return false;
      const index = sourceHandle.startsWith('out-')
        ? Number(sourceHandle.slice('out-'.length))
        : NaN;
      if (!Number.isInteger(index) || index < 0 || index >= outputs) return false;
    }
  } else if (sourceHandle !== undefined) {
    // Standard nodes expose a single unnamed source handle.
    return false;
  }

  // Single link per source handle.
  const sourceBusy = edges.some(
    (e) => e.source === sourceNode.id && normalizeHandle(e.sourceHandle) === sourceHandle,
  );
  if (sourceBusy) return false;

  // Single link per target handle.
  const targetHandle = normalizeHandle(connection.targetHandle);
  const targetBusy = edges.some(
    (e) => e.target === targetNode.id && normalizeHandle(e.targetHandle) === targetHandle,
  );
  if (targetBusy) return false;

  return true;
}
