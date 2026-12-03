import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { checkMemberAdmin } from "@/lib/project-members";
import bcrypt from "bcryptjs";
import { z } from "zod";

const addMemberSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum(["ADMIN", "MEMBER", "GUEST"]).default("MEMBER"),
  // Só para criar a conta de quem ainda não tem: o cadastro público é fechado
  name: z.string().min(1).optional(),
  password: z.string().min(8, "Password must be at least 8 characters").optional(),
});

const memberSelect = {
  id: true,
  role: true,
  createdAt: true,
  user: { select: { id: true, name: true, email: true } },
} as const;

type Ctx = { params: Promise<{ id: string }> };

const json = (body: unknown, status = 200) => withCors(NextResponse.json(body, { status }));

// GET /api/projects/:id/members - Quem tem acesso direto ao projeto
export const GET = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const admin = await checkMemberAdmin(req, userId, id);
    if ("error" in admin) return json({ error: admin.error }, admin.status);

    const members = await prisma.projectMember.findMany({
      where: { projectId: id },
      select: memberSelect,
      orderBy: { createdAt: "asc" },
    });

    return json(members);
  } catch (error) {
    console.error("Error fetching project members:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// POST /api/projects/:id/members - Conceder acesso (cria a conta se preciso)
export const POST = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  const { id } = await ctx.params;

  try {
    const admin = await checkMemberAdmin(req, userId, id);
    if ("error" in admin) return json({ error: admin.error }, admin.status);

    const validated = addMemberSchema.safeParse(await req.json());
    if (!validated.success) {
      return json({ error: validated.error.issues[0]?.message || "Validation failed" }, 400);
    }

    const { role, name, password } = validated.data;
    const email = validated.data.email.trim();

    let user = await prisma.user.findUnique({ where: { email }, select: { id: true } });

    if (user) {
      const inWorkspace = await prisma.workspaceMember.findUnique({
        where: { userId_workspaceId: { userId: user.id, workspaceId: admin.workspaceId } },
      });
      if (inWorkspace) {
        return json({ error: "User already has access through the workspace" }, 400);
      }
    } else {
      if (!name || !password) {
        return json({ error: "Name and password are required to create a new account" }, 400);
      }
      user = await prisma.user.create({
        data: { email, name, password: await bcrypt.hash(password, 10) },
        select: { id: true },
      });
    }

    const member = await prisma.projectMember.upsert({
      where: { userId_projectId: { userId: user.id, projectId: id } },
      create: { userId: user.id, projectId: id, role },
      update: { role },
      select: memberSelect,
    });

    return json(member, 201);
  } catch (error) {
    console.error("Error adding project member:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
