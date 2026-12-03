import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { issuePermissionsFor, issueScopeWhereFor } from "@/lib/access";

// POST /api/time-entries - Start a new time entry
export const POST = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const body = await req.json();
    const { issueId, description } = body;

    if (!issueId) {
      const response = NextResponse.json(
        { error: "Issue ID is required" },
        { status: 400 }
      );
      return withCors(response);
    }

    // Registrar tempo é escrever na issue — e a resposta devolve os dados dela
    const issue = await prisma.issue.findUnique({
      where: { id: issueId },
      select: { workspaceId: true, projectId: true, assigneeId: true, creatorId: true },
    });

    if (!issue) {
      return withCors(NextResponse.json({ error: "Issue not found" }, { status: 404 }));
    }

    if (!(await issuePermissionsFor(userId, issue))?.canWrite) {
      return withCors(NextResponse.json({ error: "Access denied" }, { status: 403 }));
    }

    // Check if there's already an active time entry for this specific issue
    const activeEntryForIssue = await prisma.timeEntry.findFirst({
      where: {
        userId,
        issueId,
        endTime: null,
      },
    });

    if (activeEntryForIssue) {
      const response = NextResponse.json(
        { error: "You already have an active timer for this issue." },
        { status: 400 }
      );
      return withCors(response);
    }

    // Create new time entry
    const timeEntry = await prisma.timeEntry.create({
      data: {
        issueId,
        userId,
        startTime: new Date(),
        description,
      },
      include: {
        issue: {
          include: {
            project: true,
            status: true,
            milestone: true,
          },
        },
      },
    });

    const response = NextResponse.json(timeEntry);
    return withCors(response);
  } catch (error) {
    console.error("Error creating time entry:", error);
    const response = NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
    return withCors(response);
  }
});

// GET /api/time-entries - Get all active time entries for current user
export const GET = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const activeEntries = await prisma.timeEntry.findMany({
      where: {
        userId,
        endTime: null,
        // Quem perdeu o acesso à issue não continua lendo os dados dela
        issue: await issueScopeWhereFor(userId),
      },
      include: {
        issue: {
          include: {
            project: true,
            status: true,
            milestone: true,
          },
        },
      },
      orderBy: {
        startTime: 'desc',
      },
    });

    const response = NextResponse.json(activeEntries);
    return withCors(response);
  } catch (error) {
    console.error("Error fetching active time entries:", error);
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
