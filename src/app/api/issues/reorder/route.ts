import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { issuePermissionsFor } from "@/lib/access";

// POST /api/issues/reorder - Reorder issues
export const POST = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const body = await req.json();
    const { issueId, statusType, sortedIssueIds } = body;

    if (!issueId || !statusType || !sortedIssueIds || !Array.isArray(sortedIssueIds)) {
      const response = NextResponse.json(
        { error: "Missing issueId, statusType, or sortedIssueIds" },
        { status: 400 }
      );
      return withCors(response);
    }

    // Get the issue to check access
    const issue = await prisma.issue.findUnique({
      where: { id: issueId },
      include: { status: true },
    });

    if (!issue) {
      const response = NextResponse.json(
        { error: "Issue not found" },
        { status: 404 }
      );
      return withCors(response);
    }

    // Reordenar reescreve a posição de várias issues: exige gerência
    if (!(await issuePermissionsFor(userId, issue))?.canManage) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    // Verify the status type matches
    if (issue.status.type !== statusType) {
      const response = NextResponse.json(
        { error: "Status type mismatch" },
        { status: 400 }
      );
      return withCors(response);
    }

    // A permissão foi verificada para o escopo desta issue; a lista não pode
    // trazer issues de fora dele
    const member = await prisma.workspaceMember.findUnique({
      where: { userId_workspaceId: { userId, workspaceId: issue.workspaceId } },
      select: { id: true },
    });
    const inScope = await prisma.issue.findMany({
      where: {
        id: { in: sortedIssueIds },
        workspaceId: issue.workspaceId,
        ...(member ? {} : { projectId: issue.projectId }),
      },
      select: { id: true },
    });
    if (inScope.length !== new Set(sortedIssueIds).size) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    // Update sortOrder for all issues in the sorted list
    // Using a transaction to ensure atomicity
    await prisma.$transaction(
      sortedIssueIds.map((id: string, index: number) =>
        prisma.issue.update({
          where: { id },
          data: { sortOrder: index },
        })
      )
    );

    const response = NextResponse.json({ success: true });
    return withCors(response);
  } catch (error) {
    console.error("Error reordering issue:", error);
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
