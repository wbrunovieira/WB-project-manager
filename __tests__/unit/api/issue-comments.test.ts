import { describe, test, expect, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { GET, POST } from '@/app/api/issues/[id]/comments/route'

const mockAuth = auth as unknown as ReturnType<typeof vi.fn>
const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const ctx = { params: Promise.resolve({ id: 'i1' }) }
const url = 'http://localhost/api/issues/i1/comments'
const get = () => GET(new NextRequest(url), ctx)
const post = (body: unknown) =>
  POST(new NextRequest(url, { method: 'POST', body: JSON.stringify(body) }), ctx)

function as(projectRole: string | null, issue: { assigneeId: string } | null = { assigneeId: 'dev' }) {
  mockAuth.mockResolvedValue({ user: { id: 'dev' } })
  mocked(prisma.issue.findUnique).mockResolvedValue(
    issue && { workspaceId: 'ws', projectId: 'p1', creatorId: 'dono', ...issue }
  )
  mocked(prisma.workspaceMember.findUnique).mockResolvedValue(null)
  mocked(prisma.projectMember.findUnique).mockResolvedValue(projectRole && { role: projectRole })
  mocked(prisma.comment.findMany).mockResolvedValue([])
  mocked(prisma.$transaction).mockResolvedValue([{ id: 'c1' }, {}])
}

describe('/api/issues/[id]/comments', () => {
  test('sem credencial → 401', async () => {
    mockAuth.mockResolvedValue(null)
    expect((await get()).status).toBe(401)
    expect((await post({ content: 'oi' })).status).toBe(401)
  })

  test('issue inexistente → 404', async () => {
    as('MEMBER', null)
    expect((await get()).status).toBe(404)
    expect((await post({ content: 'oi' })).status).toBe(404)
  })

  test('colaborador não lê nem comenta na issue de outra pessoa', async () => {
    as('MEMBER', { assigneeId: 'outro' })
    expect((await get()).status).toBe(403)
    expect((await post({ content: 'oi' })).status).toBe(403)
    expect(prisma.comment.create).not.toHaveBeenCalled()
  })

  test('GUEST lê, mas não comenta', async () => {
    as('GUEST')
    expect((await get()).status).toBe(200)
    expect((await post({ content: 'oi' })).status).toBe(403)
  })

  test('texto vazio → 400', async () => {
    as('MEMBER')
    expect((await post({ content: '   ' })).status).toBe(400)
  })

  test('comenta em nome de quem chama, sem expor a senha do autor', async () => {
    as('MEMBER')
    expect((await post({ content: ' oi ', authorId: 'outro' })).status).toBe(201)
    const args = mocked(prisma.comment.create).mock.calls[0][0]
    expect(args.data).toEqual({ content: 'oi', issueId: 'i1', authorId: 'dev' })
    expect(args.include.author.select).not.toHaveProperty('password')
    expect(prisma.issue.update).toHaveBeenCalled()
  })
})
