import dagre from "dagre";
import type { Edge, Node } from "@xyflow/react";

export const NODE_WIDTH = 224;
export const NODE_HEIGHT = 72;

const MAX_ROWS_PER_COL = 10;
const SUBCOL_STEP_X = 260;
const ROW_STEP_Y = NODE_HEIGHT + 34;

export function layoutGraphWithDagre<T extends Record<string, unknown>>(
  nodes: Node<T>[],
  edges: Edge[],
  direction: "LR" | "TB" = "LR"
): { nodes: Node<T>[]; edges: Edge[] } {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    nodesep: 48,
    ranksep: 130,
    marginx: 40,
    marginy: 40,
  });

  for (const node of nodes) {
    graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of edges) {
    if (edge.source !== edge.target) {
      graph.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(graph);

  const rawPositions = nodes.map((node) => {
    const pos = graph.node(node.id);
    const x = (pos?.x ?? 0) - NODE_WIDTH / 2;
    const y = (pos?.y ?? 0) - NODE_HEIGHT / 2;
    return { node, x, y };
  });

  // Group nodes by Dagre X rank column so dense hubs (>10 callers) wrap into compact multi-column grids.
  const columnBuckets = new Map<number, typeof rawPositions>();
  for (const item of rawPositions) {
    const colKey = Math.round(item.x / 40) * 40;
    const list = columnBuckets.get(colKey);
    if (list) {
      list.push(item);
    } else {
      columnBuckets.set(colKey, [item]);
    }
  }

  const sortedCols = Array.from(columnBuckets.keys()).sort((a, b) => a - b);
  let cumulativeExtraX = 0;
  const finalCoords = new Map<string, { x: number; y: number }>();

  for (const colKey of sortedCols) {
    const items = columnBuckets.get(colKey) ?? [];
    items.sort((a, b) => a.y - b.y);

    if (items.length <= MAX_ROWS_PER_COL) {
      for (const item of items) {
        finalCoords.set(item.node.id, {
          x: item.x + cumulativeExtraX,
          y: item.y,
        });
      }
      continue;
    }

    const numSubCols = Math.ceil(items.length / MAX_ROWS_PER_COL);
    const avgY =
      items.reduce((acc, item) => acc + item.y, 0) / Math.max(1, items.length);
    const gridHeight = (Math.min(MAX_ROWS_PER_COL, items.length) - 1) * ROW_STEP_Y;
    const startY = avgY - gridHeight / 2;
    const baseX = items[0].x + cumulativeExtraX;

    items.forEach((item, idx) => {
      const subCol = Math.floor(idx / MAX_ROWS_PER_COL);
      const row = idx % MAX_ROWS_PER_COL;
      finalCoords.set(item.node.id, {
        x: baseX + subCol * SUBCOL_STEP_X,
        y: startY + row * ROW_STEP_Y,
      });
    });

    cumulativeExtraX += (numSubCols - 1) * SUBCOL_STEP_X;
  }

  const layoutedNodes = nodes.map((node) => {
    const coords = finalCoords.get(node.id) ?? { x: 0, y: 0 };
    return {
      ...node,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      position: coords,
    };
  });

  return { nodes: layoutedNodes, edges };
}
