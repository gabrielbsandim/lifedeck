import type { LegalDocument } from '@lifedeck/i18n'

export const support: LegalDocument = {
  title: 'Support',
  intro:
    'Need help with Lifedeck? Write to {email} and a person from our team will reply by email.',
  sections: [
    {
      title: 'Contact',
      blocks: [
        {
          kind: 'p',
          text: 'Email {email}. Include the email of your Lifedeck account, what you were trying to do, and any error message you saw. Never send passwords or payment card numbers.',
        },
      ],
    },
    {
      title: 'Guides',
      blocks: [
        {
          kind: 'list',
          items: [
            '[Lifedeck for Zoom](/help/zoom): adding, using and removing the Zoom integration;',
            '[API reference](/docs): the public Lifedeck API.',
          ],
        },
      ],
    },
    {
      title: 'Your account and data',
      blocks: [
        {
          kind: 'list',
          items: [
            '[Privacy Policy](/privacy): what we collect and how to exercise your rights;',
            '[Terms of Use](/terms): the rules for using the service;',
            '[Delete your account](/delete-account): how to delete your account and data.',
          ],
        },
      ],
    },
    {
      title: 'Service status',
      blocks: [
        {
          kind: 'p',
          text: 'If something seems down for everyone, check the [status page](/status).',
        },
      ],
    },
  ],
}
