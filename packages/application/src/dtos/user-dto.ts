import { z } from 'zod'

export const guestSignInSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
  locale: z.string().trim().min(2).max(10).optional(),
  timezone: z.string().trim().min(1).max(60).optional(),
})

export type GuestSignInInput = z.infer<typeof guestSignInSchema>

export const registerSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(8).max(200),
})

export type RegisterInput = z.infer<typeof registerSchema>

export const signInSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(200),
})

export type SignInInput = z.infer<typeof signInSchema>

export const verifyEmailSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
})

export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>

export const requestPasswordResetSchema = z.object({
  email: z.string().trim().email(),
})

export type RequestPasswordResetInput = z.infer<
  typeof requestPasswordResetSchema
>

export const confirmPasswordResetSchema = z.object({
  email: z.string().trim().email(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
  newPassword: z.string().min(8).max(200),
})

export type ConfirmPasswordResetInput = z.infer<
  typeof confirmPasswordResetSchema
>

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(8).max(200),
})

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>

export const renameUserSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
})

export type RenameUserInput = z.infer<typeof renameUserSchema>

export const carryOverModeSchema = z.object({
  mode: z.enum(['manual', 'auto']),
})

export type CarryOverModeInput = z.infer<typeof carryOverModeSchema>

export const timezoneSchema = z.object({
  timezone: z.string().trim().min(1).max(60),
})

export type TimezoneInput = z.infer<typeof timezoneSchema>

export const reminderPreferencesSchema = z.object({
  email: z.boolean().optional(),
  whatsapp: z.boolean().optional(),
})

export type ReminderPreferencesInput = z.infer<typeof reminderPreferencesSchema>

const assistantPersonInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  relationship: z.string().trim().max(60).nullish(),
})

// A partial update of the assistant memory. Absent keys are unchanged; a
// nullable field sent as null clears it; `people`/`notes` replace the whole
// list; `addNote` appends one note (the agent's incremental "remember this").
export const setAssistantProfileSchema = z.object({
  homeLocation: z.string().max(160).nullish(),
  workLocation: z.string().max(160).nullish(),
  wakeHour: z.number().int().min(0).max(23).nullish(),
  quietHoursStart: z.number().int().min(0).max(23).nullish(),
  quietHoursEnd: z.number().int().min(0).max(23).nullish(),
  workHoursStart: z.number().int().min(0).max(23).nullish(),
  workHoursEnd: z.number().int().min(0).max(23).nullish(),
  briefEnabled: z.boolean().optional(),
  briefHour: z.number().int().min(0).max(23).nullish(),
  nudgesEnabled: z.boolean().optional(),
  people: z.array(assistantPersonInputSchema).max(20).optional(),
  notes: z.array(z.string().trim().min(1).max(280)).max(50).optional(),
  addNote: z.string().trim().min(1).max(280).optional(),
})

export type SetAssistantProfileInput = z.infer<typeof setAssistantProfileSchema>

const assistantProfileViewSchema = z.object({
  homeLocation: z.string().nullable(),
  workLocation: z.string().nullable(),
  wakeHour: z.number().nullable(),
  quietHoursStart: z.number().nullable(),
  quietHoursEnd: z.number().nullable(),
  workHoursStart: z.number().nullable(),
  workHoursEnd: z.number().nullable(),
  briefEnabled: z.boolean(),
  briefHour: z.number().nullable(),
  nudgesEnabled: z.boolean(),
  people: z.array(
    z.object({ name: z.string(), relationship: z.string().nullable() }),
  ),
  notes: z.array(z.string()),
})

export const userViewSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  email: z.string().nullable(),
  isGuest: z.boolean(),
  isEmailVerified: z.boolean(),
  hasPassword: z.boolean(),
  locale: z.string(),
  timezone: z.string(),
  avatarUrl: z.string().nullable(),
  carryOverMode: z.enum(['manual', 'auto']),
  reminderEmail: z.boolean(),
  reminderWhatsapp: z.boolean(),
  assistantProfile: assistantProfileViewSchema,
  plan: z.enum(['free', 'pro', 'premium']).optional(),
  entitlements: z
    .array(
      z.enum([
        'calendarSync',
        'whatsappAssistant',
        'premiumModel',
        'proactiveMessaging',
        'smartScheduling',
        'booking',
      ]),
    )
    .optional(),
  createdAt: z.string().datetime(),
})

export type UserView = z.infer<typeof userViewSchema>
