import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClient } from '@supabase/supabase-js'
import jwt from 'jsonwebtoken'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const isChannelId = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const token = req.cookies?.session
  const secret = process.env.JWT_SECRET

  if (!token || !secret) {
    return res.status(401).json({ error: 'Brak sesji.' })
  }

  let userId: string

  try {
    const decoded = jwt.verify(token, secret)

    if (typeof decoded === 'string' || typeof decoded.sub !== 'string') {
      return res.status(401).json({ error: 'Nieprawidłowa sesja.' })
    }

    userId = decoded.sub
  } catch {
    return res.status(401).json({ error: 'Sesja wygasła.' })
  }

  const rawChannelId =
    req.method === 'GET' ? req.query.channelId : req.body?.channelId
  const channelId = typeof rawChannelId === 'string' ? rawChannelId : ''

  if (!isChannelId(channelId)) {
    return res.status(400).json({ error: 'Nieprawidłowy kanał.' })
  }

  const { data: membership, error: membershipError } = await supabase
    .from('channel_members')
    .select('user_id')
    .eq('channel_id', channelId)
    .eq('user_id', userId)
    .maybeSingle()

  if (membershipError) {
    return res.status(500).json({ error: 'Nie udało się sprawdzić dostępu do kanału.' })
  }

  if (!membership) {
    return res.status(403).json({ error: 'Nie masz dostępu do tego kanału.' })
  }

  if (req.method === 'GET') {
    const { data: messages, error: messagesError } = await supabase
      .from('channel_messages')
      .select('id, channel_id, sender_id, content, created_at')
      .eq('channel_id', channelId)
      .order('created_at', { ascending: true })
      .limit(200)

    if (messagesError) {
      return res.status(500).json({ error: 'Nie udało się pobrać wiadomości kanału.' })
    }

    const senderIds = [...new Set((messages ?? []).map(message => message.sender_id))]
    const { data: senders, error: sendersError } = senderIds.length
      ? await supabase.from('users').select('id, username').in('id', senderIds)
      : { data: [], error: null }

    if (sendersError) {
      return res.status(500).json({ error: 'Nie udało się pobrać autorów wiadomości.' })
    }

    const usernames = new Map((senders ?? []).map(sender => [sender.id, sender.username]))

    return res.status(200).json({
      messages: (messages ?? []).map(message => ({
        ...message,
        sender_username: usernames.get(message.sender_id) ?? 'Użytkownik',
      })),
    })
  }

  const content =
    typeof req.body?.content === 'string' ? req.body.content.trim() : ''

  if (!content || content.length > 4000) {
    return res.status(400).json({ error: 'Wiadomość musi mieć od 1 do 4000 znaków.' })
  }

  const { data: message, error: messageError } = await supabase
    .from('channel_messages')
    .insert({ channel_id: channelId, sender_id: userId, content })
    .select('id, channel_id, sender_id, content, created_at')
    .single()

  if (messageError || !message) {
    return res.status(500).json({ error: 'Nie udało się wysłać wiadomości.' })
  }

  return res.status(201).json({ message })
}
