"use client"

import { useState, useRef, useCallback, useEffect } from "react"
import { toast } from "sonner"
import { getAIHeaders } from "@/lib/ai-client"
import { toWav } from "@/lib/wav"

interface UseVoiceRecorderOptions {
  mode?: "chat" | "ingest"
  maxDurationSec?: number
  onTranscript: (text: string) => void
}

function pickSupportedAudioMime(): string {
  if (typeof window === "undefined" || typeof MediaRecorder === "undefined") return "audio/webm"
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ]
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime
  }
  return ""
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const result = typeof reader.result === "string" ? reader.result : ""
      const base64 = result.includes(",") ? result.split(",")[1] : result
      resolve(base64)
    }
    reader.onerror = () => reject(new Error("Failed to read recorded audio."))
    reader.readAsDataURL(blob)
  })
}

export function useVoiceRecorder({
  mode = "chat",
  maxDurationSec = 60,
  onTranscript,
}: UseVoiceRecorderOptions) {
  const [isRecording, setIsRecording] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [durationSec, setDurationSec] = useState(0)

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const chunksRef = useRef<Blob[]>([])
  // Diagnostics: why and when a recording ended, logged by the transcribe route.
  const stopInfoRef = useRef<{ reason: string; ms: number; track?: string }>({ reason: "", ms: 0 })
  const startedAtRef = useRef(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const onTranscriptRef = useRef(onTranscript)
  onTranscriptRef.current = onTranscript

  const isSupported =
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined"

  const cleanupMedia = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    mediaRecorderRef.current = null
    chunksRef.current = []
    setDurationSec(0)
  }, [])

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop()
        } catch {
          // Ignore unmount stop errors
        }
      }
      cleanupMedia()
    }
  }, [cleanupMedia])

  const stopRecording = useCallback((reason: unknown = "tap") => {
    // Click handlers pass their event here, which also means a tap.
    stopInfoRef.current.reason = typeof reason === "string" ? reason : "tap"
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop()
      } catch {
        cleanupMedia()
        setIsRecording(false)
      }
    }
  }, [cleanupMedia])

  const startRecording = useCallback(async () => {
    if (!isSupported) {
      toast.error("Voice recording is not supported in this browser.")
      return
    }
    if (isRecording || isTranscribing) return

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })

      streamRef.current = stream
      chunksRef.current = []

      const mimeType = pickSupportedAudioMime()
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)

      const resolvedMime = recorder.mimeType || mimeType || "audio/webm"

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data)
        }
      }

      stopInfoRef.current = { reason: "", ms: 0 }
      startedAtRef.current = Date.now()

      recorder.onstop = async () => {
        const track = stream.getAudioTracks()[0]
        stopInfoRef.current = {
          reason: stopInfoRef.current.reason || "browser",
          ms: Date.now() - startedAtRef.current,
          track: track ? `${track.readyState}${track.muted ? ",muted" : ""}` : "none",
        }
        setIsRecording(false)
        const recordedChunks = [...chunksRef.current]
        cleanupMedia()

        if (recordedChunks.length === 0) return

        const audioBlob = new Blob(recordedChunks, { type: resolvedMime })
        if (audioBlob.size < 400) {
          toast.info("Recording too short — hold or speak a bit longer.")
          return
        }

        setIsTranscribing(true)
        try {
          // If this device cannot decode its own recording, send it unchanged.
          let wavError = ""
          const upload = await toWav(audioBlob).catch((err) => {
            wavError = String(err?.name || err).slice(0, 80)
            return audioBlob
          })
          const audioBase64 = await blobToBase64(upload)
          const res = await fetch("/api/voice/transcribe", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...getAIHeaders(),
            },
            body: JSON.stringify({
              audioBase64,
              mimeType: upload.type || resolvedMime,
              mode,
              debug: { ...stopInfoRef.current, wavError, page: window.location.pathname },
            }),
          })

          const data = await res.json().catch(() => ({}))
          if (!res.ok) {
            throw new Error(data?.error || "Could not transcribe audio.")
          }

          const transcript = (data?.transcript || "").trim()
          if (!transcript) {
            toast.info("Didn't catch any speech. Try speaking closer to the mic.")
            return
          }

          onTranscriptRef.current(transcript)
        } catch (err: any) {
          toast.error(err?.message || "Voice transcription failed.")
        } finally {
          setIsTranscribing(false)
        }
      }

      recorder.onerror = () => {
        setIsRecording(false)
        cleanupMedia()
        toast.error("Microphone recording interrupted.")
      }

      mediaRecorderRef.current = recorder
      recorder.start(250)
      setIsRecording(true)
      setDurationSec(0)

      let elapsed = 0
      timerRef.current = setInterval(() => {
        elapsed += 1
        setDurationSec(elapsed)
        if (elapsed >= maxDurationSec) {
          stopRecording("time-limit")
        }
      }, 1000)
    } catch (err: any) {
      cleanupMedia()
      setIsRecording(false)
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        toast.error("Microphone permission denied. Enable mic access in your browser or phone settings.")
      } else if (err?.name === "NotFoundError") {
        toast.error("No microphone detected on this device.")
      } else {
        toast.error("Could not start microphone recording.")
      }
    }
  }, [isSupported, isRecording, isTranscribing, cleanupMedia, mode, maxDurationSec, stopRecording])

  const toggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording()
    } else {
      startRecording()
    }
  }, [isRecording, startRecording, stopRecording])

  const formattedDuration = `${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, "0")}`

  return {
    isRecording,
    isTranscribing,
    isSupported,
    durationSec,
    formattedDuration,
    startRecording,
    stopRecording,
    toggleRecording,
  }
}
