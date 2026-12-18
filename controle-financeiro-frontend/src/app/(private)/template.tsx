import type { ReactNode } from "react";

// Next remounts this boundary on route changes. Keep the sidebar and dialogs outside.
export default function PrivatePage({ children }: { children: ReactNode }) {
  return <div className="private-page">{children}</div>;
}
