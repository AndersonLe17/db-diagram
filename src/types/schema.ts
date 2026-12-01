import { z } from "zod";

export const SqlDialectSchema = z.enum(["postgresql", "mysql", "sqlite"]);
export type SqlDialect = z.infer<typeof SqlDialectSchema>;

export const TableColorSchema = z.enum([
  "slate",
  "blue",
  "emerald",
  "violet",
  "amber",
  "rose",
  "cyan",
  "orange",
]);
export type TableColor = z.infer<typeof TableColorSchema>;

/**
 * 3-level accordion state for table nodes:
 * - "all": Shows all columns (default)
 * - "keys": Shows only PK and FK / referenced columns
 * - "header": Shows only the table header (relations attach to the table header)
 */
export const TableViewModeSchema = z.enum(["all", "keys", "header"]);
export type TableViewMode = z.infer<typeof TableViewModeSchema>;

export const CardinalitySchema = z.enum(["1:1", "1:N", "N:M"]);
export type Cardinality = z.infer<typeof CardinalitySchema>;

export const ReferentialActionSchema = z.enum([
  "NO ACTION",
  "CASCADE",
  "SET NULL",
  "RESTRICT",
]);
export type ReferentialAction = z.infer<typeof ReferentialActionSchema>;

export const ColumnSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1, "El nombre de la columna es obligatorio"),
  type: z.string().min(1, "El tipo de dato es obligatorio"),
  isPrimaryKey: z.boolean().default(false),
  isNullable: z.boolean().default(true),
  isUnique: z.boolean().default(false),
  defaultValue: z.string().optional().default(""),
  comment: z.string().optional().default(""),
});
export type Column = z.infer<typeof ColumnSchema>;

export const PositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type Position = z.infer<typeof PositionSchema>;

export const TableSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1, "El nombre de la tabla es obligatorio"),
  color: TableColorSchema.default("blue"),
  viewMode: TableViewModeSchema.optional().default("all"),
  position: PositionSchema,
  columns: z.array(ColumnSchema),
  comment: z.string().optional().default(""),
});
export type Table = z.infer<typeof TableSchema>;

/**
 * Relation between two columns:
 * - sourceTableId / sourceColumnId = Parent / Referenced column (side "1", typically PK)
 * - targetTableId / targetColumnId = Child / Foreign Key column (side "N" or "1")
 */
export const RelationSchema = z.object({
  id: z.string().min(1),
  name: z.string().optional().default(""),
  sourceTableId: z.string().min(1),
  sourceColumnId: z.string().min(1),
  targetTableId: z.string().min(1),
  targetColumnId: z.string().min(1),
  cardinality: CardinalitySchema.default("1:N"),
  onDelete: ReferentialActionSchema.default("NO ACTION"),
  onUpdate: ReferentialActionSchema.default("NO ACTION"),
});
export type Relation = z.infer<typeof RelationSchema>;

export const DatabaseProjectSchema = z.object({
  id: z.string().min(1).optional(),
  version: z.literal(1).default(1),
  projectName: z.string().min(1).default("Mi Base de Datos"),
  dialect: SqlDialectSchema.default("postgresql"),
  tables: z.array(TableSchema),
  relations: z.array(RelationSchema),
  updatedAt: z.number().optional(),
});
export type DatabaseProject = z.infer<typeof DatabaseProjectSchema>;

export interface StoredProject {
  id: string;
  projectName: string;
  dialect: SqlDialect;
  tables: Table[];
  relations: Relation[];
  updatedAt: number;
}

export const COMMON_COLUMN_TYPES: Record<SqlDialect, string[]> = {
  postgresql: [
    "uuid",
    "serial",
    "bigserial",
    "integer",
    "bigint",
    "smallint",
    "varchar(255)",
    "varchar(100)",
    "text",
    "boolean",
    "timestamp",
    "timestamptz",
    "date",
    "numeric(10,2)",
    "real",
    "jsonb",
  ],
  mysql: [
    "int",
    "bigint",
    "tinyint(1)",
    "varchar(255)",
    "varchar(100)",
    "text",
    "boolean",
    "datetime",
    "timestamp",
    "date",
    "decimal(10,2)",
    "float",
    "json",
    "char(36)",
  ],
  sqlite: ["INTEGER", "TEXT", "REAL", "NUMERIC", "BLOB"],
};

export const TABLE_COLOR_MAP: Record<
  TableColor,
  { headerBg: string; border: string; badge: string; dot: string; label: string }
> = {
  slate: {
    headerBg: "bg-slate-700 text-white dark:bg-slate-800",
    border: "border-slate-500/40",
    badge: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
    dot: "#64748b",
    label: "Gris",
  },
  blue: {
    headerBg: "bg-blue-600 text-white dark:bg-blue-700",
    border: "border-blue-500/40",
    badge: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    dot: "#2563eb",
    label: "Azul",
  },
  emerald: {
    headerBg: "bg-emerald-600 text-white dark:bg-emerald-700",
    border: "border-emerald-500/40",
    badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    dot: "#059669",
    label: "Verde",
  },
  violet: {
    headerBg: "bg-violet-600 text-white dark:bg-violet-700",
    border: "border-violet-500/40",
    badge: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
    dot: "#7c3aed",
    label: "Violeta",
  },
  amber: {
    headerBg: "bg-amber-600 text-white dark:bg-amber-700",
    border: "border-amber-500/40",
    badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
    dot: "#d97706",
    label: "Ámbar",
  },
  rose: {
    headerBg: "bg-rose-600 text-white dark:bg-rose-700",
    border: "border-rose-500/40",
    badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    dot: "#e11d48",
    label: "Rosa",
  },
  cyan: {
    headerBg: "bg-cyan-600 text-white dark:bg-cyan-700",
    border: "border-cyan-500/40",
    badge: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
    dot: "#0891b2",
    label: "Cian",
  },
  orange: {
    headerBg: "bg-orange-600 text-white dark:bg-orange-700",
    border: "border-orange-500/40",
    badge: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
    dot: "#ea580c",
    label: "Naranja",
  },
};
