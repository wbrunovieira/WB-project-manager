import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { permissionsFor, isOwnIssue } from "@/lib/access";
import { z } from "zod";

const updateMilestoneSchema = z.object({
  name: z.string().min(1, "Name is required").optional(),
  description: z.string().optional(),
  startDate: z.string().optional(),
  targetDate: z.string().optional(),
});

// GET /api/milestones/[id] - Get milestone by ID
export const GET = withAuth<{ params: Promise<{ id: string }> }>(async (
  req: NextRequest,
  userId: string,
  ctx
) => {
  try {
    const { id } = await ctx.params;

    const milestone = await prisma.milestone.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, workspaceId: true } },
        issues: {
          include: {
            status: true,
            assignee: { select: { id: true, name: true, email: true, avatar: true } },
          },
        },
        _count: {
          select: {
            issues: true,
          },
        },
      },
    });

    if (!milestone) {
      const response = NextResponse.json(
        { error: "Milestone not found" },
        { status: 404 }
      );
      return withCors(response);
    }

    const permissions = await permissionsFor(
      userId,
      milestone.project.workspaceId,
      milestone.project.id
    );

    if (!permissions) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    if (!permissions.seesAllIssues) {
      milestone.issues = milestone.issues.filter((issue) => isOwnIssue(userId, issue));
      milestone._count = { issues: milestone.issues.length };
    }

    const response = NextResponse.json(milestone);
    return withCors(response);
  } catch (error) {
    console.error("Error fetching milestone:", error);
    const response = NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
    return withCors(response);
  }
});

// PATCH /api/milestones/[id] - Update milestone
export const PATCH = withAuth<{ params: Promise<{ id: string }> }>(async (
  req: NextRequest,
  userId: string,
  ctx
) => {
  try {
    const { id } = await ctx.params;
    const body = await req.json();
    const validated = updateMilestoneSchema.safeParse(body);

    if (!validated.success) {
      const response = NextResponse.json(
        { error: validated.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
      return withCors(response);
    }

    // Check access
    const milestone = await prisma.milestone.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, workspaceId: true } },
      },
    });

    if (!milestone) {
      const response = NextResponse.json(
        { error: "Milestone not found" },
        { status: 404 }
      );
      return withCors(response);
    }

    const permissions = await permissionsFor(
      userId,
      milestone.project.workspaceId,
      milestone.project.id
    );

    if (!permissions?.canManage) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    const { startDate, targetDate, ...data } = validated.data;

    const updateData: Record<string, unknown> = { ...data };
    if (startDate !== undefined) {
      updateData.startDate = startDate ? new Date(startDate) : null;
    }
    if (targetDate !== undefined) {
      updateData.targetDate = targetDate ? new Date(targetDate) : null;
    }

    const updatedMilestone = await prisma.milestone.update({
      where: { id },
      data: updateData,
    });

    const response = NextResponse.json(updatedMilestone);
    return withCors(response);
  } catch (error) {
    console.error("Error updating milestone:", error);
    const response = NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
    return withCors(response);
  }
});

// DELETE /api/milestones/[id] - Delete milestone
export const DELETE = withAuth<{ params: Promise<{ id: string }> }>(async (
  req: NextRequest,
  userId: string,
  ctx
) => {
  try {
    const { id } = await ctx.params;

    // Check access
    const milestone = await prisma.milestone.findUnique({
      where: { id },
      include: {
        project: { select: { id: true, workspaceId: true } },
      },
    });

    if (!milestone) {
      const response = NextResponse.json(
        { error: "Milestone not found" },
        { status: 404 }
      );
      return withCors(response);
    }

    const permissions = await permissionsFor(
      userId,
      milestone.project.workspaceId,
      milestone.project.id
    );

    if (!permissions?.canManage) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    await prisma.milestone.delete({
      where: { id },
    });

    const response = NextResponse.json({ success: true });
    return withCors(response);
  } catch (error) {
    console.error("Error deleting milestone:", error);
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
