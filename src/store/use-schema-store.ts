import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import {
  Cardinality,
  Column,
  DatabaseProject,
  DatabaseProjectSchema,
  Position,
  Relation,
  SqlDialect,
  StoredProject,
  Table,
  TableColor,
  TableViewMode,
} from "@/types/schema";
import { SAMPLE_PROJECT } from "@/lib/sample-data";
import { generateSqlFromSchema } from "@/lib/sql/generator";
import { parseSqlToSchema } from "@/lib/sql/parser";
import { computeAutoLayout } from "@/lib/layout/auto-layout";

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

const COLORS: TableColor[] = [
  "blue",
  "emerald",
  "violet",
  "amber",
  "rose",
  "cyan",
  "indigo",
  "teal",
  "orange",
  "pink",
  "sky",
  "slate",
];

const VIEW_MODE_ORDER: TableViewMode[] = ["all", "keys", "header"];

interface HistorySnapshot {
  tables: Table[];
  relations: Relation[];
}

export type AppTheme = "light" | "dark";

interface SchemaState {
  // Multi-project state
  projects: StoredProject[];
  activeProjectId: string;

  // Active project live fields
  projectName: string;
  dialect: SqlDialect;
  tables: Table[];
  relations: Relation[];
  sqlCode: string;
  sqlErrors: string[];
  sqlDirty: boolean;

  // UI & Theme state
  theme: AppTheme;
  selectedTableId: string | null;
  selectedRelationId: string | null;
  searchQuery: string;
  focusMode: boolean;
  activeSideTab: "sql" | "inspector";
  sidePanelOpen: boolean;

  // History (per active project session)
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  // Theme actions
  setTheme: (theme: AppTheme) => void;
  toggleTheme: () => void;

  // Multi-project actions
  createProject: (opts: {
    name: string;
    dialect: SqlDialect;
    template: "blank" | "sample";
  }) => string;
  switchProject: (projectId: string) => void;
  renameProject: (projectId: string, name: string) => void;
  duplicateProject: (projectId: string) => string;
  deleteProject: (projectId: string) => void;
  importAsNewProject: (
    rawContent: string,
    fileName: string
  ) => { ok: boolean; error?: string };

  // Active project settings & UI selection
  setProjectName: (name: string) => void;
  setDialect: (dialect: SqlDialect) => void;
  setSearchQuery: (query: string) => void;
  setFocusMode: (enabled: boolean) => void;
  setActiveSideTab: (tab: "sql" | "inspector") => void;
  setSidePanelOpen: (open: boolean) => void;
  selectTable: (tableId: string | null, openInspector?: boolean) => void;
  selectRelation: (relationId: string | null) => void;

  // Table CRUD & Accordion
  addTable: (position?: Position) => string;
  updateTable: (
    tableId: string,
    patch: Partial<Pick<Table, "name" | "color" | "comment" | "viewMode">>
  ) => void;
  previewTableColor: (tableId: string, color: string) => void;
  commitTableColor: (tableId: string, color: string, previousColor?: string) => void;
  cycleTableViewMode: (tableId: string) => void;
  setAllTablesViewMode: (viewMode: TableViewMode) => void;
  updateTablePosition: (tableId: string, position: Position) => void;
  updateMultipleTablePositions: (
    updates: Array<{ id: string; position: Position }>
  ) => void;
  duplicateTable: (tableId: string) => void;
  deleteTable: (tableId: string) => void;
  deleteTables: (tableIds: string[]) => void;

  // Column CRUD
  addColumn: (tableId: string) => void;
  updateColumn: (
    tableId: string,
    columnId: string,
    patch: Partial<Omit<Column, "id">>
  ) => void;
  moveColumn: (
    tableId: string,
    columnId: string,
    direction: "up" | "down"
  ) => void;
  reorderColumn: (
    tableId: string,
    fromIndex: number,
    toIndex: number
  ) => void;
  deleteColumn: (tableId: string, columnId: string) => void;

  // Relation CRUD
  addRelation: (params: {
    sourceTableId: string;
    sourceColumnId: string;
    targetTableId: string;
    targetColumnId: string;
  }) => void;
  updateRelation: (
    relationId: string,
    patch: Partial<
      Pick<Relation, "cardinality" | "onDelete" | "onUpdate" | "name">
    >
  ) => void;
  deleteRelation: (relationId: string) => void;

  // SQL Sync & Layout
  setSqlCodeDraft: (code: string) => void;
  applySqlToDiagram: (customCode?: string) => boolean;
  regenerateSqlFromDiagram: () => void;
  autoLayout: (direction?: "LR" | "TB") => void;

  // History & Import/Export
  undo: () => void;
  redo: () => void;
  loadSampleProject: () => void;
  clearWorkspace: () => void;
  importProjectJson: (rawJson: string) => { ok: boolean; error?: string };
  exportProjectJson: () => string;
}

function pushHistory(state: SchemaState): Partial<SchemaState> {
  const snapshot: HistorySnapshot = {
    tables: structuredClone(state.tables),
    relations: structuredClone(state.relations),
  };
  return {
    past: [...state.past.slice(-29), snapshot],
    future: [],
  };
}

/**
 * Debounced localStorage adapter so synchronous JSON serialization never blocks
 * 60fps canvas dragging or live color-picker scrubbing.
 */
const debouncedLocalStorage: StateStorage = (() => {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let pendingEntry: { name: string; value: string } | null = null;

  if (typeof window !== "undefined") {
    window.addEventListener("beforeunload", () => {
      if (pendingEntry) {
        localStorage.setItem(pendingEntry.name, pendingEntry.value);
        pendingEntry = null;
      }
    });
  }

  return {
    getItem: (name) => {
      if (typeof window === "undefined") return null;
      return localStorage.getItem(name);
    },
    setItem: (name, value) => {
      if (typeof window === "undefined") return;
      pendingEntry = { name, value };
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        if (pendingEntry) {
          localStorage.setItem(pendingEntry.name, pendingEntry.value);
          pendingEntry = null;
        }
        timeoutId = null;
      }, 250);
    },
    removeItem: (name) => {
      if (typeof window === "undefined") return;
      if (timeoutId) clearTimeout(timeoutId);
      pendingEntry = null;
      localStorage.removeItem(name);
    },
  };
})();

function syncProjectList(
  projects: StoredProject[],
  activeProjectId: string,
  patch: Partial<Omit<StoredProject, "id" | "updatedAt">>
): StoredProject[] {
  const now = Date.now();
  const exists = projects.some((p) => p.id === activeProjectId);
  if (!exists) return projects;
  return projects.map((p) =>
    p.id === activeProjectId ? { ...p, ...patch, updatedAt: now } : p
  );
}

const defaultProjectId = "proj_default_sample";
const initialProject: StoredProject = {
  id: defaultProjectId,
  projectName: SAMPLE_PROJECT.projectName,
  dialect: SAMPLE_PROJECT.dialect,
  tables: structuredClone(SAMPLE_PROJECT.tables),
  relations: structuredClone(SAMPLE_PROJECT.relations),
  updatedAt: Date.now(),
};

const initialSql = generateSqlFromSchema(
  initialProject.tables,
  initialProject.relations,
  initialProject.dialect,
  initialProject.projectName
);

export const useSchemaStore = create<SchemaState>()(
  persist(
    (set, get) => ({
      projects: [initialProject],
      activeProjectId: defaultProjectId,

      projectName: initialProject.projectName,
      dialect: initialProject.dialect,
      tables: initialProject.tables,
      relations: initialProject.relations,
      sqlCode: initialSql,
      sqlErrors: [],
      sqlDirty: false,

      theme: "light",
      selectedTableId: null,
      selectedRelationId: null,
      searchQuery: "",
      focusMode: true,
      activeSideTab: "sql",
      sidePanelOpen: true,

      past: [],
      future: [],

      setTheme: (theme) => {
        if (typeof document !== "undefined") {
          document.documentElement.classList.toggle("dark", theme === "dark");
          document.documentElement.classList.toggle("light", theme === "light");
        }
        set({ theme });
      },

      toggleTheme: () => {
        const next: AppTheme = get().theme === "dark" ? "light" : "dark";
        if (typeof document !== "undefined") {
          document.documentElement.classList.toggle("dark", next === "dark");
          document.documentElement.classList.toggle("light", next === "light");
        }
        set({ theme: next });
      },

      createProject: ({ name, dialect, template }) => {
        const state = get();
        const trimmedName = name.trim() || `Proyecto ${state.projects.length + 1}`;
        const id = uid("proj");

        let tables: Table[] = [];
        let relations: Relation[] = [];

        if (template === "sample") {
          // Clone sample with fresh IDs so projects stay independent
          const idMap = new Map<string, string>();
          tables = structuredClone(SAMPLE_PROJECT.tables).map((t) => {
            const newTId = uid("tbl");
            idMap.set(t.id, newTId);
            const cols = t.columns.map((c) => {
              const newCId = uid("col");
              idMap.set(c.id, newCId);
              return { ...c, id: newCId };
            });
            return { ...t, id: newTId, viewMode: "all" as const, columns: cols };
          });
          relations = structuredClone(SAMPLE_PROJECT.relations).map((r) => ({
            ...r,
            id: uid("rel"),
            sourceTableId: idMap.get(r.sourceTableId) ?? r.sourceTableId,
            sourceColumnId: idMap.get(r.sourceColumnId) ?? r.sourceColumnId,
            targetTableId: idMap.get(r.targetTableId) ?? r.targetTableId,
            targetColumnId: idMap.get(r.targetColumnId) ?? r.targetColumnId,
          }));
          tables = computeAutoLayout(tables, relations, "LR");
        }

        const newProj: StoredProject = {
          id,
          projectName: trimmedName,
          dialect,
          tables,
          relations,
          updatedAt: Date.now(),
        };

        // Ensure current project's latest state is saved before switching
        const updatedExisting = syncProjectList(
          state.projects,
          state.activeProjectId,
          {
            projectName: state.projectName,
            dialect: state.dialect,
            tables: state.tables,
            relations: state.relations,
          }
        );

        set({
          projects: [newProj, ...updatedExisting],
          activeProjectId: id,
          projectName: newProj.projectName,
          dialect: newProj.dialect,
          tables: newProj.tables,
          relations: newProj.relations,
          sqlCode: generateSqlFromSchema(
            newProj.tables,
            newProj.relations,
            newProj.dialect,
            newProj.projectName
          ),
          sqlDirty: false,
          sqlErrors: [],
          selectedTableId: null,
          selectedRelationId: null,
          past: [],
          future: [],
        });

        return id;
      },

      switchProject: (projectId) => {
        const state = get();
        if (projectId === state.activeProjectId) return;
        const target = state.projects.find((p) => p.id === projectId);
        if (!target) return;

        const savedProjects = syncProjectList(
          state.projects,
          state.activeProjectId,
          {
            projectName: state.projectName,
            dialect: state.dialect,
            tables: state.tables,
            relations: state.relations,
          }
        );

        set({
          projects: savedProjects,
          activeProjectId: target.id,
          projectName: target.projectName,
          dialect: target.dialect,
          tables: structuredClone(target.tables),
          relations: structuredClone(target.relations),
          sqlCode: generateSqlFromSchema(
            target.tables,
            target.relations,
            target.dialect,
            target.projectName
          ),
          sqlDirty: false,
          sqlErrors: [],
          selectedTableId: null,
          selectedRelationId: null,
          searchQuery: "",
          past: [],
          future: [],
        });
      },

      renameProject: (projectId, name) =>
        set((state) => {
          const clean = name.trim() || "Sin título";
          const nextProjects = state.projects.map((p) =>
            p.id === projectId
              ? { ...p, projectName: clean, updatedAt: Date.now() }
              : p
          );
          if (projectId === state.activeProjectId) {
            return {
              projects: nextProjects,
              projectName: clean,
              sqlCode: generateSqlFromSchema(
                state.tables,
                state.relations,
                state.dialect,
                clean
              ),
              sqlDirty: false,
            };
          }
          return { projects: nextProjects };
        }),

      duplicateProject: (projectId) => {
        const state = get();
        const savedProjects = syncProjectList(
          state.projects,
          state.activeProjectId,
          {
            projectName: state.projectName,
            dialect: state.dialect,
            tables: state.tables,
            relations: state.relations,
          }
        );
        const source = savedProjects.find((p) => p.id === projectId);
        if (!source) return state.activeProjectId;

        const newId = uid("proj");
        const copy: StoredProject = {
          id: newId,
          projectName: `${source.projectName} (Copia)`,
          dialect: source.dialect,
          tables: structuredClone(source.tables),
          relations: structuredClone(source.relations),
          updatedAt: Date.now(),
        };

        set({
          projects: [copy, ...savedProjects],
          activeProjectId: copy.id,
          projectName: copy.projectName,
          dialect: copy.dialect,
          tables: structuredClone(copy.tables),
          relations: structuredClone(copy.relations),
          sqlCode: generateSqlFromSchema(
            copy.tables,
            copy.relations,
            copy.dialect,
            copy.projectName
          ),
          sqlDirty: false,
          sqlErrors: [],
          selectedTableId: null,
          selectedRelationId: null,
          past: [],
          future: [],
        });
        return newId;
      },

      deleteProject: (projectId) => {
        const state = get();
        const remaining = state.projects.filter((p) => p.id !== projectId);

        if (remaining.length === 0) {
          const blankId = uid("proj");
          const blank: StoredProject = {
            id: blankId,
            projectName: "Nuevo Proyecto",
            dialect: "postgresql",
            tables: [],
            relations: [],
            updatedAt: Date.now(),
          };
          set({
            projects: [blank],
            activeProjectId: blank.id,
            projectName: blank.projectName,
            dialect: blank.dialect,
            tables: [],
            relations: [],
            sqlCode: generateSqlFromSchema(
              [],
              [],
              blank.dialect,
              blank.projectName
            ),
            sqlDirty: false,
            sqlErrors: [],
            selectedTableId: null,
            selectedRelationId: null,
            past: [],
            future: [],
          });
          return;
        }

        if (projectId === state.activeProjectId) {
          const nextActive = remaining[0];
          set({
            projects: remaining,
            activeProjectId: nextActive.id,
            projectName: nextActive.projectName,
            dialect: nextActive.dialect,
            tables: structuredClone(nextActive.tables),
            relations: structuredClone(nextActive.relations),
            sqlCode: generateSqlFromSchema(
              nextActive.tables,
              nextActive.relations,
              nextActive.dialect,
              nextActive.projectName
            ),
            sqlDirty: false,
            sqlErrors: [],
            selectedTableId: null,
            selectedRelationId: null,
            past: [],
            future: [],
          });
        } else {
          set({ projects: remaining });
        }
      },

      importAsNewProject: (rawContent, fileName) => {
        const state = get();
        const savedProjects = syncProjectList(
          state.projects,
          state.activeProjectId,
          {
            projectName: state.projectName,
            dialect: state.dialect,
            tables: state.tables,
            relations: state.relations,
          }
        );

        const baseFileName =
          fileName.replace(/\.(json|sql|txt)$/i, "").trim() ||
          "Proyecto Importado";

        if (fileName.toLowerCase().endsWith(".json")) {
          try {
            const raw = JSON.parse(rawContent);
            const parsed = DatabaseProjectSchema.safeParse(raw);
            if (!parsed.success) {
              return {
                ok: false,
                error:
                  parsed.error.issues[0]?.message || "Formato JSON inválido",
              };
            }
            const data = parsed.data;
            const newId = uid("proj");
            const newProj: StoredProject = {
              id: newId,
              projectName: data.projectName || baseFileName,
              dialect: data.dialect,
              tables: data.tables,
              relations: data.relations,
              updatedAt: Date.now(),
            };
            set({
              projects: [newProj, ...savedProjects],
              activeProjectId: newId,
              projectName: newProj.projectName,
              dialect: newProj.dialect,
              tables: structuredClone(newProj.tables),
              relations: structuredClone(newProj.relations),
              sqlCode: generateSqlFromSchema(
                newProj.tables,
                newProj.relations,
                newProj.dialect,
                newProj.projectName
              ),
              sqlDirty: false,
              sqlErrors: [],
              selectedTableId: null,
              selectedRelationId: null,
              past: [],
              future: [],
            });
            return { ok: true };
          } catch {
            return { ok: false, error: "El archivo no es un JSON válido." };
          }
        }

        // Import SQL as new project
        const parsedSql = parseSqlToSchema(rawContent, [], []);
        const laidOutTables =
          parsedSql.tables.length > 0
            ? computeAutoLayout(parsedSql.tables, parsedSql.relations, "LR")
            : [];
        const newId = uid("proj");
        const newProj: StoredProject = {
          id: newId,
          projectName: baseFileName,
          dialect: state.dialect,
          tables: laidOutTables,
          relations: parsedSql.relations,
          updatedAt: Date.now(),
        };

        set({
          projects: [newProj, ...savedProjects],
          activeProjectId: newId,
          projectName: newProj.projectName,
          dialect: newProj.dialect,
          tables: laidOutTables,
          relations: parsedSql.relations,
          sqlCode: rawContent,
          sqlDirty: false,
          sqlErrors: parsedSql.errors,
          selectedTableId: null,
          selectedRelationId: null,
          past: [],
          future: [],
        });
        return { ok: true };
      },

      setProjectName: (projectName) =>
        set((state) => ({
          projectName,
          projects: syncProjectList(state.projects, state.activeProjectId, {
            projectName,
          }),
          sqlCode: generateSqlFromSchema(
            state.tables,
            state.relations,
            state.dialect,
            projectName
          ),
          sqlDirty: false,
        })),

      setDialect: (dialect) =>
        set((state) => ({
          dialect,
          projects: syncProjectList(state.projects, state.activeProjectId, {
            dialect,
          }),
          sqlCode: generateSqlFromSchema(
            state.tables,
            state.relations,
            dialect,
            state.projectName
          ),
          sqlDirty: false,
        })),

      setSearchQuery: (searchQuery) => set({ searchQuery }),
      setFocusMode: (focusMode) => set({ focusMode }),
      setActiveSideTab: (activeSideTab) =>
        set({ activeSideTab, sidePanelOpen: true }),
      setSidePanelOpen: (sidePanelOpen) => set({ sidePanelOpen }),

      selectTable: (tableId, openInspector = false) =>
        set((state) => ({
          selectedTableId: tableId,
          selectedRelationId: null,
          activeSideTab:
            openInspector && tableId ? "inspector" : state.activeSideTab,
          sidePanelOpen: openInspector && tableId ? true : state.sidePanelOpen,
        })),

      selectRelation: (relationId) =>
        set((state) => ({
          selectedRelationId: relationId,
          selectedTableId: null,
          activeSideTab: relationId ? "inspector" : state.activeSideTab,
          sidePanelOpen: relationId ? true : state.sidePanelOpen,
        })),

      addTable: (position) => {
        const state = get();
        const nextNum = state.tables.length + 1;
        let baseName = `nueva_tabla_${nextNum}`;
        let suffix = nextNum;
        while (
          state.tables.some(
            (t) => t.name.toLowerCase() === baseName.toLowerCase()
          )
        ) {
          suffix++;
          baseName = `nueva_tabla_${suffix}`;
        }

        const newTable: Table = {
          id: uid("tbl"),
          name: baseName,
          color: COLORS[state.tables.length % COLORS.length],
          viewMode: "all",
          position: position ?? {
            x: 120 + ((state.tables.length * 60) % 420),
            y: 100 + ((state.tables.length * 50) % 300),
          },
          comment: "",
          columns: [
            {
              id: uid("col"),
              name: "id",
              type:
                state.dialect === "mysql"
                  ? "int"
                  : state.dialect === "sqlite"
                  ? "INTEGER"
                  : "uuid",
              isPrimaryKey: true,
              isNullable: false,
              isUnique: true,
              defaultValue:
                state.dialect === "postgresql" ? "gen_random_uuid()" : "",
              comment: "",
            },
            {
              id: uid("col"),
              name: "created_at",
              type:
                state.dialect === "sqlite"
                  ? "TEXT"
                  : state.dialect === "mysql"
                  ? "timestamp"
                  : "timestamptz",
              isPrimaryKey: false,
              isNullable: false,
              isUnique: false,
              defaultValue:
                state.dialect === "sqlite" ? "CURRENT_TIMESTAMP" : "now()",
              comment: "",
            },
          ],
        };

        const nextTables = [...state.tables, newTable];
        set({
          ...pushHistory(state),
          tables: nextTables,
          projects: syncProjectList(state.projects, state.activeProjectId, {
            tables: nextTables,
          }),
          selectedTableId: newTable.id,
          selectedRelationId: null,
          activeSideTab: "inspector",
          sidePanelOpen: true,
          sqlCode: generateSqlFromSchema(
            nextTables,
            state.relations,
            state.dialect,
            state.projectName
          ),
          sqlDirty: false,
          sqlErrors: [],
        });
        return newTable.id;
      },

      updateTable: (tableId, patch) =>
        set((state) => {
          const nextTables = state.tables.map((t) =>
            t.id === tableId ? { ...t, ...patch } : t
          );
          const affectsSql =
            patch.name !== undefined || patch.comment !== undefined;
          return {
            ...pushHistory(state),
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
            ...(affectsSql
              ? {
                  sqlCode: generateSqlFromSchema(
                    nextTables,
                    state.relations,
                    state.dialect,
                    state.projectName
                  ),
                  sqlDirty: false,
                }
              : {}),
          };
        }),

      previewTableColor: (tableId, color) =>
        set((state) => {
          const current = state.tables.find((t) => t.id === tableId);
          if (!current || current.color.toLowerCase() === color.toLowerCase()) {
            return state;
          }
          return {
            tables: state.tables.map((t) =>
              t.id === tableId ? { ...t, color } : t
            ),
          };
        }),

      commitTableColor: (tableId, color, previousColor) =>
        set((state) => {
          const historyTables = previousColor
            ? state.tables.map((t) =>
                t.id === tableId ? { ...t, color: previousColor } : t
              )
            : state.tables;
          const snapshot: HistorySnapshot = {
            tables: structuredClone(historyTables),
            relations: structuredClone(state.relations),
          };
          const nextTables = state.tables.map((t) =>
            t.id === tableId ? { ...t, color } : t
          );
          return {
            past: [...state.past.slice(-29), snapshot],
            future: [],
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
          };
        }),

      cycleTableViewMode: (tableId) =>
        set((state) => {
          const nextTables = state.tables.map((t) => {
            if (t.id !== tableId) return t;
            const current = t.viewMode ?? "all";
            const nextIdx =
              (VIEW_MODE_ORDER.indexOf(current) + 1) % VIEW_MODE_ORDER.length;
            return { ...t, viewMode: VIEW_MODE_ORDER[nextIdx] };
          });
          return {
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
          };
        }),

      setAllTablesViewMode: (viewMode) =>
        set((state) => {
          const nextTables = state.tables.map((t) => ({ ...t, viewMode }));
          return {
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
          };
        }),

      updateTablePosition: (tableId, position) =>
        set((state) => {
          const nextTables = state.tables.map((t) =>
            t.id === tableId ? { ...t, position } : t
          );
          return {
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
          };
        }),

      updateMultipleTablePositions: (updates) =>
        set((state) => {
          if (updates.length === 0) return state;
          const posMap = new Map(updates.map((u) => [u.id, u.position]));
          const nextTables = state.tables.map((t) => {
            const newPos = posMap.get(t.id);
            return newPos ? { ...t, position: newPos } : t;
          });
          return {
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
          };
        }),

      duplicateTable: (tableId) =>
        set((state) => {
          const source = state.tables.find((t) => t.id === tableId);
          if (!source) return state;

          const copy: Table = {
            ...structuredClone(source),
            id: uid("tbl"),
            name: `${source.name}_copy`,
            position: {
              x: source.position.x + 50,
              y: source.position.y + 50,
            },
            columns: source.columns.map((c) => ({
              ...c,
              id: uid("col"),
            })),
          };
          const nextTables = [...state.tables, copy];
          return {
            ...pushHistory(state),
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
            selectedTableId: copy.id,
            sqlCode: generateSqlFromSchema(
              nextTables,
              state.relations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      deleteTable: (tableId) =>
        set((state) => {
          const nextTables = state.tables.filter((t) => t.id !== tableId);
          const nextRelations = state.relations.filter(
            (r) => r.sourceTableId !== tableId && r.targetTableId !== tableId
          );
          return {
            ...pushHistory(state),
            tables: nextTables,
            relations: nextRelations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
              relations: nextRelations,
            }),
            selectedTableId:
              state.selectedTableId === tableId ? null : state.selectedTableId,
            sqlCode: generateSqlFromSchema(
              nextTables,
              nextRelations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      deleteTables: (tableIds) =>
        set((state) => {
          if (tableIds.length === 0) return state;
          const delSet = new Set(tableIds);
          const nextTables = state.tables.filter((t) => !delSet.has(t.id));
          const nextRelations = state.relations.filter(
            (r) => !delSet.has(r.sourceTableId) && !delSet.has(r.targetTableId)
          );
          return {
            ...pushHistory(state),
            tables: nextTables,
            relations: nextRelations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
              relations: nextRelations,
            }),
            selectedTableId:
              state.selectedTableId && delSet.has(state.selectedTableId)
                ? null
                : state.selectedTableId,
            sqlCode: generateSqlFromSchema(
              nextTables,
              nextRelations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      addColumn: (tableId) =>
        set((state) => {
          const nextTables = state.tables.map((t) => {
            if (t.id !== tableId) return t;
            const idx = t.columns.length + 1;
            const newCol: Column = {
              id: uid("col"),
              name: `campo_${idx}`,
              type: state.dialect === "sqlite" ? "TEXT" : "varchar(255)",
              isPrimaryKey: false,
              isNullable: true,
              isUnique: false,
              defaultValue: "",
              comment: "",
            };
            return { ...t, columns: [...t.columns, newCol] };
          });
          return {
            ...pushHistory(state),
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
            sqlCode: generateSqlFromSchema(
              nextTables,
              state.relations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      updateColumn: (tableId, columnId, patch) =>
        set((state) => {
          const nextTables = state.tables.map((t) => {
            if (t.id !== tableId) return t;
            return {
              ...t,
              columns: t.columns.map((c) => {
                if (c.id !== columnId) return c;
                const updated = { ...c, ...patch };
                if (updated.isPrimaryKey) {
                  updated.isNullable = false;
                }
                return updated;
              }),
            };
          });
          return {
            ...pushHistory(state),
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
            sqlCode: generateSqlFromSchema(
              nextTables,
              state.relations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      moveColumn: (tableId, columnId, direction) =>
        set((state) => {
          const nextTables = state.tables.map((t) => {
            if (t.id !== tableId) return t;
            const idx = t.columns.findIndex((c) => c.id === columnId);
            if (idx === -1) return t;
            const targetIdx = direction === "up" ? idx - 1 : idx + 1;
            if (targetIdx < 0 || targetIdx >= t.columns.length) return t;
            const cols = [...t.columns];
            const [moved] = cols.splice(idx, 1);
            cols.splice(targetIdx, 0, moved);
            return { ...t, columns: cols };
          });
          return {
            ...pushHistory(state),
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
            sqlCode: generateSqlFromSchema(
              nextTables,
              state.relations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      reorderColumn: (tableId, fromIndex, toIndex) =>
        set((state) => {
          if (fromIndex === toIndex) return state;
          const nextTables = state.tables.map((t) => {
            if (t.id !== tableId) return t;
            if (
              fromIndex < 0 ||
              fromIndex >= t.columns.length ||
              toIndex < 0 ||
              toIndex >= t.columns.length
            ) {
              return t;
            }
            const cols = [...t.columns];
            const [moved] = cols.splice(fromIndex, 1);
            cols.splice(toIndex, 0, moved);
            return { ...t, columns: cols };
          });
          return {
            ...pushHistory(state),
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
            sqlCode: generateSqlFromSchema(
              nextTables,
              state.relations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      deleteColumn: (tableId, columnId) =>
        set((state) => {
          const nextTables = state.tables.map((t) =>
            t.id === tableId
              ? { ...t, columns: t.columns.filter((c) => c.id !== columnId) }
              : t
          );
          const nextRelations = state.relations.filter(
            (r) =>
              !(
                (r.sourceTableId === tableId && r.sourceColumnId === columnId) ||
                (r.targetTableId === tableId && r.targetColumnId === columnId)
              )
          );
          return {
            ...pushHistory(state),
            tables: nextTables,
            relations: nextRelations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
              relations: nextRelations,
            }),
            sqlCode: generateSqlFromSchema(
              nextTables,
              nextRelations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      addRelation: ({
        sourceTableId,
        sourceColumnId,
        targetTableId,
        targetColumnId,
      }) =>
        set((state) => {
          const srcTable = state.tables.find((t) => t.id === sourceTableId);
          const tgtTable = state.tables.find((t) => t.id === targetTableId);
          if (!srcTable || !tgtTable) return state;

          // Resolve "__table__" handle (when dragging from/to a collapsed header-only table)
          const resolvedSrcCol =
            sourceColumnId === "__table__"
              ? srcTable.columns.find((c) => c.isPrimaryKey) ??
                srcTable.columns[0]
              : srcTable.columns.find((c) => c.id === sourceColumnId);

          const resolvedTgtCol =
            targetColumnId === "__table__"
              ? tgtTable.columns.find((c) => !c.isPrimaryKey) ??
                tgtTable.columns[0]
              : tgtTable.columns.find((c) => c.id === targetColumnId);

          if (!resolvedSrcCol || !resolvedTgtCol) return state;

          if (
            srcTable.id === tgtTable.id &&
            resolvedSrcCol.id === resolvedTgtCol.id
          ) {
            return state;
          }

          let parentTable = srcTable;
          let parentCol = resolvedSrcCol;
          let childTable = tgtTable;
          let childCol = resolvedTgtCol;

          if (!resolvedSrcCol.isPrimaryKey && resolvedTgtCol.isPrimaryKey) {
            parentTable = tgtTable;
            parentCol = resolvedTgtCol;
            childTable = srcTable;
            childCol = resolvedSrcCol;
          }

          const exists = state.relations.some(
            (r) =>
              r.sourceTableId === parentTable.id &&
              r.sourceColumnId === parentCol.id &&
              r.targetTableId === childTable.id &&
              r.targetColumnId === childCol.id
          );
          if (exists) return state;

          const cardinality: Cardinality =
            childCol.isUnique || childCol.isPrimaryKey ? "1:1" : "1:N";

          const newRel: Relation = {
            id: uid("rel"),
            name: `fk_${childTable.name}_${childCol.name}`,
            sourceTableId: parentTable.id,
            sourceColumnId: parentCol.id,
            targetTableId: childTable.id,
            targetColumnId: childCol.id,
            cardinality,
            onDelete: "NO ACTION",
            onUpdate: "NO ACTION",
          };

          const nextRelations = [...state.relations, newRel];
          return {
            ...pushHistory(state),
            relations: nextRelations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              relations: nextRelations,
            }),
            selectedRelationId: newRel.id,
            selectedTableId: null,
            sqlCode: generateSqlFromSchema(
              state.tables,
              nextRelations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      updateRelation: (relationId, patch) =>
        set((state) => {
          const nextRelations = state.relations.map((r) =>
            r.id === relationId ? { ...r, ...patch } : r
          );
          return {
            ...pushHistory(state),
            relations: nextRelations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              relations: nextRelations,
            }),
            sqlCode: generateSqlFromSchema(
              state.tables,
              nextRelations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      deleteRelation: (relationId) =>
        set((state) => {
          const nextRelations = state.relations.filter(
            (r) => r.id !== relationId
          );
          return {
            ...pushHistory(state),
            relations: nextRelations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              relations: nextRelations,
            }),
            selectedRelationId:
              state.selectedRelationId === relationId
                ? null
                : state.selectedRelationId,
            sqlCode: generateSqlFromSchema(
              state.tables,
              nextRelations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
          };
        }),

      setSqlCodeDraft: (sqlCode) => set({ sqlCode, sqlDirty: true }),

      applySqlToDiagram: (customCode) => {
        const state = get();
        const codeToParse = customCode ?? state.sqlCode;
        const parsed = parseSqlToSchema(
          codeToParse,
          state.tables,
          state.relations
        );

        let finalTables = parsed.tables;
        if (parsed.hasNewUnpositionedTables && finalTables.length > 0) {
          finalTables = computeAutoLayout(
            finalTables,
            parsed.relations,
            "LR"
          );
        }

        set({
          ...pushHistory(state),
          tables: finalTables,
          relations: parsed.relations,
          projects: syncProjectList(state.projects, state.activeProjectId, {
            tables: finalTables,
            relations: parsed.relations,
          }),
          sqlErrors: parsed.errors,
          sqlDirty: false,
          sqlCode: codeToParse,
        });

        return parsed.errors.length === 0;
      },

      regenerateSqlFromDiagram: () =>
        set((state) => ({
          sqlCode: generateSqlFromSchema(
            state.tables,
            state.relations,
            state.dialect,
            state.projectName
          ),
          sqlDirty: false,
          sqlErrors: [],
        })),

      autoLayout: (direction = "LR") =>
        set((state) => {
          const nextTables = computeAutoLayout(
            state.tables,
            state.relations,
            direction
          );
          return {
            ...pushHistory(state),
            tables: nextTables,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: nextTables,
            }),
          };
        }),

      undo: () =>
        set((state) => {
          if (state.past.length === 0) return state;
          const previous = state.past[state.past.length - 1];
          const newPast = state.past.slice(0, -1);
          const currentSnapshot: HistorySnapshot = {
            tables: structuredClone(state.tables),
            relations: structuredClone(state.relations),
          };
          return {
            past: newPast,
            future: [currentSnapshot, ...state.future.slice(0, 29)],
            tables: previous.tables,
            relations: previous.relations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: previous.tables,
              relations: previous.relations,
            }),
            sqlCode: generateSqlFromSchema(
              previous.tables,
              previous.relations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
            sqlErrors: [],
          };
        }),

      redo: () =>
        set((state) => {
          if (state.future.length === 0) return state;
          const next = state.future[0];
          const newFuture = state.future.slice(1);
          const currentSnapshot: HistorySnapshot = {
            tables: structuredClone(state.tables),
            relations: structuredClone(state.relations),
          };
          return {
            past: [...state.past.slice(-29), currentSnapshot],
            future: newFuture,
            tables: next.tables,
            relations: next.relations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              tables: next.tables,
              relations: next.relations,
            }),
            sqlCode: generateSqlFromSchema(
              next.tables,
              next.relations,
              state.dialect,
              state.projectName
            ),
            sqlDirty: false,
            sqlErrors: [],
          };
        }),

      loadSampleProject: () => {
        const state = get();
        const tables = computeAutoLayout(
          structuredClone(SAMPLE_PROJECT.tables),
          SAMPLE_PROJECT.relations,
          "LR"
        );
        const relations = structuredClone(SAMPLE_PROJECT.relations);
        set({
          ...pushHistory(state),
          tables,
          relations,
          projects: syncProjectList(state.projects, state.activeProjectId, {
            tables,
            relations,
          }),
          selectedTableId: null,
          selectedRelationId: null,
          sqlCode: generateSqlFromSchema(
            tables,
            relations,
            state.dialect,
            state.projectName
          ),
          sqlDirty: false,
          sqlErrors: [],
        });
      },

      clearWorkspace: () => {
        const state = get();
        set({
          ...pushHistory(state),
          tables: [],
          relations: [],
          projects: syncProjectList(state.projects, state.activeProjectId, {
            tables: [],
            relations: [],
          }),
          selectedTableId: null,
          selectedRelationId: null,
          sqlCode: generateSqlFromSchema(
            [],
            [],
            state.dialect,
            state.projectName
          ),
          sqlDirty: false,
          sqlErrors: [],
        });
      },

      importProjectJson: (rawJson) => {
        try {
          const raw = JSON.parse(rawJson);
          const parsed = DatabaseProjectSchema.safeParse(raw);
          if (!parsed.success) {
            return {
              ok: false,
              error: parsed.error.issues[0]?.message || "Formato JSON inválido",
            };
          }
          const data = parsed.data;
          const state = get();
          set({
            ...pushHistory(state),
            projectName: data.projectName,
            dialect: data.dialect,
            tables: data.tables,
            relations: data.relations,
            projects: syncProjectList(state.projects, state.activeProjectId, {
              projectName: data.projectName,
              dialect: data.dialect,
              tables: data.tables,
              relations: data.relations,
            }),
            selectedTableId: null,
            selectedRelationId: null,
            sqlCode: generateSqlFromSchema(
              data.tables,
              data.relations,
              data.dialect,
              data.projectName
            ),
            sqlDirty: false,
            sqlErrors: [],
          });
          return { ok: true };
        } catch {
          return { ok: false, error: "El archivo no es un JSON válido." };
        }
      },

      exportProjectJson: () => {
        const state = get();
        const payload: DatabaseProject = {
          id: state.activeProjectId,
          version: 1,
          projectName: state.projectName,
          dialect: state.dialect,
          tables: state.tables,
          relations: state.relations,
          updatedAt: Date.now(),
        };
        return JSON.stringify(payload, null, 2);
      },
    }),
    {
      name: "db-diagram-storage-v1",
      version: 2,
      storage: createJSONStorage(() => debouncedLocalStorage),
      migrate: (persistedState: unknown, version: number) => {
        const prev = (persistedState ?? {}) as Partial<SchemaState>;
        if (version < 2) {
          const migratedTables = (prev.tables ?? SAMPLE_PROJECT.tables).map(
            (t) => ({
              ...t,
              viewMode: (t.viewMode ?? "all") as TableViewMode,
            })
          );
          const migratedRelations = prev.relations ?? SAMPLE_PROJECT.relations;
          const migratedName = prev.projectName ?? SAMPLE_PROJECT.projectName;
          const migratedDialect = prev.dialect ?? SAMPLE_PROJECT.dialect;
          const migratedId = "proj_migrated_v1";

          const migratedProject: StoredProject = {
            id: migratedId,
            projectName: migratedName,
            dialect: migratedDialect,
            tables: migratedTables,
            relations: migratedRelations,
            updatedAt: Date.now(),
          };

          return {
            ...prev,
            projects: [migratedProject],
            activeProjectId: migratedId,
            projectName: migratedName,
            dialect: migratedDialect,
            tables: migratedTables,
            relations: migratedRelations,
            theme: prev.theme ?? "light",
          };
        }
        return prev;
      },
      partialize: (state) => ({
        projects: state.projects,
        activeProjectId: state.activeProjectId,
        projectName: state.projectName,
        dialect: state.dialect,
        tables: state.tables,
        relations: state.relations,
        sqlCode: state.sqlCode,
        focusMode: state.focusMode,
        theme: state.theme,
      }),
    }
  )
);
