import type { ReactNode } from "react";

export function ExpandablePanel({ id, open, children }: {
  id: string;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div id={id} inert={!open} aria-hidden={!open}
      className={`grid w-full min-w-0 motion-safe:transition-[grid-template-rows,opacity] motion-safe:ease-out ${open ? "grid-rows-[1fr] opacity-100 motion-safe:duration-200" : "grid-rows-[0fr] opacity-0 motion-safe:duration-150"}`}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
