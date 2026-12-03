"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";

interface Member {
  id: string;
  role: string;
  user: { id: string; name: string | null; email: string };
}

const ROLES = [
  { value: "MEMBER", label: "Colaborador: só as próprias issues" },
  { value: "ADMIN", label: "Gerente: todas as issues do projeto" },
  { value: "GUEST", label: "Convidado: só leitura das próprias" },
];

const EMPTY = { email: "", name: "", password: "", role: "MEMBER" };

export function ProjectMembersDialog({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();
  const base = `/api/projects/${projectId}/members`;

  const fail = useCallback(
    async (response: Response) => {
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      toast({ title: "Erro", description: body.error || "Falha na requisição", variant: "destructive" });
    },
    [toast]
  );

  const load = useCallback(async () => {
    const response = await fetch(base);
    if (!response.ok) return fail(response);
    setMembers((await response.json()) as unknown as Member[]);
  }, [base, fail]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const response = await fetch(base, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: form.email,
        role: form.role,
        name: form.name || undefined,
        password: form.password || undefined,
      }),
    });
    setSaving(false);
    if (!response.ok) return fail(response);
    setForm(EMPTY);
    await load();
  };

  const remove = async (userId: string) => {
    const response = await fetch(`${base}/${userId}`, { method: "DELETE" });
    if (!response.ok) return fail(response);
    await load();
  };

  const field = (key: keyof typeof EMPTY) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [key]: e.target.value }),
  });

  return (
    <>
      <Button
        variant="outline"
        size="icon"
        aria-label="Acesso ao projeto"
        onClick={() => setOpen(true)}
        className="border-brand/40 bg-brand/5 text-gray-100 hover:bg-brand/10 hover:border-brand/60"
      >
        <Users className="h-4 w-4" />
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[525px]">
          <DialogHeader>
            <DialogTitle>Acesso ao projeto</DialogTitle>
            <DialogDescription>
              Pessoas que enxergam apenas este projeto. Membros do workspace já têm acesso.
            </DialogDescription>
          </DialogHeader>

          <ul className="space-y-2">
            {members.length === 0 && <li className="text-sm text-gray-500">Ninguém ainda.</li>}
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">
                  {m.user.name} ({m.user.email}) · {m.role}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remover ${m.user.email}`}
                  onClick={() => remove(m.user.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>

          <form onSubmit={add} className="space-y-3 border-t pt-4">
            <Input type="email" required placeholder="E-mail" {...field("email")} />
            <Input placeholder="Nome (só para conta nova)" {...field("name")} />
            <Input
              type="text"
              minLength={8}
              autoComplete="off"
              placeholder="Senha temporária (só para conta nova)"
              {...field("password")}
            />
            <select
              {...field("role")}
              className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900"
            >
              {ROLES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
            <Button type="submit" disabled={saving}>
              {saving ? "Salvando..." : "Dar acesso"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
