import { useUser } from "@/hooks/useUser";
import { PrivacyBlur } from "@/components/ui/privacyBlur";
import { Loader2, Pencil, Save, StickyNote } from "lucide-react";
import { useRef, useState } from "react";

interface AnnualNotepadProps {
  year: number;
  content: string;
  isSaving: boolean;
  onContentChange: (content: string) => void;
  onSave: () => Promise<boolean>;
}

export function AnnualNotepad(props: AnnualNotepadProps) {
  return <AnnualNoteEditor key={props.year} {...props} />;
}

function AnnualNoteEditor({ year, content, isSaving, onContentChange, onSave }: AnnualNotepadProps) {
  const hidden = !!useUser().user?.privacyMode;
  const [isEditing, setIsEditing] = useState(false);
  const editVersion = useRef(0);

  const handleSave = async () => {
    const version = editVersion.current;
    if (await onSave() && version === editVersion.current) setIsEditing(false);
  };

  return (
    <div className="bg-text-notepad-two/5 border border-yellow-500/20 rounded-3xl p-6 h-full flex flex-col relative group min-h-100">
        <div className="flex items-center justify-between mb-4 text-text-notepad/80 shrink-0">
            <div className="flex items-center gap-2">
              <StickyNote className="w-5 h-5" />
              <h3 className="text-sm font-bold uppercase tracking-wider">Bloco de Notas {year}</h3>
            </div>
            <button 
              onClick={isEditing ? handleSave : () => setIsEditing(true)}
              aria-label={isEditing ? "Salvar nota" : "Editar nota"}
              disabled={isSaving || hidden}
              className="p-2 hover:bg-yellow-500/10 rounded-lg transition cursor-pointer text-text-notepad"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : (isEditing ? <Save className="w-4 h-4" /> : <Pencil className="w-4 h-4" />)}
            </button>
        </div>

        {isEditing && !hidden ? (
          <textarea 
            aria-label={`Nota de ${year}`}
            value={content}
            onChange={(e) => { editVersion.current++; onContentChange(e.target.value); }}
            className="w-full flex-1 min-h-0 bg-transparent resize-none focus:outline-none text-text-notepad-two/90 font-medium leading-relaxed custom-scroll pr-2"
            autoFocus
            placeholder="Escreva suas anotações do ano aqui..."
          />
        ) : (
          <div 
            onDoubleClick={() => { if (!hidden) setIsEditing(true); }}
            className="w-full flex-1 min-h-0 text-text-notepad-two/80 font-medium leading-relaxed whitespace-pre-line overflow-y-auto custom-scroll cursor-text pr-2"
          >
            {content ? <PrivacyBlur>{content}</PrivacyBlur> : <span className="opacity-50 italic">Clique no lápis para adicionar notas.</span>}
          </div>
        )}
        
        <div className="mt-4 pt-4 border-t border-yellow-500/10 text-[10px] text-text-notepad/40 text-center uppercase tracking-widest font-bold shrink-0">
          {isEditing && !hidden ? (isSaving ? "Salvando versão enviada..." : "Edição em andamento — salve para confirmar") : `Notas salvas para ${year}`}
        </div>
    </div>
  );
}
