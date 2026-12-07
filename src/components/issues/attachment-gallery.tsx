"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export interface Attachment {
  id: string;
  filename: string;
  canDelete: boolean;
}

export function AttachmentGallery({ attachments }: { attachments: Attachment[] }) {
  const router = useRouter();
  const { toast } = useToast();

  const remove = async (id: string) => {
    if (!window.confirm("Apagar esta imagem?")) return;
    const response = await fetch(`/api/attachments/${id}`, { method: "DELETE" }).catch(() => null);
    if (response?.ok) router.refresh();
    else toast({ variant: "destructive", title: "Erro", description: "Não foi possível apagar a imagem" });
  };

  if (attachments.length === 0) return null;

  return (
    <ul className="mt-3 flex flex-wrap gap-3">
      {attachments.map(({ id, filename, canDelete }) => (
        <li key={id} className="relative">
          <a href={`/api/attachments/${id}`} target="_blank" rel="noreferrer">
            {/* next/image buscaria o arquivo sem o cookie de sessão */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/attachments/${id}`}
              alt={filename}
              loading="lazy"
              className="max-h-48 max-w-full rounded-md border border-brand/30"
            />
          </a>
          {canDelete && (
            <button
              type="button"
              onClick={() => remove(id)}
              aria-label={`Apagar ${filename}`}
              className="absolute right-1 top-1 rounded bg-black/70 p-1 text-gray-200 hover:text-red-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
