import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { projectScopeWhere, issueScopeWhere, scopeFor } from "@/lib/access";
import { z } from "zod";

const createProjectSchema = z.object({
  name: z.string().min(1, "Name is required"),
  description: z.string().optional(),
  workspaceId: z.string(),
  type: z.enum(["DEVELOPMENT", "MAINTENANCE"]).optional(),
  status: z.enum(["PLANNED", "IN_PROGRESS", "COMPLETED", "CANCELED"]).optional(),
  startDate: z.string().optional(),
  targetDate: z.string().optional(),
});

// GET /api/projects - List all projects
export const GET = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get("workspaceId");
    const status = searchParams.get("status");

    // Escopo do usuário (workspaces + projetos concedidos um a um).
    const access = await scopeFor(userId);
    const scope = projectScopeWhere(access);

    // Os parâmetros da consulta só RESTRINGEM. Antes dividiam o objeto com o
    // filtro de acesso, e `where.workspaceId = workspaceId` o sobrescrevia:
    // bastava pedir ?workspaceId=<alheio> para listar projetos de um workspace
    // do qual não se é membro (#3113).
    const filtros: Record<string, unknown> = {};

    if (workspaceId) {
      filtros.workspaceId = workspaceId;
    }

    if (status) {
      filtros.status = status;
    }

    const where = { AND: [scope, filtros] };

    const projects = await prisma.project.findMany({
      where,
      include: {
        workspace: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
        // A contagem respeita o que o usuário enxerga
        _count: {
          select: {
            issues: { where: issueScopeWhere(userId, access) },
          },
        },
      },
      orderBy: {
        updatedAt: "desc",
      },
    });

    const response = NextResponse.json(projects);
    return withCors(response);
  } catch (error) {
    console.error("Error fetching projects:", error);
    const response = NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
    return withCors(response);
  }
});

// POST /api/projects - Create new project
export const POST = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const body = await req.json();
    const validated = createProjectSchema.safeParse(body);

    if (!validated.success) {
      const response = NextResponse.json(
        { error: validated.error.issues[0]?.message || "Validation failed" },
        { status: 400 }
      );
      return withCors(response);
    }

    const { workspaceId, startDate, targetDate, ...data } = validated.data;

    // Check if user has access to workspace
    const membership = await prisma.workspaceMember.findUnique({
      where: {
        userId_workspaceId: {
          userId,
          workspaceId,
        },
      },
    });

    if (!membership || membership.role === "GUEST") {
      const response = NextResponse.json(
        { error: "Access denied to workspace" },
        { status: 403 }
      );
      return withCors(response);
    }

    // A new project goes to the TOP of its workspace: you just created it, so it
    // is what you want to see — and with pagination it would otherwise be born on
    // the last page, out of sight.
    //
    // One write instead of reindexing every sibling: order is relative, so going
    // below the current minimum is enough, negative values included. The first
    // drag normalizes the workspace back to 0..n, since /api/projects/reorder
    // rewrites sortOrder from the array index.
    const minSort = await prisma.project.aggregate({
      where: { workspaceId },
      _min: { sortOrder: true },
    });
    const nextSortOrder =
      minSort._min.sortOrder === null ? 0 : minSort._min.sortOrder - 1;

    const project = await prisma.project.create({
      data: {
        ...data,
        workspaceId,
        sortOrder: nextSortOrder,
        startDate: startDate ? new Date(startDate) : null,
        targetDate: targetDate ? new Date(targetDate) : null,
      },
      include: {
        workspace: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
    });

    const response = NextResponse.json(project, { status: 201 });
    return withCors(response);
  } catch (error) {
    console.error("Error creating project:", error);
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
