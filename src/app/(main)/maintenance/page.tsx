import { scopeFor, issueScopeWhere, projectScopeWhere } from "@/lib/access";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { MaintenanceDashboardClient } from "@/components/maintenance/maintenance-dashboard-client";

export default async function MaintenanceDashboardPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const userId = session.user.id as string;
  const scope = await scopeFor(userId);

  // Get all maintenance and bug issues
  const issues = await prisma.issue.findMany({
    where: {
      AND: [issueScopeWhere(userId, scope)],
      type: { in: ["MAINTENANCE", "BUG"] },
    },
    include: {
      status: true,
      project: {
        select: {
          id: true,
          name: true,
          type: true,
        },
      },
      assignee: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  // Get all maintenance projects
  const maintenanceProjects = await prisma.project.findMany({
    where: {
      AND: [projectScopeWhere(scope)],
      type: "MAINTENANCE",
    },
    select: {
      id: true,
      name: true,
      _count: {
        select: {
          issues: { where: issueScopeWhere(userId, scope) },
        },
      },
    },
  });

  return (
    <div className="min-h-screen bg-surface">
      <MaintenanceDashboardClient
        issues={issues}
        maintenanceProjects={maintenanceProjects}
      />
    </div>
  );
}
