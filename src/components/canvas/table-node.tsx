"use client";

import { memo, useEffect } from "react";
import {
  Handle,
  Position,
  useUpdateNodeInternals,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  KeyRound,
  Link2,
  ListFilter,
  Pencil,
  Plus,
  Table2,
  Trash2,
} from "lucide-react";
import { Table, TABLE_COLOR_MAP } from "@/types/schema";
import { useSchemaStore } from "@/store/use-schema-store";

export interface TableNodeData extends Record<string, unknown> {
  table: Table;
  fkColumnIds: string[];
  pkRefColumnIds: string[];
  isDimmed: boolean;
  isSearchMatch: boolean;
}

export type TableFlowNode = Node<TableNodeData, "tableNode">;

function TableNodeComponent({ data, selected }: NodeProps<TableFlowNode>) {
  const { table, fkColumnIds, pkRefColumnIds, isDimmed, isSearchMatch } = data;
  const selectTable = useSchemaStore((s) => s.selectTable);
  const addColumn = useSchemaStore((s) => s.addColumn);
  const duplicateTable = useSchemaStore((s) => s.duplicateTable);
  const deleteTable = useSchemaStore((s) => s.deleteTable);
  const cycleTableViewMode = useSchemaStore((s) => s.cycleTableViewMode);

  const updateNodeInternals = useUpdateNodeInternals();

  const viewMode = table.viewMode ?? "all";
  const colorStyle = TABLE_COLOR_MAP[table.color] ?? TABLE_COLOR_MAP.blue;
  const fkSet = new Set(fkColumnIds);
  const pkRefSet = new Set(pkRefColumnIds);

  // Recalculate React Flow handle coordinates whenever accordion state or columns change
  useEffect(() => {
    updateNodeInternals(table.id);
    const raf = requestAnimationFrame(() => updateNodeInternals(table.id));
    return () => cancelAnimationFrame(raf);
  }, [
    table.id,
    viewMode,
    table.columns.length,
    fkColumnIds.length,
    pkRefColumnIds.length,
    updateNodeInternals,
  ]);

  const visibleColumns =
    viewMode === "header"
      ? []
      : viewMode === "keys"
      ? table.columns.filter(
          (c) => c.isPrimaryKey || fkSet.has(c.id) || pkRefSet.has(c.id)
        )
      : table.columns;

  const hiddenCount = table.columns.length - visibleColumns.length;

  const accordionTitle =
    viewMode === "all"
      ? "Vista completa · Clic para mostrar solo PK y FK"
      : viewMode === "keys"
      ? "Mostrando solo PK y FK · Clic para contraer a solo nombre"
      : "Solo nombre · Clic para mostrar todos los atributos";

  return (
    <div
      className={[
        "group/table w-[280px] rounded-xl border bg-card text-card-foreground shadow-md transition-all duration-150 select-none",
        selected
          ? "ring-2 ring-primary border-primary shadow-lg"
          : isSearchMatch
          ? "ring-2 ring-amber-500 border-amber-500 shadow-lg"
          : "border-border/80 hover:border-border hover:shadow-lg",
        isDimmed ? "opacity-25 saturate-50" : "opacity-100",
      ].join(" ")}
    >
      {/* Header (also holds table-level handles when collapsed to "header" mode) */}
      <div
        onDoubleClick={(e) => {
          e.stopPropagation();
          selectTable(table.id, true);
        }}
        className={`relative flex items-center justify-between gap-1.5 px-3 py-2.5 ${
          viewMode === "header" ? "rounded-[11px]" : "rounded-t-[11px]"
        } ${colorStyle.headerBg}`}
      >
        {/* Table-level Target Handle (active when viewMode === "header") */}
        <Handle
          type="target"
          position={Position.Left}
          id="tgt-__table__"
          className={
            viewMode === "header"
              ? "!w-2.5 !h-2.5 !-left-[6px] !border-2 !border-background !bg-slate-300 hover:!bg-white hover:!scale-125 transition-transform"
              : "!w-1 !h-1 !-left-[2px] !opacity-0 !pointer-events-none"
          }
        />

        <div className="flex items-center gap-1.5 min-w-0">
          {/* 3-State Accordion Button */}
          <button
            type="button"
            title={accordionTitle}
            onClick={(e) => {
              e.stopPropagation();
              cycleTableViewMode(table.id);
            }}
            className={`nodrag flex items-center justify-center rounded p-1 transition-colors cursor-pointer ${
              viewMode === "all"
                ? "hover:bg-white/20"
                : "bg-black/20 hover:bg-black/30 ring-1 ring-white/30"
            }`}
          >
            {viewMode === "all" ? (
              <ChevronDown className="size-3.5 shrink-0" />
            ) : viewMode === "keys" ? (
              <ListFilter className="size-3.5 shrink-0" />
            ) : (
              <ChevronRight className="size-3.5 shrink-0" />
            )}
          </button>

          <Table2 className="size-3.5 shrink-0 opacity-90" />
          <span
            className="truncate text-sm font-semibold tracking-tight"
            title={table.name}
          >
            {table.name}
          </span>
        </div>

        <div className="flex items-center gap-0.5 opacity-85 group-hover/table:opacity-100 transition-opacity shrink-0">
          <button
            type="button"
            title="Editar tabla"
            onClick={(e) => {
              e.stopPropagation();
              selectTable(table.id, true);
            }}
            className="nodrag rounded p-1 hover:bg-white/20 transition-colors"
          >
            <Pencil className="size-3.5" />
          </button>
          <button
            type="button"
            title="Agregar columna"
            onClick={(e) => {
              e.stopPropagation();
              addColumn(table.id);
              selectTable(table.id, true);
            }}
            className="nodrag rounded p-1 hover:bg-white/20 transition-colors"
          >
            <Plus className="size-3.5" />
          </button>
          <button
            type="button"
            title="Duplicar tabla"
            onClick={(e) => {
              e.stopPropagation();
              duplicateTable(table.id);
            }}
            className="nodrag rounded p-1 hover:bg-white/20 transition-colors"
          >
            <Copy className="size-3.5" />
          </button>
          <button
            type="button"
            title="Eliminar tabla"
            onClick={(e) => {
              e.stopPropagation();
              deleteTable(table.id);
            }}
            className="nodrag rounded p-1 hover:bg-red-500/80 transition-colors"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>

        {/* Table-level Source Handle (active when viewMode === "header") */}
        <Handle
          type="source"
          position={Position.Right}
          id="src-__table__"
          className={
            viewMode === "header"
              ? "!w-2.5 !h-2.5 !-right-[6px] !border-2 !border-background !bg-slate-300 hover:!bg-white hover:!scale-125 transition-transform"
              : "!w-1 !h-1 !-right-[2px] !opacity-0 !pointer-events-none"
          }
        />
      </div>

      {/* Columns list (hidden completely in "header" mode) */}
      {viewMode !== "header" && (
        <div className="divide-y divide-border/50 py-1">
          {visibleColumns.length === 0 ? (
            <div className="px-3 py-2.5 text-center text-xs text-muted-foreground italic">
              {viewMode === "keys"
                ? "Sin llaves PK / FK"
                : "Sin columnas"}
            </div>
          ) : (
            visibleColumns.map((col) => {
              const isFk = fkSet.has(col.id);
              return (
                <div
                  key={col.id}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    selectTable(table.id, true);
                  }}
                  className="relative flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-muted/60 transition-colors"
                >
                  {/* Target handle (left - receives FK arrow) */}
                  <Handle
                    type="target"
                    position={Position.Left}
                    id={`tgt-${col.id}`}
                    className="!w-2.5 !h-2.5 !-left-[6px] !border-2 !border-background !bg-slate-400 hover:!bg-primary hover:!scale-125 transition-transform"
                  />

                  <div className="flex items-center gap-1.5 min-w-0">
                    {col.isPrimaryKey ? (
                      <span title="Primary Key">
                        <KeyRound className="size-3.5 shrink-0 text-amber-500" />
                      </span>
                    ) : isFk ? (
                      <span title="Foreign Key">
                        <Link2 className="size-3.5 shrink-0 text-blue-500" />
                      </span>
                    ) : (
                      <span className="size-3.5 shrink-0 flex items-center justify-center">
                        <span className="size-1.5 rounded-full bg-muted-foreground/40" />
                      </span>
                    )}

                    <span
                      className={`truncate ${
                        col.isPrimaryKey
                          ? "font-semibold text-foreground"
                          : "text-foreground/90"
                      }`}
                      title={col.name}
                    >
                      {col.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!col.isNullable && !col.isPrimaryKey && (
                      <span
                        title="NOT NULL"
                        className="rounded bg-muted px-1 py-0.2 text-[9px] font-semibold text-muted-foreground"
                      >
                        NN
                      </span>
                    )}
                    {col.isUnique && !col.isPrimaryKey && (
                      <span
                        title="UNIQUE"
                        className="rounded bg-violet-500/15 px-1 py-0.2 text-[9px] font-semibold text-violet-600 dark:text-violet-300"
                      >
                        UQ
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {col.type}
                    </span>
                  </div>

                  {/* Source handle (right - drags relation out) */}
                  <Handle
                    type="source"
                    position={Position.Right}
                    id={`src-${col.id}`}
                    className="!w-2.5 !h-2.5 !-right-[6px] !border-2 !border-background !bg-slate-400 hover:!bg-primary hover:!scale-125 transition-transform"
                  />
                </div>
              );
            })
          )}

          {viewMode === "keys" && hiddenCount > 0 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cycleTableViewMode(table.id);
              }}
              title="Clic para contraer a solo nombre"
              className="nodrag flex w-full items-center justify-between bg-muted/35 px-3 py-1 text-[10px] text-muted-foreground hover:bg-muted/60 transition-colors cursor-pointer"
            >
              <span>Vista PK / FK</span>
              <span>+{hiddenCount} campo(s) oculto(s)</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export const TableNode = memo(TableNodeComponent);
