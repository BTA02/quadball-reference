import { useEffect, useRef, useState } from 'react';
import { helperTracks, type HelperResult, type HelperTrack } from '../lib/trackingHelper';

interface Player { getCurrentTime(): number; getPlayerState(): number; getPlaybackRate(): number }

/** Draws the helper's player boxes over the YouTube player. Clicks pass straight through. */
export default function TrackOverlay({ player, videoId, tracks }: { player: Player; videoId: string; tracks: NonNullable<HelperResult['tracks']> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [chunk, setChunk] = useState(0);
  const loaded = useRef(new Map<number, HelperTrack[]>());

  // This minute and the next, so playback never waits on a load.
  useEffect(() => {
    let current = true;
    for (const c of [chunk, chunk + 1]) {
      if (!loaded.current.has(c)) void helperTracks(videoId, c).then(list => { if (current) loaded.current.set(c, list); });
    }
    return () => { current = false; };
  }, [videoId, chunk]);

  useEffect(() => {
    let frame = 0, reported = -1, reportedAt = 0;
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const canvas = canvasRef.current;
      if (!canvas) return;
      let t = 0, playing = false, rate = 1;
      try { t = player.getCurrentTime(); playing = player.getPlayerState() === 1; rate = player.getPlaybackRate(); } catch { return; }
      // YouTube only reports the time a few times a second, so run our own clock in between.
      const now = performance.now();
      if (t !== reported) { reported = t; reportedAt = now; }
      if (playing) t += Math.min(0.5, (now - reportedAt) / 1000) * rate;
      setChunk(Math.floor(t / tracks.chunk));

      const dpr = window.devicePixelRatio || 1, W = canvas.clientWidth, H = canvas.clientHeight;
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
      const g = canvas.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      // The player letterboxes the picture inside itself.
      const scale = Math.min(W / tracks.width, H / tracks.height);
      g.translate((W - tracks.width * scale) / 2, (H - tracks.height * scale) / 2); g.scale(scale, scale);
      g.lineWidth = 2.5 / scale;
      for (const { colour, boxes } of loaded.current.get(Math.floor(t / tracks.chunk)) ?? []) {
        const i = nearest(boxes, t);
        if (Math.abs(boxes[i] - t) > 1.5 / tracks.fps) continue;
        g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 4.5 / scale; g.strokeRect(boxes[i + 1], boxes[i + 2], boxes[i + 3], boxes[i + 4]);
        g.strokeStyle = colour; g.lineWidth = 2.5 / scale; g.strokeRect(boxes[i + 1], boxes[i + 2], boxes[i + 3], boxes[i + 4]);
      }
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [player, tracks]);

  return <canvas ref={canvasRef} aria-hidden className="absolute inset-0 w-full h-full pointer-events-none" />;
}

/** Where in the flat list the box closest to `t` starts. */
function nearest(boxes: number[], t: number): number {
  let lo = 0, hi = boxes.length / 5 - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (boxes[mid * 5] < t) lo = mid + 1; else hi = mid; }
  return lo > 0 && t - boxes[(lo - 1) * 5] < boxes[lo * 5] - t ? (lo - 1) * 5 : lo * 5;
}
