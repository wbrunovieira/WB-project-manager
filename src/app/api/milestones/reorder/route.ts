import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { permissionsFor } from "@/lib/access";

// POST /api/milestones/reorder - Reorder milestones
export const POST = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const body = await req.json();
    const { milestoneId, sortedMilestoneIds } = body;

    if (!milestoneId || !Array.isArray(sortedMilestoneIds)) {
      const response = NextResponse.json(
        { error: "Missing milestoneId or sortedMilestoneIds array" },
        { status: 400 }
      );
      return withCors(response);
    }

    // Get the milestone to check access
    const milestone = await prisma.milestone.findUnique({
      where: { id: milestoneId },
      include: {
        project: true,
      },
    });

    if (!milestone) {
      const response = NextResponse.json(
        { error: "Milestone not found" },
        { status: 404 }
      );
      return withCors(response);
    }

    // Check access
    const permissions = await permissionsFor(
      userId,
      milestone.project.workspaceId,
      milestone.projectId
    );

    if (!permissions?.canManage) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    // A lista só pode conter milestones do projeto verificado acima
    const inProject = await prisma.milestone.findMany({
      where: { id: { in: sortedMilestoneIds }, projectId: milestone.projectId },
      select: { id: true },
    });
    if (inProject.length !== new Set(sortedMilestoneIds).size) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    // Update all milestones with their new sortOrder in a transaction
    await prisma.$transaction(
      sortedMilestoneIds.map((id: string, index: number) =>
        prisma.milestone.update({
          where: { id },
          data: { sortOrder: index },
        })
      )
    );

    const response = NextResponse.json({ success: true });
    return withCors(response);
  } catch (error) {
    console.error("Error reordering milestone:", error);
    const response = NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
    return withCors(response);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  const response = new NextResponse(null, { status: 204 });
  return withCors(response);
}
