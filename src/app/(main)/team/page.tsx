import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { MessageSquare } from "lucide-react";
import { issueScopeWhereFor } from "@/lib/access";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";

// O que está andando primeiro; o encerrado por último
const SECTIONS = ["IN_PROGRESS", "TODO", "BACKLOG", "DONE", "CANCELED"] as const;

const formatDateTime = (date: Date) =>
  date.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    dateStyle: "short",
    timeStyle: "short",
  });

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ user?: string }>;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const viewerId = session.user.id as string;
  const memberships = await prisma.workspaceMember.findMany({
    where: { userId: viewerId },
    select: { workspaceId: true },
  });
  const workspaceIds = memberships.map((m) => m.workspaceId);

  // Acompanhar os outros é de quem tem o workspace; colaborador não chega aqui
  if (workspaceIds.length === 0) {
    notFound();
  }

  const people = await prisma.user.findMany({
    where: {
      id: { not: viewerId },
      OR: [
        { workspaces: { some: { workspaceId: { in: workspaceIds } } } },
        { projectMemberships: { some: { project: { workspaceId: { in: workspaceIds } } } } },
      ],
    },
    // Nunca o usuário inteiro: traria o hash da senha
    select: {
      id: true,
      name: true,
      email: true,
      workspaces: { where: { workspaceId: { in: workspaceIds } }, select: { workspaceId: true } },
    },
    orderBy: { name: "asc" },
  });

  // Colaboradores (só por projeto) vêm primeiro: são quem se quer acompanhar
  const ordered = [...people].sort((a, b) => a.workspaces.length - b.workspaces.length);

  const { user: requested } = await searchParams;
  const selected = ordered.find((p) => p.id === requested) ?? ordered[0];

  const issues = selected
    ? await prisma.issue.findMany({
        where: {
          AND: [
            await issueScopeWhereFor(viewerId),
            { workspaceId: { in: workspaceIds } },
            { OR: [{ assigneeId: selected.id }, { creatorId: selected.id }] },
          ],
        },
        include: {
          status: true,
          project: { select: { name: true } },
          assignee: { select: { id: true, name: true, email: true } },
          comments: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: { author: { select: { name: true, email: true } } },
          },
          _count: { select: { comments: true } },
        },
        orderBy: { updatedAt: "desc" },
      })
    : [];

  const sections = SECTIONS.map((type) => ({
    type,
    issues: issues.filter((issue) => issue.status.type === type),
  })).filter((section) => section.issues.length > 0);

  return (
    <div className="min-h-screen bg-surface p-8">
      <h1 className="text-3xl font-bold text-gray-100">Equipe</h1>
      <p className="mt-2 text-gray-300">Issues em que a pessoa é responsável ou que ela criou.</p>

      {!selected ? (
        <p className="mt-8 text-gray-400">Ainda não há outras pessoas no seu workspace.</p>
      ) : (
        <>
          <nav aria-label="Pessoas" className="mt-6 flex flex-wrap gap-2">
            {ordered.map((person) => (
              <Link
                key={person.id}
                href={`/team?user=${person.id}`}
                aria-current={person.id === selected.id ? "page" : undefined}
                className={cn(
                  "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
                  person.id === selected.id
                    ? "border-brand bg-brand text-gray-100"
                    : "border-brand/30 text-gray-300 hover:bg-brand/20 hover:text-gray-100"
                )}
              >
                {person.name ?? person.email}
              </Link>
            ))}
          </nav>

          {sections.length === 0 && (
            <p className="mt-8 text-gray-400">
              {selected.name ?? selected.email} ainda não tem issues.
            </p>
          )}

          {sections.map((section) => (
            <section key={section.type} className="mt-8">
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-gray-400">
                {section.issues[0].status.name} ({section.issues.length})
              </h2>
              <ul className="space-y-2">
                {section.issues.map((issue) => {
                  const last = issue.comments[0];
                  return (
                    <li key={issue.id}>
                      <Link
                        href={`/issues/${issue.id}`}
                        className="block rounded-lg border border-brand/20 bg-brand/5 p-4 transition-colors hover:border-brand/50"
                      >
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="font-mono text-sm text-gray-400">#{issue.identifier}</span>
                          <span className="min-w-0 flex-1 text-sm font-medium text-gray-100">
                            {issue.title}
                          </span>
                          {issue._count.comments > 0 && (
                            <span
                              className="inline-flex items-center gap-1 text-xs text-gray-300"
                              title="Comentários"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                              {issue._count.comments}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-xs text-gray-400">
                          {[
                            issue.project?.name,
                            issue.priority === "NO_PRIORITY" ? null : issue.priority,
                            issue.assigneeId === selected.id
                              ? null
                              : `responsável: ${issue.assignee?.name ?? issue.assignee?.email ?? "ninguém"}`,
                            `atualizada em ${formatDateTime(issue.updatedAt)}`,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                        {last && (
                          <p className="mt-2 line-clamp-2 break-words border-l-2 border-brand/50 pl-3 text-sm text-gray-300">
                            <span className="font-medium text-gray-100">
                              {last.author.name ?? last.author.email}:
                            </span>{" "}
                            {last.content || "(imagem)"}
                          </p>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
