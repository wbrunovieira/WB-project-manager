"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { optimizeForUpload } from "@/lib/optimize-image";
import { AttachmentGallery, type Attachment } from "./attachment-gallery";
import { ImageButton, imagesFrom } from "./image-input";

export function IssueImages({
  issueId,
  attachments,
  canWrite,
}: {
  issueId: string;
  attachments: Attachment[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [isSending, setIsSending] = useState(false);

  const upload = async (files: File[]) => {
    if (!files.length) return;
    setIsSending(true);
    try {
      const form = new FormData();
      for (const file of files) form.append("file", await optimizeForUpload(file));
      const response = await fetch(`/api/issues/${issueId}/attachments`, { method: "POST", body: form });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Não foi possível enviar a imagem");
      }
      router.refresh();
    } catch (error) {
      toast({
        variant: "destructive",
        title: "Erro",
        description: error instanceof Error ? error.message : "Não foi possível enviar a imagem",
      });
    } finally {
      setIsSending(false);
    }
  };

  if (!canWrite && attachments.length === 0) return null;

  return (
    <section
      className="mt-6 rounded-lg border border-brand/30 p-6"
      tabIndex={canWrite ? 0 : undefined}
      onPaste={(event) => canWrite && upload(imagesFrom(event.clipboardData))}
      onDragOver={(event) => canWrite && event.preventDefault()}
      onDrop={(event) => {
        if (!canWrite) return;
        event.preventDefault();
        upload(imagesFrom(event.dataTransfer));
      }}
    >
      <h2 className="mb-3 text-lg font-semibold text-gray-100">Imagens ({attachments.length})</h2>
      <AttachmentGallery attachments={attachments} />
      {canWrite && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <ImageButton onFiles={upload} disabled={isSending} />
          <span className="text-xs text-gray-400">
            {isSending ? "Enviando..." : "Ou clique nesta área e cole o print (Ctrl/Cmd+V), ou arraste o arquivo."}
          </span>
        </div>
      )}
    </section>
  );
}
