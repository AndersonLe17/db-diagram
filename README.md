# DB Diagram Studio

Aplicación ligera para diagramar entidades de bases de datos de manera **visual** y mediante **código SQL editable en tiempo real** (PostgreSQL, MySQL y SQLite).

## Stack Tecnológico

- **Framework:** Next.js (App Router) + TypeScript + Tailwind CSS v4
- **UI:** shadcn/ui + Lucide Icons
- **Estado y Persistencia:** Zustand (`localStorage` + historial Undo/Redo)
- **Validación:** Zod
- **Motor Gráfico ER:** `@xyflow/react` + `@dagrejs/dagre` (auto-distribución limpia en un clic)
- **Editor SQL:** CodeMirror 6 (`@uiw/react-codemirror` + `@codemirror/lang-sql`)

## Estructura Modular

```text
src/
├── types/schema.ts                  # Esquemas Zod y tipos de dominio (Tablas, Columnas, Relaciones)
├── lib/
│   ├── sql/generator.ts             # Generador DDL (ordenamiento topológico + PK/FK/Constraints)
│   ├── sql/parser.ts                # Parser DDL bidireccional (preserva posiciones y colores)
│   ├── layout/auto-layout.ts        # Algoritmo Dagre (Horizontal LR y Vertical TB)
│   └── sample-data.ts               # Esquema inicial de ejemplo
├── store/use-schema-store.ts        # Estado global en Zustand + persistencia + Undo/Redo
└── components/
    ├── canvas/                      # Lienzo React Flow, nodos de tabla y aristas con cardinalidad
    ├── editor/                      # Editor SQL sincronizado e Inspector visual
    ├── toolbar/                     # Barra superior (búsqueda, modo enfoque, importar/exportar)
    └── workspace/                   # Contenedor principal con panel lateral redimensionable
```

## Desarrollo

```bash
pnpm dev
```
