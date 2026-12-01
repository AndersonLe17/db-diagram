"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type NodeTypes,
  type EdgeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Database, Plus, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TABLE_COLOR_MAP } from "@/types/schema";
import { useSchemaStore } from "@/store/use-schema-store";
import { TableNode, type TableFlowNode } from "./table-node";
import { RelationEdge, type RelationFlowEdge } from "./relation-edge";

const nodeTypes: NodeTypes = {
  tableNode: TableNode,
};

const edgeTypes: EdgeTypes = {
  relationEdge: RelationEdge,
};

function extractColId(handleId: string | null | undefined): string | null {
  if (!handleId) return null;
  if (handleId.startsWith("src-") || handleId.startsWith("tgt-")) {
    return handleId.slice(4);
  }
  return handleId;
}

function DiagramCanvasInner() {
  const tables = useSchemaStore((s) => s.tables);
  const relations = useSchemaStore((s) => s.relations);
  const theme = useSchemaStore((s) => s.theme);
  const selectedTableId = useSchemaStore((s) => s.selectedTableId);
  const selectedRelationId = useSchemaStore((s) => s.selectedRelationId);
  const searchQuery = useSchemaStore((s) => s.searchQuery);
  const focusMode = useSchemaStore((s) => s.focusMode);

  const selectTable = useSchemaStore((s) => s.selectTable);
  const selectRelation = useSchemaStore((s) => s.selectRelation);
  const updateTablePosition = useSchemaStore((s) => s.updateTablePosition);
  const addRelation = useSchemaStore((s) => s.addRelation);
  const addTable = useSchemaStore((s) => s.addTable);
  const loadSampleProject = useSchemaStore((s) => s.loadSampleProject);
  const deleteTable = useSchemaStore((s) => s.deleteTable);
  const deleteRelation = useSchemaStore((s) => s.deleteRelation);
  const undo = useSchemaStore((s) => s.undo);
  const redo = useSchemaStore((s) => s.redo);

  const { fitView } = useReactFlow();

  // Compute connected tables for Focus Mode
  const connectedTableIds = useMemo(() => {
    if (!selectedTableId) return null;
    const set = new Set<string>([selectedTableId]);
    for (const r of relations) {
      if (r.sourceTableId === selectedTableId) set.add(r.targetTableId);
      if (r.targetTableId === selectedTableId) set.add(r.sourceTableId);
    }
    return set;
  }, [selectedTableId, relations]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const { computedNodes, visibleColumnIdsByTable } = useMemo(() => {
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

    const nodesList: TableFlowNode[] = tables.map((table) => {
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
                (c) => c.isPrimaryKey || fkSet.has(c.id) || pkRefSet.has(c.id)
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
        selected: selectedTableId === table.id,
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
      computedNodes: nodesList,
      visibleColumnIdsByTable: visibleMap,
    };
  }, [
    tables,
    relations,
    selectedTableId,
    focusMode,
    connectedTableIds,
    normalizedQuery,
  ]);

  const computedEdges: RelationFlowEdge[] = useMemo(() => {
    return relations.map((rel) => {
      const isConnectedToSelected =
        selectedTableId !== null &&
        (rel.sourceTableId === selectedTableId ||
          rel.targetTableId === selectedTableId);

      const isDimmed =
        focusMode && selectedTableId !== null && !isConnectedToSelected;

      const srcVisibleCols = visibleColumnIdsByTable.get(rel.sourceTableId);
      const tgtVisibleCols = visibleColumnIdsByTable.get(rel.targetTableId);

      const sourceHandle = srcVisibleCols?.has(rel.sourceColumnId)
        ? `src-${rel.sourceColumnId}`
        : "src-__table__";

      const targetHandle = tgtVisibleCols?.has(rel.targetColumnId)
        ? `tgt-${rel.targetColumnId}`
        : "tgt-__table__";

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
    selectedTableId,
    selectedRelationId,
    focusMode,
    visibleColumnIdsByTable,
    theme,
  ]);

  const [nodes, setNodes, onNodesChange] =
    useNodesState<TableFlowNode>(computedNodes);
  const [edges, setEdges, onEdgesChange] =
    useEdgesState<RelationFlowEdge>(computedEdges);

  useEffect(() => {
    setNodes(computedNodes);
  }, [computedNodes, setNodes]);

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

  // Keyboard shortcuts (Undo / Redo / Delete selected)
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
        } else if (selectedTableId) {
          e.preventDefault();
          deleteTable(selectedTableId);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedTableId,
    selectedRelationId,
    deleteTable,
    deleteRelation,
    undo,
    redo,
  ]);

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
        onNodeClick={(_e, node) => selectTable(node.id, false)}
        onEdgeClick={(_e, edge) => selectRelation(edge.id)}
        onPaneClick={() => {
          selectTable(null);
          selectRelation(null);
        }}
        onNodeDragStop={(_e, node) => {
          updateTablePosition(node.id, node.position);
        }}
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
            return tbl ? TABLE_COLOR_MAP[tbl.color]?.dot ?? "#3b82f6" : "#3b82f6";
          }}
          className="!rounded-xl !border !border-border !bg-card !shadow-md overflow-hidden"
        />
      </ReactFlow>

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
        <div className="pointer-events-none absolute bottom-3 left-14 hidden lg:flex items-center gap-2 rounded-full border bg-card/90 px-3 py-1 text-[11px] text-muted-foreground shadow-xs backdrop-blur">
          <span>
            Arrastra entre puntos de columnas para crear{" "}
            <strong className="text-foreground">FK</strong> · Usa el botón
            acordeón en cada tabla para ver{" "}
            <strong className="text-foreground">Todos / PK-FK / Solo título</strong>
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
