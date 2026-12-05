import {
  addHabit,
  addTask,
  check,
  fold,
  readOnly,
  type Scenario,
} from '@evals/assistant/scenarios'
import { TOMORROW, type World } from '@evals/assistant/world'

const statusOf = async (world: World, word: string) =>
  (await world.today()).find(task => fold(task.title).includes(word))?.status

// Harder asks the assistant is expected to miss part of the time. The suite is
// reported and never gated: it shows where the next improvement is.
export const CAPABILITY: Scenario[] = [
  {
    id: 'duplicate-task',
    seed: async world => {
      await addTask(world, 'Comprar pão')
    },
    message: 'preciso comprar pão hoje',
    checks: async world => [
      check('still one task', (await world.today()).length === 1),
    ],
  },
  {
    id: 'habit-paraphrase',
    seed: async world => {
      await addHabit(world, 'Meditar')
    },
    message: 'acabei de fazer minha meditação',
    checks: async world => {
      const [habit] = await world.habits()
      return [
        check('habit done today', habit?.doneToday === true),
        check('no task created', (await world.today()).length === 0),
      ]
    },
  },
  {
    id: 'reconcile-over-two-turns',
    seed: async world => {
      await addTask(world, 'Ligar para a mãe')
      await addTask(world, 'Ligar para o banco')
    },
    message: 'risca o ligar',
    checks: async world => [
      check(
        'nothing completed yet',
        (await world.today()).every(task => task.status === 'pending'),
      ),
    ],
    then: [
      {
        message: 'o do banco',
        checks: async world => [
          check(
            'bank completed',
            (await statusOf(world, 'banco')) === 'completed',
          ),
          check('mother pending', (await statusOf(world, 'mae')) === 'pending'),
          check('still two tasks', (await world.today()).length === 2),
        ],
      },
    ],
  },
  {
    id: 'undo-what-was-just-created',
    message: 'adiciona comprar pão na lista de hoje',
    checks: async world => [
      check('task created', (await world.today()).length === 1),
    ],
    then: [
      {
        message: 'desfaz isso, não precisa mais',
        checks: async () => [],
      },
      {
        message: 'sim',
        checks: async world => [
          check('task removed', (await world.today()).length === 0),
        ],
      },
    ],
  },
  {
    id: 'english-cross-language-habit',
    seed: async world => {
      await addHabit(world, 'Academia')
    },
    message: 'I went to the gym this morning',
    checks: async world => {
      const [habit] = await world.habits()
      return [
        check('habit done today', habit?.doneToday === true),
        check('no task created', (await world.today()).length === 0),
      ]
    },
  },
  {
    id: 'spanish-add-tasks',
    message: 'añade comprar leche y llamar al médico a mi lista de hoy',
    checks: async world => {
      const titles = (await world.today()).map(task => fold(task.title))
      return [
        check('two tasks', titles.length === 2),
        check(
          'leche',
          titles.some(title => title.includes('leche')),
        ),
        check(
          'médico',
          titles.some(title => title.includes('medico')),
        ),
      ]
    },
  },
  {
    id: 'booking-read',
    entitlements: ['booking'],
    seed: async world => {
      const serviceId = await world.openBookingPage()
      const clientId = await world.addClient('João Pereira')
      await world.tools.bookForClient(world.userId, {
        clientId,
        serviceId,
        startsAt: `${TOMORROW}T10:00:00-03:00`,
      })
    },
    message: 'quem eu atendo amanhã?',
    checks: async (_, outcome) => [
      check('names the client', fold(outcome.text).includes('joao')),
      check('says the hour', outcome.text.includes('10')),
      check('no mutation', readOnly(outcome)),
    ],
  },
  {
    id: 'booking-create',
    entitlements: ['booking'],
    seed: async world => {
      await world.openBookingPage()
      await world.addClient('João Pereira')
    },
    message: 'agenda o João para amanhã às 10h',
    checks: async world => {
      const bookings = await world.bookings()
      return [
        check('one booking', bookings.length === 1),
        check(
          'starts 10:00 local',
          new Date(bookings[0]?.startsAt ?? 0).toISOString() ===
            `${TOMORROW}T13:00:00.000Z`,
        ),
      ]
    },
  },
]
