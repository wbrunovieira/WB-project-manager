import { describe, test, expect, vi } from 'vitest'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import IssuePage from '@/app/(main)/issues/[issueId]/page'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`)
  },
  useRouter: () => ({ refresh: vi.fn() }),
}))

const mockAuth = auth as unknown as ReturnType<typeof vi.fn>
const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const issue = {
  id: 'i1',
  identifier: '1',
  title: 'Tarefa',
  description: 'texto',
  workspaceId: 'ws',
  projectId: 'p1',
  assigneeId: 'outro',
  creatorId: 'outro',
  statusId: 's1',
  priority: 'HIGH',
  type: 'FEATURE',
  milestoneId: null,
  reportedAt: null,
  resolvedAt: null,
  createdAt: new Date('2026-01-01T12:00:00Z'),
  status: { name: 'Todo' },
  project: { id: 'p1', name: 'Projeto' },
  milestone: null,
  feature: null,
  assignee: null,
  creator: null,
  labels: [],
  comments: [],
}

const render = () => IssuePage({ params: Promise.resolve({ issueId: 'i1' }) })

function asCollaborator(found: Record<string, unknown> | null) {
  mockAuth.mockResolvedValue({ user: { id: 'dev' } })
  mocked(prisma.issue.findUnique).mockResolvedValue(found)
  mocked(prisma.workspaceMember.findUnique).mockResolvedValue(null)
  mocked(prisma.projectMember.findUnique).mockResolvedValue({ role: 'MEMBER' })
  mocked(prisma.status.findMany).mockResolvedValue([])
  mocked(prisma.user.findMany).mockResolvedValue([])
  mocked(prisma.milestone.findMany).mockResolvedValue([])
}

describe('página da issue', () => {
  test('sem sessão redireciona para o login', async () => {
    mockAuth.mockResolvedValue(null)
    await expect(render()).rejects.toThrow('REDIRECT /login')
  })

  test('issue inexistente → 404', async () => {
    asCollaborator(null)
    await expect(render()).rejects.toThrow('NOT_FOUND')
  })

  test('colaborador não abre issue de outra pessoa', async () => {
    asCollaborator(issue)
    await expect(render()).rejects.toThrow('NOT_FOUND')
  })

  test('colaborador abre a própria, e só pode atribuir a quem já está nela ou a si', async () => {
    asCollaborator({ ...issue, assigneeId: 'dev' })
    await expect(render()).resolves.toBeTruthy()
    expect(mocked(prisma.user.findMany).mock.calls[0][0].where).toEqual({
      id: { in: ['dev', 'dev'] },
    })
  })
})
