// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NotFoundError } from '@lifedeck/application'

const container = {
  authenticateApiKey: vi.fn(),
  inviteToList: vi.fn(),
  removeMember: vi.fn(),
  listMembers: vi.fn(),
  leaveList: vi.fn(),
  getList: vi.fn(),
  renameList: vi.fn(),
  deleteList: vi.fn(),
  revokeShareLink: vi.fn(),
  createShareLink: vi.fn(),
  listShareLinks: vi.fn(),
  listListTasks: vi.fn(),
  reorderTasks: vi.fn(),
  generateList: vi.fn(),
  consumeCredits: vi.fn(),
  refundCredits: vi.fn(),
  createList: vi.fn(),
  listUserLists: vi.fn(),
  joinListByToken: vi.fn(),
  getSharedBoard: vi.fn(),
}
const getUserIdFromRequest = vi.fn()
const isFeatureEnabled = vi.fn()

vi.mock('@/server/container', () => ({ getContainer: () => container }))
vi.mock('@/server/session/session', () => ({
  getUserIdFromRequest: (request: Request) => getUserIdFromRequest(request),
}))
vi.mock('@/server/api/logger', () => ({ log: vi.fn() }))
vi.mock('@/server/api/features', () => ({
  isFeatureEnabled: (feature: string) => isFeatureEnabled(feature),
}))

const lists = await import('@/app/api/v1/lists/route')
const list = await import('@/app/api/v1/lists/[id]/route')
const invite = await import('@/app/api/v1/lists/[id]/invite/route')
const members = await import('@/app/api/v1/lists/[id]/members/route')
const member = await import('@/app/api/v1/lists/[id]/members/[userId]/route')
const membership = await import('@/app/api/v1/lists/[id]/membership/route')
const share = await import('@/app/api/v1/lists/[id]/share/route')
const shareLink = await import('@/app/api/v1/lists/[id]/share/[linkId]/route')
const listTasks = await import('@/app/api/v1/lists/[id]/tasks/route')
const generate = await import('@/app/api/v1/lists/generate/route')
const join = await import('@/app/api/v1/shared/[token]/join/route')
const shared = await import('@/app/api/v1/shared/[token]/route')

const ORIGIN = 'https://lifedeck.test'
const BODY = { name: 'x' }
const PAGE = { items: [{ id: 'list-1' }], nextCursor: 'next' }
const context = {
  params: Promise.resolve({
    id: 'id-1',
    userId: 'member-1',
    linkId: 'link-1',
    token: 'tok-1',
  }),
}

type Handler = (request: Request, context: never) => Promise<Response>

type Case = {
  name: string
  handler: Handler
  method: string
  path: string
  body?: unknown
  calls: keyof typeof container
  with: unknown[]
  status: number
  // Absent for the routes an API key must not reach.
  scope?: string
}

const cases: Case[] = [
  {
    name: 'invite to list',
    handler: invite.POST,
    method: 'POST',
    path: '/lists/id-1/invite',
    body: { email: 'a@b.test' },
    calls: 'inviteToList',
    with: ['user-1', 'id-1', { email: 'a@b.test' }, ORIGIN, expect.any(String)],
    status: 201,
    scope: 'lists:write',
  },
  {
    name: 'remove member',
    handler: member.DELETE,
    method: 'DELETE',
    path: '/lists/id-1/members/member-1',
    calls: 'removeMember',
    with: ['user-1', 'id-1', 'member-1'],
    status: 200,
  },
  {
    name: 'list members',
    handler: members.GET,
    method: 'GET',
    path: '/lists/id-1/members',
    calls: 'listMembers',
    with: ['user-1', 'id-1'],
    status: 200,
  },
  {
    name: 'leave list',
    handler: membership.DELETE,
    method: 'DELETE',
    path: '/lists/id-1/membership',
    calls: 'leaveList',
    with: ['user-1', 'id-1'],
    status: 200,
  },
  {
    name: 'rename list',
    handler: list.PATCH,
    method: 'PATCH',
    path: '/lists/id-1',
    body: BODY,
    calls: 'renameList',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'lists:write',
  },
  {
    name: 'delete list',
    handler: list.DELETE,
    method: 'DELETE',
    path: '/lists/id-1',
    calls: 'deleteList',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'lists:write',
  },
  {
    name: 'revoke share link',
    handler: shareLink.DELETE,
    method: 'DELETE',
    path: '/lists/id-1/share/link-1',
    calls: 'revokeShareLink',
    with: ['user-1', 'link-1'],
    status: 200,
    scope: 'lists:write',
  },
  {
    name: 'create share link',
    handler: share.POST,
    method: 'POST',
    path: '/lists/id-1/share',
    body: { role: 'viewer' },
    calls: 'createShareLink',
    with: ['user-1', 'id-1', { role: 'viewer' }],
    status: 201,
    scope: 'lists:write',
  },
  {
    name: 'list share links',
    handler: share.GET,
    method: 'GET',
    path: '/lists/id-1/share',
    calls: 'listShareLinks',
    with: ['user-1', 'id-1'],
    status: 200,
    scope: 'lists:read',
  },
  {
    name: 'reorder list tasks',
    handler: listTasks.PATCH,
    method: 'PATCH',
    path: '/lists/id-1/tasks',
    body: BODY,
    calls: 'reorderTasks',
    with: ['user-1', 'id-1', BODY],
    status: 200,
    scope: 'tasks:write',
  },
  {
    name: 'generate list',
    handler: generate.POST,
    method: 'POST',
    path: '/lists/generate',
    body: { prompt: 'trip' },
    calls: 'generateList',
    with: [{ prompt: 'trip' }],
    status: 200,
  },
  {
    name: 'create list',
    handler: lists.POST,
    method: 'POST',
    path: '/lists',
    body: BODY,
    calls: 'createList',
    with: ['user-1', BODY],
    status: 201,
    scope: 'lists:write',
  },
  {
    name: 'list lists',
    handler: lists.GET,
    method: 'GET',
    path: '/lists?limit=5&type=standalone',
    calls: 'listUserLists',
    with: ['user-1', { limit: 5, cursor: null, type: 'standalone' }],
    status: 200,
    scope: 'lists:read',
  },
  {
    name: 'join by token',
    handler: join.POST,
    method: 'POST',
    path: '/shared/tok-1/join',
    calls: 'joinListByToken',
    with: ['user-1', 'tok-1'],
    status: 201,
    scope: 'lists:write',
  },
]

function send(
  { method, path, body }: Pick<Case, 'method' | 'path' | 'body'>,
  headers: Record<string, string> = {},
): Request {
  return new Request(`${ORIGIN}/api/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const call = (each: Case, request = send(each)) =>
  each.handler(request, context as never)

const KEY = { authorization: 'Bearer tk_live_abc' }
const scoped = cases.filter(each => each.scope)
const strictBody = cases.filter(each =>
  ['rename list', 'reorder list tasks', 'create list'].includes(each.name),
)

describe('list and shared board routes', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('APP_URL', undefined)
    getUserIdFromRequest.mockResolvedValue('user-1')
    isFeatureEnabled.mockReturnValue(false)
    container.listUserLists.mockResolvedValue(PAGE)
  })

  it.each(cases)('$name runs for the signed-in user', async each => {
    const response = await call(each)

    expect(response.status).toBe(each.status)
    expect(container[each.calls]).toHaveBeenCalledWith(...each.with)
  })

  it.each(cases)('$name answers 401 to an anonymous caller', async each => {
    getUserIdFromRequest.mockResolvedValue(null)

    const response = await call(each)

    expect(response.status).toBe(401)
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(scoped)('$name accepts a key holding $scope', async each => {
    container.authenticateApiKey.mockResolvedValue({
      keyId: 'key-1',
      userId: 'user-2',
      scopes: [each.scope],
    })

    const response = await call(each, send(each, KEY))

    expect(response.status).toBe(each.status)
    expect(container[each.calls]).toHaveBeenCalledWith(
      'user-2',
      ...each.with.slice(1),
    )
  })

  it.each(scoped)('$name answers 403 to a key without $scope', async each => {
    container.authenticateApiKey.mockResolvedValue({
      keyId: 'key-1',
      userId: 'user-2',
      scopes: [],
    })

    const response = await call(each, send(each, KEY))

    expect(response.status).toBe(403)
    expect(container[each.calls]).not.toHaveBeenCalled()
  })

  it.each(cases)('$name maps a use case failure', async each => {
    container[each.calls].mockRejectedValue(new NotFoundError('Missing.'))

    const response = await call(each)

    expect(response.status).toBe(404)
  })

  it.each(strictBody)(
    '$name answers 400 to a body that is not JSON',
    async each => {
      const response = await call(
        each,
        new Request(`${ORIGIN}/api/v1${each.path}`, {
          method: each.method,
          body: '{not json',
        }),
      )

      expect(response.status).toBe(400)
      expect(container[each.calls]).not.toHaveBeenCalled()
    },
  )

  it('invites with the configured app url and the caller language', async () => {
    vi.stubEnv('APP_URL', 'https://app.lifedeck.test')

    await invite.POST(
      send(
        { method: 'POST', path: '/lists/id-1/invite' },
        { 'accept-language': 'pt-BR,pt;q=0.9' },
      ),
      context as never,
    )

    expect(container.inviteToList).toHaveBeenCalledWith(
      'user-1',
      'id-1',
      {},
      'https://app.lifedeck.test',
      'pt',
    )
  })

  it('creates a share link with defaults when the body is missing', async () => {
    await share.POST(
      send({ method: 'POST', path: '/lists/id-1/share' }),
      context as never,
    )

    expect(container.createShareLink).toHaveBeenCalledWith('user-1', 'id-1', {})
  })

  it('returns a page of lists with its cursor', async () => {
    const response = await lists.GET(send({ method: 'GET', path: '/lists' }))

    await expect(response.json()).resolves.toEqual({
      data: PAGE.items,
      nextCursor: 'next',
    })
    expect(container.listUserLists).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ type: null }),
    )
  })

  describe('optional authentication', () => {
    it('reads a list as the caller when signed in', async () => {
      await list.GET(send({ method: 'GET', path: '/lists/id-1' }), context)

      expect(container.getList).toHaveBeenCalledWith('id-1', 'user-1')
    })

    it('reads a list anonymously', async () => {
      getUserIdFromRequest.mockResolvedValue(null)

      const response = await list.GET(
        send({ method: 'GET', path: '/lists/id-1' }),
        context,
      )

      expect(response.status).toBe(200)
      expect(container.getList).toHaveBeenCalledWith('id-1', null)
    })

    it('reads the tasks of a list anonymously', async () => {
      getUserIdFromRequest.mockResolvedValue(null)

      const response = await listTasks.GET(
        send({ method: 'GET', path: '/lists/id-1/tasks' }),
        context,
      )

      expect(response.status).toBe(200)
      expect(container.listListTasks).toHaveBeenCalledWith(null, 'id-1')
    })

    it('treats a key without the scope as anonymous', async () => {
      container.authenticateApiKey.mockResolvedValue({
        keyId: 'key-1',
        userId: 'user-2',
        scopes: [],
      })

      await listTasks.GET(
        send({ method: 'GET', path: '/lists/id-1/tasks' }, KEY),
        context,
      )

      expect(container.listListTasks).toHaveBeenCalledWith(null, 'id-1')
    })

    it('reads a shared board by token without a session', async () => {
      getUserIdFromRequest.mockResolvedValue(null)
      container.getSharedBoard.mockResolvedValue({ name: 'Trip' })

      const response = await shared.GET(
        send({ method: 'GET', path: '/shared/tok-1' }),
        context,
      )

      expect(response.status).toBe(200)
      expect(container.getSharedBoard).toHaveBeenCalledWith('tok-1')
    })

    it('maps a missing shared board', async () => {
      container.getSharedBoard.mockRejectedValue(new NotFoundError('Missing.'))

      const response = await shared.GET(
        send({ method: 'GET', path: '/shared/tok-1' }),
        context,
      )

      expect(response.status).toBe(404)
    })
  })

  describe('list generation', () => {
    const request = () =>
      send({ method: 'POST', path: '/lists/generate', body: { prompt: 'x' } })

    it('does not charge while metering is off', async () => {
      await generate.POST(request())

      expect(container.consumeCredits).not.toHaveBeenCalled()
    })

    it('charges a credit before generating when metering is on', async () => {
      isFeatureEnabled.mockReturnValue(true)

      const response = await generate.POST(request())

      expect(response.status).toBe(200)
      expect(isFeatureEnabled).toHaveBeenCalledWith('v2')
      expect(container.consumeCredits).toHaveBeenCalledWith(
        'user-1',
        'listGeneration',
      )
      expect(container.refundCredits).not.toHaveBeenCalled()
    })

    it('refunds the credit when generation fails', async () => {
      isFeatureEnabled.mockReturnValue(true)
      container.generateList.mockRejectedValue(new Error('model down'))
      container.refundCredits.mockResolvedValue(undefined)

      const response = await generate.POST(request())

      expect(response.status).toBe(500)
      expect(container.refundCredits).toHaveBeenCalledWith(
        'user-1',
        'listGeneration',
      )
    })

    it('still reports the failure when the refund itself fails', async () => {
      isFeatureEnabled.mockReturnValue(true)
      container.generateList.mockRejectedValue(new Error('model down'))
      container.refundCredits.mockRejectedValue(new Error('db down'))

      const response = await generate.POST(request())

      expect(response.status).toBe(500)
    })

    it('does not generate when the credit cannot be charged', async () => {
      isFeatureEnabled.mockReturnValue(true)
      container.consumeCredits.mockRejectedValue(new NotFoundError('No.'))

      const response = await generate.POST(request())

      expect(response.status).toBe(404)
      expect(container.generateList).not.toHaveBeenCalled()
    })
  })
})
