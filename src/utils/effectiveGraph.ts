export interface EffectiveEdge {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

interface GraphNodeLike {
  id: string;
  data: { enabled?: boolean };
}

interface GraphEdgeLike {
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export function isNodeEnabled(data: { enabled?: unknown }): boolean {
  return data.enabled !== false;
}

/**
 * Enabled ancestors of `nodeId`, expanding through disabled nodes.
 * Cycles among disabled nodes terminate via the visited set.
 */
export function expandEnabledPredecessors<N extends GraphNodeLike>(
  nodeId: string,
  nodesById: ReadonlyMap<string, N>,
  incoming: ReadonlyMap<string, string[]>,
  visited: Set<string> = new Set(),
): string[] {
  const node = nodesById.get(nodeId);
  if (!node) return [];
  if (isNodeEnabled(node.data)) return [nodeId];
  if (visited.has(nodeId)) return [];
  visited.add(nodeId);

  const result: string[] = [];
  for (const pred of incoming.get(nodeId) ?? []) {
    for (const expanded of expandEnabledPredecessors(pred, nodesById, incoming, visited)) {
      if (!result.includes(expanded)) result.push(expanded);
    }
  }
  return result;
}

function buildIncoming<N extends GraphNodeLike>(
  nodes: readonly N[],
  edges: readonly GraphEdgeLike[],
): Map<string, string[]> {
  const ids = new Set(nodes.map((n) => n.id));
  const incoming = new Map<string, string[]>();
  for (const n of nodes) incoming.set(n.id, []);
  for (const e of edges) {
    if (ids.has(e.source) && ids.has(e.target)) {
      incoming.get(e.target)!.push(e.source);
    }
  }
  return incoming;
}

/**
 * The graph as executed: disabled nodes removed, enabled predecessors of a
 * disabled node connected directly to its enabled successors (transitively
 * through consecutive disabled nodes). Disabled nodes with no enabled
 * successor simply disappear. Handles on the canvas are untouched — this is
 * only for shape inference, code generation and training specs.
 */
export function effectiveGraph<N extends GraphNodeLike, E extends GraphEdgeLike>(
  nodes: readonly N[],
  edges: readonly E[],
): { nodes: N[]; edges: EffectiveEdge[] } {
  const nodesById = new Map(nodes.map((n) => [n.id, n] as const));
  const incoming = buildIncoming(nodes, edges);
  const enabledNodes = nodes.filter((n) => isNodeEnabled(n.data));
  const enabledIds = new Set(enabledNodes.map((n) => n.id));

  const effectiveEdges: EffectiveEdge[] = [];
  const seen = new Set<string>();
  for (const e of edges) {
    if (!enabledIds.has(e.target) || !nodesById.has(e.source)) continue;
    for (const source of expandEnabledPredecessors(e.source, nodesById, incoming)) {
      const direct = source === e.source;
      const edge: EffectiveEdge = {
        source,
        target: e.target,
        sourceHandle: direct ? (e.sourceHandle ?? null) : null,
        targetHandle: e.targetHandle ?? null,
      };
      const key = `${edge.source}->${edge.target}|${edge.sourceHandle ?? ''}|${edge.targetHandle ?? ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        effectiveEdges.push(edge);
      }
    }
  }

  return { nodes: enabledNodes, edges: effectiveEdges };
}

export function enabledPredecessors<N extends GraphNodeLike, E extends GraphEdgeLike>(
  nodeId: string,
  nodes: readonly N[],
  edges: readonly E[],
): string[] {
  const nodesById = new Map(nodes.map((n) => [n.id, n] as const));
  const incoming = buildIncoming(nodes, edges);
  return expandEnabledPredecessors(nodeId, nodesById, incoming);
}
