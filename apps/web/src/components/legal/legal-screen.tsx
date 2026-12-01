'use client'

import { useI18n } from '@/lib/i18n/messages-provider'
import { DocumentScreen } from '@/components/document/document-screen'

export function LegalScreen({
  doc,
}: {
  doc: 'terms' | 'privacy' | 'deleteAccount'
}) {
  const { messages } = useI18n()
  return (
    <DocumentScreen
      document={messages.legal[doc]}
      eyebrow={messages.legal.updatedAt}
    />
  )
}
