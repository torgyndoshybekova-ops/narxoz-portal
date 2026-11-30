'use client'

// Звонки в портале: голос и видео один на один.
// Голос и видео идут напрямую между устройствами (WebRTC). Через базу — только служебные сигналы:
//   • таблица calls — кто кому звонит и статус (правила и права проверяет база, см. миграцию 20261130000001);
//   • закрытый канал Realtime call:<id> — обмен «рукопожатием» WebRTC (offer/answer/ice), войти могут только двое участников.
// Компонент стоит в корневом layout, поэтому звонок не прерывается при переходе между страницами портала.

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Phone, PhoneOff, Mic, MicOff, Video, VideoOff, SwitchCamera, Minimize2 } from 'lucide-react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { privateChannel } from '@/lib/privateChannel'
import { useI18n } from '@/lib/i18n/client'
import { notify, notifyError } from '@/lib/notify'
import { dbMsg } from '@/lib/dbError'
import Avatar from '@/components/Avatar'

export type CallPeer = { id: string; name: string; role?: string | null }
type Phase = 'outgoing' | 'incoming' | 'connecting' | 'live' | 'reconnecting'
type CallRow = { id: string; caller_id: string; callee_id: string; video: boolean; status: string; created_at: string }
type View = { id: string; peer: CallPeer; phase: Phase; video: boolean }
type Active = { id: string; role: 'caller' | 'callee'; peer: CallPeer; video: boolean; accepted: boolean }
type Sig =
  | { t: 'ready' }
  | { t: 'offer'; sdp: RTCSessionDescriptionInit }
  | { t: 'answer'; sdp: RTCSessionDescriptionInit }
  | { t: 'ice'; c: RTCIceCandidateInit }
  | { t: 'cam'; on: boolean }
  | { t: 'bye' }

type Ctx = { startCall: (peer: CallPeer, video: boolean) => void; busy: boolean }
const CallCtx = createContext<Ctx>({ startCall: () => {}, busy: false })
export const useCall = () => useContext(CallCtx)

const RING_MS = 40_000 // сколько ждём ответа
const DROP_MS = 15_000 // сколько ждём, если связь пропала
const ACTIVE_KEY = 'portal-call' // «идёт звонок» — чтобы другие вкладки отвечали «занят»
const FALLBACK_ICE: RTCIceServer[] = [{ urls: ['stun:stun.l.google.com:19302'] }]

// гудки без файлов: «вызов» (425 Гц, как в телефонной сети) и мелодия входящего звонка
function startTone(kind: 'ring' | 'back'): () => void {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return () => {}
  let ctx: AudioContext
  try {
    ctx = new AC()
  } catch {
    return () => {}
  }
  const beep = (freqs: number[], at: number, dur: number, vol: number) => {
    const t0 = ctx.currentTime + at
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t0)
    g.gain.linearRampToValueAtTime(vol, t0 + 0.03)
    g.gain.setValueAtTime(vol, t0 + dur - 0.06)
    g.gain.linearRampToValueAtTime(0, t0 + dur)
    g.connect(ctx.destination)
    for (const f of freqs) {
      const o = ctx.createOscillator()
      o.type = 'sine'
      o.frequency.value = f
      o.connect(g)
      o.start(t0)
      o.stop(t0 + dur + 0.02)
    }
  }
  const play = () => {
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    if (kind === 'back') beep([425], 0, 1, 0.07)
    else {
      beep([659, 988], 0, 0.35, 0.09)
      beep([784, 1175], 0.45, 0.35, 0.09)
      try {
        navigator.vibrate?.([350, 150, 350])
      } catch {}
    }
  }
  play()
  const timer = window.setInterval(play, kind === 'back' ? 4000 : 2600)
  return () => {
    window.clearInterval(timer)
    try {
      navigator.vibrate?.(0)
    } catch {}
    void ctx.close().catch(() => {})
  }
}

function getMedia(video: boolean, facing: 'user' | 'environment' = 'user') {
  return navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: video ? { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } : false,
  })
}

// другая вкладка этого же браузера сейчас в звонке?
function otherTabInCall(id?: string) {
  try {
    const v = JSON.parse(localStorage.getItem(ACTIVE_KEY) || 'null') as { id: string; ts: number } | null
    return !!v && v.id !== id && Date.now() - v.ts < 20_000
  } catch {
    return false
  }
}

function fmtDur(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(s / 60)
  const h = Math.floor(m / 60)
  const mm = String(m % 60).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export default function CallProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n()
  const router = useRouter()

  const [view, setView] = useState<View | null>(null)
  const [min, setMin] = useState(false)
  const [muted, setMuted] = useState(false)
  const [camOn, setCamOn] = useState(false)
  const [remoteCam, setRemoteCam] = useState(false)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(0)
  const [facing, setFacing] = useState<'user' | 'environment'>('user')
  // сменить камеру (фронтальная/задняя) — только на телефонах и планшетах
  const [canFlip] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches)
  // потоки для <audio>/<video>: в состоянии, чтобы React перерисовал окно, когда они меняются
  const [remoteS, setRemoteS] = useState<MediaStream | null>(null)
  const [localS, setLocalS] = useState<MediaStream | null>(null)

  // всё «живое» состояние звонка — в ref: его читают обработчики Realtime и WebRTC
  const supa = useRef<ReturnType<typeof createClient> | null>(null)
  const me = useRef<string | null>(null)
  const active = useRef<Active | null>(null)
  const phase = useRef<Phase | null>(null)
  const pc = useRef<RTCPeerConnection | null>(null)
  const local = useRef<MediaStream | null>(null)
  const remote = useRef<MediaStream | null>(null)
  const videoSender = useRef<RTCRtpSender | null>(null)
  const chan = useRef<{ get: () => RealtimeChannel; remove: () => void } | null>(null)
  const iceQueue = useRef<RTCIceCandidateInit[]>([])
  const iceServers = useRef<Promise<RTCIceServer[]> | null>(null)
  const stopTone = useRef<() => void>(() => {})
  const timers = useRef<number[]>([])
  const tRef = useRef(t)
  const api = useRef<{ incoming: (r: CallRow, live: boolean) => void; update: (r: CallRow) => void; hangup: () => void } | null>(null)

  const db = () => {
    if (!supa.current) supa.current = createClient()
    return supa.current
  }
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms)
    timers.current.push(id)
    return id
  }
  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }
  const setPhase = (p: Phase) => {
    phase.current = p
    setView((v) => (v ? { ...v, phase: p } : v))
  }
  const send = (s: Sig) => {
    const c = chan.current?.get()
    if (c) void c.send({ type: 'broadcast', event: 'sig', payload: s })
  }
  const loadIce = () => {
    if (!iceServers.current) {
      iceServers.current = fetch('/api/turn', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { iceServers?: RTCIceServer[] } | null) => (j?.iceServers?.length ? j.iceServers : FALLBACK_ICE))
        .catch(() => FALLBACK_ICE)
    }
    return iceServers.current
  }
  const markActive = (id: string | null) => {
    try {
      if (id) localStorage.setItem(ACTIVE_KEY, JSON.stringify({ id, ts: Date.now() }))
      else localStorage.removeItem(ACTIVE_KEY)
    } catch {}
  }

  // всё закрыть и убрать окно; reason — короткое сообщение внизу экрана
  const finish = (reason?: string) => {
    if (!active.current) return
    clearTimers()
    stopTone.current()
    stopTone.current = () => {}
    try {
      pc.current?.close()
    } catch {}
    pc.current = null
    local.current?.getTracks().forEach((tr) => tr.stop())
    local.current = null
    remote.current = null
    videoSender.current = null
    chan.current?.remove()
    chan.current = null
    iceQueue.current = []
    iceServers.current = null
    active.current = null
    phase.current = null
    markActive(null)
    setView(null)
    setMin(false)
    setMuted(false)
    setCamOn(false)
    setRemoteCam(false)
    setRemoteS(null)
    setLocalS(null)
    setStartedAt(null)
    setFacing('user')
    if (reason) notify(reason)
    // вкладка «Звонки» обновит историю (чуть позже — когда база запишет итоговый статус)
    window.setTimeout(() => window.dispatchEvent(new Event('calls-changed')), 1200)
  }

  // пользователь сам завершил / отклонил / отменил
  const hangup = () => {
    const c = active.current
    if (!c) return
    const ph = phase.current
    let st: string | null = null
    if (c.role === 'caller' && ph === 'outgoing') st = 'cancelled'
    else if (c.role === 'callee' && !c.accepted) st = 'declined'
    else st = 'ended'
    if (c.id) {
      send({ t: 'bye' })
      void db().from('calls').update({ status: st }).eq('id', c.id).then(() => {})
    }
    finish(st === 'declined' ? undefined : tRef.current('call.ended'))
  }

  // своя камера в маленьком окне (и кнопка камеры) — по тому, есть ли сейчас видео
  const showLocal = () => {
    const v = local.current?.getVideoTracks() ?? []
    setCamOn(v.length > 0)
    setLocalS(v.length ? new MediaStream(v) : null)
  }

  const flushIce = async () => {
    const p = pc.current
    if (!p?.remoteDescription) return
    const q = iceQueue.current
    iceQueue.current = []
    for (const c of q) await p.addIceCandidate(c).catch(() => {})
  }

  const makePc = async () => {
    const servers = await loadIce()
    const p = new RTCPeerConnection({ iceServers: servers })
    pc.current = p
    p.onicecandidate = (e) => {
      if (e.candidate) send({ t: 'ice', c: e.candidate.toJSON() })
    }
    p.ontrack = (e) => {
      if (!remote.current) remote.current = new MediaStream()
      if (!remote.current.getTracks().includes(e.track)) remote.current.addTrack(e.track)
      setRemoteS(new MediaStream(remote.current.getTracks()))
    }
    p.onconnectionstatechange = () => {
      if (pc.current !== p) return
      const s = p.connectionState
      if (s === 'connected') {
        clearTimers()
        setPhase('live')
        setStartedAt((v) => v ?? Date.now())
        send({ t: 'cam', on: !!local.current?.getVideoTracks().length })
      } else if (s === 'disconnected') {
        setPhase('reconnecting')
        later(() => {
          if (pc.current === p && p.connectionState !== 'connected') hangup()
        }, DROP_MS)
      } else if (s === 'failed') {
        const c = active.current
        if (c?.id) {
          send({ t: 'bye' })
          void db().from('calls').update({ status: 'ended' }).eq('id', c.id).then(() => {})
        }
        finish(tRef.current('call.failed'))
      }
    }
    return p
  }

  // звонящий: собеседник готов → отправляем предложение (offer)
  const onReady = async () => {
    if (active.current?.role !== 'caller' || pc.current) return
    const p = await makePc()
    const s = local.current
    const a = s?.getAudioTracks()[0]
    const v = s?.getVideoTracks()[0]
    // аудио и видео «дорожки» есть всегда: камеру потом можно включить без повторного рукопожатия
    if (a && s) p.addTransceiver(a, { direction: 'sendrecv', streams: [s] })
    else p.addTransceiver('audio', { direction: 'sendrecv' })
    const tv = v && s ? p.addTransceiver(v, { direction: 'sendrecv', streams: [s] }) : p.addTransceiver('video', { direction: 'sendrecv' })
    videoSender.current = tv.sender
    const offer = await p.createOffer()
    await p.setLocalDescription(offer)
    if (p.localDescription) send({ t: 'offer', sdp: p.localDescription.toJSON() })
  }

  // принявший: пришло предложение → отвечаем (answer)
  const onOffer = async (sdp: RTCSessionDescriptionInit) => {
    if (active.current?.role !== 'callee' || pc.current) return
    const p = await makePc()
    await p.setRemoteDescription(sdp)
    const s = local.current
    for (const tr of p.getTransceivers()) {
      const kind = tr.receiver.track?.kind
      tr.direction = 'sendrecv'
      const track = kind === 'audio' ? s?.getAudioTracks()[0] : s?.getVideoTracks()[0]
      if (track) await tr.sender.replaceTrack(track).catch(() => {})
      if (kind === 'video') videoSender.current = tr.sender
    }
    const ans = await p.createAnswer()
    await p.setLocalDescription(ans)
    if (p.localDescription) send({ t: 'answer', sdp: p.localDescription.toJSON() })
    await flushIce()
  }

  const onSig = (s: Sig) => {
    if (!active.current) return
    if (s.t === 'ready') void onReady().catch(() => finish(tRef.current('call.failed')))
    else if (s.t === 'offer') void onOffer(s.sdp).catch(() => finish(tRef.current('call.failed')))
    else if (s.t === 'answer') {
      const p = pc.current
      if (p && !p.remoteDescription) void p.setRemoteDescription(s.sdp).then(flushIce).catch(() => finish(tRef.current('call.failed')))
    } else if (s.t === 'ice') {
      if (pc.current?.remoteDescription) void pc.current.addIceCandidate(s.c).catch(() => {})
      else iceQueue.current.push(s.c)
    } else if (s.t === 'cam') setRemoteCam(!!s.on)
    else if (s.t === 'bye') finish(tRef.current('call.ended'))
  }

  const openChannel = (id: string, onJoined?: () => void) => {
    chan.current = privateChannel(
      db(),
      `call:${id}`,
      { broadcast: { self: false } },
      (c) => c.on('broadcast', { event: 'sig' }, ({ payload }) => onSig(payload as Sig)),
      () => onJoined?.(),
    )
  }

  // ===== исходящий звонок =====
  const startCall = async (peer: CallPeer, video: boolean) => {
    if (active.current || otherTabInCall()) {
      notifyError(t('call.in_call'))
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      notifyError(t('call.unsupported'))
      return
    }
    const c: Active = { id: '', role: 'caller', peer, video, accepted: false }
    active.current = c
    let stream: MediaStream
    try {
      stream = await getMedia(video)
    } catch {
      if (!video) {
        active.current = null
        notifyError(t('call.no_mic'))
        return
      }
      try {
        stream = await getMedia(false)
        notifyError(t('call.no_cam'))
      } catch {
        active.current = null
        notifyError(t('call.no_mic'))
        return
      }
    }
    local.current = stream
    showLocal()
    void loadIce()
    const { data, error } = await db().from('calls').insert({ callee_id: peer.id, video }).select('id').single()
    if (error || !data) {
      stream.getTracks().forEach((tr) => tr.stop())
      local.current = null
      active.current = null
      showLocal()
      notifyError(dbMsg(error?.message, t) || t('call.error'))
      return
    }
    c.id = data.id as string
    phase.current = 'outgoing'
    markActive(c.id)
    setView({ id: c.id, peer, phase: 'outgoing', video })
    setMin(false)
    stopTone.current = startTone('back')
    openChannel(c.id)
    later(() => {
      if (active.current?.id === c.id && phase.current === 'outgoing') {
        void db().from('calls').update({ status: 'missed' }).eq('id', c.id).then(() => {})
        finish(t('call.no_answer'))
      }
    }, RING_MS)
  }

  // ===== входящий звонок =====
  const incoming = async (row: CallRow, live: boolean) => {
    if (row.status !== 'ringing' || row.callee_id !== me.current) return
    if (!live && Date.now() - Date.parse(row.created_at) > 60_000) return
    if (active.current || otherTabInCall(row.id)) {
      if (active.current?.id !== row.id) void db().from('calls').update({ status: 'busy' }).eq('id', row.id).then(() => {})
      return
    }
    const c: Active = { id: row.id, role: 'callee', peer: { id: row.caller_id, name: '…' }, video: row.video, accepted: false }
    active.current = c
    phase.current = 'incoming'
    setView({ id: row.id, peer: c.peer, phase: 'incoming', video: row.video })
    setMin(false)
    stopTone.current = startTone('ring')
    later(() => {
      if (active.current?.id === row.id && phase.current === 'incoming') finish()
    }, RING_MS + 5000)
    const { data } = await db().from('profiles').select('id, full_name, email, role').eq('id', row.caller_id).maybeSingle()
    if (active.current?.id !== row.id) return
    const peer: CallPeer = { id: row.caller_id, name: (data?.full_name as string) || (data?.email as string) || '…', role: (data?.role as string) ?? null }
    c.peer = peer
    setView((v) => (v && v.id === row.id ? { ...v, peer } : v))
  }

  const accept = async (withVideo: boolean) => {
    const c = active.current
    if (!c || c.role !== 'callee' || c.accepted) return
    stopTone.current()
    stopTone.current = () => {}
    let stream: MediaStream
    try {
      stream = await getMedia(withVideo)
    } catch {
      try {
        stream = await getMedia(false)
        if (withVideo) notifyError(t('call.no_cam'))
      } catch {
        notifyError(t('call.no_mic'))
        hangup()
        return
      }
    }
    if (active.current !== c) {
      stream.getTracks().forEach((tr) => tr.stop())
      return
    }
    local.current = stream
    showLocal()
    c.accepted = true
    void loadIce()
    const { error } = await db().from('calls').update({ status: 'accepted' }).eq('id', c.id)
    if (error) {
      finish(dbMsg(error.message, t) || t('call.ended'))
      return
    }
    markActive(c.id)
    clearTimers()
    setPhase('connecting')
    // «готов» шлём, пока звонящий не ответит предложением (на случай, если он подключился к каналу позже)
    openChannel(c.id, () => {
      let n = 0
      const ping = () => {
        if (active.current !== c || pc.current) return
        if (n++ >= 15) return finish(t('call.failed'))
        send({ t: 'ready' })
        later(ping, 1000)
      }
      ping()
    })
  }

  // ===== статус звонка поменялся в базе =====
  const update = (row: CallRow) => {
    const c = active.current
    if (!c || c.id !== row.id) return
    if (c.role === 'caller') {
      if (row.status === 'accepted') {
        stopTone.current()
        stopTone.current = () => {}
        clearTimers()
        if (phase.current === 'outgoing') setPhase('connecting')
        later(() => {
          if (active.current === c && phase.current === 'connecting') hangup()
        }, 30_000)
      } else if (row.status === 'declined') finish(t('call.declined'))
      else if (row.status === 'busy') finish(t('call.busy'))
      else if (row.status === 'missed') finish(t('call.no_answer'))
      else if (row.status === 'ended') finish(t('call.ended'))
    } else {
      // принял в другой вкладке / звонящий отменил / звонок завершён
      if (row.status === 'accepted' && !c.accepted) finish()
      else if (row.status === 'cancelled' || row.status === 'missed') finish()
      else if (row.status === 'ended') finish(t('call.ended'))
    }
  }

  // ===== кнопки в окне звонка =====
  const toggleMute = () => {
    const a = local.current?.getAudioTracks()[0]
    if (!a) return
    a.enabled = !a.enabled
    setMuted(!a.enabled)
  }

  const toggleCam = async () => {
    const s = local.current
    if (!s) return
    const cur = s.getVideoTracks()[0]
    if (cur) {
      cur.stop()
      s.removeTrack(cur)
      await videoSender.current?.replaceTrack(null).catch(() => {})
      showLocal()
      send({ t: 'cam', on: false })
      return
    }
    try {
      const v = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } } })
      const tr = v.getVideoTracks()[0]
      if (!local.current) {
        tr.stop()
        return
      }
      local.current.addTrack(tr)
      await videoSender.current?.replaceTrack(tr).catch(() => {})
      showLocal()
      send({ t: 'cam', on: true })
    } catch {
      notifyError(t('call.no_cam'))
    }
  }

  const flip = async () => {
    const s = local.current
    const cur = s?.getVideoTracks()[0]
    if (!s || !cur) return
    const next = facing === 'user' ? 'environment' : 'user'
    try {
      cur.stop()
      s.removeTrack(cur)
      const v = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } })
      const tr = v.getVideoTracks()[0]
      s.addTrack(tr)
      await videoSender.current?.replaceTrack(tr).catch(() => {})
      setFacing(next)
      showLocal()
    } catch {
      showLocal()
      send({ t: 'cam', on: false })
      notifyError(t('call.no_cam'))
    }
  }

  // свежие функции для обработчиков, подписанных один раз
  useEffect(() => {
    tRef.current = t
    api.current = { incoming: (r, live) => void incoming(r, live), update, hangup }
  })

  // подписка на свои звонки (входящие и изменения статусов)
  useEffect(() => {
    const supabase = db()
    let ch: RealtimeChannel | null = null
    let alive = true
    const boot = async (uid: string) => {
      if (me.current === uid && ch) return
      if (ch) void supabase.removeChannel(ch)
      me.current = uid
      ch = supabase
        .channel(`calls-${uid}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'calls', filter: `callee_id=eq.${uid}` }, (p) =>
          api.current?.incoming(p.new as CallRow, true),
        )
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `callee_id=eq.${uid}` }, (p) =>
          api.current?.update(p.new as CallRow),
        )
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'calls', filter: `caller_id=eq.${uid}` }, (p) =>
          api.current?.update(p.new as CallRow),
        )
        .subscribe()
      // открыли портал по уведомлению «Вам звонят» — звонок ещё ждёт ответа
      const { data } = await supabase
        .from('calls')
        .select('id, caller_id, callee_id, video, status, created_at')
        .eq('callee_id', uid)
        .eq('status', 'ringing')
        .gt('created_at', new Date(Date.now() - 60_000).toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
      if (alive && data?.[0]) api.current?.incoming(data[0] as CallRow, false)
    }
    void supabase.auth.getUser().then(({ data: { user } }) => {
      if (alive && user) void boot(user.id)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((ev, session) => {
      if (ev === 'SIGNED_OUT') {
        api.current?.hangup()
        if (ch) void supabase.removeChannel(ch)
        ch = null
        me.current = null
      } else if (session?.user && (ev === 'SIGNED_IN' || ev === 'INITIAL_SESSION')) void boot(session.user.id)
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
      if (ch) void supabase.removeChannel(ch)
    }
  }, [])

  // таймер разговора и отметка «идёт звонок» для других вкладок
  useEffect(() => {
    if (!view) return
    const id = window.setInterval(() => {
      setNow(Date.now())
      if (active.current?.id && (active.current.role === 'caller' || active.current.accepted)) markActive(active.current.id)
    }, 1000)
    return () => window.clearInterval(id)
  }, [view])

  // во время звонка переходы по ссылкам — без перезагрузки страницы (иначе звонок оборвётся)
  useEffect(() => {
    if (!view) return
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a')
      if (!a || !a.href || a.hasAttribute('download')) return
      if (a.target && a.target !== '_self') return
      if ((a.getAttribute('href') || '').startsWith('#')) return
      const url = new URL(a.href, location.href)
      if (url.origin !== location.origin) return
      e.preventDefault()
      e.stopPropagation()
      window.dispatchEvent(new Event('nav-start'))
      router.push(url.pathname + url.search + url.hash)
    }
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('click', onClick, true)
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [view, router])

  // закрыли вкладку во время звонка — сообщаем собеседнику
  useEffect(() => {
    const bye = () => {
      if (active.current) api.current?.hangup()
    }
    window.addEventListener('pagehide', bye)
    return () => window.removeEventListener('pagehide', bye)
  }, [])

  const attach = (stream: MediaStream | null) => (el: HTMLMediaElement | null) => {
    if (!el) return
    if (el.srcObject !== stream) el.srcObject = stream
    if (stream) void el.play().catch(() => {})
  }

  const status = (() => {
    if (!view) return ''
    if (view.phase === 'outgoing') return t('call.calling')
    if (view.phase === 'incoming') return view.video ? t('call.incoming_video') : t('call.incoming')
    if (view.phase === 'connecting') return t('call.connecting')
    if (view.phase === 'reconnecting') return t('call.reconnecting')
    return startedAt ? fmtDur(now - startedAt) : ''
  })()

  const showRemoteVideo = !!view && remoteCam && (view.phase === 'live' || view.phase === 'reconnecting')
  const ringing = view?.phase === 'outgoing' || view?.phase === 'incoming'
  const btn = 'flex h-14 w-14 items-center justify-center rounded-full transition active:scale-95'

  return (
    <CallCtx.Provider value={{ startCall: (p, v) => void startCall(p, v), busy: !!view }}>
      {children}
      {view && (
        <>
          {/* звук собеседника — всегда, даже в свёрнутом виде */}
          <audio ref={attach(remoteS)} autoPlay className="hidden" />

          {/* свёрнутый звонок — зелёная плашка снизу */}
          {min && (
            <div
              className="fixed left-1/2 z-[10040] flex -translate-x-1/2 items-center gap-2 rounded-full bg-emerald-600 py-1.5 pl-4 pr-1.5 text-white shadow-2xl"
              style={{ bottom: 'calc(16px + env(safe-area-inset-bottom))' }}
            >
              <button type="button" onClick={() => setMin(false)} className="flex items-center gap-2 text-sm font-semibold" aria-label={t('call.expand')}>
                <span className="h-2 w-2 animate-pulse rounded-full bg-white" />
                <span className="max-w-[40vw] truncate">{view.peer.name}</span>
                <span className="tabular-nums opacity-90">{status}</span>
              </button>
              <button type="button" onClick={hangup} className="flex h-8 w-8 items-center justify-center rounded-full bg-red-600" aria-label={t('call.hangup')}>
                <PhoneOff size={16} />
              </button>
            </div>
          )}

          <div
            className={`fixed inset-0 z-[10040] flex flex-col overflow-hidden bg-[#0B0B0F] text-white ${min ? 'invisible pointer-events-none' : ''}`}
            style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
            role="dialog"
            aria-modal="true"
            aria-label={status}
          >
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(196,18,48,0.35),transparent_60%)]" />

            {/* видео собеседника на весь экран */}
            <video
              ref={attach(remoteS)}
              autoPlay
              playsInline
              muted
              className={`absolute inset-0 h-full w-full bg-black object-cover transition-opacity duration-300 ${showRemoteVideo ? 'opacity-100' : 'opacity-0'}`}
            />

            {/* своя камера — маленькое окно */}
            <video
              ref={attach(localS)}
              autoPlay
              playsInline
              muted
              className={`absolute right-4 z-10 w-28 rounded-2xl border border-white/20 bg-black object-cover shadow-2xl sm:w-40 ${camOn ? '' : 'hidden'}`}
              style={{ top: 'calc(16px + env(safe-area-inset-top))', aspectRatio: '3 / 4', transform: facing === 'user' ? 'scaleX(-1)' : undefined }}
            />

            {view.phase !== 'incoming' && (
              <button
                type="button"
                onClick={() => setMin(true)}
                className="absolute left-4 z-10 rounded-full bg-white/10 p-2.5 backdrop-blur-md hover:bg-white/20"
                style={{ top: 'calc(16px + env(safe-area-inset-top))' }}
                aria-label={t('call.minimize')}
                title={t('call.minimize')}
              >
                <Minimize2 size={18} />
              </button>
            )}

            {/* имя и статус */}
            <div className={`relative z-[5] flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center ${showRemoteVideo ? 'justify-start pt-20' : ''}`}>
              {!showRemoteVideo && (
                <div className="relative">
                  {ringing && <span className="absolute inset-0 animate-ping rounded-full bg-white/15" />}
                  <div className="relative rounded-full ring-4 ring-white/10">
                    <Avatar name={view.peer.name} role={view.peer.role || undefined} size={112} userId={view.peer.id} />
                  </div>
                </div>
              )}
              <div className={showRemoteVideo ? 'rounded-2xl bg-black/40 px-4 py-2 backdrop-blur-md' : ''}>
                <p className="font-display text-2xl font-bold drop-shadow">{view.peer.name}</p>
                <p className="mt-1 text-sm tabular-nums text-white/75">{status}</p>
              </div>
            </div>

            {/* кнопки */}
            <div className="relative z-[5] flex items-center justify-center gap-5 px-6 pb-10 pt-4">
              {view.phase === 'incoming' ? (
                <>
                  <button type="button" onClick={hangup} className={`${btn} bg-red-600 hover:bg-red-500`} aria-label={t('call.decline')} title={t('call.decline')}>
                    <PhoneOff size={24} />
                  </button>
                  <button type="button" onClick={() => void accept(false)} className={`${btn} bg-emerald-600 hover:bg-emerald-500`} aria-label={t('call.accept')} title={t('call.accept')}>
                    <Phone size={24} />
                  </button>
                  {view.video && (
                    <button type="button" onClick={() => void accept(true)} className={`${btn} bg-emerald-600 hover:bg-emerald-500`} aria-label={t('call.accept_video')} title={t('call.accept_video')}>
                      <Video size={24} />
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`${btn} ${muted ? 'bg-white text-black' : 'bg-white/15 backdrop-blur-md hover:bg-white/25'}`}
                    aria-label={muted ? t('call.unmute') : t('call.mute')}
                    title={muted ? t('call.unmute') : t('call.mute')}
                  >
                    {muted ? <MicOff size={22} /> : <Mic size={22} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleCam()}
                    className={`${btn} ${camOn ? 'bg-white text-black' : 'bg-white/15 backdrop-blur-md hover:bg-white/25'}`}
                    aria-label={camOn ? t('call.cam_off') : t('call.cam_on')}
                    title={camOn ? t('call.cam_off') : t('call.cam_on')}
                  >
                    {camOn ? <Video size={22} /> : <VideoOff size={22} />}
                  </button>
                  {camOn && canFlip && (
                    <button type="button" onClick={() => void flip()} className={`${btn} bg-white/15 backdrop-blur-md hover:bg-white/25`} aria-label={t('call.flip')} title={t('call.flip')}>
                      <SwitchCamera size={22} />
                    </button>
                  )}
                  <button type="button" onClick={hangup} className={`${btn} bg-red-600 hover:bg-red-500`} aria-label={t('call.hangup')} title={t('call.hangup')}>
                    <PhoneOff size={24} />
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </CallCtx.Provider>
  )
}

// Кнопки «Позвонить» и «Видеозвонок» для шапки личного чата
export function CallButtons({ peer, className = '' }: { peer: CallPeer; className?: string }) {
  const { startCall, busy } = useCall()
  const { t } = useI18n()
  const cls = `rounded-full p-2 text-gray-300 hover:bg-white/10 hover:text-white disabled:opacity-40 ${className}`
  return (
    <>
      <button type="button" onClick={() => startCall(peer, false)} disabled={busy} className={cls} title={t('call.audio')} aria-label={t('call.audio')}>
        <Phone size={18} />
      </button>
      <button type="button" onClick={() => startCall(peer, true)} disabled={busy} className={cls} title={t('call.video')} aria-label={t('call.video')}>
        <Video size={18} />
      </button>
    </>
  )
}
