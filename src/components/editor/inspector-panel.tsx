"use client";

import { useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Database,
  KeyRound,
  Link2,
  Plus,
  Table2,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Cardinality,
  COMMON_COLUMN_TYPES,
  ReferentialAction,
  TABLE_COLOR_MAP,
  TableColor,
} from "@/types/schema";
import { useSchemaStore } from "@/store/use-schema-store";

const TABLE_COLORS = Object.keys(TABLE_COLOR_MAP) as TableColor[];

export function InspectorPanel() {
  const tables = useSchemaStore((s) => s.tables);
  const relations = useSchemaStore((s) => s.relations);
  const dialect = useSchemaStore((s) => s.dialect);
  const selectedTableId = useSchemaStore((s) => s.selectedTableId);
  const selectedRelationId = useSchemaStore((s) => s.selectedRelationId);

  const selectTable = useSchemaStore((s) => s.selectTable);
  const selectRelation = useSchemaStore((s) => s.selectRelation);
  const addTable = useSchemaStore((s) => s.addTable);
  const updateTable = useSchemaStore((s) => s.updateTable);
  const deleteTable = useSchemaStore((s) => s.deleteTable);
  const addColumn = useSchemaStore((s) => s.addColumn);
  const updateColumn = useSchemaStore((s) => s.updateColumn);
  const moveColumn = useSchemaStore((s) => s.moveColumn);
  const deleteColumn = useSchemaStore((s) => s.deleteColumn);
  const addRelation = useSchemaStore((s) => s.addRelation);
  const updateRelation = useSchemaStore((s) => s.updateRelation);
  const deleteRelation = useSchemaStore((s) => s.deleteRelation);

  // Quick FK builder state inside selected table
  const [fkChildColId, setFkChildColId] = useState<string>("");
  const [fkParentTableId, setFkParentTableId] = useState<string>("");
  const [fkParentColId, setFkParentColId] = useState<string>("");

  const selectedTable = tables.find((t) => t.id === selectedTableId) ?? null;
  const selectedRelation =
    relations.find((r) => r.id === selectedRelationId) ?? null;

  const suggestedTypes = COMMON_COLUMN_TYPES[dialect] ?? COMMON_COLUMN_TYPES.postgresql;

  // 1. Relation Inspector Mode
  if (selectedRelation) {
    const parentTable = tables.find((t) => t.id === selectedRelation.sourceTableId);
    const parentCol = parentTable?.columns.find(
      (c) => c.id === selectedRelation.sourceColumnId
    );
    const childTable = tables.find((t) => t.id === selectedRelation.targetTableId);
    const childCol = childTable?.columns.find(
      (c) => c.id === selectedRelation.targetColumnId
    );

    return (
      <div className="flex h-full flex-col overflow-y-auto p-4 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="size-4 text-blue-500" />
            <h3 className="text-sm font-semibold">Editar Relación (FK)</h3>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => selectRelation(null)}
          >
            Ver todas
          </Button>
        </div>

        <div className="rounded-xl border bg-muted/40 p-3 text-xs space-y-1.5">
          <div className="flex items-center justify-between gap-2 font-mono">
            <span className="truncate font-semibold text-foreground">
              {parentTable?.name}.{parentCol?.name}
            </span>
            <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate font-semibold text-blue-600 dark:text-blue-400">
              {childTable?.name}.{childCol?.name}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground">
            <strong>{childTable?.name}.{childCol?.name}</strong> referencia a{" "}
            <strong>{parentTable?.name}.{parentCol?.name}</strong>
          </p>
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Nombre del Constraint</Label>
            <Input
              value={selectedRelation.name ?? ""}
              placeholder="fk_tabla_columna"
              onChange={(e) =>
                updateRelation(selectedRelation.id, { name: e.target.value })
              }
              className="h-8 text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Cardinalidad</Label>
            <Select
              value={selectedRelation.cardinality}
              onValueChange={(val) => {
                if (val) {
                  updateRelation(selectedRelation.id, {
                    cardinality: val as Cardinality,
                  });
                }
              }}
            >
              <SelectTrigger className="w-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1:N">Uno a Muchos (1:N)</SelectItem>
                <SelectItem value="1:1">Uno a Uno (1:1)</SelectItem>
                <SelectItem value="N:M">Muchos a Muchos (N:M)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label className="text-xs">ON DELETE</Label>
              <Select
                value={selectedRelation.onDelete}
                onValueChange={(val) => {
                  if (val) {
                    updateRelation(selectedRelation.id, {
                      onDelete: val as ReferentialAction,
                    });
                  }
                }}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NO ACTION">NO ACTION</SelectItem>
                  <SelectItem value="CASCADE">CASCADE</SelectItem>
                  <SelectItem value="SET NULL">SET NULL</SelectItem>
                  <SelectItem value="RESTRICT">RESTRICT</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">ON UPDATE</Label>
              <Select
                value={selectedRelation.onUpdate}
                onValueChange={(val) => {
                  if (val) {
                    updateRelation(selectedRelation.id, {
                      onUpdate: val as ReferentialAction,
                    });
                  }
                }}
              >
                <SelectTrigger className="w-full text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="NO ACTION">NO ACTION</SelectItem>
                  <SelectItem value="CASCADE">CASCADE</SelectItem>
                  <SelectItem value="SET NULL">SET NULL</SelectItem>
                  <SelectItem value="RESTRICT">RESTRICT</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <Separator />

        <Button
          variant="destructive"
          size="sm"
          className="w-full text-xs"
          onClick={() => deleteRelation(selectedRelation.id)}
        >
          <Trash2 className="mr-1.5 size-3.5" />
          Eliminar relación
        </Button>
      </div>
    );
  }

  // 2. Table Inspector Mode
  if (selectedTable) {
    const parentTargetTable = tables.find((t) => t.id === fkParentTableId);
    const tableRelations = relations.filter(
      (r) =>
        r.sourceTableId === selectedTable.id ||
        r.targetTableId === selectedTable.id
    );

    return (
      <div className="flex h-full flex-col overflow-y-auto p-4 space-y-4">
        {/* Table Header Info */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="size-3 rounded-full shrink-0"
              style={{
                backgroundColor: TABLE_COLOR_MAP[selectedTable.color].dot,
              }}
            />
            <h3 className="truncate text-sm font-semibold">
              Tabla: {selectedTable.name}
            </h3>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs"
            onClick={() => selectTable(null)}
          >
            Todas ({tables.length})
          </Button>
        </div>

        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-xs">Nombre de la tabla</Label>
            <Input
              value={selectedTable.name}
              onChange={(e) =>
                updateTable(selectedTable.id, { name: e.target.value })
              }
              className="h-8 font-mono text-xs"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Comentario / Descripción</Label>
            <Input
              value={selectedTable.comment ?? ""}
              placeholder="Opcional..."
              onChange={(e) =>
                updateTable(selectedTable.id, { comment: e.target.value })
              }
              className="h-8 text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Color identificador</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {TABLE_COLORS.map((colorKey) => {
                const active = selectedTable.color === colorKey;
                return (
                  <button
                    key={colorKey}
                    type="button"
                    title={TABLE_COLOR_MAP[colorKey].label}
                    onClick={() =>
                      updateTable(selectedTable.id, { color: colorKey })
                    }
                    style={{ backgroundColor: TABLE_COLOR_MAP[colorKey].dot }}
                    className={`size-5 rounded-full transition-transform ${
                      active
                        ? "ring-2 ring-offset-2 ring-foreground scale-110"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  />
                );
              })}
            </div>
          </div>
        </div>

        <Separator />

        {/* Columns Editor */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold">
              Columnas ({selectedTable.columns.length})
            </Label>
            <Button
              size="sm"
              variant="secondary"
              className="h-7 px-2.5 text-xs"
              onClick={() => addColumn(selectedTable.id)}
            >
              <Plus className="mr-1 size-3.5" />
              Columna
            </Button>
          </div>

          {/* Datalist for flexible + suggested SQL types */}
          <datalist id="sql-column-types">
            {suggestedTypes.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>

          <div className="space-y-2">
            {selectedTable.columns.map((col, idx) => (
              <div
                key={col.id}
                className="rounded-xl border bg-muted/25 p-2.5 space-y-2"
              >
                <div className="grid grid-cols-12 gap-1.5 items-center">
                  <Input
                    value={col.name}
                    placeholder="nombre"
                    onChange={(e) =>
                      updateColumn(selectedTable.id, col.id, {
                        name: e.target.value,
                      })
                    }
                    className="col-span-6 h-7 font-mono text-xs px-2"
                  />
                  <Input
                    list="sql-column-types"
                    value={col.type}
                    placeholder="tipo"
                    onChange={(e) =>
                      updateColumn(selectedTable.id, col.id, {
                        type: e.target.value,
                      })
                    }
                    className="col-span-6 h-7 font-mono text-xs px-2"
                  />
                </div>

                <div className="flex items-center justify-between gap-1">
                  {/* Attribute pills */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Primary Key"
                      onClick={() =>
                        updateColumn(selectedTable.id, col.id, {
                          isPrimaryKey: !col.isPrimaryKey,
                        })
                      }
                      className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-semibold border transition-colors ${
                        col.isPrimaryKey
                          ? "border-amber-500 bg-amber-500/20 text-amber-700 dark:text-amber-300"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <KeyRound className="size-2.5" />
                      PK
                    </button>

                    <button
                      type="button"
                      title="NOT NULL (Obligatorio)"
                      disabled={col.isPrimaryKey}
                      onClick={() =>
                        updateColumn(selectedTable.id, col.id, {
                          isNullable: !col.isNullable,
                        })
                      }
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold border transition-colors ${
                        !col.isNullable
                          ? "border-blue-500 bg-blue-500/15 text-blue-700 dark:text-blue-300"
                          : "border-border text-muted-foreground hover:text-foreground"
                      } disabled:opacity-50`}
                    >
                      NN
                    </button>

                    <button
                      type="button"
                      title="UNIQUE (Valor único)"
                      onClick={() =>
                        updateColumn(selectedTable.id, col.id, {
                          isUnique: !col.isUnique,
                        })
                      }
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold border transition-colors ${
                        col.isUnique
                          ? "border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      UQ
                    </button>
                  </div>

                  {/* Reorder & Delete */}
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      title="Subir"
                      onClick={() => moveColumn(selectedTable.id, col.id, "up")}
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowUp className="size-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === selectedTable.columns.length - 1}
                      title="Bajar"
                      onClick={() =>
                        moveColumn(selectedTable.id, col.id, "down")
                      }
                      className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                    >
                      <ArrowDown className="size-3" />
                    </button>
                    <button
                      type="button"
                      title="Eliminar columna"
                      onClick={() => deleteColumn(selectedTable.id, col.id)}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                </div>

                {/* Default Value */}
                <Input
                  value={col.defaultValue ?? ""}
                  placeholder="Valor DEFAULT (ej. now(), 0, 'activo')"
                  onChange={(e) =>
                    updateColumn(selectedTable.id, col.id, {
                      defaultValue: e.target.value,
                    })
                  }
                  className="h-6 font-mono text-[11px] px-2 bg-background/60"
                />
              </div>
            ))}
          </div>
        </div>

        <Separator />

        {/* Quick FK Relation Creator */}
        <div className="space-y-2 rounded-xl border bg-muted/20 p-3">
          <Label className="text-xs font-semibold flex items-center gap-1.5">
            <Link2 className="size-3.5 text-blue-500" />
            Nueva llave foránea desde {selectedTable.name}
          </Label>

          <div className="space-y-2 text-xs">
            <Select
              value={fkChildColId}
              onValueChange={(val) => setFkChildColId(val ?? "")}
            >
              <SelectTrigger className="w-full text-xs h-7">
                <SelectValue placeholder="Columna local (FK)..." />
              </SelectTrigger>
              <SelectContent>
                {selectedTable.columns.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name} ({c.type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={fkParentTableId}
              onValueChange={(val) => {
                const nextTableId = val ?? "";
                setFkParentTableId(nextTableId);
                const tbl = tables.find((t) => t.id === nextTableId);
                const pk = tbl?.columns.find((c) => c.isPrimaryKey) ?? tbl?.columns[0];
                setFkParentColId(pk?.id ?? "");
              }}
            >
              <SelectTrigger className="w-full text-xs h-7">
                <SelectValue placeholder="Tabla referenciada..." />
              </SelectTrigger>
              <SelectContent>
                {tables.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {parentTargetTable && (
              <Select
                value={fkParentColId}
                onValueChange={(val) => setFkParentColId(val ?? "")}
              >
                <SelectTrigger className="w-full text-xs h-7">
                  <SelectValue placeholder="Columna referenciada (PK)..." />
                </SelectTrigger>
                <SelectContent>
                  {parentTargetTable.columns.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name} {c.isPrimaryKey ? "(PK)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Button
              size="sm"
              variant="secondary"
              className="w-full h-7 text-xs"
              disabled={!fkChildColId || !fkParentTableId || !fkParentColId}
              onClick={() => {
                addRelation({
                  sourceTableId: fkParentTableId,
                  sourceColumnId: fkParentColId,
                  targetTableId: selectedTable.id,
                  targetColumnId: fkChildColId,
                });
                setFkChildColId("");
              }}
            >
              Conectar relación
            </Button>
          </div>

          {tableRelations.length > 0 && (
            <div className="pt-2 space-y-1">
              <span className="text-[11px] font-medium text-muted-foreground">
                Relaciones conectadas ({tableRelations.length}):
              </span>
              {tableRelations.map((r) => {
                const pTbl = tables.find((t) => t.id === r.sourceTableId);
                const cTbl = tables.find((t) => t.id === r.targetTableId);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => selectRelation(r.id)}
                    className="flex w-full items-center justify-between rounded-lg border bg-background px-2 py-1 text-[11px] hover:border-primary/60 transition-colors"
                  >
                    <span className="truncate font-mono">
                      {pTbl?.name} → {cTbl?.name}
                    </span>
                    <Badge variant="secondary" className="text-[10px]">
                      {r.cardinality}
                    </Badge>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <Button
          variant="destructive"
          size="sm"
          className="w-full text-xs"
          onClick={() => deleteTable(selectedTable.id)}
        >
          <Trash2 className="mr-1.5 size-3.5" />
          Eliminar tabla {selectedTable.name}
        </Button>
      </div>
    );
  }

  // 3. Overview Directory Mode (No table/relation selected)
  return (
    <div className="flex h-full flex-col overflow-y-auto p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Database className="size-4 text-primary" />
          <h3 className="text-sm font-semibold">
            Entidades ({tables.length})
          </h3>
        </div>
        <Button size="sm" className="h-7 text-xs" onClick={() => addTable()}>
          <Plus className="mr-1 size-3.5" />
          Nueva tabla
        </Button>
      </div>

      {tables.length === 0 ? (
        <div className="rounded-xl border border-dashed p-6 text-center text-xs text-muted-foreground">
          No hay tablas todavía. Crea una tabla o escribe código SQL en la
          pestaña contigua.
        </div>
      ) : (
        <div className="space-y-1.5">
          {tables.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => selectTable(t.id, true)}
              className="flex w-full items-center justify-between rounded-xl border bg-card px-3 py-2 text-left text-xs hover:border-primary/50 hover:bg-muted/40 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="size-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: TABLE_COLOR_MAP[t.color].dot }}
                />
                <Table2 className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="truncate font-semibold">{t.name}</span>
              </div>
              <Badge variant="secondary" className="text-[10px]">
                {t.columns.length} cols
              </Badge>
            </button>
          ))}
        </div>
      )}

      {relations.length > 0 && (
        <>
          <Separator />
          <div className="space-y-1.5">
            <h4 className="text-xs font-semibold text-muted-foreground">
              Relaciones ({relations.length})
            </h4>
            {relations.map((r) => {
              const pTbl = tables.find((t) => t.id === r.sourceTableId);
              const pCol = pTbl?.columns.find((c) => c.id === r.sourceColumnId);
              const cTbl = tables.find((t) => t.id === r.targetTableId);
              const cCol = cTbl?.columns.find((c) => c.id === r.targetColumnId);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => selectRelation(r.id)}
                  className="flex w-full items-center justify-between rounded-lg border bg-muted/20 px-2.5 py-1.5 text-left text-[11px] hover:border-primary/50 transition-colors"
                >
                  <span className="truncate font-mono">
                    {pTbl?.name}.{pCol?.name} → {cTbl?.name}.{cCol?.name}
                  </span>
                  <Badge variant="outline" className="text-[10px] ml-2">
                    {r.cardinality}
                  </Badge>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
