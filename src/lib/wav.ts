/** Encodes mono samples in [-1, 1] as a 16-bit PCM WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2))
  const tag = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(at + i, text.charCodeAt(i))
  }

  tag(0, "RIFF")
  view.setUint32(4, 36 + samples.length * 2, true)
  tag(8, "WAVE")
  tag(12, "fmt ")
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  tag(36, "data")
  view.setUint32(40, samples.length * 2, true)

  samples.forEach((sample, i) => {
    const clipped = Math.max(-1, Math.min(1, sample))
    view.setInt16(44 + i * 2, clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff, true)
  })

  return new Blob([view.buffer], { type: "audio/wav" })
}

/**
 * Re-encodes a browser recording (webm, mp4, ogg) as 16 kHz mono WAV.
 * Speech models document WAV support; phone recorder containers are not reliable.
 */
export async function toWav(recording: Blob, sampleRate = 16000): Promise<Blob> {
  const context = new AudioContext()
  try {
    const audio = await context.decodeAudioData(await recording.arrayBuffer())
    // An offline context with one channel downmixes and resamples in one pass.
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(audio.duration * sampleRate)), sampleRate)
    const source = offline.createBufferSource()
    source.buffer = audio
    source.connect(offline.destination)
    source.start()
    const rendered = await offline.startRendering()
    return encodeWav(rendered.getChannelData(0), sampleRate)
  } finally {
    await context.close()
  }
}
