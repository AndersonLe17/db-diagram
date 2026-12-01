"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CodeMirror from "@uiw/react-codemirror";
import { sql, PostgreSQL, MySQL, SQLite } from "@codemirror/lang-sql";
import { oneDark } from "@codemirror/theme-one-dark";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Play,
  RotateCcw,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SqlDialect } from "@/types/schema";
import { useSchemaStore } from "@/store/use-schema-store";

export function SqlPanel() {
  const sqlCode = useSchemaStore((s) => s.sqlCode);
  const sqlDirty = useSchemaStore((s) => s.sqlDirty);
  const sqlErrors = useSchemaStore((s) => s.sqlErrors);
  const dialect = useSchemaStore((s) => s.dialect);
  const projectName = useSchemaStore((s) => s.projectName);
  const theme = useSchemaStore((s) => s.theme);

  const setDialect = useSchemaStore((s) => s.setDialect);
  const setSqlCodeDraft = useSchemaStore((s) => s.setSqlCodeDraft);
  const applySqlToDiagram = useSchemaStore((s) => s.applySqlToDiagram);
  const regenerateSqlFromDiagram = useSchemaStore(
    (s) => s.regenerateSqlFromDiagram
  );

  const [autoSync, setAutoSync] = useState(true);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Debounced auto-sync when typing SQL
  useEffect(() => {
    if (!autoSync || !sqlDirty) return;
    const timer = setTimeout(() => {
      applySqlToDiagram();
    }, 700);
    return () => clearTimeout(timer);
  }, [sqlCode, sqlDirty, autoSync, applySqlToDiagram]);

  const sqlDialectExt = useMemo(() => {
    const dialectImpl =
      dialect === "mysql"
        ? MySQL
        : dialect === "sqlite"
        ? SQLite
        : PostgreSQL;
    return sql({ dialect: dialectImpl, upperCaseKeywords: true });
  }, [dialect]);

  const handleCopy = useCallback(async () => {
    await navigator.clipboard.writeText(sqlCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [sqlCode]);

  const handleDownloadSql = useCallback(() => {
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
  }, [sqlCode, projectName]);

  const handleUploadSql = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result ?? "");
        applySqlToDiagram(text);
        window.dispatchEvent(new Event("db-diagram:fit-view"));
      };
      reader.readAsText(file);
      e.target.value = "";
    },
    [applySqlToDiagram]
  );

  const isDark = theme === "dark";

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* SQL Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/30 px-3 py-2">
        <div className="flex items-center gap-2">
          <Select
            value={dialect}
            onValueChange={(val) => {
              if (val) setDialect(val as SqlDialect);
            }}
          >
            <SelectTrigger size="sm" className="w-[130px] text-xs font-medium">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="postgresql">PostgreSQL</SelectItem>
              <SelectItem value="mysql">MySQL</SelectItem>
              <SelectItem value="sqlite">SQLite</SelectItem>
            </SelectContent>
          </Select>

          <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground select-none">
            <Switch
              size="sm"
              checked={autoSync}
              onCheckedChange={(checked) => setAutoSync(Boolean(checked))}
            />
            <span>Auto-sync</span>
          </label>
        </div>

        <div className="flex items-center gap-1">
          <input
            ref={fileInputRef}
            type="file"
            accept=".sql,.txt"
            className="hidden"
            onChange={handleUploadSql}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            title="Importar archivo .sql en este proyecto"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Copiar SQL"
            onClick={handleCopy}
          >
            {copied ? (
              <Check className="size-3.5 text-emerald-500" />
            ) : (
              <Copy className="size-3.5" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Descargar .sql"
            onClick={handleDownloadSql}
          >
            <Download className="size-3.5" />
          </Button>
        </div>
      </div>

      {/* Action bar when manual apply or dirty */}
      <div className="flex items-center justify-between gap-2 border-b bg-background px-3 py-1.5 text-xs">
        <div className="flex items-center gap-1.5 min-w-0">
          {sqlDirty ? (
            <span className="text-amber-600 dark:text-amber-400 font-medium truncate">
              Cambios pendientes de aplicar
            </span>
          ) : sqlErrors.length > 0 ? (
            <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium truncate">
              <AlertTriangle className="size-3.5 shrink-0" />
              Sincronizado con {sqlErrors.length} aviso(s)
            </span>
          ) : (
            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium truncate">
              <CheckCircle2 className="size-3.5 shrink-0" />
              Sincronizado con el diagrama
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {sqlDirty && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-xs"
              title="Descartar cambios de texto y regenerar desde el gráfico"
              onClick={regenerateSqlFromDiagram}
            >
              <RotateCcw className="mr-1 size-3" />
              Revertir
            </Button>
          )}
          <Button
            size="sm"
            variant={sqlDirty ? "default" : "secondary"}
            className="h-6 px-2.5 text-xs"
            title="Aplicar SQL al diagrama (Ctrl + Enter)"
            onClick={() => applySqlToDiagram()}
          >
            <Play className="mr-1 size-3" />
            Aplicar SQL
          </Button>
        </div>
      </div>

      {/* CodeMirror SQL Editor - Adapts cleanly between Light and Dark mode */}
      <div
        onKeyDownCapture={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            applySqlToDiagram();
          }
        }}
        className={`flex-1 min-h-0 overflow-auto text-xs transition-colors ${
          isDark
            ? "bg-[#282c34]"
            : "bg-white [&_.cm-gutters]:!bg-slate-50 [&_.cm-gutters]:!border-r [&_.cm-gutters]:!border-slate-200/80 [&_.cm-activeLine]:!bg-blue-50/50 [&_.cm-activeLineGutter]:!bg-slate-100"
        }`}
      >
        <CodeMirror
          value={sqlCode}
          height="100%"
          theme={isDark ? oneDark : "light"}
          extensions={[sqlDialectExt]}
          onChange={(value) => setSqlCodeDraft(value)}
          basicSetup={{
            lineNumbers: true,
            foldGutter: true,
            highlightActiveLine: true,
            bracketMatching: true,
            autocompletion: true,
          }}
          className="h-full [&_.cm-editor]:h-full [&_.cm-scroller]:font-mono [&_.cm-scroller]:text-[12.5px]"
        />
      </div>

      {/* Parse warnings / errors */}
      {sqlErrors.length > 0 && (
        <div className="max-h-32 overflow-y-auto border-t border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
          <div className="mb-1 flex items-center gap-1.5 font-semibold">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>Avisos al interpretar SQL:</span>
          </div>
          <ul className="list-disc space-y-0.5 pl-4 text-[11px]">
            {sqlErrors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
