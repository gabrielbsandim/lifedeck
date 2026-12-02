import type { LegalDocument } from '@lifedeck/i18n'

export const zoomGuide: LegalDocument = {
  title: 'Lifedeck for Zoom',
  intro:
    'Lifedeck gives every confirmed booking on your booking page its own Zoom meeting, created in your Zoom account. This guide covers adding the app, using it and removing it.',
  sections: [
    {
      title: 'Before you start',
      blocks: [
        {
          kind: 'list',
          items: [
            'A Lifedeck account with the booking page enabled (Pro or Premium plan, or the free trial).',
            'A Zoom account. Meetings on a free Zoom account end after 40 minutes, as set by Zoom.',
          ],
        },
      ],
    },
    {
      title: 'Adding the app',
      blocks: [
        {
          kind: 'list',
          items: [
            'Sign in at [lifedeck.com.br](/) and open **Booking**.',
            'Go to the **Services** tab and find the **Video calls** card.',
            'Select **Connect** next to Zoom. You are taken to Zoom.',
            'Sign in to Zoom if asked, review the permissions and select **Allow**.',
            'Back in Lifedeck, the card shows **Connected as** and your Zoom email.',
          ],
        },
        {
          kind: 'p',
          text: 'You can also start from the Zoom App Marketplace: open the Lifedeck listing, select **Add**, and you are sent to Lifedeck to finish the connection.',
        },
      ],
    },
    {
      title: 'Using the app',
      blocks: [
        {
          kind: 'list',
          items: [
            'Under **Services**, edit a service and set **Where** to **Zoom**.',
            'When a client books that service and the booking is confirmed, Lifedeck creates a scheduled Zoom meeting with the service name as the topic, the booked time and your time zone.',
            'The join link goes into the confirmation email to your client and into your calendar event, when a calendar is connected.',
            'If the booking is rescheduled, the meeting moves to the new time. If it is cancelled or declined, the meeting is deleted.',
            'Requests waiting for your approval do not create a meeting until you confirm them.',
          ],
        },
      ],
    },
    {
      title: 'Permissions and data',
      blocks: [
        {
          kind: 'p',
          text: 'Lifedeck asks Zoom only for what the steps above need:',
        },
        {
          kind: 'list',
          items: [
            '**user:read:user:** reads your Zoom user id and email, to show which account is connected;',
            '**meeting:write:meeting:** creates a meeting for a confirmed booking;',
            '**meeting:update:meeting:** moves that meeting when the booking is rescheduled;',
            '**meeting:delete:meeting:** deletes that meeting when the booking is cancelled.',
          ],
        },
        {
          kind: 'p',
          text: 'Lifedeck never reads your other meetings, recordings, chats or contacts. Access tokens are stored encrypted and used only for the booking meetings. See the [Privacy Policy](/privacy) for details.',
        },
      ],
    },
    {
      title: 'Removing the app',
      blocks: [
        {
          kind: 'list',
          items: [
            '**From Lifedeck:** open **Booking**, then **Services**, and select **Disconnect** next to Zoom on the **Video calls** card.',
            '**From Zoom:** sign in to the [Zoom App Marketplace](https://marketplace.zoom.us/), open **Manage**, then **Added Apps**, and select **Remove** next to Lifedeck.',
          ],
        },
        {
          kind: 'p',
          text: 'Either way, Lifedeck deletes the stored Zoom tokens right away and stops creating meetings. Meetings that were already created stay in your Zoom account and keep working. Services set to Zoom ask you to connect again before new bookings get a link.',
        },
      ],
    },
    {
      title: 'Troubleshooting',
      blocks: [
        {
          kind: 'list',
          items: [
            '**The Video calls card still shows Connect after you selected Allow:** sign out of Zoom in that browser, select **Connect** again and approve with the Zoom account you want to use.',
            '**A booking has no Zoom link:** check that the service has **Where** set to **Zoom** and that the card shows **Connected as** with your Zoom email. Requests waiting for your approval get a link only after you confirm them.',
            '**The meeting ended after 40 minutes:** free Zoom accounts limit meetings to 40 minutes. Use a paid Zoom account for longer sessions.',
            '**New bookings stopped getting a link after you removed the app:** connect Zoom again from the **Video calls** card. Meetings created before the removal keep working.',
          ],
        },
      ],
    },
    {
      title: 'Help',
      blocks: [
        {
          kind: 'p',
          text: 'Write to {email} or see the [Support](/support) page.',
        },
      ],
    },
  ],
}
