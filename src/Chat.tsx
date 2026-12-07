import { useEffect, useState, useRef } from 'react'
import type { FormEvent } from 'react'

type Friend = {
  id: string
  username: string
}
type Channel = {
  id: string
  name: string
}
type Message = {
  id: string | number
  sender_id: string
  content: string
  created_at: string
  sender_username?: string
}

type ChannelMember = {
  id: string
  username: string
}

export default function Chat({ userId }: { userId: string }) {
  const [friends, setFriends] = useState<Friend[]>([])
  const [friendId, setFriendId] = useState('')
  const [messages, setMessages] = useState<Message[]>([])
  const [content, setContent] = useState('')
  const [friendUsername, setFriendUsername] = useState('')
  const [error, setError] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [addingFriend, setAddingFriend] = useState(false)
  const [isAddingChannel, setIsAddingChannel] = useState(false)
  const [channelName, setChannelName] = useState('')
  const endOfMessagesRef = useRef<HTMLDivElement>(null)
  const [channels, setChannels] = useState<Channel[]>([])
  const [creatingChannel, setCreatingChannel] = useState(false)
  const [selectedChannelId, setSelectedChannelId] = useState<string | null>(null)
  const [channelMembers, setChannelMembers] = useState<ChannelMember[]>([])
  const [memberUsername, setMemberUsername] = useState('')
  const [isAddingMember, setIsAddingMember] = useState(false)
  const [addingMember, setAddingMember] = useState(false)

  useEffect(() => {
    async function loadFriends() {
      try {
        const response = await fetch('/api/friends', {
          credentials: 'same-origin',
        })
        const data = await response.json()

        if (!response.ok) throw new Error(data.error || 'Nie udało się pobrać znajomych.')

        const list: Friend[] = data.friends ?? []
        setFriends(list)

        if (list.length) setFriendId(list[0].id)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Błąd pobierania znajomych.')
      }
    }

    void loadFriends()
  }, [])

  useEffect(() => {
    async function loadChannels() {
      try {
        const response = await fetch('/api/channels', {
          credentials: 'same-origin',
        })
        const data: { channels?: Channel[]; error?: string } = await response.json()

        if (!response.ok) {
          throw new Error(data.error || 'Nie udało się pobrać kanałów.')
        }

        setChannels(data.channels ?? [])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Błąd pobierania kanałów.')
      }
    }

    void loadChannels()
  }, [])

  useEffect(() => {
    const channelId = selectedChannelId
    if (!friendId && channelId === null) {
      return
    }

    let active = true

    async function loadMessages() {
      try {
        const url = channelId !== null
          ? `/api/channel-messages?channelId=${encodeURIComponent(channelId)}`
          : `/api/messages?friendId=${encodeURIComponent(friendId)}`
        const response = await fetch(url, { credentials: 'same-origin' })
        const data = await response.json()

        if (!response.ok) throw new Error(data.error || 'Nie udało się pobrać wiadomości.')

        if (active) {
          setMessages(data.messages ?? [])
          setError('')
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Błąd pobierania wiadomości.')
        }
      }
    }

    void loadMessages()
    const timer = window.setInterval(() => void loadMessages(), 2000)

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [friendId, selectedChannelId])

  useEffect(() => {
    const channelId = selectedChannelId
    if (channelId === null) return

    let active = true

    async function loadMembers() {
      try {
        const response = await fetch(
          `/api/channel-members?channelId=${channelId}`,
          { credentials: 'same-origin' },
        )
        const data: { members?: ChannelMember[]; error?: string } = await response.json()

        if (!response.ok) {
          throw new Error(data.error || 'Nie udało się pobrać uczestników kanału.')
        }

        if (active) setChannelMembers(data.members ?? [])
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Błąd pobierania uczestników kanału.')
        }
      }
    }

    void loadMembers()
    return () => {
      active = false
    }
  }, [selectedChannelId])

  useEffect(() => {
    if (endOfMessagesRef.current) {
      endOfMessagesRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages])

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ((!friendId && selectedChannelId === null) || !content.trim() || isSending) return

    setIsSending(true)

    try {
      const isChannel = selectedChannelId !== null
      const response = await fetch(isChannel ? '/api/channel-messages' : '/api/messages', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isChannel
            ? { channelId: selectedChannelId, content }
            : { friendId, content },
        ),
      })
      const data: { message?: Message; error?: string } = await response
        .json()
        .catch(() => ({}))

      if (!response.ok) {
        throw new Error(
          data.error || `Serwer zwrócił błąd (${response.status}). Sprawdź konfigurację API.`,
        )
      }

      const message = data.message
      if (!message) {
        throw new Error('Serwer nie zwrócił wysłanej wiadomości.')
      }

      setMessages(current => [...current, message])
      setContent('')
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Błąd wysyłania wiadomości.')
    } finally {
      setIsSending(false)
    }
  }

  async function addFriend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const username = friendUsername.trim()
    if (!username || addingFriend) return

    setAddingFriend(true)

    try {
      const searchResponse = await fetch(
        `/api/search-user?username=${encodeURIComponent(username)}`,
        { credentials: 'same-origin' },
      )
      const searchData = await searchResponse.json()

      if (!searchResponse.ok) {
        throw new Error(searchData.error || 'Nie udało się znaleźć użytkownika.')
      }

      const friend: Friend = searchData.user

      const addResponse = await fetch('/api/add-friend', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ friendId: friend.id }),
      })
      const addData = await addResponse.json()

      if (!addResponse.ok) {
        throw new Error(addData.error || 'Nie udało się dodać znajomego.')
      }

      setFriends(current =>
        current.some(item => item.id === friend.id)
          ? current
          : [...current, friend].sort((a, b) => a.username.localeCompare(b.username)),
      )
      setFriendId(friend.id)
      setSelectedChannelId(null)
      setMessages([])
      setChannelMembers([])
      setContent('')
      setFriendUsername('')
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Błąd dodawania znajomego.')
    } finally {
      setAddingFriend(false)
    }
  }
  async function createChannel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const name = channelName.trim()
    if (!name || creatingChannel) return

    setCreatingChannel(true)

    try {
      const response = await fetch('/api/channels', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Nie udało się utworzyć kanału.')

      }

      setChannels(current => [...current, data.channel])
      setFriendId('')
      setSelectedChannelId(data.channel.id)
      setMessages([])
      setChannelMembers([])
      setContent('')
      setChannelName('')
      setIsAddingChannel(false)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Błąd tworzenia kanału.')
    } finally {
      setCreatingChannel(false)
    }
  }

  async function addChannelMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const username = memberUsername.trim()
    if (selectedChannelId === null || !username || addingMember) return

    setAddingMember(true)

    try {
      const response = await fetch('/api/channel-members', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channelId: selectedChannelId, username }),
      })
      const data: { member?: ChannelMember; error?: string } = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Nie udało się dodać użytkownika do kanału.')
      }

      if (!data.member) {
        throw new Error('Serwer nie zwrócił dodanego użytkownika.')
      }

      const member = data.member
      setChannelMembers(current =>
        current.some(item => item.id === member.id)
          ? current
          : [...current, member].sort((a, b) => a.username.localeCompare(b.username)),
      )
      setMemberUsername('')
      setIsAddingMember(false)
      setError('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Błąd dodawania uczestnika.')
    } finally {
      setAddingMember(false)
    }
  }

  const selectedFriend = friends.find(friend => friend.id === friendId)
  const selectedChannel = channels.find(channel => channel.id === selectedChannelId)

  return (
    <section className="messenger">
      <aside className="messenger-friends">
        <div className="friends-heading">
          <h2>Czaty</h2>
          <button
            className="button button-secondary add-channel-button"
            type="button"
            aria-label="Utwórz kanał czatu"
            aria-expanded={isAddingChannel}
            onClick={() => setIsAddingChannel(current => !current)}
          >
            +
          </button>
        </div>
        {isAddingChannel && (
          <form className="add-channel-form" onSubmit={createChannel}>
            <input
              value={channelName}
              onChange={event => setChannelName(event.target.value)}
              placeholder="Nazwa kanału"
              aria-label="Nazwa kanału"
              maxLength={100}
            />
            <button
              className="button button-secondary"
              type="submit"
              disabled={creatingChannel || !channelName.trim()}
            >
              {creatingChannel ? 'Tworzenie...' : 'Utwórz'}
            </button>
          </form>
        )}
        {channels.map(channel => (
          <button
            className={channel.id === selectedChannelId ? 'friend-button selected' : 'friend-button'}
            key={channel.id}
            type="button"
            onClick={() => {
              setFriendId('')
              setSelectedChannelId(channel.id)
              setMessages([])
              setChannelMembers([])
              setContent('')
            }}
          >
            # {channel.name}
          </button>
        ))}
        <h2 className="friends-list-heading">Znajomi</h2>
        <div className="friends-list">
          {friends.length === 0 && <p>Nie masz jeszcze znajomych.</p>}
          {friends.map(friend => (
            <button
              className={friend.id === friendId ? 'friend-button selected' : 'friend-button'}
              key={friend.id}
              type="button"
              onClick={() => {
                setSelectedChannelId(null)
                setFriendId(friend.id)
                setMessages([])
                setChannelMembers([])
                setContent('')
              }}
            >
              {friend.username}
            </button>
          ))}
        </div>

        <form className="add-friend-form" onSubmit={addFriend}>
          <input
            value={friendUsername}
            onChange={event => setFriendUsername(event.target.value)}
            placeholder="Nazwa użytkownika"
            aria-label="Nazwa znajomego"
            maxLength={100}
          />
          <button className="button button-secondary" disabled={addingFriend}>
            {addingFriend ? 'Dodawanie...' : 'Dodaj znajomego'}
          </button>
        </form>
      </aside>

      <div className="conversation">
        <div className="conversation-header">
          <div>
            <h2>
              {selectedChannel
                ? `# ${selectedChannel.name}`
                : selectedFriend?.username ?? 'Wybierz czat'}
            </h2>
            {selectedChannel && (
              <p className="channel-member-list">
                Uczestnicy: {channelMembers.map(member => member.username).join(', ') || 'brak'}
              </p>
            )}
          </div>
          {selectedChannel && (
            <button
              className="button button-secondary"
              type="button"
              aria-expanded={isAddingMember}
              onClick={() => setIsAddingMember(current => !current)}
            >
              Dodaj osobę
            </button>
          )}
        </div>

        {selectedChannel && isAddingMember && (
          <form className="add-channel-member-form" onSubmit={addChannelMember}>
            <input
              value={memberUsername}
              onChange={event => setMemberUsername(event.target.value)}
              placeholder="Nazwa użytkownika"
              aria-label="Nazwa użytkownika do dodania do kanału"
              minLength={3}
              maxLength={24}
            />
            <button
              className="button button-secondary"
              type="submit"
              disabled={addingMember || !memberUsername.trim()}
            >
              {addingMember ? 'Dodawanie...' : 'Dodaj'}
            </button>
          </form>
        )}

        <div className="message-list" aria-live="polite">
          {messages.map(message => (
            <div
              className={message.sender_id === userId ? 'message own-message' : 'message'}
              key={message.id}
            >
              {selectedChannel && (
                <strong className="message-sender">
                  {message.sender_id === userId ? 'Ty' : message.sender_username ?? 'Użytkownik'}
                </strong>
              )}
              <p>{message.content}</p>
              <time>{new Date(message.created_at).toLocaleTimeString('pl-PL', {
                hour: '2-digit',
                minute: '2-digit',
              })}</time>
            </div>
          ))}
          <div ref={endOfMessagesRef} />
        </div>

        {error && <p className="form-message" role="alert">{error}</p>}

        <form className="message-form" onSubmit={sendMessage}>
          <input
            value={content}
            onChange={event => setContent(event.target.value)}
            placeholder={friendId || selectedChannelId !== null ? 'Napisz wiadomość…' : 'Wybierz czat'}
            maxLength={4000}
            disabled={!friendId && selectedChannelId === null}
          />
          <button
            className="button button-primary"
            disabled={(!friendId && selectedChannelId === null) || !content.trim() || isSending}
          >
            {isSending ? 'Wysyłanie...' : 'Wyślij'}
          </button>
        </form>

      </div>
    </section>
  )
}