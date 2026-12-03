import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { issueScopeWhereFor, permissionsFor } from "@/lib/access";
import { invalidIssueRef } from "@/lib/issue-refs";
import { z } from "zod";

const createIssueSchema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional(),
  workspaceId: z.string(),
  statusId: z.string(),
  projectId: z.string().optional(),
  milestoneId: z.string().optional(),
  featureId: z.string().optional(),
  assigneeId: z.string().optional(),
  priority: z.enum(["URGENT", "HIGH", "MEDIUM", "LOW", "NO_PRIORITY"]).optional(),
  type: z.enum(["FEATURE", "MAINTENANCE", "BUG", "IMPROVEMENT"]).default("FEATURE"),
  reportedAt: z.string().optional().transform((val) => {
    // Accept empty string, undefined, or date formats
    if (!val || val === "") return "";

    // If it's already in ISO format with timezone, return as is
    if (val.includes("Z") || val.match(/[+-]\d{2}:\d{2}$/)) {
      return val;
    }

    // If it's datetime-local format (YYYY-MM-DDTHH:mm), add seconds and Z
    if (val.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)) {
      return `${val}:00.000Z`;
    }

    // If it has seconds but no timezone (YYYY-MM-DDTHH:mm:ss)
    if (val.match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)) {
      return `${val}.000Z`;
    }

    return val;
  }),
  labelIds: z.array(z.string()).optional(),
});

// GET /api/issues - List all issues
export const GET = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const { searchParams } = new URL(req.url);
    const workspaceId = searchParams.get("workspaceId");
    const projectId = searchParams.get("projectId");
    const assigneeId = searchParams.get("assigneeId");
    const status = searchParams.get("status");
    const priority = searchParams.get("priority");

    // Escopo do usuário (workspaces + projetos concedidos um a um) — a regra
    // mora em @/lib/access, não copiada aqui.
    const scope = await issueScopeWhereFor(userId);

    // Os parâmetros da consulta só RESTRINGEM. Antes eles eram atribuídos ao
    // mesmo objeto do filtro de acesso, e `where.workspaceId = workspaceId`
    // SOBRESCREVIA a restrição: bastava pedir ?workspaceId=<qualquer> para ler
    // as issues de um workspace alheio (#3112). Com AND, filtro de usuário e
    // filtro de acesso não podem mais se anular.
    const filtros: Record<string, unknown> = {};

    if (workspaceId) {
      filtros.workspaceId = workspaceId;
    }

    if (projectId) {
      filtros.projectId = projectId;
    }

    if (assigneeId) {
      filtros.assigneeId = assigneeId;
    }

    if (status) {
      filtros.status = { type: status };
    }

    if (priority) {
      filtros.priority = priority;
    }

    const where = { AND: [scope, filtros] };

    const issues = await prisma.issue.findMany({
      where,
      include: {
        status: true,
        project: {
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
        _count: {
          select: {
            comments: true,
          },
        },
      },
      orderBy: {
        sortOrder: "asc",
      },
    });

    const response = NextResponse.json(issues);
    return withCors(response);
  } catch (error) {
    console.error("Error fetching issues:", error);
    const response = NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
    return withCors(response);
  }
});

// POST /api/issues - Create new issue
export const POST = withAuth(async (req: NextRequest, userId: string) => {
  try {
    const body = await req.json();
    console.log("Creating issue with body:", body);
    const validated = createIssueSchema.safeParse(body);

    if (!validated.success) {
      console.log("Validation failed:", validated.error);
      const response = NextResponse.json(
        {
          error: validated.error?.issues?.[0]?.message || "Validation failed",
          details: validated.error?.issues || []
        },
        { status: 400 }
      );
      return withCors(response);
    }

    const { workspaceId, labelIds, reportedAt, ...data } = validated.data;

    // Acesso pelo workspace, ou pelo projeto em que a issue vai nascer
    const permissions = await permissionsFor(userId, workspaceId, data.projectId);

    if (!permissions?.canWrite) {
      return withCors(NextResponse.json({ error: "Access denied to workspace" }, { status: 403 }));
    }

    // Colaborador restrito só atribui a si mesmo (ou deixa sem responsável)
    if (!permissions.seesAllIssues && data.assigneeId && data.assigneeId !== userId) {
      return withCors(NextResponse.json({ error: "You can only assign issues to yourself" }, { status: 403 }));
    }

    const invalid = await invalidIssueRef(workspaceId, data.projectId, { ...data, labelIds });
    if (invalid) {
      return withCors(NextResponse.json({ error: invalid }, { status: 400 }));
    }

    // Get all issues for this workspace to find the highest identifier
    const existingIssues = await prisma.issue.findMany({
      where: { workspaceId },
      select: { identifier: true },
    });

    // Generate next identifier number
    let nextNumber = 1;
    if (existingIssues.length > 0) {
      const identifierNumbers = existingIssues
        .map((issue) => parseInt(issue.identifier, 10))
        .filter((num) => !isNaN(num));

      if (identifierNumbers.length > 0) {
        nextNumber = Math.max(...identifierNumbers) + 1;
      }
    }

    const identifier = nextNumber.toString();

    const issue = await prisma.issue.create({
      data: {
        ...data,
        workspaceId,
        identifier,
        creatorId: userId,
        reportedAt: reportedAt && reportedAt !== "" ? new Date(reportedAt) : undefined,
        labels: labelIds
          ? {
              create: labelIds.map((labelId) => ({
                labelId,
              })),
            }
          : undefined,
      },
      include: {
        status: true,
        project: {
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

    const response = NextResponse.json(issue, { status: 201 });
    return withCors(response);
  } catch (error) {
    console.error("Error creating issue:", error);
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
