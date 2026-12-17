import { Archive } from "lucide-react";
import Link from "next/link";

export function ArchiveLink({ count }: { count?: number }) {
  return <Link href="/configuracoes#arquivados"
    className="inline-flex items-center gap-2 rounded-lg py-2 text-sm font-medium text-text-muted hover:text-text-main">
    <Archive size={16} aria-hidden /> Itens arquivados{count ? " (" + count + ")" : ""}
  </Link>;
}
