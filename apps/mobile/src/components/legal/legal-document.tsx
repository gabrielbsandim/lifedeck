import { Fragment } from 'react'
import { Linking, Text, View } from 'react-native'
import { API_BASE_URL } from '@/lib/api/config'
import { useI18n } from '@/lib/i18n/messages-provider'
import { parseRichText, type RichSegment } from '@/lib/legal/rich-text'
import { Screen } from '@/components/ui'

function RichText({ segments }: { segments: RichSegment[] }) {
  return segments.map((segment, index) => (
    <Fragment key={index}>{renderSegment(segment)}</Fragment>
  ))
}

function renderSegment(segment: RichSegment) {
  switch (segment.kind) {
    case 'text':
      return segment.text
    case 'bold':
      return (
        <Text className="font-semibold text-ink-800">
          <RichText segments={segment.children} />
        </Text>
      )
    case 'link':
      return (
        <Text
          accessibilityRole="link"
          className="text-brand-accent underline"
          onPress={() => void Linking.openURL(segment.href)}
        >
          {segment.text}
        </Text>
      )
  }
}

function Paragraph({ text }: { text: string }) {
  return (
    <Text className="text-[15px] leading-6 text-ink-600">
      <RichText segments={parseRichText(text, API_BASE_URL)} />
    </Text>
  )
}

/** Terms or Privacy, rendered from the same copy the web pages use. */
export function LegalDocument({ doc }: { doc: 'terms' | 'privacy' }) {
  const { messages } = useI18n()
  const content = messages.legal[doc]

  return (
    <Screen>
      <View className="gap-2">
        <Text className="text-sm font-medium text-brand-accent">
          {messages.legal.updatedAt}
        </Text>
        <Text
          accessibilityRole="header"
          className="text-[28px] font-bold text-ink-900"
        >
          {content.title}
        </Text>
      </View>
      <Paragraph text={content.intro} />
      {content.sections.map(section => (
        <View key={section.title} className="gap-3">
          <Text
            accessibilityRole="header"
            className="text-lg font-semibold text-ink-900"
          >
            {section.title}
          </Text>
          {section.blocks.map((block, index) =>
            block.kind === 'p' ? (
              <Paragraph key={index} text={block.text} />
            ) : (
              <View key={index} className="gap-1.5 pl-1">
                {block.items.map((item, itemIndex) => (
                  <View key={itemIndex} className="flex-row gap-2">
                    <Text className="text-[15px] leading-6 text-ink-400">
                      •
                    </Text>
                    <View className="flex-1">
                      <Paragraph text={item} />
                    </View>
                  </View>
                ))}
              </View>
            ),
          )}
        </View>
      ))}
    </Screen>
  )
}

/** The two legal links, for the sign-in gate and the account settings. */
export function LegalLinks({
  onOpen,
}: {
  onOpen: (doc: 'terms' | 'privacy') => void
}) {
  const { messages } = useI18n()
  return (
    <View className="flex-row justify-center gap-4">
      <Text
        accessibilityRole="link"
        className="text-xs text-ink-500 underline"
        onPress={() => onOpen('terms')}
      >
        {messages.footer.terms}
      </Text>
      <Text
        accessibilityRole="link"
        className="text-xs text-ink-500 underline"
        onPress={() => onOpen('privacy')}
      >
        {messages.footer.privacy}
      </Text>
    </View>
  )
}
