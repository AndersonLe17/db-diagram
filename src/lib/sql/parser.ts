import {
  Cardinality,
  Column,
  ReferentialAction,
  Relation,
  Table,
  TableColor,
} from "@/types/schema";

const COLOR_ROTATION: TableColor[] = [
  "blue",
  "emerald",
  "violet",
  "amber",
  "cyan",
  "rose",
  "orange",
  "slate",
];

interface PendingRelation {
  constraintName?: string;
  childTableName: string;
  childColName: string;
  parentTableName: string;
  parentColName?: string;
  onDelete: ReferentialAction;
  onUpdate: ReferentialAction;
}

export interface SqlParseResult {
  tables: Table[];
  relations: Relation[];
  errors: string[];
  hasNewUnpositionedTables: boolean;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function unquoteIdentifier(raw: string): string {
  let cleaned = raw.trim();
  // Strip schema prefix e.g. public.users -> users
  if (cleaned.includes(".")) {
    const parts = cleaned.split(".");
    cleaned = parts[parts.length - 1].trim();
  }
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("`") && cleaned.endsWith("`")) ||
    (cleaned.startsWith("[") && cleaned.endsWith("]"))
  ) {
    return cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

/**
 * Strips `--` line comments and `/* ... * /` block comments while preserving string literals.
 */
function stripComments(sql: string): string {
  let out = "";
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (!inDouble && ch === "'" && sql[i - 1] !== "\\") {
      inSingle = !inSingle;
      out += ch;
      i++;
      continue;
    }
    if (!inSingle && ch === '"' && sql[i - 1] !== "\\") {
      inDouble = !inDouble;
      out += ch;
      i++;
      continue;
    }

    if (!inSingle && !inDouble) {
      if (ch === "-" && next === "-") {
        while (i < sql.length && sql[i] !== "\n") i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        i += 2;
        while (i < sql.length && !(sql[i] === "*" && sql[i + 1] === "/")) i++;
        i += 2;
        out += " ";
        continue;
      }
    }

    out += ch;
    i++;
  }
  return out;
}

/**
 * Splits a string by a delimiter at parenthesis depth 0 and outside quotes.
 */
function splitTopLevel(input: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = "";
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (!inDouble && !inBacktick && ch === "'" && input[i - 1] !== "\\") {
      inSingle = !inSingle;
    } else if (!inSingle && !inBacktick && ch === '"' && input[i - 1] !== "\\") {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble && ch === "`") {
      inBacktick = !inBacktick;
    } else if (!inSingle && !inDouble && !inBacktick) {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (ch === delimiter && depth === 0) {
        if (current.trim()) result.push(current.trim());
        current = "";
        continue;
      }
    }
    current += ch;
  }

  if (current.trim()) result.push(current.trim());
  return result;
}

function parseReferentialAction(
  clause: string,
  kind: "DELETE" | "UPDATE"
): ReferentialAction {
  const regex = new RegExp(
    `ON\\s+${kind}\\s+(CASCADE|SET\\s+NULL|RESTRICT|NO\\s+ACTION)`,
    "i"
  );
  const match = clause.match(regex);
  if (!match) return "NO ACTION";
  const normalized = match[1].toUpperCase().replace(/\s+/g, " ");
  if (
    normalized === "CASCADE" ||
    normalized === "SET NULL" ||
    normalized === "RESTRICT" ||
    normalized === "NO ACTION"
  ) {
    return normalized;
  }
  return "NO ACTION";
}

function parseColumnDefinition(
  item: string,
  tableName: string,
  existingColumns: Column[],
  pendingRelations: PendingRelation[]
): Column | null {
  const trimmed = item.trim();
  if (!trimmed) return null;

  // Match identifier at start (quoted or unquoted)
  const idMatch = trimmed.match(
    /^("[^"]+"|`[^`]+`|\[[^\]]+\]|[a-zA-Z_][a-zA-Z0-9_]*)\s+([\s\S]+)$/
  );
  if (!idMatch) return null;

  const colName = unquoteIdentifier(idMatch[1]);
  const rest = idMatch[2].trim();

  // Extract type: collect words/parens until we hit a SQL column constraint keyword
  const constraintStopRegex =
    /\b(PRIMARY\s+KEY|NOT\s+NULL|NULL|UNIQUE|DEFAULT|REFERENCES|CONSTRAINT|CHECK|GENERATED|AUTO_INCREMENT|AUTOINCREMENT|COLLATE)\b/i;

  let typePart = rest;
  let modifiersPart = "";

  // Walk rest respecting parentheses so `numeric(10, 2)` stays intact
  let depth = 0;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "(") depth++;
    else if (rest[i] === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      const slice = rest.slice(i);
      const stopMatch = slice.match(constraintStopRegex);
      if (stopMatch && stopMatch.index === 0) {
        typePart = rest.slice(0, i).trim();
        modifiersPart = slice.trim();
        break;
      }
    }
  }

  const colType = typePart.trim() || "varchar(255)";
  const isPrimaryKey = /\bPRIMARY\s+KEY\b/i.test(modifiersPart);
  const hasNotNull = /\bNOT\s+NULL\b/i.test(modifiersPart);
  const isUnique = /\bUNIQUE\b/i.test(modifiersPart);

  // Extract DEFAULT value
  let defaultValue = "";
  const defaultMatch = modifiersPart.match(
    /\bDEFAULT\s+('(?:[^']|'')*'|\([^)]*\)|[^\s,]+)/i
  );
  if (defaultMatch) {
    defaultValue = defaultMatch[1].trim();
  }

  // Extract inline REFERENCES
  const inlineRefMatch = modifiersPart.match(
    /(?:CONSTRAINT\s+("[^"]+"|`[^`]+`|[a-zA-Z0-9_]+)\s+)?REFERENCES\s+([^\s(]+)\s*(?:\(\s*([^)]+)\s*\))?([\s\S]*)$/i
  );
  if (inlineRefMatch) {
    const constraintName = inlineRefMatch[1]
      ? unquoteIdentifier(inlineRefMatch[1])
      : "";
    const parentTableName = unquoteIdentifier(inlineRefMatch[2]);
    const parentColName = inlineRefMatch[3]
      ? unquoteIdentifier(inlineRefMatch[3].split(",")[0])
      : undefined;
    const actionTail = inlineRefMatch[4] || "";

    pendingRelations.push({
      constraintName,
      childTableName: tableName,
      childColName: colName,
      parentTableName,
      parentColName,
      onDelete: parseReferentialAction(actionTail, "DELETE"),
      onUpdate: parseReferentialAction(actionTail, "UPDATE"),
    });
  }

  const existingCol = existingColumns.find(
    (c) => c.name.toLowerCase() === colName.toLowerCase()
  );

  return {
    id: existingCol?.id ?? makeId("col"),
    name: colName,
    type: colType,
    isPrimaryKey,
    isNullable: isPrimaryKey ? false : !hasNotNull,
    isUnique,
    defaultValue,
    comment: existingCol?.comment ?? "",
  };
}

export function parseSqlToSchema(
  sql: string,
  existingTables: Table[] = [],
  existingRelations: Relation[] = []
): SqlParseResult {
  const errors: string[] = [];
  const cleaned = stripComments(sql);
  const statements = splitTopLevel(cleaned, ";");

  const parsedTables: Table[] = [];
  const pendingRelations: PendingRelation[] = [];
  let newTablesCount = 0;

  for (const stmt of statements) {
    const trimmed = stmt.trim();
    if (!trimmed) continue;

    // 1. CREATE TABLE [IF NOT EXISTS] <name> ( <body> )
    const createMatch = trimmed.match(
      /^CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s(]+)\s*\(([\s\S]+)\)/i
    );

    if (createMatch) {
      const tableName = unquoteIdentifier(createMatch[1]);
      // Find matching closing parenthesis from the first '('
      const firstParen = trimmed.indexOf("(");
      let lastParen = trimmed.lastIndexOf(")");
      if (firstParen === -1 || lastParen <= firstParen) {
        errors.push(`Paréntesis incompletos en la tabla "${tableName}".`);
        continue;
      }
      const body = trimmed.slice(firstParen + 1, lastParen);
      const items = splitTopLevel(body, ",");

      const existingTable = existingTables.find(
        (t) => t.name.toLowerCase() === tableName.toLowerCase()
      );

      const columns: Column[] = [];
      const compositePks: string[] = [];
      const uniqueCols: string[] = [];

      for (const item of items) {
        const line = item.trim();
        if (!line) continue;

        // Check table-level PRIMARY KEY (...)
        const pkConstraintMatch = line.match(
          /^(?:CONSTRAINT\s+(?:"[^"]+"|`[^`]+`|[a-zA-Z0-9_]+)\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i
        );
        if (pkConstraintMatch) {
          const cols = pkConstraintMatch[1]
            .split(",")
            .map((c) => unquoteIdentifier(c));
          compositePks.push(...cols);
          continue;
        }

        // Check table-level FOREIGN KEY (...) REFERENCES ...
        const fkConstraintMatch = line.match(
          /^(?:CONSTRAINT\s+("[^"]+"|`[^`]+`|[a-zA-Z0-9_]+)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([^\s(]+)\s*(?:\(\s*([^)]+)\s*\))?([\s\S]*)$/i
        );
        if (fkConstraintMatch) {
          const constraintName = fkConstraintMatch[1]
            ? unquoteIdentifier(fkConstraintMatch[1])
            : "";
          const childCols = fkConstraintMatch[2]
            .split(",")
            .map((c) => unquoteIdentifier(c));
          const parentTableName = unquoteIdentifier(fkConstraintMatch[3]);
          const parentCols = fkConstraintMatch[4]
            ? fkConstraintMatch[4].split(",").map((c) => unquoteIdentifier(c))
            : [];
          const tail = fkConstraintMatch[5] || "";

          childCols.forEach((childCol, idx) => {
            pendingRelations.push({
              constraintName,
              childTableName: tableName,
              childColName: childCol,
              parentTableName,
              parentColName: parentCols[idx] || parentCols[0],
              onDelete: parseReferentialAction(tail, "DELETE"),
              onUpdate: parseReferentialAction(tail, "UPDATE"),
            });
          });
          continue;
        }

        // Check table-level UNIQUE (...)
        const uqConstraintMatch = line.match(
          /^(?:CONSTRAINT\s+(?:"[^"]+"|`[^`]+`|[a-zA-Z0-9_]+)\s+)?UNIQUE\s*(?:KEY|INDEX)?\s*(?:"[^"]+"|`[^`]+`|[a-zA-Z0-9_]+)?\s*\(([^)]+)\)/i
        );
        if (uqConstraintMatch) {
          const cols = uqConstraintMatch[1]
            .split(",")
            .map((c) => unquoteIdentifier(c));
          if (cols.length === 1) uniqueCols.push(cols[0]);
          continue;
        }

        // Ignore CHECK / INDEX / KEY lines
        if (/^(?:CONSTRAINT\s+\S+\s+)?(?:CHECK|INDEX|KEY)\b/i.test(line)) {
          continue;
        }

        const parsedCol = parseColumnDefinition(
          line,
          tableName,
          existingTable?.columns ?? [],
          pendingRelations
        );
        if (parsedCol) {
          columns.push(parsedCol);
        }
      }

      // Apply table-level PK and UNIQUE flags
      for (const pkName of compositePks) {
        const col = columns.find(
          (c) => c.name.toLowerCase() === pkName.toLowerCase()
        );
        if (col) {
          col.isPrimaryKey = true;
          col.isNullable = false;
        }
      }
      for (const uqName of uniqueCols) {
        const col = columns.find(
          (c) => c.name.toLowerCase() === uqName.toLowerCase()
        );
        if (col) col.isUnique = true;
      }

      const isNew = !existingTable;
      if (isNew) newTablesCount++;

      const idx = parsedTables.length;
      const defaultPos = {
        x: 80 + (idx % 3) * 360,
        y: 80 + Math.floor(idx / 3) * 300,
      };

      parsedTables.push({
        id: existingTable?.id ?? makeId("tbl"),
        name: tableName,
        color:
          existingTable?.color ??
          COLOR_ROTATION[idx % COLOR_ROTATION.length],
        viewMode: existingTable?.viewMode ?? "all",
        position: existingTable?.position ?? defaultPos,
        columns,
        comment: existingTable?.comment ?? "",
      });
      continue;
    }

    // 2. ALTER TABLE <child> ADD [CONSTRAINT <name>] FOREIGN KEY (<col>) REFERENCES <parent> (<pcol>)
    const alterFkMatch = trimmed.match(
      /^ALTER\s+TABLE\s+(?:ONLY\s+)?([^\s]+)\s+ADD\s+(?:CONSTRAINT\s+("[^"]+"|`[^`]+`|[a-zA-Z0-9_]+)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([^\s(]+)\s*(?:\(\s*([^)]+)\s*\))?([\s\S]*)$/i
    );
    if (alterFkMatch) {
      const childTableName = unquoteIdentifier(alterFkMatch[1]);
      const constraintName = alterFkMatch[2]
        ? unquoteIdentifier(alterFkMatch[2])
        : "";
      const childCols = alterFkMatch[3]
        .split(",")
        .map((c) => unquoteIdentifier(c));
      const parentTableName = unquoteIdentifier(alterFkMatch[4]);
      const parentCols = alterFkMatch[5]
        ? alterFkMatch[5].split(",").map((c) => unquoteIdentifier(c))
        : [];
      const tail = alterFkMatch[6] || "";

      childCols.forEach((childCol, idx) => {
        pendingRelations.push({
          constraintName,
          childTableName,
          childColName: childCol,
          parentTableName,
          parentColName: parentCols[idx] || parentCols[0],
          onDelete: parseReferentialAction(tail, "DELETE"),
          onUpdate: parseReferentialAction(tail, "UPDATE"),
        });
      });
      continue;
    }

    // Ignore harmless DDL statements like CREATE EXTENSION, CREATE INDEX, DROP TABLE, SET, etc.
    if (
      /^(CREATE\s+(?:UNIQUE\s+)?INDEX|CREATE\s+EXTENSION|CREATE\s+TYPE|DROP\s+|SET\s+|COMMENT\s+ON)/i.test(
        trimmed
      )
    ) {
      continue;
    }

    errors.push(
      `No se reconoció la sentencia: "${trimmed.slice(0, 55)}${
        trimmed.length > 55 ? "..." : ""
      }"`
    );
  }

  // Resolve pending relations
  const resolvedRelations: Relation[] = [];

  for (const pending of pendingRelations) {
    const childTable = parsedTables.find(
      (t) => t.name.toLowerCase() === pending.childTableName.toLowerCase()
    );
    const parentTable = parsedTables.find(
      (t) => t.name.toLowerCase() === pending.parentTableName.toLowerCase()
    );

    if (!childTable) {
      errors.push(
        `Relación ignorada: no existe la tabla "${pending.childTableName}".`
      );
      continue;
    }
    if (!parentTable) {
      errors.push(
        `Relación en "${pending.childTableName}.${pending.childColName}": no existe la tabla referenciada "${pending.parentTableName}".`
      );
      continue;
    }

    const childCol = childTable.columns.find(
      (c) => c.name.toLowerCase() === pending.childColName.toLowerCase()
    );
    const parentCol = pending.parentColName
      ? parentTable.columns.find(
          (c) => c.name.toLowerCase() === pending.parentColName!.toLowerCase()
        )
      : parentTable.columns.find((c) => c.isPrimaryKey) ??
        parentTable.columns[0];

    if (!childCol || !parentCol) {
      errors.push(
        `Relación inválida entre "${pending.childTableName}.${pending.childColName}" y "${pending.parentTableName}.${pending.parentColName ?? "PK"}".`
      );
      continue;
    }

    const existingRel = existingRelations.find(
      (r) =>
        r.sourceTableId === parentTable.id &&
        r.sourceColumnId === parentCol.id &&
        r.targetTableId === childTable.id &&
        r.targetColumnId === childCol.id
    );

    const inferredCardinality: Cardinality =
      existingRel?.cardinality ??
      (childCol.isUnique || childCol.isPrimaryKey ? "1:1" : "1:N");

    resolvedRelations.push({
      id: existingRel?.id ?? makeId("rel"),
      name: pending.constraintName || existingRel?.name || "",
      sourceTableId: parentTable.id,
      sourceColumnId: parentCol.id,
      targetTableId: childTable.id,
      targetColumnId: childCol.id,
      cardinality: inferredCardinality,
      onDelete: pending.onDelete,
      onUpdate: pending.onUpdate,
    });
  }

  return {
    tables: parsedTables,
    relations: resolvedRelations,
    errors,
    hasNewUnpositionedTables: newTablesCount > 1,
  };
}
