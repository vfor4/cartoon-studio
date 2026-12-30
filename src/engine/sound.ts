// Voice files and music: where each one starts, preview playback and the final mix.
import type { Timeline } from './timing';
import type { Project } from './types';

export interface Clip { src: string; at: number; volume: number; maxSeconds: number }

export function soundClips(project: Project, timeline: Timeline): Clip[] {
  const clips: Clip[] = [];
  for (const s of timeline.scenes)
    for (const l of s.lines)
      if (l.audio) clips.push({ src: l.audio.src, at: s.start + l.start, volume: 1, maxSeconds: l.duration });
  const m = project.music;
  if (m && m.seconds > 0)
    for (let at = 0; at < timeline.duration; at += m.seconds) // repeat until the video ends
      clips.push({ src: m.src, at, volume: m.volume, maxSeconds: Math.min(m.seconds, timeline.duration - at) });
  return clips;
}

export type Buffers = Map<string, AudioBuffer>;

/** Voice lines and music that have a file, but whose sound is not ready. They would be silent. */
export function missingSounds(project: Project, ready: { has(src: string): boolean }): string[] {
  const names = project.scenes.flatMap((s) => s.lines
    .filter((l) => l.audio && !ready.has(l.audio.src))
    .map((l) => `${s.name}: "${l.text}" (${l.audio!.name})`));
  const m = project.music;
  if (m && m.seconds > 0 && !ready.has(m.src)) names.push(`Music (${m.name})`);
  return names;
}

/** Schedules every clip from time `from`. Returns a function that stops them. */
export function playClips(ctx: BaseAudioContext, clips: Clip[], buffers: Buffers, from: number): () => void {
  const sources: AudioBufferSourceNode[] = [];
  const now = ctx.currentTime;
  for (const c of clips) {
    const buffer = buffers.get(c.src);
    if (!buffer || c.at + c.maxSeconds <= from) continue;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = c.volume;
    source.connect(gain).connect(ctx.destination);
    const skip = Math.max(0, from - c.at);
    source.start(now + Math.max(0, c.at - from), skip, Math.max(0, c.maxSeconds - skip));
    sources.push(source);
  }
  return () => sources.forEach((s) => s.stop());
}

/** One sound track for the whole video, or null when there is no sound. */
export async function mixSound(clips: Clip[], buffers: Buffers, duration: number): Promise<AudioBuffer | null> {
  if (!clips.some((c) => buffers.has(c.src))) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * 48000), 48000);
  playClips(ctx, clips, buffers, 0);
  return ctx.startRendering();
}
