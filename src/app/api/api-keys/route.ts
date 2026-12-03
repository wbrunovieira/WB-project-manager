import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth, withCors } from "@/lib/api-auth";
import { generateApiKey, hashApiKey } from "@/lib/api-key";
import { z } from "zod";

/**
 * Cada usuário gerencia as PRÓPRIAS chaves, e só pela sessão do navegador.
 *
 * Uma chave não cria outra: senão um agente com uma chave vazada garantiria
 * acesso que sobrevive à revogação dela.
 */
const createKeySchema = z.object({ name: z.string().trim().min(1, "Name is required").max(80) });

const keySelect = {
  id: true,
  name: true,
  createdAt: true,
  lastUsedAt: true,
  revokedAt: true,
} as const;

const json = (body: unknown, status = 200) => withCors(NextResponse.json(body, { status }));
const viaApiKey = (req: NextRequest) => req.headers.get("authorization")?.startsWith("Bearer ");
const SESSION_ONLY = "API keys can only be managed from a browser session";

// GET /api/api-keys - Minhas chaves (nunca o valor)
export const GET = withAuth(async (req: NextRequest, userId: string) => {
  if (viaApiKey(req)) return json({ error: SESSION_ONLY }, 403);

  try {
    const keys = await prisma.apiKey.findMany({
      where: { userId },
      select: keySelect,
      orderBy: { createdAt: "desc" },
    });
    return json(keys);
  } catch (error) {
    console.error("Error fetching API keys:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// POST /api/api-keys - Criar chave. O valor aparece só nesta resposta.
export const POST = withAuth(async (req: NextRequest, userId: string) => {
  if (viaApiKey(req)) return json({ error: SESSION_ONLY }, 403);

  try {
    const validated = createKeySchema.safeParse(await req.json());
    if (!validated.success) {
      return json({ error: validated.error.issues[0]?.message || "Validation failed" }, 400);
    }

    const key = generateApiKey();
    const row = await prisma.apiKey.create({
      data: { name: validated.data.name, hash: hashApiKey(key), userId },
      select: keySelect,
    });

    return json({ ...row, key }, 201);
  } catch (error) {
    console.error("Error creating API key:", error);
    return json({ error: "Internal server error" }, 500);
  }
});

// OPTIONS handler for CORS
export async function OPTIONS() {
  return withCors(new NextResponse(null, { status: 204 }));
}
