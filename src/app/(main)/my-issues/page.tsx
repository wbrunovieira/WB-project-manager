import { issueScopeWhereFor, scopeFor, projectScopeWhere } from "@/lib/access";
import { PermissionsProvider } from "@/contexts/permissions-context";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { MyIssuesClient } from "@/components/issues/my-issues-client";

export default async function MyIssuesPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  // Get all issues assigned to or created by the user
  const issues = await prisma.issue.findMany({
    where: {
      AND: [
        // Quem perdeu o acesso não continua vendo as issues antigas
        await issueScopeWhereFor(session.user.id as string),
        { OR: [{ assigneeId: session.user.id }, { creatorId: session.user.id }] },
      ],
    },
    include: {
      status: true,
      project: {
        select: {
          id: true,
          name: true,
        },
      },
      milestone: {
        select: {
          id: true,
          name: true,
        },
      },
      feature: true,
      assignee: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
      labels: {
        include: {
          label: true,
        },
      },
    },
    orderBy: {
      updatedAt: "desc",
    },
  });

  // O workspace do usuário ou, para colaborador, o do primeiro projeto dele
  const userId = session.user.id as string;
  const workspaceMember = await prisma.workspaceMember.findFirst({ where: { userId } });
  const projectMember = workspaceMember
    ? null
    : await prisma.projectMember.findFirst({
        where: { userId },
        include: { project: { select: { workspaceId: true } } },
      });
  const workspaceId = workspaceMember?.workspaceId ?? projectMember?.project.workspaceId;

  if (!workspaceId) {
    return (
      <div className="min-h-screen bg-surface p-8 text-gray-300">
        Você ainda não tem acesso a nenhum projeto.
      </div>
    );
  }

  const scope = await scopeFor(userId);
  const projectWhere = { AND: [projectScopeWhere(scope)], workspaceId };

  // Get statuses, users, and projects for create modal
  const statuses = await prisma.status.findMany({
    where: { workspaceId },
    select: {
      id: true,
      name: true,
      type: true,
    },
    orderBy: {
      position: "asc",
    },
  });

  const users = await prisma.user.findMany({
    where: workspaceMember
      ? {
          OR: [
            { workspaces: { some: { workspaceId } } },
            { projectMemberships: { some: { project: { workspaceId } } } },
          ],
        }
      : { id: { in: [userId, ...issues.flatMap((i) => (i.assigneeId ? [i.assigneeId] : []))] } },
    select: {
      id: true,
      name: true,
      email: true,
    },
  });

  const projects = await prisma.project.findMany({
    where: projectWhere,
    select: {
      id: true,
      name: true,
    },
  });

  // Get all milestones from workspace projects
  const milestones = await prisma.milestone.findMany({
    where: { project: projectWhere },
    select: {
      id: true,
      name: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  const serializedIssues = issues.map((issue) => ({
    ...issue,
    reportedAt: issue.reportedAt?.toISOString() ?? null,
    createdAt: issue.createdAt.toISOString(),
    resolvedAt: issue.resolvedAt?.toISOString() ?? null,
  }));

  // Aqui há issues de vários projetos: quem não tem o workspace não apaga nem
  // reordena, e toda issue nova precisa nascer num projeto
  const isWorkspaceMember = Boolean(workspaceMember) && workspaceMember?.role !== "GUEST";
  const permissions = {
    seesAllIssues: Boolean(workspaceMember),
    canWrite: Boolean(workspaceMember) ? isWorkspaceMember : scope.ownOnlyProjectIds.length + scope.managedProjectIds.length > 0,
    canManage: isWorkspaceMember,
    isWorkspaceMember,
  };

  return (
    <PermissionsProvider value={permissions}>
    <div className="min-h-screen bg-surface p-8">
      <MyIssuesClient
        defaultProjectId={workspaceMember ? undefined : projects[0]?.id}
        issues={serializedIssues}
        statuses={statuses}
        users={users}
        projects={projects}
        milestones={milestones}
        workspaceId={workspaceId}
      />
    </div>
    </PermissionsProvider>
  );
}
