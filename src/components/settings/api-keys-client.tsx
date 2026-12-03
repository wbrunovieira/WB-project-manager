"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";

interface ApiKeyRow {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

const day = (iso: string) => iso.slice(0, 10);

export function ApiKeysClient() {
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const { toast } = useToast();

  const fail = useCallback(
    async (response: Response) => {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      toast({ title: "Erro", description: body.error || "Falha na requisição", variant: "destructive" });
    },
    [toast]
  );

  const load = useCallback(async () => {
    const response = await fetch("/api/api-keys");
    if (!response.ok) return fail(response);
    setKeys((await response.json()) as unknown as ApiKeyRow[]);
  }, [fail]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    const response = await fetch("/api/api-keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!response.ok) return fail(response);
    setCreated(((await response.json()) as { key: string }).key);
    setName("");
    await load();
  };

  const revoke = async (id: string) => {
    const response = await fetch(`/api/api-keys/${id}`, { method: "DELETE" });
    if (!response.ok) return fail(response);
    await load();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={create} className="flex gap-2">
        <Input required placeholder="Nome da chave" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit">Criar chave</Button>
      </form>

      {created && (
        <div className="rounded-lg border border-accent/40 bg-accent/10 p-4 text-sm text-gray-100">
          <p>Copie agora: esta chave não será mostrada de novo.</p>
          <code className="mt-2 block break-all">{created}</code>
        </div>
      )}

      <ul className="space-y-2">
        {keys.map((key) => (
          <li
            key={key.id}
            className="flex items-center justify-between gap-4 rounded-lg border border-brand/30 p-4 text-sm text-gray-200"
          >
            <span>
              <span className="font-medium">{key.name}</span>
              <span className="ml-2 text-gray-400">
                criada em {day(key.createdAt)} ·{" "}
                {key.lastUsedAt ? `usada em ${day(key.lastUsedAt)}` : "nunca usada"}
              </span>
            </span>
            {key.revokedAt ? (
              <span className="text-red-400">revogada</span>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => revoke(key.id)}
                className="border-brand/40 bg-brand/5 text-gray-100 hover:bg-brand/20"
              >
                Revogar
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
