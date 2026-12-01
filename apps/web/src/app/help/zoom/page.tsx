import type { Metadata } from 'next'
import { DocumentScreen } from '@/components/document/document-screen'
import { zoomGuide } from '@/content/zoom-guide'

export const metadata: Metadata = { title: zoomGuide.title }

export default function ZoomGuidePage() {
  return <DocumentScreen document={zoomGuide} />
}
