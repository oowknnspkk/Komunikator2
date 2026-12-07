import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClient } from '@supabase/supabase-js'
import jwt from 'jsonwebtoken'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const isUuid = (value: string) =>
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

  if (!isUuid(channelId)) {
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
    const { data: memberships, error: membersError } = await supabase
      .from('channel_members')
      .select('user_id')
      .eq('channel_id', channelId)

    if (membersError) {
      return res.status(500).json({ error: 'Nie udało się pobrać uczestników kanału.' })
    }

    const memberIds = [...new Set((memberships ?? []).map(item => item.user_id))]

    if (memberIds.length === 0) {
      return res.status(200).json({ members: [] })
    }

    const { data: members, error: usersError } = await supabase
      .from('users')
      .select('id, username')
      .in('id', memberIds)
      .order('username')

    if (usersError) {
      return res.status(500).json({ error: 'Nie udało się pobrać uczestników kanału.' })
    }

    return res.status(200).json({ members: members ?? [] })
  }

  const username =
    typeof req.body?.username === 'string'
      ? req.body.username.trim().toLowerCase()
      : ''

  if (!/^[a-z0-9_]{3,24}$/.test(username)) {
    return res.status(400).json({ error: 'Nieprawidłowa nazwa użytkownika.' })
  }

  const { data: user, error: userError } = await supabase
    .from('users')
    .select('id, username')
    .eq('username', username)
    .maybeSingle()

  if (userError) {
    return res.status(500).json({ error: 'Nie udało się znaleźć użytkownika.' })
  }

  if (!user || !isUuid(user.id)) {
    return res.status(404).json({ error: 'Nie znaleziono użytkownika.' })
  }

  const { data: existingMembership, error: existingError } = await supabase
    .from('channel_members')
    .select('user_id')
    .eq('channel_id', channelId)
    .eq('user_id', user.id)
    .maybeSingle()

  if (existingError) {
    return res.status(500).json({ error: 'Nie udało się sprawdzić uczestnictwa.' })
  }

  if (existingMembership) {
    return res.status(200).json({ member: user })
  }

  const { error: insertError } = await supabase
    .from('channel_members')
    .insert({ channel_id: channelId, user_id: user.id })

  if (insertError) {
    return res.status(500).json({ error: 'Nie udało się dodać użytkownika do kanału.' })
  }

  return res.status(201).json({ member: user })
}
