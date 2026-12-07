import { describe, test, expect, inject, beforeAll } from 'vitest'

/**
 * E2E: fluxo completo de um agente externo operando a API via API key,
 * contra o servidor de produção real (standalone) e SQLite real.
 * Os testes rodam em sequência e compartilham estado (issue criada etc.).
 */

const e2e = inject('e2e')

interface IssueResponse {
  id: string
  title: string
  identifier: string
  statusId: string
  sortOrder: number
  firstResponseAt: string | null
  resolvedAt: string | null
  resolutionTimeMinutes: number | null
  reopenCount: number
  status: { id: string; type: string }
}

function api(pathname: string, init: RequestInit = {}, bearer: string | null = e2e.apiKey) {
  const headers = new Headers(init.headers)
  if (bearer) headers.set('Authorization', `Bearer ${bearer}`)
  if (init.body) headers.set('Content-Type', 'application/json')
  return fetch(`${e2e.baseUrl}${pathname}`, { ...init, headers })
}

let issueId: string

describe('fluxo de agente via API key (e2e)', () => {
  test('1. GET /api/health sem auth → 200', async () => {
    const res = await api('/api/health', {}, null)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { status: string }
    expect(body.status).toBe('healthy')
  })

  test('2. sem Authorization → 401 em issues, projects e PATCH', async () => {
    const issues = await api('/api/issues', {}, null)
    expect(issues.status).toBe(401)

    const projects = await api('/api/projects', {}, null)
    expect(projects.status).toBe(401)

    const patch = await api(
      '/api/issues/nao-existe',
      { method: 'PATCH', body: JSON.stringify({ title: 'x' }) },
      null
    )
    expect(patch.status).toBe(401)
  })

  test('3. Bearer errado → 401 com headers CORS', async () => {
    const res = await api('/api/issues', {}, 'chave-completamente-errada')
    expect(res.status).toBe(401)
    // Correção da revisão: os 401 do withAuth agora vêm com CORS.
    expect(res.headers.get('access-control-allow-origin')).toBeTruthy()
    const body = (await res.json()) as { error: string }
    expect(body.error).toBe('Invalid API key')
  })

  test('4. GET /api/workspaces e /api/projects com Bearer → 200 com dados do seed', async () => {
    const wsRes = await api('/api/workspaces')
    expect(wsRes.status).toBe(200)
    const workspaces = (await wsRes.json()) as Array<{ id: string; slug: string; role: string }>
    const ws = workspaces.find((w) => w.id === e2e.workspaceId)
    expect(ws).toBeDefined()
    expect(ws?.slug).toBe('e2e-workspace')
    expect(ws?.role).toBe('OWNER')

    const projRes = await api('/api/projects')
    expect(projRes.status).toBe(200)
    const projects = (await projRes.json()) as Array<{ id: string; name: string }>
    expect(projects.some((p) => p.id === e2e.projectId)).toBe(true)
  })

  test('5. POST /api/issues cria; GET lista; GET /api/issues/[id] lê', async () => {
    const createRes = await api('/api/issues', {
      method: 'POST',
      body: JSON.stringify({
        title: 'Issue criada pelo agente e2e',
        description: 'Fluxo completo via API key',
        workspaceId: e2e.workspaceId,
        projectId: e2e.projectId,
        statusId: e2e.statusTodoId,
        priority: 'HIGH',
        type: 'FEATURE',
      }),
    })
    expect(createRes.status).toBe(201)
    const created = (await createRes.json()) as IssueResponse
    expect(created.id).toBeTruthy()
    issueId = created.id

    const listRes = await api(`/api/issues?workspaceId=${e2e.workspaceId}`)
    expect(listRes.status).toBe(200)
    const list = (await listRes.json()) as IssueResponse[]
    expect(list.some((i) => i.id === issueId)).toBe(true)

    const getRes = await api(`/api/issues/${issueId}`)
    expect(getRes.status).toBe(200)
    const fetched = (await getRes.json()) as IssueResponse
    expect(fetched.title).toBe('Issue criada pelo agente e2e')
  })

  test('6. GET /api/issues/[id]/time com Bearer → 200 (membership ok)', async () => {
    const res = await api(`/api/issues/${issueId}/time`)
    expect(res.status).toBe(200)
    const body = (await res.json()) as { totalSeconds: number; activeEntries: number }
    expect(body.totalSeconds).toBe(0)
    expect(body.activeEntries).toBe(0)
  })

  test('7. PATCH → IN_PROGRESS seta firstResponseAt', async () => {
    const res = await api(`/api/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify({ statusId: e2e.statusInProgressId }),
    })
    expect(res.status).toBe(200)
    const updated = (await res.json()) as IssueResponse
    expect(updated.firstResponseAt).toBeTruthy()
    expect(updated.resolvedAt).toBeNull()
  })

  test('8. PATCH → DONE seta resolvedAt e resolutionTimeMinutes', async () => {
    const res = await api(`/api/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify({ statusId: e2e.statusDoneId }),
    })
    expect(res.status).toBe(200)
    const updated = (await res.json()) as IssueResponse
    expect(updated.resolvedAt).toBeTruthy()
    expect(typeof updated.resolutionTimeMinutes).toBe('number')
    expect(updated.resolutionTimeMinutes as number).toBeGreaterThanOrEqual(0)
  })

  test('9. PATCH reabrir (DONE → TODO) incrementa reopenCount e limpa resolvedAt', async () => {
    const res = await api(`/api/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify({ statusId: e2e.statusTodoId }),
    })
    expect(res.status).toBe(200)
    const updated = (await res.json()) as IssueResponse
    expect(updated.reopenCount).toBe(1)
    expect(updated.resolvedAt).toBeNull()
    expect(updated.resolutionTimeMinutes).toBeNull()
  })

  test('10. POST /api/issues/bulk cria 3 issues', async () => {
    const res = await api('/api/issues/bulk', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: e2e.workspaceId,
        issues: [1, 2, 3].map((n) => ({
          title: `Issue bulk ${n}`,
          statusId: e2e.statusTodoId,
          projectId: e2e.projectId,
          type: 'MAINTENANCE',
        })),
      }),
    })
    expect(res.status).toBe(201)
    const body = (await res.json()) as { success: boolean; count: number }
    expect(body.success).toBe(true)
    expect(body.count).toBe(3)
  })

  test('11. POST /api/issues/reorder persiste a nova ordem', async () => {
    const before = await api(`/api/issues?workspaceId=${e2e.workspaceId}&status=TODO`)
    expect(before.status).toBe(200)
    const todoIssues = (await before.json()) as IssueResponse[]
    // Issue reaberta + 3 do bulk
    expect(todoIssues.length).toBe(4)

    const reversedIds = todoIssues.map((i) => i.id).reverse()

    const reorderRes = await api('/api/issues/reorder', {
      method: 'POST',
      body: JSON.stringify({
        issueId: reversedIds[0],
        statusType: 'TODO',
        sortedIssueIds: reversedIds,
      }),
    })
    expect(reorderRes.status).toBe(200)
    const reorderBody = (await reorderRes.json()) as { success: boolean }
    expect(reorderBody.success).toBe(true)

    const after = await api(`/api/issues?workspaceId=${e2e.workspaceId}&status=TODO`)
    const reordered = (await after.json()) as IssueResponse[]
    expect(reordered.map((i) => i.id)).toEqual(reversedIds)
  })

  test('12. POST /api/generate-token não existe mais (404/405)', async () => {
    const res = await api('/api/generate-token', {
      method: 'POST',
      body: JSON.stringify({ email: 'dummy@example.test', password: 'dummy-not-a-real-password' }),
    })
    expect([404, 405]).toContain(res.status)
  })

  test('13. preflight OPTIONS /api/issues → 2xx com headers CORS', async () => {
    const res = await api('/api/issues', { method: 'OPTIONS' }, null)
    expect(res.status).toBeGreaterThanOrEqual(200)
    expect(res.status).toBeLessThan(300)
    expect(res.headers.get('access-control-allow-origin')).toBeTruthy()
    expect(res.headers.get('access-control-allow-methods')).toContain('PATCH')
    expect(res.headers.get('access-control-allow-headers')).toContain('Authorization')
  })
})

/**
 * Nenhuma página do app pode responder sem sessão.
 *
 * Isto existe porque `/` era a exceção: o middleware a excluía de propósito e
 * ela devolvia 200 com uma landing, enquanto todas as outras já redirecionavam.
 * Na produção isso só não ficava exposto porque a Authelia estava na frente — e
 * o app está saindo dela, então a proteção tem de ser dele. Medido aqui contra
 * servidor real, que é como o problema foi descoberto em produção.
 */
describe('proteção de rotas sem sessão (e2e)', () => {
  const paginas = [
    '/',
    '/dashboard',
    '/projects',
    '/my-issues',
    '/workspaces',
    '/time-tracking',
    '/maintenance',
    '/issues/qualquer',
    '/team',
  ]

  test.each(paginas)('%s sem sessão → redireciona para /login', async (pathname) => {
    const res = await fetch(`${e2e.baseUrl}${pathname}`, { redirect: 'manual' })

    expect(res.status).toBeGreaterThanOrEqual(300)
    expect(res.status).toBeLessThan(400)
    expect(res.headers.get('location')).toContain('/login')
  })

  test('/login continua pública — senão ninguém entra', async () => {
    const res = await fetch(`${e2e.baseUrl}/login`, { redirect: 'manual' })
    expect(res.status).toBe(200)
  })

  test('/api/health continua pública — é o health check do deploy', async () => {
    const res = await fetch(`${e2e.baseUrl}/api/health`)
    expect(res.status).toBe(200)
  })
})

/**
 * Colaborador restrito, contra o Prisma real: os mocks não pegam um `where`
 * inválido, e foi assim que GET /api/projects quebrado passou.
 */
describe('colaborador com acesso só a um projeto (e2e)', () => {
  let ownKey: string
  let devKey: string
  let ownerIssueId: string
  let devIssueId: string

  const post = (path: string, body: unknown, key: string) =>
    api(path, { method: 'POST', body: JSON.stringify(body) }, key)

  beforeAll(async () => {
    const { PrismaClient } = await import('../../src/generated/prisma')
    const { generateApiKey, hashApiKey } = await import('../../src/lib/api-key')
    const prisma = new PrismaClient({ datasources: { db: { url: e2e.databaseUrl } } })
    try {
      ownKey = generateApiKey()
      await prisma.apiKey.create({
        data: { name: 'dono', hash: hashApiKey(ownKey), userId: e2e.userId },
      })

      const added = await post(
        `/api/projects/${e2e.projectId}/members`,
        { email: 'dev@wb.test', name: 'Dev', password: 'senha-temporaria' },
        ownKey
      )
      expect(added.status).toBe(201)
      const member = (await added.json()) as { user: { id: string } }

      devKey = generateApiKey()
      await prisma.apiKey.create({
        data: { name: 'dev', hash: hashApiKey(devKey), userId: member.user.id },
      })

      // Um segundo projeto, que o dev não pode enxergar
      await prisma.project.create({ data: { name: 'Secreto', workspaceId: e2e.workspaceId } })
    } finally {
      await prisma.$disconnect()
    }

    const created = await post(
      '/api/issues',
      { title: 'do dono', workspaceId: e2e.workspaceId, projectId: e2e.projectId, statusId: e2e.statusTodoId },
      ownKey
    )
    ownerIssueId = ((await created.json()) as { id: string }).id
  })

  test('a chave de ambiente não concede acesso', async () => {
    const res = await post(`/api/projects/${e2e.projectId}/members`, { email: 'x@wb.test' }, e2e.apiKey)
    expect(res.status).toBe(403)
  })

  test('uma chave não cria outra chave', async () => {
    expect((await post('/api/api-keys', { name: 'x' }, devKey)).status).toBe(403)
  })

  test('vê só o projeto concedido, e nenhum workspace', async () => {
    const projects = (await (await api('/api/projects', {}, devKey)).json()) as Array<{ id: string }>
    expect(projects.map((p) => p.id)).toEqual([e2e.projectId])
    expect(await (await api('/api/workspaces', {}, devKey)).json()).toEqual([])
  })

  test('lê os status do projeto e cria a própria issue', async () => {
    const statuses = await api(`/api/statuses?projectId=${e2e.projectId}`, {}, devKey)
    expect(statuses.status).toBe(200)

    const res = await post(
      '/api/issues',
      { title: 'do dev', workspaceId: e2e.workspaceId, projectId: e2e.projectId, statusId: e2e.statusTodoId },
      devKey
    )
    expect(res.status).toBe(201)
    devIssueId = ((await res.json()) as { id: string }).id
  })

  test('não cria issue fora de um projeto concedido', async () => {
    const res = await post(
      '/api/issues',
      { title: 'solta', workspaceId: e2e.workspaceId, statusId: e2e.statusTodoId },
      devKey
    )
    expect(res.status).toBe(403)
  })

  test('lista só as próprias issues, em /issues e no detalhe do projeto', async () => {
    const issues = (await (await api('/api/issues', {}, devKey)).json()) as Array<{ id: string }>
    expect(issues.map((i) => i.id)).toEqual([devIssueId])

    const project = (await (await api(`/api/projects/${e2e.projectId}`, {}, devKey)).json()) as {
      issues: Array<{ id: string }>
    }
    expect(project.issues.map((i) => i.id)).toEqual([devIssueId])
  })

  test('não lê, altera, apaga nem cronometra a issue do dono', async () => {
    const path = `/api/issues/${ownerIssueId}`
    expect((await api(path, {}, devKey)).status).toBe(403)
    expect((await api(path, { method: 'PATCH', body: '{"title":"x"}' }, devKey)).status).toBe(403)
    expect((await api(path, { method: 'DELETE' }, devKey)).status).toBe(403)
    expect((await post('/api/time-entries', { issueId: ownerIssueId }, devKey)).status).toBe(403)
  })

  test('trabalha na própria issue, mas não a apaga', async () => {
    const path = `/api/issues/${devIssueId}`
    const moved = await api(
      path,
      { method: 'PATCH', body: JSON.stringify({ statusId: e2e.statusDoneId }) },
      devKey
    )
    expect(moved.status).toBe(200)
    expect((await post('/api/time-entries', { issueId: devIssueId }, devKey)).status).toBe(200)
    expect((await api('/api/time-tracking', {}, devKey)).status).toBe(200)
    expect((await api(path, { method: 'DELETE' }, devKey)).status).toBe(403)
  })

  test('dono e dev conversam na issue do dev', async () => {
    const path = `/api/issues/${devIssueId}/comments`
    const before = (await (await api(`/api/issues/${devIssueId}`, {}, devKey)).json()) as { updatedAt: string }

    expect((await post(path, { content: 'pronto para revisão' }, devKey)).status).toBe(201)
    expect((await post(path, { content: 'falta um teste' }, ownKey)).status).toBe(201)

    const res = await api(path, {}, devKey)
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text).not.toContain('password')
    expect((JSON.parse(text) as Array<{ content: string }>).map((c) => c.content)).toEqual([
      'pronto para revisão',
      'falta um teste',
    ])

    const after = (await (await api(`/api/issues/${devIssueId}`, {}, devKey)).json()) as { updatedAt: string }
    expect(Date.parse(after.updatedAt)).toBeGreaterThan(Date.parse(before.updatedAt))
  })

  test('o dev não lê nem comenta na issue do dono', async () => {
    const path = `/api/issues/${ownerIssueId}/comments`
    expect((await api(path, {}, devKey)).status).toBe(403)
    expect((await post(path, { content: 'x' }, devKey)).status).toBe(403)
  })

  test('o dono continua vendo o trabalho do dev', async () => {
    const issues = (await (await api('/api/issues', {}, ownKey)).json()) as Array<{ id: string }>
    expect(issues.map((i) => i.id)).toEqual(expect.arrayContaining([ownerIssueId, devIssueId]))
  })
})

describe('anexos de imagem (e2e)', () => {
  // PNG 1x1
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==',
    'base64'
  )
  const send = (path: string, content?: string, bytes: Buffer = png) => {
    const form = new FormData()
    if (content !== undefined) form.append('content', content)
    form.append('file', new Blob([new Uint8Array(bytes)]), 'print.png')
    return fetch(`${e2e.baseUrl}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${e2e.apiKey}` },
      body: form,
    })
  }

  test('anexa na issue e no comentário, baixa em WebP e apaga', async () => {
    const created = await api('/api/issues', {
      method: 'POST',
      body: JSON.stringify({
        title: 'com print',
        workspaceId: e2e.workspaceId,
        projectId: e2e.projectId,
        statusId: e2e.statusTodoId,
      }),
    })
    const { id } = (await created.json()) as { id: string }

    const attached = await send(`/api/issues/${id}/attachments`)
    expect(attached.status).toBe(201)
    const [file] = (await attached.json()) as Array<{ id: string; url: string }>

    const commented = await send(`/api/issues/${id}/comments`, '')
    expect(commented.status).toBe(201)
    const comment = (await commented.json()) as { attachments: unknown[] }
    expect(comment.attachments).toHaveLength(1)

    const download = await api(file.url)
    expect(download.headers.get('content-type')).toBe('image/webp')
    expect(Buffer.from(await download.arrayBuffer()).subarray(8, 12).toString()).toBe('WEBP')
    expect((await api(file.url, {}, null)).status).toBe(401)

    expect((await send(`/api/issues/${id}/attachments`, undefined, Buffer.from('texto'))).status).toBe(415)

    // Grande o bastante para estourar limites padrão de 1 MB
    const big = Buffer.concat([png, Buffer.alloc(12 * 1024 * 1024)])
    expect((await send(`/api/issues/${id}/attachments`, undefined, big)).status).toBe(201)

    expect((await api(file.url, { method: 'DELETE' })).status).toBe(200)
    expect((await api(file.url)).status).toBe(404)
  })
})
