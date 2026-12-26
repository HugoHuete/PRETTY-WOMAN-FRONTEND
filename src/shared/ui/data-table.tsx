import type { ReactNode } from "react";

export type DataTableColumn<T> = {
  key: string;
  header: string;
  align?: "center" | "right";
  render: (row: T) => ReactNode;
};

type DataTableProps<T> = {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  caption?: string;
  compact?: boolean;
};

const columnAlignment = { center: "text-center", right: "text-right" } as const;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  caption,
  compact = false,
}: DataTableProps<T>) {
  return (
    <div className={`overflow-x-auto rounded-xl border border-pw-line ${compact ? "bg-pw-surface" : "bg-white"}`}>
      <table className="min-w-full border-collapse text-left text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead className={compact ? "bg-pw-canvas text-xs text-pw-muted" : "bg-pw-brand-soft text-[0.9375rem] uppercase tracking-[0.045em] text-pw-ink"}>
          <tr>
            {columns.map((column) => (
              <th
                className={`border-b ${compact ? "border-pw-line px-3 py-3 font-bold" : "border-pw-brand/35 px-4 py-3.5 font-extrabold"} ${column.align ? columnAlignment[column.align] : ""}`}
                scope="col"
                key={column.key}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-pw-line">
          {rows.map((row) => (
            <tr className={compact ? "even:bg-pw-canvas/60 hover:bg-pw-brand-soft/50 focus-within:bg-pw-brand-soft/50" : "hover:bg-pw-brand-soft/40"} key={rowKey(row)}>
              {columns.map((column) => (
                <td className={`${compact ? "px-3 py-2" : "px-4 py-3"} ${column.align ? columnAlignment[column.align] : ""}`} key={column.key}>
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
