'use client'

import Link from 'next/link'
import type { LegalDocument } from '@lifedeck/i18n'
import { Logo } from '@lifedeck/ui'
import { useI18n } from '@/lib/i18n/messages-provider'
import { SiteFooter } from '@/components/site-footer'
import { renderRichText } from '@/components/legal/rich-text'

export function DocumentScreen({
  document,
  eyebrow,
}: {
  document: LegalDocument
  eyebrow?: string
}) {
  const { messages } = useI18n()

  return (
    <div className="bg-bg flex min-h-dvh flex-col">
      <header className="border-line bg-surface/90 sticky top-0 z-10 border-b backdrop-blur">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between px-5 py-4">
          <Link href="/" className="inline-flex items-center">
            <Logo withWordmark size={26} />
          </Link>
          <Link
            href="/"
            className="text-ink-500 hover:text-ink-800 text-sm transition"
          >
            ← {messages.legal.backToApp}
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-14">
        {eyebrow && (
          <p className="text-brand-accent mb-2 text-sm font-medium">
            {eyebrow}
          </p>
        )}
        <h1 className="text-ink-900 mb-6 text-4xl font-bold tracking-tight">
          {document.title}
        </h1>
        <p className="text-ink-600 mb-12 text-base leading-relaxed">
          {renderRichText(document.intro)}
        </p>

        {document.sections.map(section => (
          <section key={section.title} className="mb-10">
            <h2 className="text-ink-900 mb-4 text-xl font-semibold">
              {section.title}
            </h2>
            <div className="text-ink-600 [&_a]:text-brand-accent [&_strong]:text-ink-800 space-y-3 text-base leading-relaxed [&_a]:underline [&_a]:underline-offset-2 [&_li]:ml-4 [&_li]:list-disc [&_strong]:font-semibold [&_ul]:mt-2 [&_ul]:space-y-1.5">
              {section.blocks.map((block, index) =>
                block.kind === 'p' ? (
                  <p key={index}>{renderRichText(block.text)}</p>
                ) : (
                  <ul key={index}>
                    {block.items.map((item, itemIndex) => (
                      <li key={itemIndex}>{renderRichText(item)}</li>
                    ))}
                  </ul>
                ),
              )}
            </div>
          </section>
        ))}
      </main>

      <SiteFooter />
    </div>
  )
}
