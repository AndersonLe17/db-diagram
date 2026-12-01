import { Column, Relation, SqlDialect, Table } from "@/types/schema";

const RESERVED_WORDS = new Set([
  "user",
  "order",
  "group",
  "select",
  "table",
  "index",
  "key",
  "check",
  "default",
  "constraint",
  "references",
  "primary",
  "foreign",
  "where",
  "from",
  "limit",
  "offset",
]);

function quoteId(name: string, dialect: SqlDialect): string {
  const clean = name.trim();
  const needsQuote =
    !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(clean) ||
    RESERVED_WORDS.has(clean.toLowerCase());

  if (!needsQuote) return clean;
  if (dialect === "mysql") return `\`${clean.replace(/`/g, "``")}\``;
  return `"${clean.replace(/"/g, '""')}"`;
}

/**
 * Topologically sorts tables so referenced (parent) tables appear before
 * referencing (child) tables whenever possible. Returns sorted tables and
 * a set of relation IDs that form cycles (so they can be emitted as ALTER TABLE).
 */
function sortTablesTopologically(
  tables: Table[],
  relations: Relation[]
): { sortedTables: Table[]; cyclicRelationIds: Set<string> } {
  const tableMap = new Map(tables.map((t) => [t.id, t]));
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const sorted: Table[] = [];
  const cyclicRelationIds = new Set<string>();

  // Map child table -> outgoing FK relations (pointing to parent sourceTableId)
  const incomingDeps = new Map<string, Relation[]>();
  for (const t of tables) incomingDeps.set(t.id, []);
  for (const rel of relations) {
    if (
      rel.sourceTableId !== rel.targetTableId &&
      tableMap.has(rel.sourceTableId) &&
      tableMap.has(rel.targetTableId)
    ) {
      incomingDeps.get(rel.targetTableId)?.push(rel);
    }
  }

  function visit(tableId: string) {
    if (visited.has(tableId)) return;
    if (visiting.has(tableId)) return;

    visiting.add(tableId);
    const deps = incomingDeps.get(tableId) ?? [];
    for (const rel of deps) {
      if (visiting.has(rel.sourceTableId)) {
        cyclicRelationIds.add(rel.id);
      } else if (!visited.has(rel.sourceTableId)) {
        visit(rel.sourceTableId);
      }
    }
    visiting.delete(tableId);
    visited.add(tableId);
    const table = tableMap.get(tableId);
    if (table) sorted.push(table);
  }

  for (const t of tables) {
    visit(t.id);
  }

  return { sortedTables: sorted, cyclicRelationIds };
}

function formatColumnLine(
  col: Column,
  singlePk: boolean,
  dialect: SqlDialect
): string {
  const parts: string[] = [
    `  ${quoteId(col.name, dialect)} ${col.type.trim()}`,
  ];

  if (col.isPrimaryKey && singlePk) {
    parts.push("PRIMARY KEY");
  } else {
    if (!col.isNullable && !col.isPrimaryKey) {
      parts.push("NOT NULL");
    }
    if (col.isUnique) {
      parts.push("UNIQUE");
    }
  }

  if (col.defaultValue && col.defaultValue.trim() !== "") {
    parts.push(`DEFAULT ${col.defaultValue.trim()}`);
  }

  return parts.join(" ");
}

export function generateSqlFromSchema(
  tables: Table[],
  relations: Relation[],
  dialect: SqlDialect = "postgresql",
  projectName = "Mi Base de Datos"
): string {
  if (tables.length === 0) {
    return `-- Proyecto: ${projectName}\n-- Agrega tablas visualmente o escribe sentencias CREATE TABLE aquí.\n`;
  }

  const tableMap = new Map(tables.map((t) => [t.id, t]));
  const { sortedTables, cyclicRelationIds } = sortTablesTopologically(
    tables,
    relations
  );

  const header = [
    `-- =========================================================`,
    `-- Esquema: ${projectName}`,
    `-- Motor SQL: ${dialect.toUpperCase()}`,
    `-- =========================================================`,
    "",
  ].join("\n");

  const blocks: string[] = [];
  const deferredAlters: string[] = [];

  for (const table of sortedTables) {
    const pkCols = table.columns.filter((c) => c.isPrimaryKey);
    const singlePk = pkCols.length === 1;

    const lines: string[] = table.columns.map((col) =>
      formatColumnLine(col, singlePk, dialect)
    );

    if (pkCols.length > 1) {
      const pkList = pkCols.map((c) => quoteId(c.name, dialect)).join(", ");
      lines.push(`  PRIMARY KEY (${pkList})`);
    }

    // Foreign keys where this table is targetTableId (the referencing table)
    const tableRels = relations.filter((r) => r.targetTableId === table.id);
    for (const rel of tableRels) {
      const parentTable = tableMap.get(rel.sourceTableId);
      const parentCol = parentTable?.columns.find(
        (c) => c.id === rel.sourceColumnId
      );
      const childCol = table.columns.find((c) => c.id === rel.targetColumnId);
      if (!parentTable || !parentCol || !childCol) continue;

      const actions: string[] = [];
      if (rel.onDelete && rel.onDelete !== "NO ACTION") {
        actions.push(`ON DELETE ${rel.onDelete}`);
      }
      if (rel.onUpdate && rel.onUpdate !== "NO ACTION") {
        actions.push(`ON UPDATE ${rel.onUpdate}`);
      }
      const actionSuffix = actions.length > 0 ? ` ${actions.join(" ")}` : "";

      if (cyclicRelationIds.has(rel.id) && dialect !== "sqlite") {
        const fkName =
          rel.name?.trim() ||
          `fk_${table.name}_${childCol.name}`.replace(/[^a-zA-Z0-9_]/g, "_");
        deferredAlters.push(
          `ALTER TABLE ${quoteId(table.name, dialect)} ADD CONSTRAINT ${quoteId(
            fkName,
            dialect
          )} FOREIGN KEY (${quoteId(
            childCol.name,
            dialect
          )}) REFERENCES ${quoteId(parentTable.name, dialect)} (${quoteId(
            parentCol.name,
            dialect
          )})${actionSuffix};`
        );
      } else {
        const constraintPrefix = rel.name?.trim()
          ? `CONSTRAINT ${quoteId(rel.name.trim(), dialect)} `
          : "";
        lines.push(
          `  ${constraintPrefix}FOREIGN KEY (${quoteId(
            childCol.name,
            dialect
          )}) REFERENCES ${quoteId(parentTable.name, dialect)} (${quoteId(
            parentCol.name,
            dialect
          )})${actionSuffix}`
        );
      }
    }

    const commentHeader = table.comment?.trim()
      ? `-- ${table.comment.trim()}\n`
      : "";

    blocks.push(
      `${commentHeader}CREATE TABLE ${quoteId(table.name, dialect)} (\n${lines.join(
        ",\n"
      )}\n);`
    );
  }

  const parts = [header, blocks.join("\n\n")];
  if (deferredAlters.length > 0) {
    parts.push("\n-- Relaciones diferidas\n" + deferredAlters.join("\n"));
  }

  return parts.join("\n") + "\n";
}
