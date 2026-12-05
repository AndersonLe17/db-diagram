"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type NodeTypes,
  type EdgeTypes,
  type OnSelectionChangeParams,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Database,
  Hand,
  MousePointer2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Position as XYPos, resolveTableColor } from "@/types/schema";
import { useSchemaStore } from "@/store/use-schema-store";
import { TableNode, type TableFlowNode, type TableNodeData } from "./table-node";
import { RelationEdge, type RelationFlowEdge } from "./relation-edge";

const nodeTypes: NodeTypes = {
  tableNode: TableNode,
};

const edgeTypes: EdgeTypes = {
  relationEdge: RelationEdge,
};

type HandleSidePair = { srcSide: "L" | "R"; tgtSide: "L" | "R" };

function extractColId(handleId: string | null | undefined): string | null {
  if (!handleId) return null;
  const match = handleId.match(/^(?:src|tgt)-(?:L|R)-(.+)$/);
  if (match) return match[1];
  if (handleId.startsWith("src-") || handleId.startsWith("tgt-")) {
    return handleId.slice(4);
  }
  return handleId;
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isSameNodeData(a: TableNodeData, b: TableNodeData): boolean {
  return (
    a.table === b.table &&
    a.isDimmed === b.isDimmed &&
    a.isSearchMatch === b.isSearchMatch &&
    sameStringArray(a.fkColumnIds, b.fkColumnIds) &&
    sameStringArray(a.pkRefColumnIds, b.pkRefColumnIds)
  );
}

/**
 * Picks the cleanest facing sides ("L" or "R") between source and target tables
 * based on their horizontal positions so relation lines don't loop around tables.
 */
function pickOptimalSides(
  srcTableId: string,
  tgtTableId: string,
  srcPos: XYPos | undefined,
  tgtPos: XYPos | undefined
): HandleSidePair {
  if (srcTableId === tgtTableId || !srcPos || !tgtPos) {
    return { srcSide: "R", tgtSide: "R" };
  }

  const dx = tgtPos.x - srcPos.x;

  if (dx > 160) {
    return { srcSide: "R", tgtSide: "L" };
  }

  if (dx < -160) {
    return { srcSide: "L", tgtSide: "R" };
  }

  return dx >= 0
    ? { srcSide: "R", tgtSide: "R" }
    : { srcSide: "L", tgtSide: "L" };
}

function DiagramCanvasInner() {
  const tables = useSchemaStore((s) => s.tables);
  const relations = useSchemaStore((s) => s.relations);
  const theme = useSchemaStore((s) => s.theme);
  const activeProjectId = useSchemaStore((s) => s.activeProjectId);
  const selectedTableId = useSchemaStore((s) => s.selectedTableId);
  const selectedRelationId = useSchemaStore((s) => s.selectedRelationId);
  const searchQuery = useSchemaStore((s) => s.searchQuery);
  const focusMode = useSchemaStore((s) => s.focusMode);

  const selectTable = useSchemaStore((s) => s.selectTable);
  const selectRelation = useSchemaStore((s) => s.selectRelation);
  const updateMultipleTablePositions = useSchemaStore(
    (s) => s.updateMultipleTablePositions
  );
  const addRelation = useSchemaStore((s) => s.addRelation);
  const addTable = useSchemaStore((s) => s.addTable);
  const loadSampleProject = useSchemaStore((s) => s.loadSampleProject);
  const deleteTables = useSchemaStore((s) => s.deleteTables);
  const deleteRelation = useSchemaStore((s) => s.deleteRelation);
  const undo = useSchemaStore((s) => s.undo);
  const redo = useSchemaStore((s) => s.redo);

  const [canvasTool, setCanvasTool] = useState<"select" | "pan">("select");
  const [multiSelectedIds, setMultiSelectedIds] = useState<string[]>([]);
  // Only overrides edge sides (never rebuilds nodes mid-drag!)
  const [edgeSideOverrides, setEdgeSideOverrides] = useState<
    Record<string, HandleSidePair>
  >({});
  const lastSideSigRef = useRef<string>("");
  const selectionFromCanvasRef = useRef(false);

  const { fitView } = useReactFlow();

  const effectiveSelectedIds = useMemo(() => {
    if (multiSelectedIds.length > 0) return multiSelectedIds;
    if (selectedTableId) return [selectedTableId];
    return [];
  }, [multiSelectedIds, selectedTableId]);

  // Compute connected tables for Focus Mode
  const connectedTableIds = useMemo(() => {
    if (effectiveSelectedIds.length === 0) return null;
    const baseSet = new Set<string>(effectiveSelectedIds);
    const result = new Set<string>(effectiveSelectedIds);
    for (const r of relations) {
      if (baseSet.has(r.sourceTableId)) result.add(r.targetTableId);
      if (baseSet.has(r.targetTableId)) result.add(r.sourceTableId);
    }
    return result;
  }, [effectiveSelectedIds, relations]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const { computedNodeSpecs, visibleColumnIdsByTable, storePosByTable } =
    useMemo(() => {
      const fkByTable = new Map<string, string[]>();
      const pkRefByTable = new Map<string, string[]>();
      for (const rel of relations) {
        const fks = fkByTable.get(rel.targetTableId) ?? [];
        fks.push(rel.targetColumnId);
        fkByTable.set(rel.targetTableId, fks);

        const refs = pkRefByTable.get(rel.sourceTableId) ?? [];
        refs.push(rel.sourceColumnId);
        pkRefByTable.set(rel.sourceTableId, refs);
      }

      const visibleMap = new Map<string, Set<string>>();
      const posMap = new Map<string, XYPos>();

      const specs: TableFlowNode[] = tables.map((table) => {
        posMap.set(table.id, table.position);

        const fks = fkByTable.get(table.id) ?? [];
        const pkRefs = pkRefByTable.get(table.id) ?? [];
        const fkSet = new Set(fks);
        const pkRefSet = new Set(pkRefs);
        const mode = table.viewMode ?? "all";

        if (mode === "header") {
          visibleMap.set(table.id, new Set());
        } else if (mode === "keys") {
          visibleMap.set(
            table.id,
            new Set(
              table.columns
                .filter(
                  (c) =>
                    c.isPrimaryKey || fkSet.has(c.id) || pkRefSet.has(c.id)
                )
                .map((c) => c.id)
            )
          );
        } else {
          visibleMap.set(table.id, new Set(table.columns.map((c) => c.id)));
        }

        const isSearchMatch =
          normalizedQuery.length > 0 &&
          (table.name.toLowerCase().includes(normalizedQuery) ||
            table.columns.some((c) =>
              c.name.toLowerCase().includes(normalizedQuery)
            ));

        const isDimmedByFocus =
          focusMode &&
          connectedTableIds !== null &&
          !connectedTableIds.has(table.id);

        const isDimmedBySearch = normalizedQuery.length > 0 && !isSearchMatch;

        return {
          id: table.id,
          type: "tableNode",
          position: table.position,
          data: {
            table,
            fkColumnIds: fks,
            pkRefColumnIds: pkRefs,
            isDimmed: isDimmedByFocus || isDimmedBySearch,
            isSearchMatch,
          },
        };
      });

      return {
        computedNodeSpecs: specs,
        visibleColumnIdsByTable: visibleMap,
        storePosByTable: posMap,
      };
    }, [
      tables,
      relations,
      focusMode,
      connectedTableIds,
      normalizedQuery,
    ]);

  const computedEdges: RelationFlowEdge[] = useMemo(() => {
    const selectedSet = new Set(effectiveSelectedIds);

    return relations.map((rel) => {
      const isConnectedToSelected =
        selectedSet.size > 0 &&
        (selectedSet.has(rel.sourceTableId) ||
          selectedSet.has(rel.targetTableId));

      const isDimmed =
        focusMode && selectedSet.size > 0 && !isConnectedToSelected;

      const override = edgeSideOverrides[rel.id];
      const { srcSide, tgtSide } =
        override ??
        pickOptimalSides(
          rel.sourceTableId,
          rel.targetTableId,
          storePosByTable.get(rel.sourceTableId),
          storePosByTable.get(rel.targetTableId)
        );

      const srcVisibleCols = visibleColumnIdsByTable.get(rel.sourceTableId);
      const tgtVisibleCols = visibleColumnIdsByTable.get(rel.targetTableId);

      const sourceHandle = srcVisibleCols?.has(rel.sourceColumnId)
        ? `src-${srcSide}-${rel.sourceColumnId}`
        : `src-${srcSide}-__table__`;

      const targetHandle = tgtVisibleCols?.has(rel.targetColumnId)
        ? `tgt-${tgtSide}-${rel.targetColumnId}`
        : `tgt-${tgtSide}-__table__`;

      return {
        id: rel.id,
        type: "relationEdge",
        source: rel.sourceTableId,
        target: rel.targetTableId,
        sourceHandle,
        targetHandle,
        selected: selectedRelationId === rel.id,
        animated: isConnectedToSelected,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 16,
          height: 16,
          color:
            selectedRelationId === rel.id || isConnectedToSelected
              ? "#3b82f6"
              : theme === "dark"
              ? "#71717a"
              : "#64748b",
        },
        data: {
          cardinality: rel.cardinality,
          isHighlighted: isConnectedToSelected,
          isDimmed,
        },
      };
    });
  }, [
    relations,
    effectiveSelectedIds,
    selectedRelationId,
    focusMode,
    visibleColumnIdsByTable,
    storePosByTable,
    edgeSideOverrides,
    theme,
  ]);

  const [nodes, setNodes, onNodesChange] =
    useNodesState<TableFlowNode>(computedNodeSpecs);
  const [edges, setEdges, onEdgesChange] =
    useEdgesState<RelationFlowEdge>(computedEdges);

  // Reset overrides when switching projects
  useEffect(() => {
    setMultiSelectedIds([]);
    setEdgeSideOverrides({});
    lastSideSigRef.current = "";
  }, [activeProjectId]);

  /**
   * Sync store nodes into React Flow while strictly preserving `existing.measured`,
   * `existing.selected`, `existing.dragging`, and object identity when nothing changed!
   * This prevents React Flow Error #015 and keeps dragging at locked 60fps.
   */
  useEffect(() => {
    setNodes((prev) => {
      const prevMap = new Map(prev.map((n) => [n.id, n]));
      let anyChanged = prev.length !== computedNodeSpecs.length;

      const nextList = computedNodeSpecs.map((spec) => {
        const existing = prevMap.get(spec.id);
        if (!existing) {
          anyChanged = true;
          return spec;
        }

        const targetPos = existing.dragging ? existing.position : spec.position;
        const samePos =
          existing.position.x === targetPos.x &&
          existing.position.y === targetPos.y;
        const sameData = isSameNodeData(existing.data, spec.data);

        if (samePos && sameData) {
          return existing;
        }

        anyChanged = true;
        return {
          ...existing,
          position: targetPos,
          data: spec.data,
        };
      });

      return anyChanged ? nextList : prev;
    });
  }, [computedNodeSpecs, setNodes]);

  // Sync external Inspector selection (e.g. clicking a table in the Inspector list) into React Flow `node.selected`
  useEffect(() => {
    if (selectionFromCanvasRef.current) {
      selectionFromCanvasRef.current = false;
      return;
    }

    if (selectedTableId) {
      setMultiSelectedIds([selectedTableId]);
      setNodes((prev) =>
        prev.map((n) => {
          const shouldSelect = n.id === selectedTableId;
          return Boolean(n.selected) === shouldSelect
            ? n
            : { ...n, selected: shouldSelect };
        })
      );
    } else {
      setMultiSelectedIds([]);
      setNodes((prev) =>
        prev.map((n) => (n.selected ? { ...n, selected: false } : n))
      );
    }
  }, [selectedTableId, setNodes]);

  useEffect(() => {
    setEdges(computedEdges);
  }, [computedEdges, setEdges]);

  // Listen to custom "fit-diagram" event from TopToolbar / ProjectSwitcher
  useEffect(() => {
    const handler = () => {
      setTimeout(() => {
        fitView({ padding: 0.18, duration: 350 });
      }, 50);
    };
    window.addEventListener("db-diagram:fit-view", handler);
    return () => window.removeEventListener("db-diagram:fit-view", handler);
  }, [fitView]);

  // Keyboard shortcuts (Undo / Redo / Delete multi-selected / Tool switch V & H)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          target.closest(".cm-editor"));

      if (isEditable) return;

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key.toLowerCase() === "v") {
          setCanvasTool("select");
          return;
        }
        if (e.key.toLowerCase() === "h") {
          setCanvasTool("pan");
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedRelationId) {
          e.preventDefault();
          deleteRelation(selectedRelationId);
        } else if (effectiveSelectedIds.length > 0) {
          e.preventDefault();
          deleteTables(effectiveSelectedIds);
          setMultiSelectedIds([]);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    effectiveSelectedIds,
    selectedRelationId,
    deleteTables,
    deleteRelation,
    undo,
    redo,
  ]);

  const handleSelectionChange = useCallback(
    ({ nodes: selNodes, edges: selEdges }: OnSelectionChangeParams) => {
      const ids = selNodes.map((n) => n.id);
      setMultiSelectedIds((prev) =>
         sameStringArray(prev, ids) ? prev : ids
      );

      if (ids.length === 1) {
        if (selectedTableId !== ids[0]) {
          selectionFromCanvasRef.current = true;
          selectTable(ids[0], false);
        }
      } else if (ids.length === 0 && selEdges.length === 0) {
        if (selectedTableId !== null) {
          selectionFromCanvasRef.current = true;
          selectTable(null, false);
        }
      }
    },
    [selectTable, selectedTableId]
  );

  // Dynamically flip edge sides ONLY when a dragged table crosses the horizontal threshold
  const updateLiveEdgeSides = useCallback(
    (draggedNodes: TableFlowNode[]) => {
      if (relations.length === 0 || draggedNodes.length === 0) return;

      const tempPos = new Map<string, XYPos>();
      for (const t of tables) tempPos.set(t.id, t.position);
      for (const n of draggedNodes) tempPos.set(n.id, n.position);

      const nextOverrides: Record<string, HandleSidePair> = {};
      const sigParts: string[] = [];

      for (const r of relations) {
        const pair = pickOptimalSides(
          r.sourceTableId,
          r.targetTableId,
          tempPos.get(r.sourceTableId),
          tempPos.get(r.targetTableId)
        );
        nextOverrides[r.id] = pair;
        sigParts.push(`${r.id}:${pair.srcSide}${pair.tgtSide}`);
      }

      const sig = sigParts.join("|");
      if (sig !== lastSideSigRef.current) {
        lastSideSigRef.current = sig;
        setEdgeSideOverrides(nextOverrides);
      }
    },
    [relations, tables]
  );

  const persistDraggedNodes = useCallback(
    (draggedNodes: TableFlowNode[]) => {
      lastSideSigRef.current = "";
      setEdgeSideOverrides((prev) =>
        Object.keys(prev).length === 0 ? prev : {}
      );
      if (draggedNodes.length === 0) return;
      updateMultipleTablePositions(
        draggedNodes.map((n) => ({
          id: n.id,
          position: n.position,
        }))
      );
    },
    [updateMultipleTablePositions]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      const sourceColId = extractColId(connection.sourceHandle);
      const targetColId = extractColId(connection.targetHandle);
      if (
        !connection.source ||
        !connection.target ||
        !sourceColId ||
        !targetColId
      ) {
        return;
      }
      addRelation({
        sourceTableId: connection.source,
        sourceColumnId: sourceColId,
        targetTableId: connection.target,
        targetColumnId: targetColId,
      });
    },
    [addRelation]
  );

  const isDark = theme === "dark";

  return (
    <div
      className={`relative h-full w-full transition-colors ${
        isDark ? "bg-[#09090b]" : "bg-[#f8fafc]"
      }`}
    >
      <ReactFlow
        className={theme}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onSelectionChange={handleSelectionChange}
        onEdgeClick={(_e, edge) => selectRelation(edge.id)}
        onPaneClick={() => {
          selectionFromCanvasRef.current = true;
          setMultiSelectedIds([]);
          selectTable(null);
          selectRelation(null);
        }}
        onPaneContextMenu={(e) => {
          if (canvasTool === "select") e.preventDefault();
        }}
        onNodeDrag={(_e, _node, draggedNodes) => {
          updateLiveEdgeSides(draggedNodes);
        }}
        onSelectionDrag={(_e, draggedNodes) => {
          updateLiveEdgeSides(draggedNodes);
        }}
        onNodeDragStop={(_e, _node, draggedNodes) => {
          persistDraggedNodes(draggedNodes);
        }}
        onSelectionDragStop={(_e, draggedNodes) => {
          persistDraggedNodes(draggedNodes);
        }}
        selectionOnDrag={canvasTool === "select"}
        selectionMode={SelectionMode.Partial}
        panOnDrag={canvasTool === "pan" ? true : [1, 2]}
        panActivationKeyCode="Space"
        multiSelectionKeyCode={["Control", "Meta", "Shift"]}
        selectionKeyCode="Shift"
        fitView
        fitViewOptions={{ padding: 0.18 }}
        minZoom={0.15}
        maxZoom={2}
        snapToGrid
        snapGrid={[16, 16]}
        deleteKeyCode={null}
      >
        <Background
          gap={20}
          size={1.4}
          color={isDark ? "#27272a" : "#cbd5e1"}
          bgColor={isDark ? "#09090b" : "#f8fafc"}
        />
        <Controls
          showInteractive={false}
          className="!rounded-lg !border !border-border !bg-card !shadow-md overflow-hidden [&>button]:!bg-card [&>button]:!border-border [&>button]:!text-foreground hover:[&>button]:!bg-muted"
        />
        <MiniMap
          pannable
          zoomable
          nodeBorderRadius={8}
          bgColor={isDark ? "#18181b" : "#ffffff"}
          maskColor={
            isDark ? "rgba(9, 9, 11, 0.65)" : "rgba(226, 232, 240, 0.6)"
          }
          nodeColor={(node) => {
            const tbl = (node as TableFlowNode).data?.table;
            return tbl ? resolveTableColor(tbl.color).hex : "#3b82f6";
          }}
          className="!rounded-xl !border !border-border !bg-card !shadow-md overflow-hidden"
        />
      </ReactFlow>

      {/* Floating Canvas Mode Switcher (Select Box vs Hand Pan) + Multi-selection bar */}
      <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2">
        <div className="pointer-events-auto flex items-center gap-0.5 rounded-xl border bg-card/95 p-1 shadow-md backdrop-blur">
          <button
            type="button"
            title="Modo Selección (Tecla V): Sombrea varias tablas arrastrando en el lienzo o usa Ctrl + clic"
            onClick={() => setCanvasTool("select")}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
              canvasTool === "select"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <MousePointer2 className="size-3.5" />
            <span>Seleccionar</span>
          </button>

          <button
            type="button"
            title="Modo Mano (Tecla H o Espacio + arrastrar): Desplaza el lienzo con clic izquierdo"
            onClick={() => setCanvasTool("pan")}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
              canvasTool === "pan"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <Hand className="size-3.5" />
            <span>Mover lienzo</span>
          </button>
        </div>

        {multiSelectedIds.length > 1 && (
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border bg-card/95 px-3 py-1 text-xs shadow-md backdrop-blur">
            <span className="font-semibold text-primary">
              {multiSelectedIds.length} tablas seleccionadas
            </span>
            <button
              type="button"
              title="Eliminar tablas seleccionadas"
              onClick={() => {
                deleteTables(multiSelectedIds);
                setMultiSelectedIds([]);
              }}
              className="rounded p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive transition-colors cursor-pointer"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Empty workspace state */}
      {tables.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
          <div className="pointer-events-auto flex max-w-md flex-col items-center rounded-2xl border bg-card/95 p-6 text-center shadow-xl backdrop-blur">
            <div className="mb-3 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Database className="size-6" />
            </div>
            <h3 className="text-base font-semibold">Proyecto sin tablas</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Crea una tabla visualmente, pega tus sentencias{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono">
                CREATE TABLE
              </code>{" "}
              en el panel SQL o carga el esquema de ejemplo.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <Button size="sm" onClick={() => addTable()}>
                <Plus className="mr-1.5 size-4" />
                Nueva tabla
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  loadSampleProject();
                  window.dispatchEvent(new Event("db-diagram:fit-view"));
                }}
              >
                <Sparkles className="mr-1.5 size-4" />
                Cargar ejemplo
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle hint pill at bottom-left */}
      {tables.length > 0 && (
        <div className="pointer-events-none absolute bottom-3 left-14 hidden xl:flex items-center gap-2 rounded-full border bg-card/90 px-3 py-1 text-[11px] text-muted-foreground shadow-xs backdrop-blur">
          <span>
            <strong className="text-foreground">Ctrl + clic</strong> o sombrear
            para selección múltiple ·{" "}
            <strong className="text-foreground">Espacio / clic derecho</strong>{" "}
            para mover el lienzo
          </span>
        </div>
      )}
    </div>
  );
}

export function DiagramCanvas() {
  return (
    <ReactFlowProvider>
      <DiagramCanvasInner />
    </ReactFlowProvider>
  );
}
