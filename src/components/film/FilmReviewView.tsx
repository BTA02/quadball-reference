// The Watch page: film review from a local video file.
//
// Built for a coach sharing their screen (Discord, Zoom) with the team. The video is a file on
// the coach's own disk played in a native <video>, so seeking, frame steps and rewinding are
// instant in a way a YouTube embed never is. The Game side view ties the file to a game and lines
// its times up with the game's events (see filmSource.ts).
//
// Layout mirrors the Track page: the video flexes on the left, one fixed-width side view group on
// the right. Which side views exist here comes from sideViews.ts.

import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  Bookmark, Check, Circle, Clapperboard, Eraser, FastForward, Film, FolderOpen, Maximize, Minimize,
  MousePointer2, MoveUpRight, Pause, PenLine, Play, Rewind, Search, StepBack, StepForward, Trash2, Undo2,
  Volume2, VolumeX, Minimize2, PanelRightOpen, Clock, TrendingUp, User, X,
} from 'lucide-react';
import YouTube from 'react-youtube';
import { db } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import {
  canPickWithHandle, formatClock, formatClockTenths, loadLastHandle, parseClock, parseFilmTag,
  pickVideoWithHandle, readFilmLink, reopenHandle, saveFilmLink, saveLastHandle, filmStart, type FilmLink, type StartSource,
} from './filmSource';
import { sideViewsFor, type SideViewKey } from './sideViews';
import { bookmarkKeyFor, bookmarkKeyForVideo, useFilmBookmarks } from './filmBookmarks';
import { DRAW_ON_YOUTUBE, youtubeIdOf, youtubeMedia, type FilmMedia } from './youtubeMedia';

export interface FilmVideoOption {
  /** Firestore video doc id. */
  id: string;
  youtubeId: string;
  gameId: string;
  /** "Heat vs Lost Boys". */
  label: string;
  /** Tournament, date, video title: whatever helps pick the right one. */
  sub?: string;
}

interface Props {
  videos: FilmVideoOption[];
  /**
   * Renders a Track-page side view (Events, Players, Momentum) for the linked game. App owns that state; it gets the
   * local video through onPlayerLink, which speaks YouTube-player and YouTube time.
   */
  renderAppSideView?: (key: SideViewKey) => React.ReactNode;
  /** Called with the linked game's video id and a player adapter while a lined-up file is open; null when not. */
  onPlayerLink?: (link: { videoDocId: string; player: FilmPlayerAdapter } | null) => void;
  /** The Track page's scoreboard, compact, for the linked game. */
  renderScoreboard?: () => React.ReactNode;
  /**
   * The Film tutorial asking for a side view to be shown. `n` changes on every request, so asking
   * for the same panel twice still switches to it. A broken-out panel is already on screen.
   */
  showPanel?: { key: SideViewKey; n: number } | null;
  /** Signed-in (non-anonymous) uid. Bookmarks go to this account; without one they stay in the browser. */
  uid?: string | null;
  /** The game open on the Track page, if any, so switching over starts on it. */
  initialVideoId?: string | null;
}

// --- Drawing model -------------------------------------------------------------
// Points are stored as fractions of the video picture (not the stage), so a circle stays on
// the player it was drawn around when the window or the fullscreen state changes size.
type Pt = [number, number];
type Letter = 'Q' | 'B';
type Tool = 'pointer' | 'pen' | 'circle' | 'arrow' | Letter;
type Shape =
  | { kind: 'pen'; color: string; pts: Pt[] }
  | { kind: 'circle' | 'arrow'; color: string; a: Pt; b: Pt }
  /** A letter in a circle, centred on `at`. */
  | { kind: 'letter'; letter: Letter; color: string; at: Pt };

const BLACK = '#000000';
const RED = '#ef4444';
const COLORS: [name: string, hex: string][] = [['Green', '#22c55e'], ['White', '#ffffff'], ['Black', BLACK], ['Yellow', '#facc15'], ['Red', RED]];
const FRAME = 1 / 30;
const SPEEDS = [0.25, 0.5, 1, 1.5, 2];
// Fixed widths per side view, like the Track page, so the tab group can take its widest member's width.
const SIDE_WIDTH: Partial<Record<SideViewKey, number>> = { film: 400, markup: 372, bookmarks: 340, live_events: 356, rosters: 320, momentum: 340 };
const OUT_VIEWS_KEY = 'qr_watch_out_views';

interface Rect { x: number; y: number; w: number; h: number }

/** Where the picture actually sits inside an object-contain <video>. */
function pictureRect(stageW: number, stageH: number, vw: number, vh: number): Rect {
  if (!vw || !vh) return { x: 0, y: 0, w: stageW, h: stageH };
  const s = Math.min(stageW / vw, stageH / vh);
  const w = vw * s;
  const h = vh * s;
  return { x: (stageW - w) / 2, y: (stageH - h) / 2, w, h };
}

function drawShape(ctx: CanvasRenderingContext2D, s: Shape, r: Rect) {
  const px = (p: Pt): Pt => [r.x + p[0] * r.w, r.y + p[1] * r.h];
  const lw = Math.max(3, r.w / 260);
  ctx.strokeStyle = s.color;
  ctx.fillStyle = s.color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // A halo keeps every colour readable on grass and on kits: dark, except around black.
  ctx.shadowColor = s.color === BLACK ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = lw * 1.5;
  ctx.beginPath();
  if (s.kind === 'pen') {
    s.pts.forEach((p, i) => {
      const [x, y] = px(p);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    return;
  }
  if (s.kind === 'letter') {
    const [x, y] = px(s.at);
    const radius = Math.max(14, r.w / 50);
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `bold ${radius * 1.3}px sans-serif`;
    ctx.textAlign = 'center';
    // Centred on the capital's own height; 'middle' leaves room for descenders and sits high.
    const m = ctx.measureText('B');
    ctx.fillText(s.letter, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    return;
  }
  const [ax, ay] = px(s.a);
  const [bx, by] = px(s.b);
  if (s.kind === 'circle') {
    ctx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2, 0, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
  const ang = Math.atan2(by - ay, bx - ax);
  const head = lw * 4.5;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx - head * Math.cos(ang - 0.45), by - head * Math.sin(ang - 0.45));
  ctx.lineTo(bx - head * Math.cos(ang + 0.45), by - head * Math.sin(ang + 0.45));
  ctx.closePath();
  ctx.fill();
}

function sideViewIcon(k: SideViewKey): React.ReactNode {
  if (k === 'film') return <Film className="w-3.5 h-3.5 shrink-0" />;
  if (k === 'markup') return <PenLine className="w-3.5 h-3.5 shrink-0" />;
  if (k === 'bookmarks') return <Bookmark className="w-3.5 h-3.5 shrink-0" />;
  if (k === 'live_events') return <Clock className="w-3.5 h-3.5 shrink-0" />;
  if (k === 'rosters') return <User className="w-3.5 h-3.5 shrink-0" />;
  if (k === 'momentum') return <TrendingUp className="w-3.5 h-3.5 shrink-0" />;
  return null;
}

// Shuttle: slider position (-1..1) to playback speed. A curve rather than a line, so the
// middle of the slider gives fine slow motion and the ends still get to 4x.
const shuttleSpeed = (v: number) => (v === 0 ? 0 : 0.1 * Math.pow(40, Math.abs(v)));


/**
 * The handful of YouTube IFrame player methods App calls, backed by the local <video>. Times are
 * YouTube-video times: the file's start is added on the way out and taken off on the way in.
 */
export interface FilmPlayerAdapter {
  __film: true;
  getCurrentTime: () => number;
  seekTo: (t: number, allowSeekAhead?: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  getPlayerState: () => number;
}

export default function FilmReviewView({ videos, initialVideoId, uid, renderAppSideView, onPlayerLink, renderScoreboard, showPanel }: Props) {
  // The local <video>, or the YouTube embed dressed up as one.
  const videoRef = useRef<FilmMedia | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- The file ----------------------------------------------------------------
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<string>('');
  const [savedHandle, setSavedHandle] = useState<any>(null);
  const [dragOver, setDragOver] = useState(false);
  const [duration, setDuration] = useState(0);
  // The game whose own YouTube video is playing, instead of a file.
  const [youtubeDocId, setYoutubeDocId] = useState<string | null>(null);
  const [youtubeReady, setYoutubeReady] = useState(false);
  const [link, setLinkState] = useState<FilmLink | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(initialVideoId || null);
  const pickedIdRef = useRef(pickedId);
  pickedIdRef.current = pickedId;

  useEffect(() => { loadLastHandle().then(setSavedHandle); }, []);
  useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);

  const loadFile = useCallback((f: File) => {
    setYoutubeDocId(null);
    setFile(f);
    setDuration(0);
    setSrc(URL.createObjectURL(f));
    // A game picked before opening an untagged file is that file's game.
    const saved = readFilmLink(f);
    const picked = pickedIdRef.current;
    setLinkState(saved || (!parseFilmTag(f.name) && picked ? { videoDocId: picked, start: null } : null));
  }, []);

  const openFile = async () => {
    if (canPickWithHandle()) {
      const picked = await pickVideoWithHandle();
      if (!picked) return;
      loadFile(picked.file);
      setSavedHandle(picked.handle);
      void saveLastHandle(picked.handle);
    } else {
      fileInputRef.current?.click();
    }
  };

  const reopen = async () => {
    if (!savedHandle) return;
    const f = await reopenHandle(savedHandle);
    if (f) loadFile(f);
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const item = e.dataTransfer.items?.[0];
    // Chrome can hand over a real handle on drop, which lets Reopen work next time too.
    const handle = item && (item as any).getAsFileSystemHandle ? await (item as any).getAsFileSystemHandle().catch(() => null) : null;
    if (handle?.kind === 'file') {
      const f = await handle.getFile();
      loadFile(f);
      setSavedHandle(handle);
      void saveLastHandle(handle);
      return;
    }
    const f = e.dataTransfer.files?.[0];
    if (f) loadFile(f);
  };

  const openYoutube = (id: string) => {
    videoRef.current = null;
    setFile(null);
    setSrc('');
    setLinkState(null);
    setDuration(0);
    setTime(0);
    setPlaying(false);
    setShapes([]);
    setYoutubeReady(false);
    setPickedId(id);
    setYoutubeDocId(id);
  };

  const youtubeVideo = youtubeDocId ? videos.find(v => v.id === youtubeDocId) : undefined;
  const onYoutube = !!youtubeVideo;
  /** Something is loaded and can be controlled. */
  const isOpen = !!src || (onYoutube && youtubeReady);
  const fileTag = file ? parseFilmTag(file.name) : null;
  const linkedId = youtubeDocId ?? link?.videoDocId ?? fileTag?.videoDocId;
  const linkedVideo = linkedId ? videos.find(v => v.id === linkedId) : undefined;
  const { events: filmEvents, loaded: eventsLoaded } = useFilmEvents(linkedVideo);
  const lastEvent = filmEvents.length ? filmEvents[filmEvents.length - 1].t : null;
  const tagStart = fileTag && fileTag.videoDocId === linkedId ? fileTag.clipStart : null;
  // Which start applies depends on the file's length and the game's events, so wait for both.
  // The game's own YouTube video is what the events were recorded on, so it always matches.
  const { start: fileStart, source: startSource } = onYoutube ? { start: 0, source: 'whole' as StartSource } : eventsLoaded && duration
    ? filmStart(link?.start ?? null, tagStart, duration, lastEvent)
    : { start: null, source: 'unknown' as StartSource };
  const linedUp = !!linkedVideo && fileStart != null && (!onYoutube || youtubeReady);
  const setLink = (next: FilmLink | null) => {
    if (!file) return;
    saveFilmLink(file, next);
    setLinkState(next);
  };
  const pickGame = (id: string) => {
    if (onYoutube && id !== youtubeDocId && youtubeIdOf(videos.find(v => v.id === id)?.youtubeId)) { openYoutube(id); return; }
    setPickedId(id);
    if (file && id !== linkedId) setLink({ videoDocId: id, start: null });
  };

  /** Film study with no game. The empty link also overrides a game named in the filename. */
  const clearGame = () => {
    setPickedId(null);
    if (file) setLink({ videoDocId: '', start: null });
  };

  const onPlayerLinkRef = useRef(onPlayerLink);
  onPlayerLinkRef.current = onPlayerLink;
  const clipStart = fileStart ?? 0;
  useEffect(() => {
    if (!isOpen || !linkedVideo || !linedUp) return;
    const adapter: FilmPlayerAdapter = {
      __film: true,
      getCurrentTime: () => (videoRef.current?.currentTime ?? 0) + clipStart,
      seekTo: (t: number) => { const el = videoRef.current; if (el) el.currentTime = Math.max(0, t - clipStart); },
      playVideo: () => { void videoRef.current?.play(); },
      pauseVideo: () => { videoRef.current?.pause(); },
      // YouTube's codes: 1 playing, 2 paused.
      getPlayerState: () => (videoRef.current && !videoRef.current.paused ? 1 : 2),
    };
    onPlayerLinkRef.current?.({ videoDocId: linkedVideo.id, player: adapter });
    return () => onPlayerLinkRef.current?.(null);
  }, [isOpen, src, linkedVideo?.id, linedUp, clipStart]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Playback state ----------------------------------------------------------
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [rate, setRate] = useState(1);
  const [muted, setMuted] = useState(false);
  const [shuttle, setShuttle] = useState(0);
  const shuttleRef = useRef(0);

  const seek = useCallback((t: number) => {
    const el = videoRef.current;
    if (!el) return;
    const to = Math.min(Math.max(0, t), el.duration || t);
    el.currentTime = to;
    setTime(to);
  }, []);
  const skip = useCallback((d: number) => { const el = videoRef.current; if (el) seek(el.currentTime + d); }, [seek]);
  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) void el.play(); else el.pause();
  }, []);
  const step = useCallback((dir: 1 | -1) => {
    const el = videoRef.current;
    if (!el || onYoutube) return; // YouTube's player has no frame stepping
    el.pause();
    seek(el.currentTime + dir * FRAME);
  }, [seek, onYoutube]);

  useEffect(() => { if (videoRef.current) videoRef.current.playbackRate = rate; }, [rate, src, youtubeReady]);
  useEffect(() => { if (videoRef.current) videoRef.current.muted = muted; }, [muted, src, youtubeReady]);

  // A ~20 Hz readout is smooth enough for the clock and the scrubber, and far cheaper than
  // re-rendering on every animation frame.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 50) return;
      last = now;
      const el = videoRef.current;
      if (el) setTime(prev => (Math.abs(prev - el.currentTime) > 0.01 ? el.currentTime : prev));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Reverse shuttle. Browsers won't play backwards (negative playbackRate is unsupported in
  // Chrome), so rewinding is a chain of seeks: a target time slides back at the chosen speed and
  // the video is sent to it whenever the previous seek has landed. Slow decoders drop frames
  // rather than fall behind, so the speed stays true.
  useEffect(() => {
    let raf = 0;
    let lastNow = 0;
    let target = -1;
    let seeking = false;
    const el = videoRef.current;
    const onSeeked = () => { seeking = false; };
    el?.addEventListener('seeked', onSeeked);
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const vid = videoRef.current;
      const s = shuttleRef.current;
      const dt = lastNow ? (now - lastNow) / 1000 : 0;
      lastNow = now;
      if (!vid || s >= 0) { target = -1; return; }
      if (target < 0) target = vid.currentTime;
      target = Math.max(0, target - dt * shuttleSpeed(s));
      if (!seeking) {
        seeking = true;
        vid.currentTime = target;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); el?.removeEventListener('seeked', onSeeked); };
  }, [src]);

  const setShuttleValue = (val: number) => {
    const el = videoRef.current;
    shuttleRef.current = val;
    setShuttle(val);
    if (!el) return;
    if (val > 0) {
      el.playbackRate = shuttleSpeed(val);
      if (el.paused) void el.play();
    } else {
      if (!el.paused) el.pause();
    }
  };
  const releaseShuttle = () => {
    const el = videoRef.current;
    shuttleRef.current = 0;
    setShuttle(0);
    if (el) { el.pause(); el.playbackRate = rate; }
  };

  // --- Drawing -------------------------------------------------------------------
  const [tool, setTool] = useState<Tool>('pointer');
  const [color, setColor] = useState(RED);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [clearOnPlay, setClearOnPlay] = useState(true);
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 });
  const [videoSize, setVideoSize] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setStageSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rect = pictureRect(stageSize.w, stageSize.h, videoSize.w, videoSize.h);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(stageSize.w * dpr);
    c.height = Math.round(stageSize.h * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageSize.w, stageSize.h);
    [...shapes, ...(draft ? [draft] : [])].forEach(s => drawShape(ctx, s, rect));
  }, [shapes, draft, stageSize, videoSize]); // eslint-disable-line react-hooks/exhaustive-deps

  const toPt = (e: React.PointerEvent): Pt => {
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [(e.clientX - b.left - rect.x) / rect.w, (e.clientY - b.top - rect.y) / rect.h];
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (tool === 'pointer') return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // Coaches draw on a still frame; pausing here saves a click every time.
    videoRef.current?.pause();
    const p = toPt(e);
    setDraft(tool === 'pen' ? { kind: 'pen', color, pts: [p] }
      : tool === 'Q' || tool === 'B' ? { kind: 'letter', letter: tool, color, at: p }
        : { kind: tool, color, a: p, b: p });
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!draft) return;
    const p = toPt(e);
    setDraft(d => (!d ? d : d.kind === 'pen' ? { ...d, pts: [...d.pts, p] } : d.kind === 'letter' ? { ...d, at: p } : { ...d, b: p }));
  };
  const onPointerUp = () => {
    if (!draft) return;
    const tiny = (draft.kind === 'circle' || draft.kind === 'arrow') && Math.hypot(draft.b[0] - draft.a[0], draft.b[1] - draft.a[1]) < 0.005;
    if (!tiny) setShapes(prev => [...prev, draft]);
    setDraft(null);
  };
  const canDraw = !onYoutube || DRAW_ON_YOUTUBE;
  // Nothing sits over YouTube's player while it plays, so picking up a tool pauses it first.
  useEffect(() => { if (onYoutube && canDraw && tool !== 'pointer') videoRef.current?.pause(); }, [tool, onYoutube, canDraw]);
  const showCanvas = !onYoutube || (canDraw && !playing && (tool !== 'pointer' || shapes.length > 0));
  const clearDrawings = useCallback(() => { setShapes([]); setDraft(null); }, []);
  const undoDrawing = useCallback(() => setShapes(prev => prev.slice(0, -1)), []);

  // --- Fullscreen ----------------------------------------------------------------
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const on = () => setIsFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void stageRef.current?.requestFullscreen();
  }, []);

  // --- Bookmarks (private to the person; see filmBookmarks.ts) ----------------------
  const bookmarkKey = youtubeVideo ? bookmarkKeyForVideo(youtubeVideo.id) : file ? bookmarkKeyFor(file, fileTag) : null;
  const marks = useFilmBookmarks(bookmarkKey, uid ?? null, fileTag ? (fileStart ?? fileTag.clipStart) : 0, linkedVideo?.label || file?.name || '');
  const bookmarks = marks.bookmarks;
  const addBookmarkRef = useRef<() => void>(() => {});
  addBookmarkRef.current = () => {
    const el = videoRef.current;
    if (!el || !bookmarkKey) return;
    marks.add(el.currentTime);
    setSideView('bookmarks');
  };
  const addBookmark = useCallback(() => addBookmarkRef.current(), []);

  // Open a few seconds before the first whistle: some of these videos are eight-hour streams.
  const firstEvent = filmEvents.find(e => e.type === 'gameStart') || filmEvents[0];
  const youtubeStart = Math.max(0, Math.floor((firstEvent?.t ?? 0) - 3));

  const scoreboard = isOpen && linedUp ? renderScoreboard?.() : null;

  // --- Side views -------------------------------------------------------------------
  const views = sideViewsFor('watch');
  const [sideView, setSideView] = useState<SideViewKey>('film');
  // Break-out panels, same model as the Track page: any tab can get a view of its own.
  const [outViews, setOutViews] = useState<SideViewKey[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(OUT_VIEWS_KEY) || '[]');
      return Array.isArray(saved) ? saved.filter((k: string) => views.some(v => v.key === k)) : [];
    } catch { return []; }
  });
  useEffect(() => { localStorage.setItem(OUT_VIEWS_KEY, JSON.stringify(outViews)); }, [outViews]);
  const groupedViews = views.filter(v => !outViews.includes(v.key));
  const activeView: SideViewKey | undefined = groupedViews.some(v => v.key === sideView) ? sideView : groupedViews[0]?.key;
  const groupWidth = groupedViews.length ? Math.max(...groupedViews.map(v => SIDE_WIDTH[v.key] ?? 360)) : 0;
  const breakOutView = (k: SideViewKey) => setOutViews(prev => (prev.includes(k) ? prev : [...prev, k]));
  /** Opens the Game panel at its last step. The video keeps its place, so the times can be redone at any point. */
  const showMatchTimes = () => {
    setSideView('film');
    requestAnimationFrame(() => document.querySelector('[data-film="line-up"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };
  const regroupView = (k: SideViewKey) => { setOutViews(prev => prev.filter(x => x !== k)); setSideView(k); };
  useEffect(() => { if (showPanel) setSideView(showPanel.key); }, [showPanel]);

  const pickedVideo = videos.find(v => v.id === pickedId);
  const pickedYoutube = pickedVideo && youtubeIdOf(pickedVideo.youtubeId) ? pickedVideo : undefined;

  const renderSideBody = (k: SideViewKey): React.ReactNode => {
    if (k === 'film') {
      return (
        <FilmGamePanel
          videos={videos}
          fileName={file?.name}
          onYoutube={onYoutube}
          onPlayYoutube={openYoutube}
          selectedId={file || onYoutube ? linkedId ?? null : pickedId}
          onPick={pickGame}
          onClear={clearGame}
          onOpenFile={openFile}
          savedHandleName={savedHandle?.name}
          onReopen={reopen}
          events={filmEvents}
          start={fileStart}
          source={startSource}
          fileLength={duration}
          ready={eventsLoaded && duration > 0}
          time={time}
          onSeek={seek}
          onStart={start => { if (linkedId) setLink(start == null && fileTag?.videoDocId === linkedId ? null : { videoDocId: linkedId, start }); }}
        />
      );
    }
    if (k === 'markup') return renderMarkup();
    if (k === 'bookmarks') return renderBookmarks();
    // The rest are the Track page's own panels, rendered by App against this file's game.
    if (!isOpen || !linedUp) {
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sm text-gray-500">
          {onYoutube ? 'Loading the YouTube video…'
            : !src ? 'Open a video and pick its game to use this panel.'
            : !linkedVideo ? 'This panel needs a game. Everything else works without one.'
              : !eventsLoaded || !duration ? 'Matching the times…'
                : 'Set the first whistle, and this panel follows the video.'}
          {src && !(linkedVideo && (!eventsLoaded || !duration)) && (
            <button onClick={showMatchTimes} className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-red-600">
              {linkedVideo ? 'Match the times' : 'Pick the game'}
            </button>
          )}
        </div>
      );
    }
    // Keyed so a panel doesn't inherit the scroll position of the one it replaces.
    return <Fragment key={k}>{renderAppSideView?.(k) ?? null}</Fragment>;
  };
  // A file that's ready to use opens on its events; one that isn't, or is a guess, stays on the Game panel.
  useEffect(() => { if (isOpen && linedUp && (onYoutube || startSource === 'tag')) setSideView(prev => (prev === 'film' ? 'live_events' : prev)); }, [isOpen, src, linedUp, youtubeDocId]); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Keyboard ------------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      // Sliders keep focus after a drag, so the shortcuts have to work from them too.
      if (t && ((t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (t?.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
      if (e.metaKey || e.altKey) return;
      if (e.ctrlKey) {
        if (e.key.toLowerCase() === 'z') { e.preventDefault(); undoDrawing(); }
        return;
      }
      const k = e.key.toLowerCase();
      const map: Record<string, () => void> = {
        ' ': togglePlay, k: togglePlay,
        arrowleft: () => skip(-3), j: () => skip(-3),
        arrowright: () => skip(3), l: () => skip(3),
        ',': () => step(-1), '.': () => step(1),
        c: clearDrawings, z: undoDrawing, f: toggleFullscreen, b: addBookmark,
        v: () => setTool('pointer'), escape: () => setTool('pointer'),
        p: () => setTool('pen'), o: () => setTool('circle'), a: () => setTool('arrow'),
      };
      const fn = map[k];
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, skip, step, clearDrawings, undoDrawing, toggleFullscreen, addBookmark]);

  // --- Pieces ------------------------------------------------------------------------
  const letterIcon = (l: Letter) => (
    <span className="flex w-4 h-4 items-center justify-center rounded-full border-[1.5px] border-current text-[9px] font-bold leading-none">{l}</span>
  );
  const toolButtons = (size: 'sm' | 'lg') => {
    const tools: { k: Tool; icon: React.ReactNode; label: string; key?: string }[] = [
      { k: 'pointer', icon: <MousePointer2 className="w-4 h-4" />, label: 'Pointer', key: 'V' },
      { k: 'pen', icon: <PenLine className="w-4 h-4" />, label: 'Pen', key: 'P' },
      { k: 'circle', icon: <Circle className="w-4 h-4" />, label: 'Circle', key: 'O' },
      { k: 'arrow', icon: <MoveUpRight className="w-4 h-4" />, label: 'Arrow', key: 'A' },
      { k: 'Q', icon: letterIcon('Q'), label: 'Q' },
      { k: 'B', icon: letterIcon('B'), label: 'B' },
    ];
    return tools.map(t => (
      <button
        key={t.k}
        onClick={() => setTool(t.k)}
        title={t.key ? `${t.label} (${t.key})` : `Place a ${t.label}`}
        className={cn(
          'flex items-center justify-center gap-1.5 rounded-lg font-bold transition-colors',
          size === 'lg' ? 'px-2 py-2 text-xs' : 'p-1.5',
          tool === t.k && canDraw
            ? 'bg-gray-900 text-white'
            : size === 'lg' ? 'bg-gray-50 text-gray-600 border border-gray-200 hover:bg-gray-100' : 'text-white/80 hover:bg-white/15',
        )}
      >
        {t.icon}
        {size === 'lg' && <span>{t.k === 'Q' || t.k === 'B' ? 'Place' : t.label}</span>}
      </button>
    ));
  };

  const colorButtons = (ring: string) => COLORS.map(([name, c]) => (
    <button
      key={c}
      onClick={() => setColor(c)}
      title={name}
      className={cn('w-6 h-6 rounded-full border border-gray-400/60 transition-transform', color === c ? `ring-2 ring-offset-1 ${ring} scale-110` : 'hover:scale-110')}
      style={{ background: c }}
    />
  ));

  const transportBtn = 'flex flex-col items-center justify-center gap-0.5 rounded-lg bg-gray-50 border border-gray-200 hover:bg-gray-100 text-gray-700 py-2 text-[10px] font-bold disabled:opacity-40';

  // The Markup panel repeats the transport, so one panel can both drive the video and draw on it.
  const timeReadout = (
    <span className="min-w-[118px] shrink-0 whitespace-nowrap text-right text-sm font-bold tabular-nums text-gray-700">
      {playing ? formatClock(time) : formatClockTenths(time)} <span className="text-gray-400 font-medium">/ {formatClock(duration)}</span>
    </span>
  );
  const timeBar = (className: string) => (
    <input
      type="range"
      min={0}
      max={duration || 0}
      step={0.01}
      value={Math.min(time, duration || 0)}
      disabled={!isOpen}
      onChange={e => seek(Number(e.target.value))}
      aria-label="Time in the video"
      className={cn('accent-red-600', className)}
    />
  );

  const renderMarkup = () => (
    <div className="absolute inset-0 overflow-y-auto p-4 space-y-5 text-sm">
      <section data-film="playback">
        <div className="mb-2 flex items-center gap-2">
          <button onClick={togglePlay} disabled={!isOpen} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-gray-900 py-2 text-xs font-bold text-white hover:bg-red-600 disabled:opacity-40" title="Play / pause (Space)">
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />} {playing ? 'Pause' : 'Play'}
          </button>
          {timeReadout}
        </div>
        {timeBar('mb-2 block w-full')}
        <div className="grid grid-cols-6 gap-1.5">
          <button className={transportBtn} disabled={!isOpen} onClick={() => skip(-10)} title="Back 10 s"><Rewind className="w-4 h-4" />10s</button>
          <button className={transportBtn} disabled={!isOpen} onClick={() => skip(-3)} title="Back 3 s (← or J)"><Rewind className="w-4 h-4" />3s</button>
          <button className={transportBtn} disabled={!isOpen || onYoutube} onClick={() => step(-1)} title="Back one frame (,)"><StepBack className="w-4 h-4" />frame</button>
          <button className={transportBtn} disabled={!isOpen || onYoutube} onClick={() => step(1)} title="Forward one frame (.)"><StepForward className="w-4 h-4" />frame</button>
          <button className={transportBtn} disabled={!isOpen} onClick={() => skip(3)} title="Forward 3 s (→ or L)"><FastForward className="w-4 h-4" />3s</button>
          <button className={transportBtn} disabled={!isOpen} onClick={() => skip(10)} title="Forward 10 s"><FastForward className="w-4 h-4" />10s</button>
        </div>
        <div className="mt-1.5 grid grid-cols-5 gap-1.5">
          {SPEEDS.map(s => (
            <button
              key={s}
              onClick={() => setRate(s)}
              className={cn('rounded-lg py-1.5 text-xs font-bold border transition-colors', rate === s ? 'bg-red-600 border-red-600 text-white' : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100')}
            >
              {s}×
            </button>
          ))}
        </div>
      </section>

      {onYoutube && (
        <section data-film="file-only" className="rounded-lg border border-amber-300 bg-amber-50 p-3">
          <p className="text-xs font-bold text-amber-900">{canDraw ? 'Some tools don’t work on YouTube videos' : 'Markup doesn’t work on YouTube videos'}</p>
          <p className="mt-1 text-xs text-amber-900">Open a video file of this game to {canDraw ? '' : 'draw on the picture, '}step frame by frame and rewind smoothly.</p>
          <button onClick={openFile} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-gray-900 py-2 text-xs font-bold text-white hover:bg-red-600">
            <FolderOpen className="w-4 h-4" /> Open video file
          </button>
        </section>
      )}
      <fieldset disabled={!canDraw} className={cn(!canDraw && 'opacity-40 [&_*]:cursor-not-allowed')}>
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">Draw</h4>
        <div className="grid grid-cols-3 gap-1.5 mb-3">{toolButtons('lg')}</div>
        <div className="flex items-center gap-2.5 mb-3">{colorButtons('ring-gray-900')}</div>
        <div className="grid grid-cols-2 gap-1.5">
          <button onClick={undoDrawing} disabled={!shapes.length} className="flex items-center justify-center gap-1.5 rounded-lg bg-gray-50 border border-gray-200 hover:bg-gray-100 py-2 text-xs font-bold text-gray-600 disabled:opacity-40" title="Undo (Z)">
            <Undo2 className="w-4 h-4" /> Undo
          </button>
          <button onClick={clearDrawings} disabled={!shapes.length} className="flex items-center justify-center gap-1.5 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 py-2 text-xs font-bold text-red-700 disabled:opacity-40" title="Clear (C)">
            <Eraser className="w-4 h-4" /> Clear
          </button>
        </div>
        <label className="mt-3 flex items-center gap-2 text-xs text-gray-600 cursor-pointer select-none">
          <input type="checkbox" checked={clearOnPlay || onYoutube} disabled={onYoutube} onChange={e => setClearOnPlay(e.target.checked)} className="accent-red-600" />
          Clear drawings when the video plays
        </label>
      </fieldset>

      <section className={cn(onYoutube && 'opacity-50')}>
        <h4 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">Shuttle</h4>
        <p className="text-xs text-gray-500 mb-2">Hold and drag: left rewinds, right plays forward, further is faster. Let go to stop.</p>
        <input
          type="range"
          min={-100}
          max={100}
          step={1}
          value={Math.round(shuttle * 100)}
          disabled={!isOpen || onYoutube}
          onChange={e => setShuttleValue(Number(e.target.value) / 100)}
          onPointerUp={releaseShuttle}
          onKeyUp={releaseShuttle}
          onBlur={() => { if (shuttleRef.current !== 0) releaseShuttle(); }}
          className="w-full accent-red-600 disabled:opacity-40"
        />
        <div className="flex justify-between text-[11px] font-bold text-gray-400 tabular-nums">
          <span className={cn(shuttle < 0 && 'text-red-600')}>◀ {shuttle < 0 ? `${shuttleSpeed(shuttle).toFixed(1)}×` : 'rewind'}</span>
          <span className={cn(shuttle > 0 && 'text-red-600')}>{shuttle > 0 ? `${shuttleSpeed(shuttle).toFixed(1)}×` : 'forward'} ▶</span>
        </div>
      </section>

      <section className="text-[11px] text-gray-400 leading-relaxed border-t border-gray-100 pt-3">
        <span className="font-bold text-gray-500">Keys:</span> Space play/pause · ← → 3 s · , . frame · V P O A tools · Z undo · C clear · B bookmark · F fullscreen
      </section>
    </div>
  );

  const renderBookmarks = () => (
    <div className="absolute inset-0 flex flex-col">
      <div className="p-3 border-b border-gray-100 shrink-0">
        <button
          onClick={addBookmark}
          disabled={!isOpen}
          className="w-full flex items-center justify-center gap-2 rounded-lg bg-red-600 hover:bg-red-700 text-white py-2 text-sm font-bold disabled:opacity-40"
        >
          <Bookmark className="w-4 h-4" /> Bookmark {formatClock(time)} (B)
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
        {!isOpen && <p className="text-sm text-gray-400 text-center py-8">Open a video to bookmark moments in it.</p>}
        {isOpen && marks.loading && <p className="text-sm text-gray-400 text-center py-8">Loading your bookmarks…</p>}
        {isOpen && !marks.loading && bookmarks.length === 0 && <p className="text-sm text-gray-400 text-center py-8">No bookmarks yet.</p>}
        {bookmarks.map(b => (
          <div key={b.id} className="flex items-start gap-2 rounded-lg border border-gray-200 p-2">
            <button onClick={() => seek(b.t)} className="shrink-0 rounded-md bg-gray-900 text-white text-xs font-bold tabular-nums px-2 py-1 hover:bg-red-600" title="Go to this moment">
              {formatClock(b.t)}
            </button>
            <input
              value={b.note}
              placeholder="Note"
              onChange={e => marks.setNote(b.id, e.target.value)}
              className="flex-1 min-w-0 text-sm px-2 py-1 rounded-md border border-transparent hover:border-gray-200 focus:border-gray-300 outline-none"
            />
            <button onClick={() => marks.remove(b.id)} className="shrink-0 p-1 text-gray-300 hover:text-red-600" title="Delete">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
      {isOpen && (
        <div className="shrink-0 border-t border-gray-100 px-3 py-2 text-[11px] text-gray-400 leading-relaxed">
          {marks.error
            ? <span className="text-amber-600">{marks.error}</span>
            : marks.where === 'account'
              ? 'Saved to your account. Only you can see them.'
              : 'Saved in this browser only. Sign in to keep them on your account (only you can see them).'}
        </div>
      )}
    </div>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2">
      {/* ---- The video view ---- */}
      <div className="flex-1 min-w-0 min-h-[50vh] lg:min-h-0 flex flex-col gap-2">
        <div
          ref={stageRef}
          data-tour="film-stage"
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={cn('relative flex-1 min-h-0 bg-black rounded-2xl overflow-hidden', isFullscreen && 'rounded-none', dragOver && 'ring-4 ring-red-500')}
        >
          {src || onYoutube ? (
            <>
              {youtubeVideo && eventsLoaded && (
                <YouTube
                  key={youtubeVideo.id}
                  videoId={youtubeIdOf(youtubeVideo.youtubeId)}
                  className="absolute inset-0"
                  iframeClassName="w-full h-full"
                  opts={{ width: '100%', height: '100%', playerVars: { autoplay: 0, fs: 0, playsinline: 1, start: youtubeStart } }}
                  onReady={e => {
                    // Can run more than once (see youtubeMedia), so each player gets the current speed and sound.
                    const media = youtubeMedia(e.target, youtubeStart);
                    media.playbackRate = rate;
                    media.muted = muted;
                    videoRef.current = media;
                    setDuration(media.duration);
                    setVideoSize({ w: 16, h: 9 });
                    setYoutubeReady(true);
                  }}
                  onStateChange={e => {
                    if (videoRef.current) setDuration(videoRef.current.duration);
                    // Buffering (3) keeps whichever state it interrupted.
                    if (e.data === 1) { setPlaying(true); clearDrawings(); }
                    else if (e.data !== 3) setPlaying(false);
                  }}
                />
              )}
              {src && <video
                ref={videoRef as React.RefObject<HTMLVideoElement>}
                src={src}
                className="absolute inset-0 w-full h-full object-contain"
                preload="auto"
                onClick={togglePlay}
                onPlay={() => { setPlaying(true); if (clearOnPlay && shuttleRef.current === 0) clearDrawings(); }}
                onPause={() => setPlaying(false)}
                onLoadedMetadata={e => {
                  const el = e.currentTarget;
                  setDuration(el.duration);
                  setVideoSize({ w: el.videoWidth, h: el.videoHeight });
                  el.playbackRate = rate;
                }}
              />}
              <canvas
                ref={canvasRef}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                className={cn('absolute inset-0 w-full h-full touch-none', !showCanvas && 'hidden', tool === 'pointer' ? 'pointer-events-none' : 'cursor-crosshair')}
              />
              {/* In fullscreen the side views are gone, so the drawing tools come along on the picture. */}
              {isFullscreen && canDraw && !(onYoutube && playing) && (
                <div className="absolute top-3 left-3 flex items-center gap-1 rounded-xl bg-black/60 backdrop-blur px-2 py-1.5">
                  {toolButtons('sm')}
                  <span className="w-px h-5 bg-white/20 mx-1" />
                  <div className="flex items-center gap-1.5 px-1">{colorButtons('ring-white')}</div>
                  <span className="w-px h-5 bg-white/20 mx-1" />
                  <button onClick={undoDrawing} className="p-1.5 rounded-lg text-white/80 hover:bg-white/15" title="Undo (Z)"><Undo2 className="w-4 h-4" /></button>
                  <button onClick={clearDrawings} className="p-1.5 rounded-lg text-white/80 hover:bg-white/15" title="Clear (C)"><Eraser className="w-4 h-4" /></button>
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-8 text-gray-300">
              <Clapperboard className="w-12 h-12 mb-4 text-gray-500" />
              <p className="text-lg font-bold text-white mb-1">{pickedYoutube ? pickedYoutube.label : 'Open a video from your computer'}</p>
              <p className="text-sm text-gray-400 max-w-md mb-6">
                {pickedYoutube
                  ? 'Play the game’s YouTube video, or open your own file of it. A file gives you drawing, frame steps and smooth rewinding, and nothing is uploaded.'
                  : 'It plays straight from your disk, so seeking and rewinding are instant. Nothing is uploaded. Or pick a game in the Game panel to use its YouTube video.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {pickedYoutube && (
                  <button onClick={() => openYoutube(pickedYoutube.id)} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold">
                    <Play className="w-4 h-4" /> Play YouTube video
                  </button>
                )}
                <button onClick={openFile} className={cn('flex items-center gap-2 px-4 py-2 rounded-lg text-white font-bold', pickedYoutube ? 'bg-white/10 hover:bg-white/20' : 'bg-red-600 hover:bg-red-700')}>
                  <FolderOpen className="w-4 h-4" /> Open video file
                </button>
                {savedHandle && (
                  <button onClick={reopen} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold max-w-xs" title={savedHandle.name}>
                    <Film className="w-4 h-4 shrink-0" /> <span className="truncate">Reopen {savedHandle.name}</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-4">Or drop a file here.</p>
            </div>
          )}
        </div>

        {/* ---- Transport (buttons on the side-panel end, so the mouse travels less), with the linked game's scoreboard right-aligned beside it ---- */}
        <div className="shrink-0 flex flex-wrap items-stretch gap-2">
        <div data-tour="film-transport" className="flex-1 basis-[420px] min-w-0 flex items-center gap-3 bg-white border border-gray-200 rounded-2xl px-3 py-2">
          {timeBar('flex-1 min-w-0')}
          {timeReadout}
          <button onClick={togglePlay} disabled={!isOpen} className="p-2 rounded-full bg-gray-900 text-white hover:bg-red-600 disabled:opacity-40" title="Play / pause (Space)">
            {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button onClick={() => skip(-3)} disabled={!isOpen} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-40" title="Back 3 s (←)">
            <Rewind className="w-4 h-4" />
          </button>
          <button onClick={() => skip(3)} disabled={!isOpen} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-40" title="Forward 3 s (→)">
            <FastForward className="w-4 h-4" />
          </button>
          {rate !== 1 && <span className="text-xs font-bold text-red-600 tabular-nums">{rate}×</span>}
          <button onClick={() => setMuted(m => !m)} disabled={!isOpen} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-40" title={muted ? 'Unmute' : 'Mute'}>
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button onClick={toggleFullscreen} disabled={!isOpen} className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 disabled:opacity-40" title="Fullscreen (F)">
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
        </div>
        {scoreboard && <div className="shrink-0 w-full sm:w-[340px] flex items-center">{scoreboard}</div>}
        </div>
        {(file || onYoutube) && (
          <div className="shrink-0 flex items-center gap-2 px-2 text-xs text-gray-500 min-w-0">
            <Film className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate" title={file?.name}>
              {onYoutube
                ? <><span className="font-bold text-gray-700">{linkedVideo!.label}</span> · playing from YouTube</>
                : linkedVideo
                ? <><span className="font-bold text-gray-700">{linkedVideo.label}</span>{linedUp ? (fileStart! > 0 && <> · starts at {formatClock(fileStart!)} of the online video</>) : eventsLoaded && duration > 0 && <> · times not matched yet</>}</>
                : file!.name}
            </span>
            {!onYoutube && linkedVideo && eventsLoaded && duration > 0 && (
              <button onClick={showMatchTimes} className="ml-auto shrink-0 font-bold text-red-600 hover:underline">{linedUp ? 'Adjust first whistle' : 'Set first whistle'}</button>
            )}
            <button onClick={openFile} className={cn('shrink-0 font-bold text-red-600 hover:underline', linkedVideo && !onYoutube ? 'ml-2' : 'ml-auto')}>{onYoutube ? 'Use a file instead' : 'Open another'}</button>
          </div>
        )}
      </div>

      {/* ---- Broken-out side views, in the order they were popped out ---- */}
      {outViews.map(k => {
        const sv = views.find(v => v.key === k);
        if (!sv) return null;
        return (
          <div
            key={k}
            data-tour={`film-view-${k}`}
            style={{ '--panel-w': `${SIDE_WIDTH[k] ?? 360}px` } as React.CSSProperties}
            className="shrink-0 w-full lg:w-[var(--panel-w)] h-[70vh] lg:h-full min-h-0 bg-white border border-gray-200 rounded-2xl overflow-hidden flex flex-col"
          >
            <div className="px-2 py-1.5 border-b border-gray-200 bg-gray-50/50 flex items-center gap-1 shrink-0">
              <span className="flex items-center gap-1.5 min-w-0 flex-1 text-[11px] font-bold uppercase tracking-wider text-gray-600" title={sv.blurb}>
                {sideViewIcon(k)}
                <span className="truncate">{sv.label}</span>
                {k === 'bookmarks' && bookmarks.length > 0 && (
                  <span className="flex min-w-4 h-4 items-center justify-center bg-red-600 text-white text-[9px] font-bold rounded-full px-1 shrink-0">{bookmarks.length}</span>
                )}
              </span>
              <button onClick={() => regroupView(k)} title="Move back into the tab group" className="p-1 rounded text-gray-400 hover:text-gray-800 hover:bg-gray-200/70 transition-colors shrink-0">
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 relative">{renderSideBody(k)}</div>
          </div>
        );
      })}

      {/* ---- The tab group, sized to its widest member so switching tabs never moves anything ---- */}
      {groupedViews.length > 0 && (
        <div
          style={{ '--panel-w': `${groupWidth}px` } as React.CSSProperties}
          className="shrink-0 w-full lg:w-[var(--panel-w)] h-[70vh] lg:h-full min-h-0 bg-white border border-gray-200 rounded-2xl overflow-hidden flex flex-col"
        >
          <div data-tour="film-tabs" className={cn('border-b border-gray-200 bg-gray-50/50 shrink-0', groupedViews.length > 4 ? 'grid grid-cols-3' : 'flex')}>
            {groupedViews.map(sv => {
              const isActive = activeView === sv.key;
              return (
                <div
                  key={sv.key}
                  onClick={() => setSideView(sv.key)}
                  title={sv.blurb}
                  className={cn(
                    'group relative flex-1 min-w-0 px-2 py-2.5 text-[11px] font-bold flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer select-none',
                    isActive ? 'bg-white text-red-600 border-red-600' : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-100',
                  )}
                >
                  {sideViewIcon(sv.key)}
                  <span className="truncate">{sv.label}</span>
                  {sv.key === 'bookmarks' && bookmarks.length > 0 && (
                    <span className="flex min-w-4 h-4 items-center justify-center bg-red-600 text-white text-[9px] font-bold rounded-full px-1 shrink-0">{bookmarks.length}</span>
                  )}
                  <button
                    onClick={e => { e.stopPropagation(); breakOutView(sv.key); }}
                    title="Give this panel its own view"
                    className={cn(
                      'absolute top-0 right-0 p-1 rounded text-gray-300 hover:text-gray-800 hover:bg-gray-200/70 transition-all group-hover:opacity-100',
                      isActive ? 'opacity-60' : 'opacity-0',
                    )}
                  >
                    <PanelRightOpen className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
          <div data-tour={activeView ? `film-view-${activeView}` : undefined} className="flex-1 min-h-0 relative">{activeView && renderSideBody(activeView)}</div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={e => { const f = e.target.files?.[0]; if (f) loadFile(f); e.target.value = ''; }}
      />
    </div>
  );
}

// --- Game side view: open the file, pick its game, line up the times ------------------------

interface FilmEvent { id: string; type: string; t: number }

/** The game's recorded events, in video order. */
function useFilmEvents(video?: FilmVideoOption): { events: FilmEvent[]; loaded: boolean } {
  const [state, setState] = useState<{ id: string; events: FilmEvent[] } | null>(null);
  useEffect(() => {
    if (!video) return;
    let cancelled = false;
    getDoc(doc(db, 'gameEvents', video.gameId))
      .then(snap => ((snap.data()?.events || []) as { id: string; videoId: string; type: string; videoTime: number; draft?: boolean }[])
        .filter(e => e.videoId === video.id && Number.isFinite(e.videoTime) && !e.draft)
        .map(e => ({ id: e.id, type: e.type, t: e.videoTime }))
        .sort((a, b) => a.t - b.t))
      .catch(() => [] as FilmEvent[])
      .then(events => { if (!cancelled) setState({ id: video.id, events }); });
    return () => { cancelled = true; };
  }, [video?.id, video?.gameId]); // eslint-disable-line react-hooks/exhaustive-deps
  const loaded = !!video && state?.id === video.id;
  return { events: loaded ? state!.events : NO_EVENTS, loaded };
}
const NO_EVENTS: FilmEvent[] = [];

/** Moments that are easy to spot on film. */
const LINE_UP_TYPES: Record<string, string> = { gameStart: 'Start Clock', gamePause: 'Pause', goal: 'Goal', flag_catch: 'Flag Catch', gameEnd: 'Game End' };
const momentName = (e: FilmEvent, whistle?: FilmEvent) => (e === whistle ? 'First whistle' : LINE_UP_TYPES[e.type]);

function FilmGamePanel({ videos, fileName, onYoutube, onPlayYoutube, selectedId, onPick, onClear, onOpenFile, savedHandleName, onReopen, events, start, source, fileLength, ready, time, onSeek, onStart }: {
  videos: FilmVideoOption[];
  fileName?: string;
  /** Playing the picked game's YouTube video rather than a file. */
  onYoutube: boolean;
  onPlayYoutube: (id: string) => void;
  selectedId: string | null;
  onPick: (id: string) => void;
  /** Go without a game. */
  onClear: () => void;
  onOpenFile: () => void;
  savedHandleName?: string;
  onReopen: () => void;
  events: FilmEvent[];
  /** Where the file starts in the online video; null = not lined up. */
  start: number | null;
  source: StartSource;
  fileLength: number;
  /** The file's length and the game's events are both in. */
  ready: boolean;
  /** Current time in the file. */
  time: number;
  onSeek: (t: number) => void;
  /** null goes back to working it out automatically. */
  onStart: (start: number | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [eventId, setEventId] = useState('');
  const [timeText, setTimeText] = useState('');
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? videos.filter(v => `${v.label} ${v.sub || ''}`.toLowerCase().includes(q)) : videos).slice(0, 60);
  }, [videos, query]);
  const selected = videos.find(v => v.id === selectedId);
  const moments = events.filter(e => LINE_UP_TYPES[e.type]);
  const whistle = moments.find(e => e.type === 'gameStart');
  const moment = moments.find(e => e.id === eventId) || whistle || moments[0];
  const typed = parseClock(timeText);
  const lineUp = (fileTime: number) => { if (moment) { onStart(moment.t - fileTime); setTimeText(''); } };
  const span = moments.length ? events[events.length - 1].t - (whistle || events[0]).t : 0;

  const stepBadge = (n: number) => (
    <span className="flex w-5 h-5 shrink-0 items-center justify-center rounded-full bg-gray-900 text-white text-[10px] font-bold">{n}</span>
  );
  const heading = 'flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2';
  const nudge = (d: number, label: string) => (
    <button onClick={() => onStart(start! + d)} className="flex-1 rounded-lg border border-gray-200 bg-gray-50 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100">{label}</button>
  );

  return (
    <div className="absolute inset-0 overflow-y-auto p-4 space-y-5 text-sm">
      <section>
        <h4 className={heading}>{stepBadge(1)} Open the video</h4>
        {!fileName && <p className="mb-2 text-xs text-gray-500">{onYoutube ? 'Playing from YouTube, so markup is off. Open a video file of this game to draw on it, step frame by frame and rewind smoothly.' : 'Open your own file, or pick a game below to play its YouTube video.'}</p>}
        {fileName && <p className="mb-2 truncate text-xs font-bold text-gray-800" title={fileName}>{fileName}</p>}
        <div className="flex flex-col gap-1.5">
          <button onClick={onOpenFile} className={cn('flex items-center justify-center gap-2 rounded-lg py-2 font-bold', fileName ? 'border border-gray-200 bg-gray-50 text-gray-700 hover:bg-gray-100' : 'bg-red-600 text-white hover:bg-red-700')}>
            <FolderOpen className="w-4 h-4" /> {fileName ? 'Open another file' : 'Open video file'}
          </button>
          {savedHandleName && !fileName && (
            <button onClick={onReopen} className="flex items-center justify-center gap-2 rounded-lg bg-gray-50 border border-gray-200 hover:bg-gray-100 text-gray-700 py-2 font-bold min-w-0 px-2" title={savedHandleName}>
              <Film className="w-4 h-4 shrink-0" /> <span className="truncate">Reopen {savedHandleName}</span>
            </button>
          )}
        </div>
      </section>

      <section>
        <h4 className={heading}>{stepBadge(2)} Pick its game <span className="font-medium normal-case tracking-normal text-gray-400">optional</span></h4>
        <p className="mb-2 text-xs text-gray-500">Adds the game’s events, score, players and momentum. {onYoutube ? '' : 'Playback, markup and bookmarks work on a file without it.'}</p>
        <div className="relative mb-2">
          <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search teams or tournaments"
            className="w-full pl-8 pr-2 py-1.5 rounded-lg border border-gray-200 bg-gray-50 outline-none focus:border-gray-400"
          />
        </div>
        {selected && (
          <div className="mb-2 flex items-start gap-2 rounded-lg bg-red-50 px-2.5 py-1.5">
            <Check className="mt-0.5 w-3.5 h-3.5 shrink-0 text-red-700" />
            <div className="min-w-0">
              <div className="text-xs font-bold truncate text-red-700">{selected.label}</div>
              {selected.sub && <div className="text-[11px] text-gray-600 truncate" title={selected.sub}>{selected.sub}</div>}
            </div>
            {!onYoutube && (
              <button onClick={onClear} className="ml-auto shrink-0 rounded p-0.5 text-red-700 hover:bg-red-100" title="Go without a game" aria-label="Go without a game">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
        {selected && !onYoutube && youtubeIdOf(selected.youtubeId) && (
          <button onClick={() => onPlayYoutube(selected.id)} className="mb-2 flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 py-2 font-bold text-gray-700 hover:bg-gray-100">
            <Play className="w-4 h-4" /> Play its YouTube video
          </button>
        )}
        {selected && !onYoutube && !fileName && youtubeIdOf(selected.youtubeId) && (
          <p className="mb-3 text-xs text-amber-800">Markup doesn’t work on YouTube videos. To draw, step frame by frame and rewind smoothly, open a video file instead.</p>
        )}
        <div className="max-h-48 overflow-y-auto rounded-lg border border-gray-200 divide-y divide-gray-100">
          {matches.filter(v => v.id !== selectedId).map(v => (
            <button key={v.id} onClick={() => onPick(v.id)} className="w-full text-left px-2.5 py-1.5 transition-colors hover:bg-gray-50">
              <div className="text-xs font-bold truncate text-gray-800">{v.label}</div>
              {v.sub && <div className="text-[11px] text-gray-500 truncate" title={v.sub}>{v.sub}</div>}
            </button>
          ))}
          {matches.length === 0 && <div className="px-2.5 py-3 text-xs text-gray-500">No games match.</div>}
        </div>
      </section>

      {fileName && selected && ready && (
        <section data-film="line-up">
          <h4 className={heading}>{stepBadge(3)} Match the times</h4>
          <p className={cn('mb-3 text-xs', start == null ? 'font-semibold text-amber-800' : 'text-gray-600')}>
            {source === 'unknown' ? 'When is the first whistle in this video? Everything else follows from that.'
              : source === 'whole' ? 'By its length this looks like the whole online video, so the times are matched on that guess. Set the first whistle if they’re off.'
                : source === 'tag' ? 'Matched from the file name. Set the first whistle if the times are off.'
                  : `Matched: ${moment ? `${momentName(moment, whistle).toLowerCase()} is at ${formatClockTenths(moment.t - start!)} in this video.` : 'by hand.'}`}
          </p>
          {fileLength < span - 5 && <p className="mb-3 text-xs text-gray-500">This video is shorter than the game, so some events fall outside it.</p>}
          {moment ? (
            <>
              <select value={moment.id} onChange={e => setEventId(e.target.value)} aria-label="Moment to match" className="w-full rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 text-xs font-medium text-gray-800">
                {moments.map(e => <option key={e.id} value={e.id}>{momentName(e, whistle)} · {formatClock(e.t)} online</option>)}
              </select>
              <form className="mt-2 flex gap-1.5" onSubmit={e => { e.preventDefault(); if (typed != null) lineUp(typed); }}>
                <input value={timeText} onChange={e => setTimeText(e.target.value)} placeholder="Time in this video, like 1:23" aria-label="Time in this video" className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-gray-50 px-2 py-1.5 text-xs outline-none focus:border-gray-400" />
                <button type="submit" disabled={typed == null} className="rounded-lg bg-gray-900 px-4 text-xs font-bold text-white disabled:opacity-40">Set</button>
              </form>
              <button onClick={() => lineUp(time)} className="mt-2 w-full rounded-lg bg-red-600 py-2 text-xs font-bold text-white hover:bg-red-700">It’s where I paused ({formatClockTenths(time)})</button>
              {start != null && (
                <button onClick={() => onSeek(moment.t - start)} className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-50 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-100">Jump to it to check</button>
              )}
            </>
          ) : <p className="text-xs text-gray-500">This game has no events to match yet.</p>}
          {start != null && moment && (
            <>
              <p className="mt-4 mb-1 text-[11px] font-bold text-gray-500">Fine-tune: move every event</p>
              <div className="flex gap-1.5">{nudge(1, '1 s earlier')}{nudge(0.2, '0.2 s earlier')}{nudge(-0.2, '0.2 s later')}{nudge(-1, '1 s later')}</div>
            </>
          )}
          {source === 'set' && <button onClick={() => onStart(null)} className="mt-3 text-xs font-bold text-red-600 hover:underline">Undo and work it out automatically</button>}
        </section>
      )}
    </div>
  );
}
