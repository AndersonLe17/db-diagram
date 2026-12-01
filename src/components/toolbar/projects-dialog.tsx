"use client";

import { useRef, useState } from "react";
import {
  Check,
  Copy,
  FolderKanban,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SqlDialect } from "@/types/schema";
import { useSchemaStore } from "@/store/use-schema-store";

function formatDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat("es", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(ts));
  } catch {
    return "";
  }
}

export function ProjectsDialog() {
  const projects = useSchemaStore((s) => s.projects);
  const activeProjectId = useSchemaStore((s) => s.activeProjectId);

  const createProject = useSchemaStore((s) => s.createProject);
  const switchProject = useSchemaStore((s) => s.switchProject);
  const duplicateProject = useSchemaStore((s) => s.duplicateProject);
  const deleteProject = useSchemaStore((s) => s.deleteProject);
  const importAsNewProject = useSchemaStore((s) => s.importAsNewProject);

  const [open, setOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDialect, setNewDialect] = useState<SqlDialect>("postgresql");
  const [newTemplate, setNewTemplate] = useState<"blank" | "sample">("blank");
  const fileRef = useRef<HTMLInputElement | null>(null);

  const triggerFit = () => {
    setTimeout(() => {
      window.dispatchEvent(new Event("db-diagram:fit-view"));
    }, 60);
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createProject({
      name: newName.trim() || `Proyecto ${projects.length + 1}`,
      dialect: newDialect,
      template: newTemplate,
    });
    setNewName("");
    setOpen(false);
    triggerFit();
  };

  const handleSelectProject = (id: string) => {
    switchProject(id);
    setOpen(false);
    triggerFit();
  };

  const handleImportNew = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      const res = importAsNewProject(content, file.name);
      if (!res.ok) {
        alert(res.error ?? "No se pudo importar el archivo");
        return;
      }
      setOpen(false);
      triggerFit();
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs font-medium"
            title="Gestionar o cambiar de proyecto"
          />
        }
      >
        <FolderKanban className="size-3.5 text-primary" />
        <span className="hidden sm:inline">Proyectos</span>
        <Badge variant="secondary" className="h-4 px-1 text-[10px]">
          {projects.length}
        </Badge>
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderKanban className="size-4 text-primary" />
            Mis Proyectos de Base de Datos
          </DialogTitle>
          <DialogDescription className="text-xs">
            Crea múltiples esquemas independientes, cambia entre ellos o
            duplícalos para probar versiones. Se guardan automáticamente en tu
            navegador.
          </DialogDescription>
        </DialogHeader>

        {/* Create new project form */}
        <form
          onSubmit={handleCreate}
          className="rounded-xl border bg-muted/30 p-3 space-y-2.5"
        >
          <Label className="text-xs font-semibold">Crear nuevo proyecto</Label>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Ej. Sistema de Ventas, CRM..."
              className="sm:col-span-6 h-8 text-xs bg-background"
            />
            <Select
              value={newDialect}
              onValueChange={(val) => {
                if (val) setNewDialect(val as SqlDialect);
              }}
            >
              <SelectTrigger className="sm:col-span-3 w-full h-8 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="postgresql">PostgreSQL</SelectItem>
                <SelectItem value="mysql">MySQL</SelectItem>
                <SelectItem value="sqlite">SQLite</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={newTemplate}
              onValueChange={(val) => {
                if (val) setNewTemplate(val as "blank" | "sample");
              }}
            >
              <SelectTrigger className="sm:col-span-3 w-full h-8 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="blank">En blanco</SelectItem>
                <SelectItem value="sample">Con ejemplo</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <input
              ref={fileRef}
              type="file"
              accept=".sql,.json,.txt"
              className="hidden"
              onChange={handleImportNew}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="mr-1.5 size-3.5" />
              Importar .SQL / .JSON como nuevo
            </Button>

            <Button type="submit" size="sm" className="h-7 text-xs">
              <Plus className="mr-1 size-3.5" />
              Crear proyecto
            </Button>
          </div>
        </form>

        <Separator />

        {/* Existing projects list */}
        <div className="space-y-1.5 max-h-[280px] overflow-y-auto pr-1">
          {projects.map((proj) => {
            const isActive = proj.id === activeProjectId;
            return (
              <div
                key={proj.id}
                onClick={() => handleSelectProject(proj.id)}
                className={`group flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition-colors cursor-pointer ${
                  isActive
                    ? "border-primary bg-primary/5"
                    : "hover:border-foreground/30 hover:bg-muted/40"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-semibold text-sm">
                      {proj.projectName}
                    </span>
                    {isActive && (
                      <Badge className="h-4 px-1.5 text-[10px]">
                        <Check className="mr-0.5 size-2.5" />
                        Activo
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="uppercase font-mono">{proj.dialect}</span>
                    <span>·</span>
                    <span>
                      {proj.tables.length} tabla(s) · {proj.relations.length}{" "}
                      rel.
                    </span>
                    {proj.updatedAt && (
                      <>
                        <span>·</span>
                        <span>{formatDate(proj.updatedAt)}</span>
                      </>
                    )}
                  </div>
                </div>

                <div
                  className="flex items-center gap-1 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    title="Duplicar proyecto"
                    onClick={() => {
                      duplicateProject(proj.id);
                      setOpen(false);
                      triggerFit();
                    }}
                  >
                    <Copy className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    title="Eliminar proyecto"
                    className="text-muted-foreground hover:text-destructive"
                    onClick={() => {
                      deleteProject(proj.id);
                      triggerFit();
                    }}
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
