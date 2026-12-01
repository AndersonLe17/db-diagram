"use client";

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { Cardinality } from "@/types/schema";
import { useSchemaStore } from "@/store/use-schema-store";

export interface RelationEdgeData extends Record<string, unknown> {
  cardinality: Cardinality;
  isHighlighted: boolean;
  isDimmed: boolean;
  label?: string;
}

export type RelationFlowEdge = Edge<RelationEdgeData, "relationEdge">;

function RelationEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
  data,
  markerEnd,
}: EdgeProps<RelationFlowEdge>) {
  const selectRelation = useSchemaStore((s) => s.selectRelation);
  const theme = useSchemaStore((s) => s.theme);

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 14,
  });

  const isHighlighted = Boolean(selected || data?.isHighlighted);
  const isDimmed = Boolean(data?.isDimmed && !selected);
  const cardinality = data?.cardinality ?? "1:N";
  const isDark = theme === "dark";

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          strokeWidth: isHighlighted ? 2.4 : 1.8,
          stroke: selected
            ? "#2563eb"
            : isHighlighted
            ? "#3b82f6"
            : isDark
            ? "#71717a"
            : "#64748b",
          opacity: isDimmed ? 0.16 : isHighlighted ? 1 : 0.85,
          transition: "stroke 150ms, opacity 150ms, stroke-width 150ms",
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: "absolute",
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: "all",
          }}
          className="nodrag nopan"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              selectRelation(id);
            }}
            title="Haz clic para editar cardinalidad o eliminar relación"
            className={[
              "rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold shadow-xs transition-all cursor-pointer",
              selected
                ? "border-blue-600 bg-blue-600 text-white scale-110"
                : isHighlighted
                ? "border-blue-500 bg-white dark:bg-zinc-900 text-blue-600 dark:text-blue-400"
                : "border-slate-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-slate-700 dark:text-zinc-300 hover:border-blue-400",
              isDimmed ? "opacity-20" : "opacity-100",
            ].join(" ")}
          >
            {cardinality}
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
}

export const RelationEdge = memo(RelationEdgeComponent);
