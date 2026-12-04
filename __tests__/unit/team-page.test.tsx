import { describe, test, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import TeamPage from '@/app/(main)/team/page'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND')
  },
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`)
  },
}))

const mockAuth = auth as unknown as ReturnType<typeof vi.fn>
const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const page = (user?: string) => TeamPage({ searchParams: Promise.resolve({ user }) })

const socio = { id: 'socio', name: 'Ana', email: 'a@wb.test', workspaces: [{ workspaceId: 'ws' }] }
const dev = { id: 'dev', name: 'Mateus', email: 'm@wb.test', workspaces: [] }

function asOwner(people: unknown[] = [socio, dev]) {
  mockAuth.mockResolvedValue({ user: { id: 'dono' } })
  mocked(prisma.workspaceMember.findMany).mockResolvedValue([{ workspaceId: 'ws' }])
  mocked(prisma.projectMember.findMany).mockResolvedValue([])
  mocked(prisma.user.findMany).mockResolvedValue(people)
  mocked(prisma.issue.findMany).mockResolvedValue([])
}

const queriedPerson = () => mocked(prisma.issue.findMany).mock.calls[0][0].where.AND[2].OR

describe('página Equipe', () => {
  test('sem sessão redireciona para o login', async () => {
    mockAuth.mockResolvedValue(null)
    await expect(page()).rejects.toThrow('REDIRECT /login')
  })

  test('colaborador sem workspace → 404', async () => {
    asOwner()
    mocked(prisma.workspaceMember.findMany).mockResolvedValue([])
    await expect(page()).rejects.toThrow('NOT_FOUND')
    expect(prisma.issue.findMany).not.toHaveBeenCalled()
  })

  test('carrega com o colaborador já selecionado', async () => {
    asOwner()
    render(await page())
    expect(queriedPerson()).toEqual([{ assigneeId: 'dev' }, { creatorId: 'dev' }])
    expect(screen.getByRole('link', { name: 'Mateus' })).toHaveAttribute('aria-current', 'page')
  })

  test('permite escolher outra pessoa', async () => {
    asOwner()
    await page('socio')
    expect(queriedPerson()).toEqual([{ assigneeId: 'socio' }, { creatorId: 'socio' }])
  })

  test('id de fora do workspace não é consultado', async () => {
    asOwner()
    await page('estranho')
    expect(queriedPerson()).toEqual([{ assigneeId: 'dev' }, { creatorId: 'dev' }])
  })

  test('sem outras pessoas, não busca issues', async () => {
    asOwner([])
    render(await page())
    expect(prisma.issue.findMany).not.toHaveBeenCalled()
  })

  test('não pede o hash da senha', async () => {
    asOwner()
    await page()
    expect(mocked(prisma.user.findMany).mock.calls[0][0].select).not.toHaveProperty('password')
  })
})
