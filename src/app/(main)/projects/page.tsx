import { scopeFor, projectScopeWhere, issueScopeWhere } from "@/lib/access";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { ProjectsHeader } from "@/components/projects/projects-header";
import { ProjectsListClient } from "@/components/projects/projects-list-client";

export default async function ProjectsPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  // Os projetos que o usuário alcança, pelo workspace ou um a um
  const userId = session.user.id as string;
  const scope = await scopeFor(userId);
  const found = await prisma.project.findMany({
    where: projectScopeWhere(scope),
    include: {
      workspace: { select: { id: true, name: true, icon: true } },
      issues: { where: issueScopeWhere(userId, scope), include: { status: true } },
    },
    orderBy: [{ workspace: { name: "asc" } }, { sortOrder: "asc" }],
  });

  const memberships = await prisma.workspaceMember.findMany({
    where: { userId, role: { not: "GUEST" } },
    include: { workspace: { select: { id: true, name: true } } },
    orderBy: { workspace: { name: "asc" } },
  });
  const workspaces = memberships.map((wm) => ({ id: wm.workspaceId, name: wm.workspace.name }));
  const managed = new Set(workspaces.map((w) => w.id));

  // Group projects by workspace
  const groups = new Map<string, { id: string; name: string; icon: string | null; canManage: boolean; projects: typeof found }>();
  for (const project of found) {
    const group = groups.get(project.workspaceId) ?? {
      ...project.workspace,
      canManage: managed.has(project.workspaceId),
      projects: [],
    };
    group.projects.push(project);
    groups.set(project.workspaceId, group);
  }
  const workspacesWithProjects = [...groups.values()];

  return (
    <div className="min-h-screen bg-canvas">
      <div className="mx-auto max-w-7xl px-6 py-8">
        <ProjectsHeader workspaces={workspaces} />
        <ProjectsListClient workspacesWithProjects={workspacesWithProjects} />
      </div>
    </div>
  );
}
