# Booking

A host publishes a page at `/b/<slug>` where clients pick a free time for one of
the host's services. Bookings land in the host's calendar (and Google, when
connected), clients get emails with an `.ics`, and the host manages everything
from the web, the phone or the assistant. No payment: charging clients is out of
scope.

A page with a single active service skips the service list: the shared link
opens straight on the free times. The public form takes an optional `subject`.

## Domain (`packages/domain`)

- `BookingPage`: one per owner. `slug` (3 to 40 letters, digits or hyphens,
  reserved words refused), `displayName`, `headline`, `timezone`, `locale`,
  `cancelNoticeMin`, `active` (a paused page refuses new bookings).
- `BookingService`: optional name (an unnamed one reads as a meeting, and its
  call is titled with the host name), `durationMin`, `slotStepMin`, buffers
  before and after,
  `minNoticeMin`, `maxHorizonDays`, `maxPerDay`, `location` (`online-meet`,
  `online-zoom`, `online-teams`, `online-link`, `in-person`, `phone`), `priceLabel` (text only),
  `requiresApproval`, `active`, `position`.
- `WeeklyWindow` and `AvailabilityOverride`: minutes from midnight in the page
  zone. An override replaces the weekly hours of one civil date; no windows means
  closed all day.
- `BookingClient`: the host's client (third-party personal data). Needs an email
  or a phone; reused by phone or email on the next booking. Only the host
  changes a stored client. The public form is unauthenticated, so a request
  that matches an existing client never edits it: an address that differs is
  kept on that booking (`contactEmail`) and only that booking's notices go
  there. Knowing someone's phone is not enough to redirect their reminders.
- `Booking`: `pending`, `confirmed`, `cancelled`, `declined`, `completed`,
  `no_show`. `holdsSlot` is true for pending and confirmed. `source` is `public`,
  `host` or `assistant`.
- `bookableSlots(...)`: the pure slot engine. Weekly hours and overrides in the
  page zone (DST safe), minus busy calendar events, other holding bookings and
  their buffers, inside notice and horizon, capped per day.

## Double booking

Two guards. In the app, every booking recomputes its slot from fresh data and
never trusts the browser. In Postgres, `bookings_no_overlap` is an exclusion
constraint (`btree_gist`) on `owner_id` and `tsrange(starts_at, ends_at)` for
holding statuses, so two clients racing for one slot get one booking and one
`409 SLOT_TAKEN`. Busy time in Google is read by a synchronous pull of the host's
calendars right before the booking is written; when the pull fails the booking
still goes through on local data and the failure is logged.

## Application

- Host: `getBookingSetup`, `upsertBookingPage`, `checkBookingSlug`, service CRUD
  and reorder, `setAvailability`, overrides, `listBookingClients`,
  `upsertBookingClientForHost`, `listBookings`, `confirm`, `decline`, `cancel`,
  `reschedule` (moves in place, same booking and link), `markBookingOutcome`,
  `createBookingForClient` (by client id; skips notice and horizon, may override
  the published hours, never an overlap), `listHostBookingSlots`.
- Public: `getPublicBookingPage`, `listBookableSlots` (31 days per call),
  `requestBooking`, `getManagedBooking`, `cancelBookingByToken`,
  `rescheduleBookingByToken`.
- `makeBookingLifecycle` owns the side effects of a state change: the calendar
  event (titled with the client's `subject`, else `<host name> - <client>`;
  the subject is not stored on the booking; created, moved or deleted with the
  booking), the client emails and the host notification, in one unit of work.

## Calendar and Google

The booking's `CalendarEvent` goes through the normal calendar use cases, so the
Google push and the host's reminders work unchanged. For `online-meet` services
the push asks Google for a Meet link (`conferenceData.createRequest`) and the
link is read back into the event; the confirmation email waits for it with one
synchronous push. Edits made in Google flow back on the next pull: deleting the
event cancels the booking (declines it when still pending), moving it
reschedules the booking, and both email the client. A move on top of another
booking is refused and logged as `booking_calendar_move_rejected`.

## Zoom and Teams calls

`online-zoom` and `online-teams` give each booking its own call, created through
the host's own account. Zoom and Teams are not calendars, so they sit behind a
smaller port (`VideoMeetingProvider`, one adapter per provider in
`packages/infrastructure/src/video`) and a `VideoConnection` per owner and
provider, with tokens encrypted like calendar tokens. Both providers rotate the
refresh token, so every refresh stores the new one.

The meeting belongs to the booking (`meeting_provider`, `meeting_external_id`,
`meeting_url` on `bookings`), not to the calendar event, so it exists without a
connected calendar. `makeBookingMeetings` runs inside the notice jobs: it
creates the call once the booking is `confirmed` (never while pending, so a
declined request costs nothing), moves it on a reschedule, deletes it once the
booking stops holding its slot, and writes the join URL into the calendar event
location. Every step is best effort: a failure logs `booking_meeting_failed`,
the email still goes out, and the reminder job tries again.

Hosts connect under Services (`GET /booking/video`, `DELETE
/booking/video/{provider}`, consent at `/booking/video/{provider}/connect` and
`/callback`, with the provider bound into the state cookie). A provider without
app credentials is reported `available: false` and its kind is hidden from the
service form. Limits the UI states: a free Zoom account ends calls at 40
minutes; Teams works only for work or school Microsoft 365 accounts, and a
personal account is refused at consent (`video=unsupported`). Zoom calls
`POST /booking/video-webhooks/zoom` when a host removes the app; the route checks
`x-zm-signature`, answers `endpoint.url_validation`, and drops the tokens.
An install started from the Zoom Marketplace reaches the callback with a code
and no state; the callback drops that code and restarts the consent at
`/booking/video/zoom/connect`, which Zoom answers at once for an added app.
User-facing pages: `/help/zoom` (add, use and remove) and `/support`.

Outside the code: other Zoom users can connect only once the Marketplace app is
published, and Microsoft consent in most tenants needs publisher verification.

## Google Meet without a Google calendar

`online-meet` keeps the calendar path above when the host's default calendar is
Google. When it yields no link (no calendar, or another provider), the mailer
falls back to a `meet` video connection: `MeetMeetingProvider` creates a space
with the Meet REST API (`spaces.create`, scope `meetings.space.created`). A
space has no start time, so a move keeps the link and a cancel only drops it.
The provider registers whenever `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
are set; Google verified `meetings.space.created` for this OAuth client.

## Weekly series

A series is a set of real bookings sharing a `seriesId`, created up front
(`expandBookingSeries`: weekdays in the page zone, the first session's weekday
always included, `count` or `until`, span at most 366 days). Each session holds
its own slot, call, calendar event and reminder.

- Host (`POST /booking/series`, preview at `/booking/series/preview`, the
  assistant's `bookSeriesForClient`): up to 52 sessions. Taken times are skipped
  and reported; `overrideAvailability` skips the hours check but never books on
  top of another booking.
- Client (public page, only when the service has `allowRecurring`): up to 12
  sessions, all or nothing. The first session follows the service rules; later
  ones ignore the horizon. `POST /public/booking/{slug}/series-preview` lists
  the dates first.
- Notices: the first session sends one email listing every session, with one
  `VEVENT` per session in the `.ics`; the others only arm their reminder.
- `scope: "series"` on confirm, decline and cancel (host) or on the manage link
  cancel (client) acts on this session and the later ones of the same series.


## Notifications

- Client: email with an `.ics` for each notice kind (`requested`, `confirmed`,
  `declined`, `cancelled`, `rescheduled`), plus a `reminder` 24 h before
  (`booking-reminder` job, dedup key per booking and offset; the handler re-reads
  the booking and skips it when it moved or ended). Each email carries the manage
  link `/b/manage/<token>`, an HMAC of the booking id that stops working once the
  booking ends. Clients can cancel up to `cancelNoticeMin` before the start.
- Host: in-app notification and push when the client books, cancels or moves
  (changes the host made themselves notify only the client).
- Client WhatsApp is V5.1: it needs an approved paid Meta template.

## Assistant

Booking tools, gated by the `booking` entitlement and switched off while
`FEATURE_BOOKING` is off: `findClient`, `addClient`, `listBookingSlots`,
`bookForClient`, `listMyBookings`, `cancelBooking`, `rescheduleBooking`,
`shareBookingLink`. The look-up-before-create rule is enforced in code, not only
in the prompt: `bookForClient` takes a client uuid, `addClient` refuses a name
that already matches a client until the host confirms a new person, and
`bookForClient` refuses a second booking of the same service for the same client
inside 7 days (a move the model mistook for a booking) unless the host asked for
an extra session. A recurring ask goes to `bookSeriesForClient`, which previews
the dates without `confirmed` and books only once the host confirms;
`cancelBooking` takes `scope: "series"` for "from now on".

## Surfaces

- Web, public: `/b/[slug]`, `/b/[slug]/[serviceId]`, `/b/manage/[token]`
  (`noindex`). The page data is cached and revalidated on edit; slots load from
  the API.
- Web, host: `/booking` with the setup wizard, then Bookings (with New booking,
  once or weekly), Services, Hours, Clients and Page tabs. Bookings also show in
  `/calendar` with a badge.
- Mobile: `/booking` lists bookings (approve, decline, cancel, outcome, series
  scope), books a client once or weekly, switches `allowRecurring` per service,
  shares the link and shows hours read only; other editing stays on the web.

## REST

Host routes live under `/api/v1/booking/*` with scopes `booking:read` and
`booking:write` (a session has both); public routes under
`/api/v1/public/booking/*` take no credentials. Every route is in the OpenAPI
document. Public limits: slot lookups 60 per minute per IP; booking requests 5
per 10 minutes per IP and per client email; a honeypot field and Vercel BotID on
the booking POST.

## Plans and data

Booking needs the `booking` entitlement (Pro and Premium). A user on a plan
without it can start one free 14-day trial (`POST /booking/trial`, no gateway):
a `feature_trials` row, unique per user and entitlement and kept after it ends,
that `PlanEntitlementService` adds to the plan's entitlements while `endsAt` is
in the future. When it ends the screens fall back to the upsell; the page, its
clients and bookings stay, and the public side answers 404 (the loader checks
the owner's entitlement; the cached page view lives up to 5 minutes, but slots
and requests are never cached) until the host subscribes. The account data
export includes the page, services, hours, clients and every booking. Deleting
the account cascades to all of them. For client data the host is the controller
and Lifedeck the operator under the LGPD; the privacy policy says so.

## Configuration

| Variable | Purpose |
| --- | --- |
| `FEATURE_BOOKING` | Turns the feature on (with `FEATURES_V2`). |
| `BOOKING_LINK_SECRET` | Signs manage links. Falls back to a key derived from `AUTH_SECRET`. |
| `NEXT_PUBLIC_BOTID_ENABLED` | Enables Vercel BotID on the booking POST. |
| `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET` | Zoom Marketplace OAuth app. Redirect URI `{site}/api/v1/booking/video/zoom/callback`. |
| `ZOOM_WEBHOOK_SECRET` | Secret token that signs the Zoom deauthorization webhook. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Also register the Meet API provider. Redirect URI `{site}/api/v1/booking/video/meet/callback`. |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | Multi-tenant Entra app with `OnlineMeetings.ReadWrite`, `User.Read`, `offline_access`. Redirect URI `{site}/api/v1/booking/video/teams/callback`. |
