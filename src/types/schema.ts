import { z } from "zod";

export const SqlDialectSchema = z.enum(["postgresql", "mysql", "sqlite"]);
export type SqlDialect = z.infer<typeof SqlDialectSchema>;

/**
 * Supports preset keys ("blue", "emerald", "indigo", etc.) as well as
 * any custom hex color ("#ff5733").
 */
export const TableColorSchema = z.string().min(1).default("blue");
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

export interface PresetColorDef {
  key: string;
  hex: string;
  label: string;
}

export const PRESET_TABLE_COLORS: PresetColorDef[] = [
  { key: "slate", hex: "#475569", label: "Gris Pizarra" },
  { key: "zinc", hex: "#3f3f46", label: "Grafito" },
  { key: "red", hex: "#dc2626", label: "Rojo" },
  { key: "rose", hex: "#e11d48", label: "Rosa Intenso" },
  { key: "pink", hex: "#db2777", label: "Rosa" },
  { key: "fuchsia", hex: "#c026d3", label: "Fucsia" },
  { key: "purple", hex: "#9333ea", label: "Púrpura" },
  { key: "violet", hex: "#7c3aed", label: "Violeta" },
  { key: "indigo", hex: "#4f46e5", label: "Índigo" },
  { key: "blue", hex: "#2563eb", label: "Azul" },
  { key: "sky", hex: "#0284c7", label: "Celeste" },
  { key: "cyan", hex: "#0891b2", label: "Cian" },
  { key: "teal", hex: "#0d9488", label: "Turquesa" },
  { key: "emerald", hex: "#059669", label: "Esmeralda" },
  { key: "green", hex: "#16a34a", label: "Verde" },
  { key: "lime", hex: "#65a30d", label: "Lima" },
  { key: "amber", hex: "#d97706", label: "Ámbar" },
  { key: "orange", hex: "#ea580c", label: "Naranja" },
];

export const TABLE_COLOR_MAP: Record<string, { hex: string; dot: string; label: string }> =
  Object.fromEntries(
    PRESET_TABLE_COLORS.map((c) => [
      c.key,
      { hex: c.hex, dot: c.hex, label: c.label },
    ])
  );

function isLightHex(hex: string): boolean {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.65;
}

export function resolveTableColor(color: string | undefined): {
  hex: string;
  textColor: string;
  isLightBg: boolean;
  label: string;
  isCustom: boolean;
} {
  if (color && TABLE_COLOR_MAP[color]) {
    const preset = TABLE_COLOR_MAP[color];
    const light = isLightHex(preset.hex);
    return {
      hex: preset.hex,
      textColor: light ? "#0f172a" : "#ffffff",
      isLightBg: light,
      label: preset.label,
      isCustom: false,
    };
  }

  if (color && /^#[0-9a-fA-F]{6}$/.test(color.trim())) {
    const hex = color.trim();
    const light = isLightHex(hex);
    return {
      hex,
      textColor: light ? "#0f172a" : "#ffffff",
      isLightBg: light,
      label: `Personalizado (${hex.toUpperCase()})`,
      isCustom: true,
    };
  }

  return {
    hex: "#2563eb",
    textColor: "#ffffff",
    isLightBg: false,
    label: "Azul",
    isCustom: false,
  };
}
