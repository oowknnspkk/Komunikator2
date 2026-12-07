import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClient } from '@supabase/supabase-js'
import jwt from 'jsonwebtoken'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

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

  if (req.method === 'GET') {
    const { data: memberships, error: membershipsError } = await supabase
      .from('channel_members')
      .select('channel_id')
      .eq('user_id', userId)

    if (membershipsError) {
      return res.status(500).json({ error: 'Nie udało się pobrać kanałów.' })
    }

    const channelIds = [...new Set((memberships ?? []).map(item => item.channel_id))]

    if (channelIds.length === 0) {
      return res.status(200).json({ channels: [] })
    }

    const { data: channels, error: channelsError } = await supabase
      .from('channels')
      .select('id, name')
      .in('id', channelIds)
      .order('name')

    if (channelsError) {
      return res.status(500).json({ error: 'Nie udało się pobrać kanałów.' })
    }

    return res.status(200).json({ channels: channels ?? [] })
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : ''

  if (!name || name.length > 100) {
    return res.status(400).json({
      error: 'Nazwa kanału musi mieć od 1 do 100 znaków.',
    })
  }

  const { data: channel, error: channelError } = await supabase
    .from('channels')
    .insert({ name, owner_id: userId })
    .select('id, name, owner_id')
    .single()

  if (channelError || !channel) {
    return res.status(500).json({ error: 'Nie udało się utworzyć kanału.' })
  }

  const { error: memberError } = await supabase
    .from('channel_members')
    .insert({ channel_id: channel.id, user_id: userId })

  if (memberError) {
    const { error: cleanupError } = await supabase
      .from('channels')
      .delete()
      .eq('id', channel.id)

    if (cleanupError) {
      return res.status(500).json({
        error: 'Kanał utworzono, ale nie udało się dodać właściciela.',
      })
    }

    return res.status(500).json({ error: 'Nie udało się dodać właściciela kanału.' })
  }

  return res.status(201).json({ channel })
}