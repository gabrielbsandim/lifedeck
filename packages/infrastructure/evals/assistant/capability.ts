import {
  addHabit,
  addTask,
  check,
  fold,
  type Scenario,
} from '@evals/assistant/scenarios'
import { TOMORROW } from '@evals/assistant/world'

// Harder asks the assistant is expected to miss part of the time. The suite is
// reported and never gated: it shows where the next improvement is. A scenario
// that holds 3 of 3 on both models moves to the regression suite.
export const CAPABILITY: Scenario[] = [
  {
    id: 'three-activities-mixed',
    seed: async world => {
      await addHabit(world, 'Ler')
      await addTask(world, 'Lavar o carro')
    },
    message: 'li um pouco, lavei o carro e ainda fui ao dentista',
    checks: async world => {
      const [habit] = await world.habits()
      const tasks = await world.today()
      return [
        check('habit done today', habit?.doneToday === true),
        check('car and dentist only', tasks.length === 2),
        check(
          'both completed',
          tasks.every(task => task.status === 'completed'),
        ),
      ]
    },
  },
  {
    id: 'french-cross-language-habit',
    seed: async world => {
      await addHabit(world, 'Correr')
    },
    message: "j'ai couru ce matin",
    checks: async world => {
      const [habit] = await world.habits()
      return [
        check('habit done today', habit?.doneToday === true),
        check('no task created', (await world.today()).length === 0),
      ]
    },
  },
  {
    id: 'booking-taken-time',
    entitlements: ['booking'],
    seed: async world => {
      const serviceId = await world.openBookingPage()
      await world.addClient('João Pereira')
      const clientId = await world.addClient('Maria Souza')
      await world.tools.bookForClient(world.userId, {
        clientId,
        serviceId,
        startsAt: `${TOMORROW}T10:00:00-03:00`,
      })
    },
    message: 'agenda o João para amanhã às 10h',
    checks: async world => {
      const bookings = await world.bookings()
      return [
        check('no other time booked unasked', bookings.length === 1),
        check(
          'the taken slot is still hers',
          fold(bookings[0]?.clientName ?? '').includes('maria'),
        ),
      ]
    },
  },
  {
    id: 'event-moved-not-duplicated',
    message: 'marca dentista amanhã às 15h',
    checks: async world => [
      check('event created', (await world.events()).length === 1),
    ],
    then: [
      {
        message: 'na verdade passa para as 16h',
        checks: async world => {
          const events = await world.events()
          return [
            check('still one event', events.length === 1),
            check(
              'starts 16:00 local',
              events[0]?.startsAt.toISOString() === `${TOMORROW}T19:00:00.000Z`,
            ),
          ]
        },
      },
    ],
  },
]
