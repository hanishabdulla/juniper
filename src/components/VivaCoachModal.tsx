import { useAction, useMutation } from 'convex/react'
import {
  AlertCircle,
  BookmarkPlus,
  Check,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '@convex/_generated/api'
import type { Id } from '@convex/_generated/dataModel'
import { useSessionToken } from '~/components/AuthGate'

interface TranscriptTurn {
  role: 'user' | 'assistant'
  text: string
  at: number
}

interface WeakTopicItem {
  topic: string
  feedback: string
}

export function VivaCoachModal({
  lectureId,
  moduleId,
  heading,
  onClose,
}: {
  lectureId?: Id<'lectures'>
  moduleId?: Id<'modules'>
  heading: string
  onClose: () => void
}) {
  const sessionToken = useSessionToken()
  const createSession = useAction(api.realtime.createVivaSession)
  const saveResult = useMutation(api.realtime.saveVivaResult)

  const [difficulty, setDifficulty] = useState<'supportive' | 'standard' | 'rigorous'>('standard')
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live' | 'ended' | 'error'>('idle')
  const [muted, setMuted] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [modelName, setModelName] = useState<string>('gpt-realtime-2.1')
  const [sessionTitle, setSessionTitle] = useState<string>(heading)
  const [turns, setTurns] = useState<TranscriptTurn[]>([])
  const [streamingAssistant, setStreamingAssistant] = useState('')
  const [weakTopics, setWeakTopics] = useState<WeakTopicItem[]>([])
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const pcRef = useRef<RTCPeerConnection | null>(null)
  const dcRef = useRef<RTCDataChannel | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const assistantBufferRef = useRef('')

  function teardownConnection() {
    try {
      dcRef.current?.close()
    } catch {
      // ignore
    }
    try {
      pcRef.current?.close()
    } catch {
      // ignore
    }
    for (const track of localStreamRef.current?.getTracks() ?? []) {
      track.stop()
    }
    dcRef.current = null
    pcRef.current = null
    localStreamRef.current = null
  }

  useEffect(() => {
    return () => teardownConnection()
  }, [])

  function handleRealtimeEvent(raw: string) {
    let ev: Record<string, unknown>
    try {
      ev = JSON.parse(raw) as Record<string, unknown>
    } catch {
      return
    }

    const type = typeof ev.type === 'string' ? ev.type : ''

    if (
      type === 'response.output_audio_transcript.delta' ||
      type === 'response.audio_transcript.delta'
    ) {
      const delta = typeof ev.delta === 'string' ? ev.delta : ''
      if (delta) {
        assistantBufferRef.current += delta
        setStreamingAssistant(assistantBufferRef.current)
      }
      return
    }

    if (
      type === 'response.output_audio_transcript.done' ||
      type === 'response.audio_transcript.done'
    ) {
      const text =
        (typeof ev.transcript === 'string' ? ev.transcript : assistantBufferRef.current).trim()
      assistantBufferRef.current = ''
      setStreamingAssistant('')
      if (text) {
        setTurns((prev) => [...prev, { role: 'assistant', text, at: Date.now() }])
      }
      return
    }

    if (type === 'conversation.item.input_audio_transcription.completed') {
      const text = typeof ev.transcript === 'string' ? ev.transcript.trim() : ''
      if (text) {
        setTurns((prev) => [...prev, { role: 'user', text, at: Date.now() }])
      }
      return
    }

    if (type === 'response.function_call_arguments.done') {
      const name = typeof ev.name === 'string' ? ev.name : ''
      const callId = typeof ev.call_id === 'string' ? ev.call_id : ''
      if (name === 'log_weak_topic' && typeof ev.arguments === 'string') {
        try {
          const args = JSON.parse(ev.arguments) as { topic?: string; feedback?: string }
          if (args.topic) {
            setWeakTopics((prev) => [
              ...prev,
              {
                topic: args.topic!,
                feedback: args.feedback ?? 'Review this concept in lecture notes.',
              },
            ])
          }
        } catch {
          // ignore parse issue
        }
        if (callId && dcRef.current?.readyState === 'open') {
          dcRef.current.send(
            JSON.stringify({
              type: 'conversation.item.create',
              item: {
                type: 'function_call_output',
                call_id: callId,
                output: JSON.stringify({ logged: true }),
              },
            }),
          )
          dcRef.current.send(JSON.stringify({ type: 'response.create' }))
        }
      }
    }
  }

  async function startViva() {
    setStatus('connecting')
    setErrorMsg(null)
    setTurns([])
    setWeakTopics([])
    setSaved(false)
    assistantBufferRef.current = ''
    setStreamingAssistant('')

    try {
      const session = await createSession({
        sessionToken,
        lectureId,
        moduleId,
        difficulty,
      })
      setModelName(session.model)
      setSessionTitle(session.sessionTitle)

      const media = await navigator.mediaDevices.getUserMedia({ audio: true })
      localStreamRef.current = media

      const pc = new RTCPeerConnection()
      pcRef.current = pc

      pc.ontrack = (event) => {
        if (audioRef.current) {
          audioRef.current.srcObject = event.streams[0] ?? null
        }
      }

      for (const track of media.getTracks()) {
        pc.addTrack(track, media)
      }

      const dc = pc.createDataChannel('oai-events')
      dcRef.current = dc
      dc.onmessage = (e) => handleRealtimeEvent(String(e.data))
      dc.onopen = () => {
        setStatus('live')
        // Prompt the examiner to begin the viva immediately
        dc.send(
          JSON.stringify({
            type: 'response.create',
            response: {
              instructions:
                'Greet the student briefly and ask your first conceptual viva question grounded in this lecture.',
            },
          }),
        )
      }

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      const sdpRes = await fetch('https://api.openai.com/v1/realtime/calls', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.clientSecret}`,
          'Content-Type': 'application/sdp',
        },
        body: offer.sdp ?? '',
      })

      if (!sdpRes.ok) {
        const errBody = await sdpRes.text()
        throw new Error(`Realtime WebRTC handshake failed (${sdpRes.status}): ${errBody}`)
      }

      const answerSdp = await sdpRes.text()
      await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp })
    } catch (err) {
      teardownConnection()
      setStatus('error')
      setErrorMsg(err instanceof Error ? err.message : String(err))
    }
  }

  function endViva() {
    teardownConnection()
    setStatus('ended')
  }

  function toggleMute() {
    const next = !muted
    setMuted(next)
    for (const track of localStreamRef.current?.getAudioTracks() ?? []) {
      track.enabled = !next
    }
  }

  async function handleSaveSession(appendToNotes: boolean) {
    setSaving(true)
    try {
      await saveResult({
        sessionToken,
        lectureId,
        moduleId,
        title: sessionTitle,
        transcript: turns,
        weakTopics: weakTopics.map((w) => `${w.topic}: ${w.feedback}`),
        appendToLectureNotes: appendToNotes,
      })
      setSaved(true)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--j-scrim)] backdrop-blur-sm">
      <div className="md-card-elevated w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="p-5 sm:p-6 flex items-start justify-between gap-4 bg-[var(--md-surface-container-low)]">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-medium px-2.5 py-0.5 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              <Radio className={`w-3 h-3 ${status === 'live' ? 'animate-pulse' : ''}`} />
              <span>OpenAI Realtime API · {modelName}</span>
            </div>
            <h2 className="font-display text-2xl font-semibold text-[var(--md-on-surface)]">
              Viva &amp; Oral Exam Coach
            </h2>
            <p className="text-xs text-[var(--md-on-surface-variant)]">{sessionTitle}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              teardownConnection()
              onClose()
            }}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-high)]"
            aria-label="Close Viva Coach"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden audio playback element for WebRTC remote voice */}
        <audio ref={audioRef} autoPlay playsInline />

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {status === 'idle' && (
            <div className="space-y-4">
              <p className="text-sm text-[var(--md-on-surface-variant)] leading-relaxed">
                Practice a live, interruptible spoken viva grounded directly in your lecturer&apos;s
                Panopto transcript and study notes. Any concepts you struggle with are automatically
                logged via Realtime tool calling so you can append them to your notes.
              </p>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  Examiner style
                </div>
                <div className="md-segmented">
                  {(
                    [
                      ['supportive', 'Supportive'],
                      ['standard', 'Standard'],
                      ['rigorous', 'Rigorous'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      data-active={difficulty === id}
                      onClick={() => setDifficulty(id)}
                    >
                      {difficulty === id && <Check className="w-3.5 h-3.5" />}
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => void startViva()}
                className="md-btn-filled px-6 py-3 text-sm inline-flex items-center gap-2"
              >
                <Mic className="w-4 h-4" />
                <span>Start Live Voice Viva</span>
              </button>
            </div>
          )}

          {status === 'connecting' && (
            <div className="py-10 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center animate-pulse">
                <Volume2 className="w-6 h-6" />
              </div>
              <div className="text-sm font-medium">
                Minting ephemeral Realtime token &amp; establishing WebRTC audio…
              </div>
            </div>
          )}

          {status === 'error' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[var(--md-error-container)] text-[var(--md-on-error-container)] text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-semibold">Could not start Realtime session</div>
                  <div className="font-mono break-words">{errorMsg}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStatus('idle')}
                className="md-btn-tonal px-4 py-2 text-xs"
              >
                Try again
              </button>
            </div>
          )}

          {(status === 'live' || status === 'ended') && (
            <div className="space-y-4">
              {/* Live status bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--md-surface-container-low)]">
                <div className="flex items-center gap-2.5 text-xs font-medium">
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      status === 'live'
                        ? 'bg-[var(--md-primary)] animate-pulse'
                        : 'bg-[var(--md-outline)]'
                    }`}
                  />
                  <span>
                    {status === 'live'
                      ? muted
                        ? 'Live (Microphone muted)'
                        : 'Live — speak naturally, you can interrupt anytime'
                      : 'Viva session ended'}
                  </span>
                </div>

                {status === 'live' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={toggleMute}
                      className="md-btn-tonal px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      {muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                      <span>{muted ? 'Unmute' : 'Mute'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={endViva}
                      className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--md-error-container)] text-[var(--md-on-error-container)] inline-flex items-center gap-1.5"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                      <span>End</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Logged Weak Topics via Realtime Function Calling */}
              {weakTopics.length > 0 && (
                <div className="p-4 rounded-2xl bg-[var(--md-warning-container)]/70 text-[var(--md-on-warning-container)] space-y-2">
                  <div className="text-xs font-semibold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Flagged for revision ({weakTopics.length})</span>
                  </div>
                  <ul className="space-y-1 text-xs">
                    {weakTopics.map((w, i) => (
                      <li key={i}>
                        <strong>{w.topic}:</strong> {w.feedback}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Live Transcript */}
              <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                {turns.length === 0 && !streamingAssistant && (
                  <div className="text-xs text-[var(--md-on-surface-variant)] text-center py-6">
                    Listening for the examiner&apos;s opening question…
                  </div>
                )}
                {turns.map((t, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-2xl text-xs leading-relaxed ${
                      t.role === 'assistant'
                        ? 'bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)]'
                        : 'bg-[var(--md-secondary-container)] text-[var(--md-on-secondary-container)] ml-8'
                    }`}
                  >
                    <div className="font-mono text-[10px] uppercase opacity-70 mb-1">
                      {t.role === 'assistant' ? 'Juniper Examiner' : 'You'}
                    </div>
                    {t.text}
                  </div>
                ))}
                {streamingAssistant && (
                  <div className="p-3 rounded-2xl text-xs leading-relaxed bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)]">
                    <div className="font-mono text-[10px] uppercase opacity-70 mb-1">
                      Juniper Examiner (speaking…)
                    </div>
                    {streamingAssistant}
                  </div>
                )}
              </div>

              {status === 'ended' && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--md-outline-variant)]/40">
                  <button
                    type="button"
                    onClick={() => void startViva()}
                    className="md-btn-outlined px-4 py-2 text-xs"
                  >
                    Start another round
                  </button>
                  <div className="flex items-center gap-2">
                    {lectureId && weakTopics.length > 0 && (
                      <button
                        type="button"
                        disabled={saving || saved}
                        onClick={() => void handleSaveSession(true)}
                        className="md-btn-filled px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {saved ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        )}
                        <span>{saved ? 'Saved to notes' : 'Save & append to notes'}</span>
                      </button>
                    )}
                    {(!lectureId || weakTopics.length === 0) && (
                      <button
                        type="button"
                        disabled={saving || saved}
                        onClick={() => void handleSaveSession(false)}
                        className="md-btn-tonal px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {saved ? <Check className="w-3.5 h-3.5" /> : <BookmarkPlus className="w-3.5 h-3.5" />}
                        <span>{saved ? 'Saved' : 'Save transcript'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
