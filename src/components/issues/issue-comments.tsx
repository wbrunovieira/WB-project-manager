"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";

export interface IssueComment {
  id: string;
  content: string;
  createdAt: string;
  author: string;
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
  const [isSending, setIsSending] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSending(true);

    try {
      const response = await fetch(`/api/issues/${issueId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Não foi possível enviar o comentário");
      }

      setContent("");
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
          </li>
        ))}
      </ul>

      {canWrite && (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <textarea
            aria-label="Novo comentário"
            placeholder="Escreva um comentário..."
            value={content}
            onChange={(event) => setContent(event.target.value)}
            maxLength={10000}
            rows={4}
            className="w-full rounded-md border border-brand/30 bg-transparent px-3 py-2 text-sm text-gray-100 placeholder:text-gray-400 focus:border-brand focus:outline-none"
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={isSending || !content.trim()}>
              {isSending ? "Enviando..." : "Comentar"}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
