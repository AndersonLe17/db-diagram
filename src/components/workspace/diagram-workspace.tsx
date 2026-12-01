"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Code2, SlidersHorizontal } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { TopToolbar } from "@/components/toolbar/top-toolbar";
import { SqlPanel } from "@/components/editor/sql-panel";
import { InspectorPanel } from "@/components/editor/inspector-panel";
import { DiagramCanvas } from "@/components/canvas/diagram-canvas";
import { useSchemaStore } from "@/store/use-schema-store";

export function DiagramWorkspace() {
  const [mounted, setMounted] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(400);
  const isResizingRef = useRef(false);

  const theme = useSchemaStore((s) => s.theme);
  const sidePanelOpen = useSchemaStore((s) => s.sidePanelOpen);
  const activeSideTab = useSchemaStore((s) => s.activeSideTab);
  const setActiveSideTab = useSchemaStore((s) => s.setActiveSideTab);
  const selectedTableId = useSchemaStore((s) => s.selectedTableId);
  const selectedRelationId = useSchemaStore((s) => s.selectedRelationId);
  const tablesCount = useSchemaStore((s) => s.tables.length);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keep HTML root `.dark` / `.light` classes strictly synced with Zustand theme
  useEffect(() => {
    if (!mounted) return;
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.classList.toggle("light", theme === "light");
  }, [theme, mounted]);

  const startResizing = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRef.current = true;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  }, []);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!isResizingRef.current) return;
      const clamped = Math.min(680, Math.max(300, e.clientX));
      setSidebarWidth(clamped);
    };
    const onMouseUp = () => {
      if (!isResizingRef.current) return;
      isResizingRef.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  if (!mounted) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-background text-sm text-muted-foreground">
        Cargando espacio de diagramado...
      </div>
    );
  }

  const hasSelection = Boolean(selectedTableId || selectedRelationId);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
      <TopToolbar />

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {sidePanelOpen && (
          <>
            <aside
              style={{ width: sidebarWidth }}
              className="flex shrink-0 flex-col border-r bg-card min-h-0 max-w-[85vw]"
            >
              <Tabs
                value={activeSideTab}
                onValueChange={(val) =>
                  setActiveSideTab(val as "sql" | "inspector")
                }
                className="flex h-full flex-col gap-0"
              >
                <div className="border-b px-3 py-2 bg-muted/20">
                  <TabsList className="w-full">
                    <TabsTrigger value="sql" className="text-xs">
                      <Code2 className="size-3.5" />
                      Editor SQL
                    </TabsTrigger>
                    <TabsTrigger value="inspector" className="text-xs">
                      <SlidersHorizontal className="size-3.5" />
                      Inspector
                      {hasSelection ? (
                        <span className="ml-1 size-2 rounded-full bg-primary" />
                      ) : (
                        <Badge
                          variant="secondary"
                          className="ml-1 h-4 px-1 text-[10px]"
                        >
                          {tablesCount}
                        </Badge>
                      )}
                    </TabsTrigger>
                  </TabsList>
                </div>

                <TabsContent value="sql" className="min-h-0 flex-1 overflow-hidden">
                  <SqlPanel />
                </TabsContent>

                <TabsContent
                  value="inspector"
                  className="min-h-0 flex-1 overflow-hidden"
                >
                  <InspectorPanel />
                </TabsContent>
              </Tabs>
            </aside>

            {/* Resize Divider */}
            <div
              role="separator"
              aria-orientation="vertical"
              onMouseDown={startResizing}
              className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-primary/40 active:bg-primary transition-colors"
            />
          </>
        )}

        <main className="relative flex-1 min-w-0 min-h-0">
          <DiagramCanvas />
        </main>
      </div>
    </div>
  );
}
