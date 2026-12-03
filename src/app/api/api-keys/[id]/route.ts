import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";

type Ctx = { params: Promise<{ id: string }> };

const json = (body: unknown, status = 200) => withCors(NextResponse.json(body, { status }));

// DELETE /api/api-keys/:id - Revogar uma chave minha
export const DELETE = withAuth<Ctx>(async (req: NextRequest, userId: string, ctx) => {
  if (req.headers.get("authorization")?.startsWith("Bearer ")) {
    return json({ error: "API keys can only be managed from a browser session" }, 403);
  }

  const { id } = await ctx.params;

  try {
    // Revogação é soft: a linha preserva o histórico de uso
    const { count } = await prisma.apiKey.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) return json({ error: "API key not found" }, 404);

    return json({ success: true });
  } catch (error) {
    console.error("Error revoking API key:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
