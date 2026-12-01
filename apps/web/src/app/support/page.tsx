import type { Metadata } from 'next'
import { DocumentScreen } from '@/components/document/document-screen'
import { support } from '@/content/support'

export const metadata: Metadata = { title: support.title }

export default function SupportPage() {
  return <DocumentScreen document={support} />
}
