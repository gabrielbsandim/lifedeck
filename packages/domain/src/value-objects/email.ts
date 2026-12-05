import { ValidationError } from '@/shared/domain-error'

// One "@", no whitespace, and a dot inside the domain with something on both
// sides. Written without a backtracking pattern: the input is whatever was typed.
function isWellFormed(value: string): boolean {
  const at = value.indexOf('@')
  if (at < 1 || at !== value.lastIndexOf('@') || /\s/.test(value)) {
    return false
  }
  return value.slice(at + 2, -1).includes('.')
}

// RFC 2606 / RFC 6761 reserve these for documentation and testing; no mail
// provider will ever deliver to them. Seed and fixture accounts use them, and
// every send attempt burns the job's whole retry budget before giving up.
const UNDELIVERABLE_DOMAINS = [
  'example.com',
  'example.net',
  'example.org',
  'example.edu',
]
const UNDELIVERABLE_SUFFIXES = ['.test', '.invalid', '.localhost', '.example']

/** `false` for addresses no mail provider will ever accept. */
export function isDeliverableEmail(raw: string): boolean {
  const normalized = raw.trim().toLowerCase()
  if (!isWellFormed(normalized)) {
    return false
  }
  const domain = normalized.slice(normalized.lastIndexOf('@') + 1)
  if (UNDELIVERABLE_DOMAINS.includes(domain)) {
    return false
  }
  return !UNDELIVERABLE_SUFFIXES.some(suffix => domain.endsWith(suffix))
}

export class Email {
  private constructor(public readonly value: string) {}

  static create(raw: string): Email {
    const normalized = raw.trim().toLowerCase()
    if (!isWellFormed(normalized)) {
      throw new ValidationError('Email address is invalid.')
    }
    return new Email(normalized)
  }

  equals(other: Email): boolean {
    return this.value === other.value
  }

  toString(): string {
    return this.value
  }
}
