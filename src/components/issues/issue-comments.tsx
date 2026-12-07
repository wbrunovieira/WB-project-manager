"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { optimizeForUpload } from "@/lib/optimize-image";
import { AttachmentGallery, type Attachment } from "./attachment-gallery";
import { ImageButton, imagesFrom } from "./image-input";

export interface IssueComment {
  id: string;
  content: string;
  createdAt: string;
  author: string;
  attachments?: Attachment[];
}

interface IssueCommentsProps {
  issueId: string;
  comments: IssueComment[];
  canWrite: boolean;
}

const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });

export function IssueComments({ issueId, comments, canWrite }: IssueCommentsProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [content, setContent] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [isSending, setIsSending] = useState(false);

  const addImages = (files: File[]) => setImages((current) => [...current, ...files]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSending(true);

    try {
      let request: RequestInit = {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      };
      if (images.length) {
        const form = new FormData();
        form.append("content", content);
        for (const image of images) form.append("file", await optimizeForUpload(image));
        // Sem Content-Type: o navegador define o boundary
        request = { body: form };
      }
      const response = await fetch(`/api/issues/${issueId}/comments`, { method: "POST", ...request });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Não foi possível enviar o comentário");
      }

      setContent("");
      setImages([]);
      router.refresh();
    } catch (error) {
      // O texto fica na caixa para tentar de novo
      toast({
        variant: "destructive",
        title: "Erro",
        description: error instanceof Error ? error.message : "Não foi possível enviar o comentário",
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <section className="mt-6 rounded-lg border border-brand/30 p-6">
      <h2 className="mb-4 text-lg font-semibold text-gray-100">
        Comentários ({comments.length})
      </h2>

      {comments.length === 0 && <p className="text-sm text-gray-400">Nenhum comentário ainda.</p>}

      <ul className="space-y-4">
        {comments.map((comment) => (
          <li key={comment.id} className="rounded-md border border-brand/20 bg-brand/5 p-4">
            <div className="mb-2 flex flex-wrap items-baseline gap-2">
              <span className="text-sm font-semibold text-gray-100">{comment.author}</span>
              <time dateTime={comment.createdAt} className="text-xs text-gray-400">
                {formatDateTime(comment.createdAt)}
              </time>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-200">
              {comment.content}
            </p>
            <AttachmentGallery attachments={comment.attachments ?? []} />
          </li>
        ))}
      </ul>

      {canWrite && (
        <form
          onSubmit={submit}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            addImages(imagesFrom(event.dataTransfer));
          }}
          className="mt-4 space-y-3"
        >
          <textarea
            aria-label="Novo comentário"
            placeholder="Escreva um comentário... (cole prints com Ctrl/Cmd+V)"
            onPaste={(event) => {
              const files = imagesFrom(event.clipboardData);
              if (!files.length) return;
              event.preventDefault();
              addImages(files);
            }}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={10000}
            rows={4}
            className="w-full rounded-md border border-brand/30 bg-transparent px-3 py-2 text-sm text-gray-100 placeholder:text-gray-400 focus:border-brand focus:outline-none"
          />
          {images.length > 0 && (
            <ul className="space-y-1">
              {images.map((image, index) => (
                <li key={index} className="flex items-center gap-2 text-sm text-gray-300">
                  <span className="truncate">{image.name}</span>
                  <button
                    type="button"
                    onClick={() => setImages((current) => current.filter((_, i) => i !== index))}
                    className="text-xs text-gray-400 underline hover:text-red-400"
                  >
                    remover
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap justify-between gap-3">
            <ImageButton onFiles={addImages} disabled={isSending} />
            <Button type="submit" disabled={isSending || (!content.trim() && !images.length)}>
              {isSending ? "Enviando..." : "Comentar"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
