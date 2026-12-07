import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { IssueComments } from "@/components/issues/issue-comments";
import { IssueEditButton } from "@/components/issues/issue-edit-button";
import { IssueImages } from "@/components/issues/issue-images";
import { issuePermissionsFor } from "@/lib/access";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const person = { select: { id: true, name: true, email: true } } as const;

const formatDate = (date: Date) =>
  date.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

export default async function IssuePage({ params }: { params: Promise<{ issueId: string }> }) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const userId = session.user.id as string;
  const { issueId } = await params;

  const issue = await prisma.issue.findUnique({
    where: { id: issueId },
    include: {
      status: true,
      project: { select: { id: true, name: true } },
      milestone: { select: { id: true, name: true } },
      feature: { select: { name: true } },
      // Nunca `assignee: true`: o objeto vai para o navegador com o hash da senha
      assignee: person,
      creator: person,
      labels: { include: { label: true } },
      comments: {
        include: { author: person, attachments: { orderBy: { createdAt: "asc" } } },
        orderBy: { createdAt: "asc" },
      },
      attachments: { where: { commentId: null }, orderBy: { createdAt: "asc" } },
    },
  });

  // Quem não alcança a issue recebe o mesmo 404 de uma issue inexistente
  const permissions = issue ? await issuePermissionsFor(userId, issue) : null;

  if (!issue || !permissions) {
    notFound();
  }

  const toImage = (a: { id: string; filename: string; uploaderId: string }) => ({
    id: a.id,
    filename: a.filename,
    canDelete: permissions.canManage || (permissions.canWrite && a.uploaderId === userId),
  });

  const statuses = await prisma.status.findMany({
    where: { workspaceId: issue.workspaceId },
    select: { id: true, name: true },
    orderBy: { position: "asc" },
  });

  // Colaborador restrito só atribui a si — mas precisa do responsável atual na
  // lista, senão salvar a issue o removeria
  const users = await prisma.user.findMany({
    where: permissions.seesAllIssues
      ? {
          OR: [
            { workspaces: { some: { workspaceId: issue.workspaceId } } },
            ...(issue.projectId
              ? [{ projectMemberships: { some: { projectId: issue.projectId } } }]
              : []),
          ],
        }
      : { id: { in: [userId, ...(issue.assigneeId ? [issue.assigneeId] : [])] } },
    select: person.select,
  });

  const milestones = issue.projectId
    ? await prisma.milestone.findMany({
        where: { projectId: issue.projectId },
        select: { id: true, name: true },
        orderBy: { sortOrder: "asc" },
      })
    : [];

  const details: Array<[string, string]> = [
    ["Status", issue.status.name],
    ["Prioridade", issue.priority === "NO_PRIORITY" ? "Sem prioridade" : issue.priority],
    ["Tipo", issue.type],
    ["Responsável", issue.assignee?.name ?? issue.assignee?.email ?? "Ninguém"],
    ["Criada por", issue.creator?.name ?? issue.creator?.email ?? "—"],
    ["Milestone", issue.milestone?.name ?? "—"],
    ["Feature", issue.feature?.name ?? "—"],
    ["Criada em", formatDate(issue.createdAt)],
    ...(issue.resolvedAt ? [["Resolvida em", formatDate(issue.resolvedAt)] as [string, string]] : []),
  ];

  return (
    <div className="min-h-screen bg-surface p-8">
      <div className="mx-auto max-w-4xl">
        <Link
          href={issue.project ? `/projects/${issue.project.id}` : "/my-issues"}
          className="mb-4 inline-flex items-center gap-2 text-sm text-gray-300 hover:text-gray-100"
        >
          <ArrowLeft className="h-4 w-4" />
          {issue.project?.name ?? "My Issues"}
        </Link>

        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <span className="font-mono text-sm text-gray-400">#{issue.identifier}</span>
            <h1 className="mt-1 break-words text-2xl font-bold text-gray-100">{issue.title}</h1>
          </div>
          {permissions.canWrite && (
            <IssueEditButton
              issue={{
                id: issue.id,
                title: issue.title,
                description: issue.description,
                statusId: issue.statusId,
                priority: issue.priority,
                assigneeId: issue.assigneeId,
                projectId: issue.projectId,
                milestoneId: issue.milestoneId,
                workspaceId: issue.workspaceId,
                reportedAt: issue.reportedAt?.toISOString() ?? null,
                labels: issue.labels.map((l) => ({
                  labelId: l.labelId,
                  label: { name: l.label.name, color: l.label.color },
                })),
              }}
              statuses={statuses}
              users={users}
              milestones={milestones}
            />
          )}
        </div>

        {issue.labels.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {issue.labels.map(({ labelId, label }) => (
              <span
                key={labelId}
                className="rounded-full border px-3 py-1 text-xs font-medium"
                style={{ color: label.color, borderColor: `${label.color}66`, backgroundColor: `${label.color}20` }}
              >
                {label.name}
              </span>
            ))}
          </div>
        )}

        <dl className="mt-6 grid grid-cols-2 gap-4 rounded-lg border border-brand/30 p-6 sm:grid-cols-3">
          {details.map(([term, value]) => (
            <div key={term} className="min-w-0">
              <dt className="text-xs uppercase tracking-wide text-gray-400">{term}</dt>
              <dd className="mt-1 break-words text-sm text-gray-100">{value}</dd>
            </div>
          ))}
        </dl>

        <section className="mt-6 rounded-lg border border-brand/30 p-6">
          <h2 className="mb-3 text-lg font-semibold text-gray-100">Descrição</h2>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-200">
            {issue.description || "Sem descrição."}
          </p>
        </section>

        <IssueImages
          issueId={issue.id}
          canWrite={permissions.canWrite}
          attachments={(issue.attachments ?? []).map(toImage)}
        />

        <IssueComments
          issueId={issue.id}
          canWrite={permissions.canWrite}
          comments={issue.comments.map((c) => ({
            id: c.id,
            content: c.content,
            createdAt: c.createdAt.toISOString(),
            author: c.author.name ?? c.author.email,
            attachments: (c.attachments ?? []).map(toImage),
          }))}
        />
      </div>
    </div>
  );
}
