import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { removeIssueFiles } from "@/lib/attachments";
import { issuePermissionsFor } from "@/lib/access";
import { invalidIssueRef } from "@/lib/issue-refs";
import { z } from "zod";
import { calculateBusinessHours } from "@/lib/business-hours";

const updateIssueSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  statusId: z.string().optional(),
  projectId: z.string().nullable().optional(),
  milestoneId: z.string().nullable().optional(),
  featureId: z.string().nullable().optional(),
  assigneeId: z.string().nullable().optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW", "NO_PRIORITY"]).optional(),
  labelIds: z.array(z.string()).optional(),
  reportedAt: z.string().nullable().optional(),
});

// GET /api/issues/:id - Get issue by ID
export const GET = withAuth<{ params: Promise<{ id: string }> }>(async (
  req: NextRequest,
  userId: string,
  ctx
) => {
  const { id } = await ctx.params;

  try {
    const issue = await prisma.issue.findUnique({
      where: { id },
      include: {
        status: true,
        project: {
          select: {
            id: true,
            name: true,
          },
        },
        assignee: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
        creator: {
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
        comments: {
          include: {
            author: {
              select: {
                id: true,
                name: true,
                email: true,
                avatar: true,
              },
            },
          },
          orderBy: {
            createdAt: "asc",
          },
        },
      },
    });

    if (!issue) {
      const response = NextResponse.json(
        { error: "Issue not found" },
        { status: 404 }
      );
      return withCors(response);
    }

    // Check access
    if (!(await issuePermissionsFor(userId, issue))) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    const response = NextResponse.json(issue);
    return withCors(response);
  } catch (error) {
    console.error("Error fetching issue:", error);
    const response = NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
    return withCors(response);
  }
});

// PATCH /api/issues/:id - Update issue
export const PATCH = withAuth<{ params: Promise<{ id: string }> }>(async (
  req: NextRequest,
  userId: string,
  ctx
) => {
  const { id } = await ctx.params;

  try {
    const body = await req.json();
    console.log("Update issue body:", body);
    const validated = updateIssueSchema.safeParse(body);

    if (!validated.success) {
      console.log("Validation error:", validated.error);
      const response = NextResponse.json(
        { error: validated.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
      return withCors(response);
    }

    const issue = await prisma.issue.findUnique({
      where: { id },
      include: {
        status: true,
      },
    });

    if (!issue) {
      const response = NextResponse.json(
        { error: "Issue not found" },
        { status: 404 }
      );
      return withCors(response);
    }

    // Check access
    const permissions = await issuePermissionsFor(userId, issue);

    if (!permissions?.canWrite) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    // Colaborador restrito não move a issue de projeto nem a entrega a terceiros
    if (!permissions.seesAllIssues) {
      const { projectId, assigneeId } = validated.data;

      if (projectId !== undefined && projectId !== issue.projectId) {
        return withCors(NextResponse.json({ error: "You cannot move issues between projects" }, { status: 403 }));
      }

      if (assigneeId && assigneeId !== userId && assigneeId !== issue.assigneeId) {
        return withCors(NextResponse.json({ error: "You can only assign issues to yourself" }, { status: 403 }));
      }
    }

    // Só valida o que está mudando: reenviar o valor atual não é referência nova
    const changes = validated.data;
    const targetProjectId =
      changes.projectId !== undefined ? changes.projectId : issue.projectId;
    const changed = <T,>(next: T, current: T) => (next === current ? undefined : next);
    const invalid = await invalidIssueRef(issue.workspaceId, targetProjectId, {
      statusId: changed(changes.statusId, issue.statusId),
      projectId: changed(changes.projectId, issue.projectId),
      milestoneId: changed(changes.milestoneId, issue.milestoneId),
      featureId: changed(changes.featureId, issue.featureId),
      labelIds: changes.labelIds,
    });
    if (invalid) {
      return withCors(NextResponse.json({ error: invalid }, { status: 400 }));
    }

    const { labelIds, reportedAt, ...data } = validated.data;

    // Handle reportedAt conversion
    const reportedAtData = reportedAt !== undefined
      ? { reportedAt: reportedAt ? new Date(reportedAt) : null }
      : {};

    // Check if status is changing
    const additionalData: Record<string, unknown> = {};
    if (data.statusId && data.statusId !== issue.statusId) {
      const newStatus = await prisma.status.findUnique({
        where: { id: data.statusId },
      });

      if (newStatus) {
        const oldStatusType = issue.status.type;
        const newStatusType = newStatus.type;

        // When moving to IN_PROGRESS for the first time
        if (newStatusType === "IN_PROGRESS" && !issue.firstResponseAt) {
          additionalData.firstResponseAt = new Date();
        }

        // When moving to DONE
        if (newStatusType === "DONE" && oldStatusType !== "DONE") {
          const now = new Date();
          additionalData.resolvedAt = now;

          // Calculate resolution time in business hours
          const startDate = reportedAt !== undefined
            ? (reportedAt ? new Date(reportedAt) : issue.createdAt)
            : (issue.reportedAt || issue.createdAt);
          const resolutionTimeMinutes = calculateBusinessHours(startDate, now);
          additionalData.resolutionTimeMinutes = resolutionTimeMinutes;
        }

        // When reopening (moving from DONE to any other status)
        if (oldStatusType === "DONE" && newStatusType !== "DONE") {
          additionalData.reopenCount = issue.reopenCount + 1;
          additionalData.resolvedAt = null;
          additionalData.resolutionTimeMinutes = null;
        }
      }
    }

    // Auto-recalculate resolutionTimeMinutes if reportedAt changed and issue is already resolved
    if (reportedAt !== undefined && issue.resolvedAt && issue.status.type === "DONE") {
      const newReportedAt = reportedAt ? new Date(reportedAt) : issue.createdAt;
      const resolutionTimeMinutes = calculateBusinessHours(newReportedAt, issue.resolvedAt);
      additionalData.resolutionTimeMinutes = resolutionTimeMinutes;
    }

    // Update issue
    const updated = await prisma.issue.update({
      where: { id },
      data: {
        ...data,
        ...reportedAtData,
        ...additionalData,
        ...(labelIds !== undefined && {
          labels: {
            deleteMany: {},
            create: labelIds.map((labelId) => ({
              labelId,
            })),
          },
        }),
      },
      include: {
        status: true,
        project: {
          select: {
            id: true,
            name: true,
          },
        },
        assignee: {
          select: {
            id: true,
            name: true,
            email: true,
            avatar: true,
          },
        },
        creator: {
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
    });

    const response = NextResponse.json(updated);
    return withCors(response);
  } catch (error) {
    console.error("Error updating issue:", error);
    const response = NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
    return withCors(response);
  }
});

// DELETE /api/issues/:id - Delete issue
export const DELETE = withAuth<{ params: Promise<{ id: string }> }>(async (
  req: NextRequest,
  userId: string,
  ctx
) => {
  const { id } = await ctx.params;

  try {
    const issue = await prisma.issue.findUnique({
      where: { id },
    });

    if (!issue) {
      const response = NextResponse.json(
        { error: "Issue not found" },
        { status: 404 }
      );
      return withCors(response);
    }

    // Check access
    if (!(await issuePermissionsFor(userId, issue))?.canManage) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    await prisma.issue.delete({
      where: { id },
    });
    // O banco apaga as linhas em cascata; os arquivos são por nossa conta
    await removeIssueFiles(id);

    const response = NextResponse.json(
      { message: "Issue deleted successfully" },
      { status: 200 }
    );
    return withCors(response);
  } catch (error) {
    console.error("Error deleting issue:", error);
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
