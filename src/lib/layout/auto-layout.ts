import dagre from "@dagrejs/dagre";
import { Relation, Table } from "@/types/schema";

const NODE_WIDTH = 280;
const HEADER_HEIGHT = 44;
const ROW_HEIGHT = 34;
const PADDING_HEIGHT = 24;

export function estimateTableHeight(
  table: Table,
  relations: Relation[] = []
): number {
  const mode = table.viewMode ?? "all";
  if (mode === "header") {
    return HEADER_HEIGHT + 4;
  }

  if (mode === "keys") {
    const relColIds = new Set<string>();
    for (const r of relations) {
      if (r.sourceTableId === table.id) relColIds.add(r.sourceColumnId);
      if (r.targetTableId === table.id) relColIds.add(r.targetColumnId);
    }
    const keyCount = table.columns.filter(
      (c) => c.isPrimaryKey || relColIds.has(c.id)
    ).length;
    return HEADER_HEIGHT + Math.max(1, keyCount) * ROW_HEIGHT + PADDING_HEIGHT;
  }

  return (
    HEADER_HEIGHT +
    Math.max(1, table.columns.length) * ROW_HEIGHT +
    PADDING_HEIGHT
  );
}

export function computeAutoLayout(
  tables: Table[],
  relations: Relation[],
  direction: "LR" | "TB" = "LR"
): Table[] {
  if (tables.length === 0) return tables;

  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: direction === "LR" ? 65 : 75,
    ranksep: direction === "LR" ? 130 : 105,
    marginx: 60,
    marginy: 60,
  });

  for (const table of tables) {
    g.setNode(table.id, {
      width: NODE_WIDTH,
      height: estimateTableHeight(table, relations),
    });
  }

  for (const rel of relations) {
    if (rel.sourceTableId !== rel.targetTableId) {
      g.setEdge(rel.sourceTableId, rel.targetTableId);
    }
  }

  dagre.layout(g);

  return tables.map((table) => {
    const pos = g.node(table.id);
    if (!pos) return table;
    const height = estimateTableHeight(table, relations);
    return {
      ...table,
      position: {
        x: Math.round(pos.x - NODE_WIDTH / 2),
        y: Math.round(pos.y - height / 2),
      },
    };
  });
}
