import { issueScopeWhereFor } from "@/lib/access";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { DashboardClient } from "@/components/dashboard/dashboard-client";

export default async function DashboardPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  // Get all user's workspaces
  const workspaceMemberships = await prisma.workspaceMember.findMany({
    where: {
      userId: session.user.id,
    },
    include: {
      workspace: true,
    },
  });

  // Issues que o usuário alcança
  const issues = await prisma.issue.findMany({
    where: {
      AND: [await issueScopeWhereFor(session.user.id as string), { projectId: { not: null } }],
    },
    include: {
      status: true,
      project: {
        include: {
          workspace: true,
        },
      },
      assignee: { select: { id: true, name: true, email: true, avatar: true } },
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

  return (
    <>
      {/* Welcome Section */}
      <div className="border-b border-brand/20 bg-gradient-to-r from-surface to-surface-elevated px-8 py-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-100 mb-2">
              Welcome back, {session.user.name?.split(" ")[0]}!
            </h1>
            <p className="text-gray-400 flex items-center gap-2">
              <span className="inline-flex items-center justify-center rounded-full bg-accent/20 px-3 py-1 text-sm font-semibold text-accent">
                {issues.length}
              </span>
              <span>
                issue{issues.length !== 1 ? "s" : ""} across all projects
              </span>
            </p>
          </div>
          <div className="hidden md:flex items-center gap-3">
            <div className="h-16 w-px bg-brand/30"></div>
            <div className="text-right">
              <div className="text-xs text-gray-400 uppercase tracking-wide">Active Workspaces</div>
              <div className="text-2xl font-bold text-gray-100">{workspaceMemberships.length}</div>
            </div>
          </div>
        </div>
      </div>

      <DashboardClient issues={issues} />
    </>
  );
}
