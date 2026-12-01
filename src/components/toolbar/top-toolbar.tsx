"use client";

import { useRef } from "react";
import {
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Eye,
  FileJson,
  Focus,
  LayoutGrid,
  ListFilter,
  Maximize2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Redo2,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSchemaStore } from "@/store/use-schema-store";
import { ProjectsDialog } from "./projects-dialog";

export function TopToolbar() {
  const projectName = useSchemaStore((s) => s.projectName);
  const searchQuery = useSchemaStore((s) => s.searchQuery);
  const focusMode = useSchemaStore((s) => s.focusMode);
  const sidePanelOpen = useSchemaStore((s) => s.sidePanelOpen);
  const canUndo = useSchemaStore((s) => s.past.length > 0);
  const canRedo = useSchemaStore((s) => s.future.length > 0);
  const sqlCode = useSchemaStore((s) => s.sqlCode);
  const theme = useSchemaStore((s) => s.theme);

  const setProjectName = useSchemaStore((s) => s.setProjectName);
  const setSearchQuery = useSchemaStore((s) => s.setSearchQuery);
  const setFocusMode = useSchemaStore((s) => s.setFocusMode);
  const setSidePanelOpen = useSchemaStore((s) => s.setSidePanelOpen);
  const toggleTheme = useSchemaStore((s) => s.toggleTheme);
  const addTable = useSchemaStore((s) => s.addTable);
  const autoLayout = useSchemaStore((s) => s.autoLayout);
  const setAllTablesViewMode = useSchemaStore((s) => s.setAllTablesViewMode);
  const undo = useSchemaStore((s) => s.undo);
  const redo = useSchemaStore((s) => s.redo);
  const loadSampleProject = useSchemaStore((s) => s.loadSampleProject);
  const clearWorkspace = useSchemaStore((s) => s.clearWorkspace);
  const exportProjectJson = useSchemaStore((s) => s.exportProjectJson);
  const importProjectJson = useSchemaStore((s) => s.importProjectJson);
  const applySqlToDiagram = useSchemaStore((s) => s.applySqlToDiagram);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const isDark = theme === "dark";

  const triggerFitView = () => {
    window.dispatchEvent(new Event("db-diagram:fit-view"));
  };

  const handleAutoLayout = (dir: "LR" | "TB") => {
    autoLayout(dir);
    triggerFitView();
  };

  const handleExportJson = () => {
    const json = exportProjectJson();
    const slug =
      projectName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "db-diagram";
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSql = () => {
    const slug =
      projectName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "") || "schema";
    const blob = new Blob([sqlCode], { type: "text/sql;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}.sql`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      if (file.name.toLowerCase().endsWith(".json")) {
        const res = importProjectJson(content);
        if (!res.ok) {
          alert(res.error ?? "No se pudo importar el JSON");
          return;
        }
      } else {
        applySqlToDiagram(content);
      }
      triggerFitView();
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b bg-card px-3">
      {/* Left: Panel toggle + Brand + Project Name + Multi-project manager */}
      <div className="flex items-center gap-2 min-w-0">
        <Button
          variant="ghost"
          size="icon-sm"
          title={
            sidePanelOpen ? "Ocultar panel lateral" : "Mostrar panel lateral"
          }
          onClick={() => setSidePanelOpen(!sidePanelOpen)}
        >
          {sidePanelOpen ? (
            <PanelLeftClose className="size-4" />
          ) : (
            <PanelLeftOpen className="size-4" />
          )}
        </Button>

        <div className="flex items-center gap-1.5 min-w-0">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
            <Database className="size-4" />
          </div>
          <Input
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Nombre del proyecto actual"
            title="Renombrar proyecto actual"
            className="h-7 w-[130px] sm:w-[185px] border-transparent bg-transparent px-1.5 text-sm font-semibold hover:border-border focus-visible:bg-background"
          />
        </div>

        <ProjectsDialog />
      </div>

      {/* Center: Primary Diagram Actions */}
      <div className="flex items-center gap-1.5">
        <Button size="sm" onClick={() => addTable()} className="h-8 text-xs">
          <Plus className="mr-1 size-3.5" />
          <span className="hidden sm:inline">Nueva tabla</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" className="h-8 text-xs" />
            }
          >
            <LayoutGrid className="mr-1 size-3.5" />
            <span className="hidden md:inline">Vista / Orden</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="center" className="w-58">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Auto-ordenar diagrama</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => handleAutoLayout("LR")}>
                Horizontal (Izq → Der)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleAutoLayout("TB")}>
                Jerárquico (Arriba → Abajo)
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Nivel de detalle (todas)</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => setAllTablesViewMode("all")}>
                <ChevronDown className="size-3.5" />
                Todos los atributos
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setAllTablesViewMode("keys")}>
                <ListFilter className="size-3.5" />
                Solo llaves (PK y FK)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setAllTablesViewMode("header")}>
                <ChevronRight className="size-3.5" />
                Solo nombres de tabla
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="outline"
          size="icon-sm"
          title="Ajustar zoom al diagrama"
          onClick={triggerFitView}
        >
          <Maximize2 className="size-3.5" />
        </Button>

        <div className="hidden md:flex items-center gap-0.5 border-l pl-1.5 ml-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!canUndo}
            title="Deshacer (Ctrl+Z)"
            onClick={undo}
          >
            <Undo2 className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!canRedo}
            title="Rehacer (Ctrl+Y)"
            onClick={redo}
          >
            <Redo2 className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Right: Search, Focus Mode, Export/Import, Theme */}
      <div className="flex items-center gap-1.5">
        <div className="relative hidden xl:block w-44">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrar tabla o campo..."
            className="h-8 pl-8 pr-7 text-xs"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        <Button
          variant={focusMode ? "secondary" : "ghost"}
          size="sm"
          title="Modo enfoque: al seleccionar una tabla, atenúa las tablas no relacionadas"
          onClick={() => setFocusMode(!focusMode)}
          className="h-8 text-xs hidden lg:inline-flex"
        >
          {focusMode ? (
            <Focus className="mr-1 size-3.5 text-primary" />
          ) : (
            <Eye className="mr-1 size-3.5" />
          )}
          <span className="hidden 2xl:inline">Enfoque</span>
        </Button>

        <input
          ref={importInputRef}
          type="file"
          accept=".sql,.json,.txt"
          className="hidden"
          onChange={handleImportFile}
        />

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" className="h-8 text-xs" />
            }
          >
            <Download className="mr-1 size-3.5" />
            <span className="hidden sm:inline">Archivo</span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Proyecto actual</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => importInputRef.current?.click()}>
                <Upload className="size-4" />
                Reemplazar con .SQL o .JSON
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportSql}>
                <Download className="size-4" />
                Exportar script .SQL
              </DropdownMenuItem>
              <DropdownMenuItem onClick={handleExportJson}>
                <FileJson className="size-4" />
                Exportar proyecto .JSON
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Acciones rápidas</DropdownMenuLabel>
              <DropdownMenuItem
                onClick={() => {
                  loadSampleProject();
                  triggerFitView();
                }}
              >
                <Sparkles className="size-4" />
                Cargar tablas de ejemplo
              </DropdownMenuItem>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => clearWorkspace()}
              >
                <Trash2 className="size-4" />
                Vaciar lienzo actual
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="ghost"
          size="icon-sm"
          title={isDark ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
          onClick={toggleTheme}
        >
          {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </div>
    </header>
  );
}
