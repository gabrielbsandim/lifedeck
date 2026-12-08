import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BookingNotice, EmailSender } from '@lifedeck/application'
import { ConsoleEmailSender } from '@/email/console-email-sender'

const send = vi.fn()
const created: string[] = []

vi.mock('resend', () => ({
  Resend: class {
    emails = { send: (message: unknown) => send(message) }
    constructor(apiKey: string) {
      created.push(apiKey)
    }
  },
}))

const { ResendEmailSender } = await import('@/email/resend-email-sender')

const TO = 'ana@example.com'
const NOTICE: BookingNotice = {
  kind: 'confirmed',
  bookingId: 'b-1',
  serviceName: 'Consulta',
  hostName: 'Ana',
  clientName: 'João',
  startsAt: new Date('2026-06-23T13:00:00.000Z'),
  endsAt: new Date('2026-06-23T14:00:00.000Z'),
  timeZone: 'America/Sao_Paulo',
  location: { kind: 'online-link', url: 'https://meet.test/ana' },
  meetingUrl: null,
  manageUrl: 'https://lifedeck.test/b/manage/t',
  reason: null,
  sequence: 1,
}
const SUMMARY = {
  date: '2026-06-23',
  total: 4,
  completed: 3,
  pendingTitles: ['Pay rent'],
}

type Send = (sender: EmailSender) => Promise<void>

const messages: [name: string, send: Send, carries: string][] = [
  ['a verification code', s => s.sendVerificationCode(TO, '482913'), '482913'],
  ['a reset code', s => s.sendPasswordResetCode(TO, '771204'), '771204'],
  [
    'a list invitation',
    s => s.sendListInvitation(TO, 'Groceries', 'https://lifedeck.test/i/1'),
    'https://lifedeck.test/i/1',
  ],
  [
    'a task assignment',
    s => s.sendTaskAssignment(TO, 'Buy milk', 'Groceries'),
    'Buy milk',
  ],
  ['a daily digest', s => s.sendDailyDigest(TO, SUMMARY), '3'],
  [
    'an event reminder',
    s => s.sendEventReminder(TO, 'Dentist', '2026-06-23T13:00:00.000Z'),
    'Dentist',
  ],
  ['a booking notice', s => s.sendBookingNotice(TO, NOTICE), 'Consulta'],
]

describe('ResendEmailSender', () => {
  const sender = new ResendEmailSender('re_key', 'Life Deck <no-reply@test>')

  beforeEach(() => {
    vi.resetAllMocks()
    send.mockResolvedValue({ error: null })
  })

  it('is built with the API key', () => {
    expect(created).toContain('re_key')
  })

  it.each(messages)(
    'sends %s with a subject and its content',
    async (_, run, carries) => {
      await run(sender)

      const message = send.mock.calls[0]![0]
      expect(message).toMatchObject({
        from: 'Life Deck <no-reply@test>',
        to: TO,
      })
      expect(message.subject).not.toBe('')
      expect(message.html).toContain(carries)
    },
  )

  it('attaches the calendar invite to a booking notice only', async () => {
    await sender.sendBookingNotice(TO, NOTICE, 'pt')
    await sender.sendVerificationCode(TO, '482913', 'pt')

    const [booking, code] = send.mock.calls.map(call => call[0])
    expect(booking.attachments).toEqual([
      {
        filename: 'invite.ics',
        content: expect.any(Buffer),
        contentType: 'text/calendar; charset=utf-8',
      },
    ])
    expect(booking.attachments[0].content.toString()).toContain(
      'BEGIN:VCALENDAR',
    )
    expect(code).not.toHaveProperty('attachments')
  })

  it('fails when Resend reports an error', async () => {
    send.mockResolvedValue({ error: { message: 'domain not verified' } })

    await expect(sender.sendVerificationCode(TO, '1')).rejects.toThrow(
      'Resend failed to send email: domain not verified',
    )
  })
})

describe('ConsoleEmailSender', () => {
  const sender = new ConsoleEmailSender()

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(messages)(
    'prints %s instead of sending it',
    async (_, run, carries) => {
      const info = vi.spyOn(console, 'info').mockImplementation(() => {})

      await run(sender)

      expect(info).toHaveBeenCalledOnce()
      expect(info.mock.calls[0]![0]).toContain(TO)
      expect(info.mock.calls[0]![0]).toContain(carries)
    },
  )

  it('says when a booking has no manage link, and names a reminder zone', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})

    await sender.sendBookingNotice(TO, {
      ...NOTICE,
      manageUrl: null,
      serviceName: null,
    })
    await sender.sendEventReminder(
      TO,
      'Dentist',
      'at 10',
      'pt',
      'America/Bahia',
    )

    expect(info.mock.calls[0]![0]).toContain('no link')
    expect(info.mock.calls[0]![0]).toContain('"meeting"')
    expect(info.mock.calls[1]![0]).toContain('America/Bahia')
  })
})
