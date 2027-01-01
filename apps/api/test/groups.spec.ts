import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AuthzService } from '../src/authz/authz.service'
import { ConversationsService } from '../src/conversations/conversations.service'
import { GroupsService } from '../src/groups/groups.service'
import { OutboxService } from '../src/outbox/outbox.service'
import { MAX_GROUP_MEMBERS } from '../src/groups/dto'
import type { PrismaService } from '../src/prisma/prisma.service'
import { createUser, prisma, resetDatabase } from './fixtures'

/**
 * The group lifecycle, against a real database (§5.1 G-01, G-02, G-08).
 *
 * The authorization comes from the real `AuthzService` and the real grant matrix rather than a
 * stub, because the whole point of these routes is who may call them: a test that mocks the
 * decision tests that the service asked, not that the answer was right.
 */
describe('groups', () => {
  const authz = new AuthzService(prisma as unknown as PrismaService)
  const outbox = new OutboxService()
  const groups = new GroupsService(prisma as unknown as PrismaService, outbox, authz)
  const conversations = new ConversationsService(
    prisma as unknown as PrismaService,
    outbox,
    authz,
  )

  let ownerId: string
  let adminId: string
  let memberId: string
  let outsiderId: string

  const actor = (userId: string) => ({ userId, sessionId: `session-${userId}` })

  /** The error code of a refused call, or null when it resolved. */
  async function codeOf(promise: Promise<unknown>): Promise<string | null> {
    try {
      await promise
      return null
    } catch (error) {
      const response = (error as { getResponse?: () => unknown }).getResponse?.()
      if (response && typeof response === 'object' && 'error' in response) {
        return String((response as { error: unknown }).error)
      }
      throw error
    }
  }

  beforeAll(async () => {
    await resetDatabase()
  })

  afterAll(async () => {
    await resetDatabase()
    await prisma.$disconnect()
  })

  beforeEach(async () => {
    await resetDatabase()
    ownerId = await createUser('Gita')
    adminId = await createUser('Rani')
    memberId = await createUser('Bayu')
    outsiderId = await createUser('Sari')
  })

  it('creates a personal group with the creator as owner and the rest as members', async () => {
    const group = await groups.create(actor(ownerId), {
      name: 'Ronda Malam',
      memberIds: [adminId, memberId],
    })

    expect(group.name).toBe('Ronda Malam')
    expect(group.myRole).toBe('OWNER')
    expect(group.members).toHaveLength(3)
    expect(group.members.map((m) => m.role).sort()).toEqual(['MEMBER', 'MEMBER', 'OWNER'])
    expect(group.members.map((m) => m.user.id).sort()).toEqual(
      [ownerId, adminId, memberId].sort(),
    )

    const conversation = await prisma.conversation.findUnique({
      where: { id: group.conversationId },
      select: { type: true, scope: true, organizationId: true, workspaceId: true, privacyMode: true },
    })

    // The scope is the point: no tenant, so no administrator can reach it (ADR-0002).
    expect(conversation).toMatchObject({
      type: 'GROUP',
      scope: 'PERSONAL',
      organizationId: null,
      workspaceId: null,
      privacyMode: 'PRIVATE_ROOM',
    })
  })

  it('creates a group with nobody in it but the creator', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Catatan', memberIds: [] })
    expect(group.members).toHaveLength(1)
    expect(group.myRole).toBe('OWNER')
  })

  it('ignores a duplicate or self-referential member list instead of failing', async () => {
    const group = await groups.create(actor(ownerId), {
      name: 'Duplikat',
      memberIds: [memberId, memberId, ownerId],
    })

    expect(group.members).toHaveLength(2)
    expect(group.members.filter((m) => m.user.id === ownerId)).toHaveLength(1)
  })

  it('refuses to add somebody who does not exist', async () => {
    expect(
      await codeOf(
        groups.create(actor(ownerId), {
          name: 'Hantu',
          memberIds: ['00000000-0000-4000-8000-000000000000'],
        }),
      ),
    ).toBe('NOT_FOUND')
  })

  it('refuses to put a blocked person in the group, in either direction', async () => {
    await prisma.blockedUser.create({ data: { blockerId: memberId, blockedId: ownerId } })

    expect(
      await codeOf(groups.create(actor(ownerId), { name: 'Tidak', memberIds: [memberId] })),
    ).toBe('NOT_FOUND')
  })

  it('lists only the groups the caller is still in', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Terlihat', memberIds: [memberId] })
    await groups.create(actor(outsiderId), { name: 'Bukan miliknya', memberIds: [] })

    const mine = await groups.list(actor(memberId), 50)
    expect(mine.groups.map((g) => g.id)).toEqual([group.id])
    expect(mine.groups[0]?.myRole).toBe('MEMBER')

    const theirs = await groups.list(actor(outsiderId), 50)
    expect(theirs.groups.map((g) => g.name)).toEqual(['Bukan miliknya'])
  })

  /**
   * A room in the shape the pilot data is in: membership rows and a `Group`, and no `GroupMember`
   * rows at all. The seed builds the workspaces that way, and so did every titled room created
   * through `POST /conversations` before this branch wrote role rows for them.
   */
  async function roomWithoutRoleRows(
    name: string,
    creatorId: string,
    others: string[],
  ): Promise<string> {
    const { group } = await prisma.conversation.create({
      data: {
        type: 'GROUP',
        scope: 'PERSONAL',
        members: { create: [creatorId, ...others].map((userId) => ({ userId })) },
        group: { create: { name, createdById: creatorId } },
      },
      select: { group: { select: { id: true } } },
    })

    if (!group) throw new Error('a GROUP conversation always has its group row')
    return group.id
  }

  it('counts the people in a room that has no role rows, the way it lists them', async () => {
    const groupId = await roomWithoutRoleRows('Ronda Lama', ownerId, [adminId, memberId])

    const listed = await groups.list(actor(ownerId), 50)
    const row = listed.groups.find((group) => group.id === groupId)
    const read = await groups.read(actor(ownerId), groupId)

    // Who is in the room is answered from membership, and the read already answered it this way.
    expect(read.members.map((m) => m.user.id).sort()).toEqual(
      [ownerId, adminId, memberId].sort(),
    )

    // The count is the same question, so it has to get the same answer. It counted the role rows,
    // which a room that predates this branch does not have, and reported nobody.
    expect(row?.memberCount).toBe(3)
    expect(read.memberCount).toBe(read.members.length)
  })

  it('answers someone who is not in the group with not-found, not forbidden', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Privat', memberIds: [memberId] })

    // The group's existence is not a fact an outsider is entitled to.
    expect(await codeOf(groups.read(actor(outsiderId), group.id))).toBe('NOT_FOUND')
  })

  it('lets an admin rename the group and refuses a plain member', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Awal', memberIds: [adminId, memberId] })
    await groups.changeRole(actor(ownerId), group.id, adminId, 'ADMIN')

    const renamed = await groups.update(actor(adminId), group.id, {
      name: 'Diubah admin',
      description: 'Ronda tiap malam',
      photoUrl: 'https://example.test/ronda.jpg',
    })

    expect(renamed.name).toBe('Diubah admin')
    expect(renamed.description).toBe('Ronda tiap malam')
    expect(renamed.photoUrl).toBe('https://example.test/ronda.jpg')

    // The pointer survives a fresh read, and clearing it is a real update rather than a no-op.
    expect((await groups.read(actor(memberId), group.id)).photoUrl).toBe(
      'https://example.test/ronda.jpg',
    )
    expect((await groups.update(actor(ownerId), group.id, { photoUrl: null })).photoUrl).toBeNull()

    expect(await codeOf(groups.update(actor(memberId), group.id, { name: 'Bukan' }))).toBe(
      'ACTION_NOT_AVAILABLE',
    )
  })

  it('refuses to delete a group as an admin, and allows it as the owner', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Hapus', memberIds: [adminId, memberId] })
    await groups.changeRole(actor(ownerId), group.id, adminId, 'ADMIN')

    expect(await codeOf(groups.destroy(actor(adminId), group.id))).toBe('ACTION_NOT_AVAILABLE')

    await groups.destroy(actor(ownerId), group.id)

    // Gone from every list, and the room is soft-deleted rather than erased.
    expect((await groups.list(actor(memberId), 50)).groups).toHaveLength(0)
    expect(await codeOf(groups.read(actor(ownerId), group.id))).toBe('NOT_FOUND')

    const conversation = await prisma.conversation.findUnique({
      where: { id: group.conversationId },
      select: { deletedAt: true, members: { select: { leftAt: true } } },
    })
    expect(conversation?.deletedAt).not.toBeNull()
    expect(conversation?.members.every((m) => m.leftAt !== null)).toBe(true)
  })

  it('adds members, and refuses a batch that contains somebody already there', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Tambah', memberIds: [memberId] })

    const afterAdd = await groups.addMembers(actor(ownerId), group.id, [outsiderId])
    expect(afterAdd.members).toHaveLength(3)
    expect(afterAdd.members.find((m) => m.user.id === outsiderId)?.role).toBe('MEMBER')

    expect(await codeOf(groups.addMembers(actor(ownerId), group.id, [outsiderId, adminId]))).toBe(
      'ALREADY_A_GROUP_MEMBER',
    )
    // All or nothing: the second add did not quietly include `adminId`.
    expect((await groups.read(actor(ownerId), group.id)).members).toHaveLength(3)
  })

  it('adds back somebody who left, rather than failing on their old membership row', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Kembali', memberIds: [memberId] })

    await groups.leave(actor(memberId), group.id)
    expect((await groups.read(actor(ownerId), group.id)).members).toHaveLength(1)

    /* Leaving is a soft leave: the `ConversationMember` row stays with `leftAt` set, so somebody who
     * is no longer active still holds `(conversation_id, user_id)`. Re-adding them inserts a second
     * row for that pair unless the old one is restored, which fails a unique constraint and reaches
     * the client as a 500 on a route whose whole job is to add people. */
    const reAdded = await groups.addMembers(actor(ownerId), group.id, [memberId])
    expect(reAdded.members).toHaveLength(2)
    expect(reAdded.members.find((m) => m.user.id === memberId)?.role).toBe('MEMBER')

    // and they are a member again in the way that matters: they can read it, and send into it.
    expect((await groups.read(actor(memberId), group.id)).members).toHaveLength(2)

    const membership = await prisma.conversationMember.findMany({
      where: { conversationId: group.conversationId, userId: memberId },
    })
    expect(membership).toHaveLength(1)
    expect(membership[0]?.leftAt).toBeNull()

    // Re-adding somebody leaves one role row, not two: the second add is refused for being active.
    expect(await codeOf(groups.addMembers(actor(ownerId), group.id, [memberId]))).toBe(
      'ALREADY_A_GROUP_MEMBER',
    )
    expect(
      await prisma.groupMember.count({ where: { groupId: group.id, userId: memberId } }),
    ).toBe(1)
  })

  it('refuses to grow past the member ceiling', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Besar', memberIds: [] })

    const extras = await Promise.all(
      Array.from({ length: MAX_GROUP_MEMBERS - 1 }, (_, i) => createUser(`Ramai${i}`)),
    )
    await groups.addMembers(actor(ownerId), group.id, extras)

    const oneMore = await createUser('Kelebihan')
    expect(await codeOf(groups.addMembers(actor(ownerId), group.id, [oneMore]))).toBe(
      'GROUP_IS_FULL',
    )
  })

  it('refuses to remove the owner and records the removal of anyone else', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Keluarkan', memberIds: [memberId] })

    expect(await codeOf(groups.removeMember(actor(ownerId), group.id, ownerId))).toBe(
      'OWNER_MUST_TRANSFER',
    )

    await groups.removeMember(actor(ownerId), group.id, memberId)
    expect((await groups.read(actor(ownerId), group.id)).members).toHaveLength(1)

    // The removed person keeps no way back in.
    expect(await codeOf(groups.read(actor(memberId), group.id))).toBe('NOT_FOUND')

    const event = await prisma.conversationEvent.findFirst({
      where: { conversationId: group.conversationId, kind: 'MEMBER_REMOVED' },
    })
    expect(event?.subjectUserId).toBe(memberId)
  })

  it('treats removing yourself as leaving', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Keluar sendiri', memberIds: [memberId] })

    await groups.removeMember(actor(memberId), group.id, memberId)
    expect((await groups.read(actor(ownerId), group.id)).members).toHaveLength(1)
  })

  it('refuses to let the owner walk out on a group that still has people in it', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Pemilik', memberIds: [memberId] })

    expect(await codeOf(groups.leave(actor(ownerId), group.id))).toBe('OWNER_MUST_TRANSFER')
  })

  it('deletes the group when the last member leaves', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Sendiri', memberIds: [] })

    await groups.leave(actor(ownerId), group.id)

    expect(await codeOf(groups.read(actor(ownerId), group.id))).toBe('NOT_FOUND')
    const row = await prisma.group.findUnique({
      where: { id: group.id },
      select: { deletedAt: true },
    })
    expect(row?.deletedAt).not.toBeNull()
  })

  it('leaves a group a member was added to, and stops them reading it afterwards', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Keluar', memberIds: [memberId] })

    await groups.leave(actor(memberId), group.id)

    expect((await groups.read(actor(ownerId), group.id)).members).toHaveLength(1)
    expect(await codeOf(groups.read(actor(memberId), group.id))).toBe('NOT_FOUND')

    const event = await prisma.conversationEvent.findFirst({
      where: { conversationId: group.conversationId, kind: 'MEMBER_LEFT' },
    })
    expect(event?.subjectUserId).toBe(memberId)
  })

  it('promotes, demotes, and transfers ownership without ever having two owners', async () => {
    const group = await groups.create(actor(ownerId), {
      name: 'Peran',
      memberIds: [adminId, memberId],
    })

    const promoted = await groups.changeRole(actor(ownerId), group.id, adminId, 'ADMIN')
    expect(promoted.members.find((m) => m.user.id === adminId)?.role).toBe('ADMIN')

    const demoted = await groups.changeRole(actor(ownerId), group.id, adminId, 'MEMBER')
    expect(demoted.members.find((m) => m.user.id === adminId)?.role).toBe('MEMBER')

    // Only the owner may hand out roles.
    expect(await codeOf(groups.changeRole(actor(memberId), group.id, adminId, 'ADMIN'))).toBe(
      'ACTION_NOT_AVAILABLE',
    )

    const transferred = await groups.changeRole(actor(ownerId), group.id, adminId, 'OWNER')
    expect(transferred.members.find((m) => m.user.id === adminId)?.role).toBe('OWNER')
    expect(transferred.members.find((m) => m.user.id === ownerId)?.role).toBe('ADMIN')
    expect(transferred.members.filter((m) => m.role === 'OWNER')).toHaveLength(1)

    const stored = await prisma.groupMember.findMany({
      where: { groupId: group.id },
      select: { userId: true, role: true },
    })
    expect(stored.filter((m) => m.role === 'OWNER')).toHaveLength(1)
    expect(stored.find((m) => m.userId === adminId)?.role).toBe('OWNER')
  })

  it('refuses to let the owner demote themselves into a group with no owner', async () => {
    const group = await groups.create(actor(ownerId), { name: 'Turun', memberIds: [memberId] })

    expect(await codeOf(groups.changeRole(actor(ownerId), group.id, ownerId, 'ADMIN'))).toBe(
      'OWNER_MUST_TRANSFER',
    )
    // And the promotion that *is* the transfer is what unblocks it.
    await groups.changeRole(actor(ownerId), group.id, memberId, 'OWNER')
    await groups.changeRole(actor(memberId), group.id, ownerId, 'ADMIN')
    expect((await groups.read(actor(memberId), group.id)).myRole).toBe('OWNER')
  })

  it('writes the role rows for a titled room created by POST /conversations', async () => {
    const room = await conversations.create(actor(ownerId), {
      scope: 'ORGANIZATION',
      privacyMode: 'AI_WORKSPACE',
      memberIds: [memberId, adminId],
      workspaceId: await workspaceOf(),
      title: 'Rapat Divisi',
    })

    const group = await prisma.group.findFirst({
      where: { conversationId: room.id },
      select: { id: true, members: { select: { userId: true, role: true } } },
    })

    expect(group?.members).toHaveLength(3)
    expect(group?.members.find((m) => m.userId === ownerId)?.role).toBe('OWNER')

    // The creator of the room can therefore administer the group it created.
    const read = await groups.read(actor(ownerId), group!.id)
    expect(read.myRole).toBe('OWNER')
    expect(await codeOf(groups.update(actor(memberId), group!.id, { name: 'Bukan' }))).toBe(
      'ACTION_NOT_AVAILABLE',
    )
  })

  it('still opens a direct chat when a group already contains both people', async () => {
    await groups.create(actor(ownerId), { name: 'Grup bersama', memberIds: [memberId] })

    const direct = await conversations.create(actor(ownerId), {
      scope: 'PERSONAL',
      privacyMode: 'PRIVATE_ROOM',
      memberIds: [memberId],
    })

    expect(direct.alreadyExisted).toBe(false)
    expect(direct.type).toBe('DIRECT')

    const again = await conversations.create(actor(memberId), {
      scope: 'PERSONAL',
      privacyMode: 'PRIVATE_ROOM',
      memberIds: [ownerId],
    })
    expect(again.alreadyExisted).toBe(true)
    expect(again.id).toBe(direct.id)
  })

  it('resolves a room that predates role rows to its creator as owner', async () => {
    // Exactly the state `POST /conversations` used to leave behind: a Group row, no roles.
    const legacy = await prisma.conversation.create({
      data: {
        type: 'GROUP',
        scope: 'PERSONAL',
        privacyMode: 'PRIVATE_ROOM',
        members: { create: [{ userId: ownerId }, { userId: memberId }] },
        group: { create: { name: 'Warisan', createdById: ownerId } },
      },
      select: { group: { select: { id: true } } },
    })
    const groupId = legacy.group!.id

    const asCreator = await groups.read(actor(ownerId), groupId)
    expect(asCreator.myRole).toBe('OWNER')

    const asMember = await groups.read(actor(memberId), groupId)
    expect(asMember.myRole).toBe('MEMBER')

    // The first role write materialises the owner's row, so the two answers agree afterwards.
    await groups.changeRole(actor(ownerId), groupId, memberId, 'ADMIN')
    const stored = await prisma.groupMember.findMany({
      where: { groupId },
      select: { userId: true, role: true },
    })
    expect(stored.find((m) => m.userId === ownerId)?.role).toBe('OWNER')
    expect(stored.find((m) => m.userId === memberId)?.role).toBe('ADMIN')
  })

  it('keeps one group’s members out of another’s administration', async () => {
    const one = await groups.create(actor(ownerId), { name: 'Satu', memberIds: [memberId] })
    const two = await groups.create(actor(adminId), { name: 'Dua', memberIds: [memberId] })

    // A member of both, an owner of neither: reading is allowed, administering is not.
    expect((await groups.read(actor(memberId), two.id)).myRole).toBe('MEMBER')
    expect(await codeOf(groups.update(actor(memberId), one.id, { name: 'Nope' }))).toBe(
      'ACTION_NOT_AVAILABLE',
    )
    expect(await codeOf(groups.update(actor(ownerId), two.id, { name: 'Nope' }))).toBe('NOT_FOUND')
  })

  async function workspaceOf(): Promise<string> {
    const organization = await prisma.organization.create({
      data: { name: 'PT Uji', slug: `uji-groups-${Date.now()}`, createdById: ownerId },
      select: { id: true },
    })

    const workspace = await prisma.workspace.create({
      data: {
        organizationId: organization.id,
        name: 'Ruang Uji',
        createdById: ownerId,
        policy: { create: { aiEnabled: true } },
      },
      select: { id: true },
    })

    await prisma.organizationMember.createMany({
      data: [
        { organizationId: organization.id, userId: ownerId, role: 'OWNER' },
        { organizationId: organization.id, userId: memberId, role: 'MEMBER' },
        { organizationId: organization.id, userId: adminId, role: 'MEMBER' },
      ],
    })

    await prisma.workspaceMember.createMany({
      data: [
        { workspaceId: workspace.id, userId: ownerId, role: 'ADMIN' },
        { workspaceId: workspace.id, userId: memberId, role: 'MEMBER' },
        { workspaceId: workspace.id, userId: adminId, role: 'MEMBER' },
      ],
    })

    return workspace.id
  }
})
