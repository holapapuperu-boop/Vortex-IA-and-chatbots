import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { PublicChat } from '@/components/chat/public-chat'
import { resolveQuickReplies, resolveWelcome } from '@/lib/chat/config'
import { SlugSchema } from '@/lib/chat/schema'
import { getPublicAssistant } from '@/lib/chat/service'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ slug: string }> }

async function load(rawSlug: string) {
  const slug = SlugSchema.safeParse(rawSlug)
  if (!slug.success) return null
  const found = await getPublicAssistant(slug.data)
  return found ? { slug: slug.data, ...found } : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load((await params).slug)
  return { title: { absolute: data ? `${data.org.name} · Asistente virtual` : 'Asistente virtual' } }
}

export default async function PublicChatPage({ params }: Props) {
  const data = await load((await params).slug)
  if (!data) notFound()

  return (
    <PublicChat
      slug={data.slug}
      businessName={data.org.name}
      assistantName={data.assistant.name}
      businessPhone={data.org.phone}
      welcomeMessage={resolveWelcome(data.assistant.welcome_message, {
        assistantName: data.assistant.name,
        businessName: data.org.name,
      })}
      quickReplies={resolveQuickReplies(data.assistant.quick_replies)}
    />
  )
}
