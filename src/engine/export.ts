// Makes the video file: draw every frame with the same code as the preview, add the sound.
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, QUALITY_HIGH,
  canEncodeAudio, getFirstEncodableVideoCodec } from 'mediabunny';
import { evaluate } from './evaluate';
import type { StageRenderer } from './render';
import type { Timeline } from './timing';
import { STAGE_H, STAGE_W, type Library, type Project } from './types';

export interface ExportResult { blob: Blob; videoCodec: string; audioCodec: string | null }

export async function exportMp4(opts: {
  project: Project; timeline: Timeline; lib: Library; renderer: StageRenderer;
  audio: AudioBuffer | null; onProgress: (p: number) => void; signal?: AbortSignal;
}): Promise<ExportResult> {
  const { project, timeline, lib, renderer, audio, onProgress, signal } = opts;
  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width: STAGE_W, height: STAGE_H });
  if (!videoCodec) throw new Error('This browser cannot make video. Use a current Chrome or Edge.');

  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const video = new CanvasSource(renderer.canvas, { codec: videoCodec, bitrate: QUALITY_HIGH });
  output.addVideoTrack(video, { frameRate: project.fps });

  let sound: AudioBufferSource | null = null;
  let audioCodec: 'aac' | 'opus' | null = null;
  if (audio) {
    audioCodec = 'aac';
    if (!(await canEncodeAudio('aac'))) {
      try {
        (await import('@mediabunny/aac-encoder')).registerAacEncoder();
        if (!(await canEncodeAudio('aac'))) audioCodec = 'opus';
      } catch {
        audioCodec = 'opus';
      }
    }
    sound = new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH });
    output.addAudioTrack(sound);
  }

  try {
    await output.start();
    if (sound && audio) await sound.add(audio);
    const frames = Math.ceil(timeline.duration * project.fps);
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw new Error('Export stopped.');
      renderer.draw(evaluate(project, timeline, lib, i / project.fps));
      await video.add(i / project.fps, 1 / project.fps);
      if (i % 10 === 0) onProgress(i / frames);
    }
    await output.finalize();
  } catch (e) {
    await output.cancel().catch(() => {});
    throw e;
  }
  onProgress(1);
  return { blob: new Blob([output.target.buffer!], { type: 'video/mp4' }), videoCodec, audioCodec };
}
