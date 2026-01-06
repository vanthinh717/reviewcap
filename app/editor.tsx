"use client";
import React, { useState, useRef, useEffect, useCallback } from 'react';
import WaveSurfer from 'wavesurfer.js';
import {
  Play, Pause, Layout, ArrowUp, ArrowDown, ArrowLeft, ArrowRight,
  Scan, Image as ImageIcon, Music, FileText, Loader2, Download,
  Settings, Monitor, Hash, Type, Move, ZoomIn
} from 'lucide-react';
import type { FFmpeg } from '@ffmpeg/ffmpeg';

// --- HELPERS ---
const parseCustomSRT = (content: string) => {
  const clean = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const lines = clean.split('\n');
  const items: TimelineItem[] = [];
  const timeArrowRegex = /(\d{1,2}:\d{2}:\d{2}[,.]\d+)\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d+)/;
  const compactRegex = /(\d{1,2}:\d{2}:\d{2}[,.]\d+)\s*-\s*(\d{1,2}:\d{2}:\d{2}[,.]\d+)\s*\|\s*(.*)/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    // Check arrow format
    const arrowMatch = line.match(timeArrowRegex);
    if (arrowMatch) {
      const start = parseTime(arrowMatch[1]);
      const end = parseTime(arrowMatch[2]);
      let j = i + 1; let id = '';
      while (j < lines.length) {
        const n = lines[j].trim();
        if (n && !n.match(timeArrowRegex) && !n.match(compactRegex)) { id = n; i = j; break; }
        j++;
      }
      if (id && !isNaN(start) && !isNaN(end)) items.push({ start, end, id });
      continue;
    }

    // Check compact format
    const compactMatch = line.match(compactRegex);
    if (compactMatch) {
      const start = parseTime(compactMatch[1]);
      const end = parseTime(compactMatch[2]);
      const id = compactMatch[3].trim();
      if (!isNaN(start) && !isNaN(end)) items.push({ start, end, id });
    }
  }
  return items.sort((a, b) => a.start - b.start);
};

const parseTime = (timeStr: string) => {
  const clean = timeStr.replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return NaN;
};

interface TimelineItem {
  start: number;
  end: number;
  id: string;
}

const RESOLUTIONS: Record<string, { w: number, h: number }> = {
  "16:9": { w: 1280, h: 720 },
  "9:16": { w: 720, h: 1280 },
  "4:3": { w: 960, h: 720 },
  "1:1": { w: 720, h: 720 },
};

export default function MangaVideoEditor() {
  const [mounted, setMounted] = useState(false);

  // State
  const [imagesMap, setImagesMap] = useState<Record<string, string>>({});
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);

  const [isPlayingResult, setIsPlayingResult] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState(0);

  const [currentTimeUI, setCurrentTimeUI] = useState(0);

  // Settings State
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [globalZoom, setGlobalZoom] = useState(110);
  const [globalPos, setGlobalPos] = useState({ x: 0, y: 0 });

  const [bgMode, setBgMode] = useState<'blur' | 'color' | 'none'>('blur');
  const [blurIntensity, setBlurIntensity] = useState(30);
  const [globalBgColor, setGlobalBgColor] = useState('#000000');

  // Refs for loop
  const settingsRef = useRef({
    aspectRatio, globalZoom, globalPos, bgMode, blurIntensity, globalBgColor, timeline
  });

  useEffect(() => {
    settingsRef.current = { aspectRatio, globalZoom, globalPos, bgMode, blurIntensity, globalBgColor, timeline };
  }, [aspectRatio, globalZoom, globalPos, bgMode, blurIntensity, globalBgColor, timeline]);

  const ffmpegRef = useRef<FFmpeg | null>(null);
  const waveformContainerRef = useRef<HTMLDivElement>(null);
  const wavesurferRef = useRef<WaveSurfer | null>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedImagesRef = useRef<Record<string, HTMLImageElement>>({});

  useEffect(() => { setMounted(true); }, []);

  // --- PRELOAD IMAGES ---
  useEffect(() => {
    Object.entries(imagesMap).forEach(([key, url]) => {
      if (!loadedImagesRef.current[key]) {
        const img = new Image();
        img.src = url;
        loadedImagesRef.current[key] = img;
      }
    });
  }, [imagesMap]);

  // --- WAVESURFER INIT ---
  useEffect(() => {
    if (!mounted || !waveformContainerRef.current) return;

    // Destroy
    if (wavesurferRef.current) {
      wavesurferRef.current.destroy();
      wavesurferRef.current = null;
    }

    const ws = WaveSurfer.create({
      container: waveformContainerRef.current,
      waveColor: '#3b82f6',
      progressColor: '#60a5fa',
      cursorColor: 'transparent', // We use custom playhead, but interacting sends cursor here
      barWidth: 2,
      height: 60,
      normalize: true,
      minPxPerSec: 50,
      fillParent: true,
      interact: true, // MUST BE TRUE
      autoScroll: true,
      mediaControls: false,
    });

    ws.on('play', () => setIsPlayingResult(true));
    ws.on('pause', () => setIsPlayingResult(false));
    ws.on('finish', () => setIsPlayingResult(false));

    // UI Update Sync
    ws.on('timeupdate', (t) => {
      setCurrentTimeUI(t); // Updates numbers
      // Playhead visually updated in Loop for smoothness
    });

    wavesurferRef.current = ws;

    return () => {
      ws.destroy();
      wavesurferRef.current = null;
    };
  }, [mounted]);

  useEffect(() => {
    if (wavesurferRef.current && audioUrl) {
      wavesurferRef.current.load(audioUrl);
    }
  }, [audioUrl]);

  // --- DRAWING LOGIC ---
  const drawFrame = (ctx: CanvasRenderingContext2D, width: number, height: number, time: number, settings: any) => {
    ctx.fillStyle = 'black';
    ctx.fillRect(0, 0, width, height);

    const { timeline, globalZoom, globalPos, bgMode, blurIntensity, globalBgColor } = settings;
    const item = timeline.find((t: TimelineItem) => time >= t.start && time <= t.end);

    if (!item) return;

    const img = loadedImagesRef.current[item.id];
    if (!img || !img.complete || img.naturalWidth === 0) return;

    const duration = item.end - item.start;
    const elapsed = Math.max(0, time - item.start);
    const t = Math.min(elapsed / duration, 1);

    const zStart = 1.0;
    const zTarget = globalZoom / 100;
    const currentScale = zStart + (zTarget - zStart) * t;

    // BG
    if (bgMode === 'blur') {
      const scaleBg = Math.max(width / img.naturalWidth, height / img.naturalHeight);
      const bw = img.naturalWidth * scaleBg;
      const bh = img.naturalHeight * scaleBg;
      const bx = (width - bw) / 2;
      const by = (height - bh) / 2;
      ctx.save();
      ctx.filter = `blur(${blurIntensity}px) brightness(0.5)`;
      ctx.drawImage(img, bx, by, bw, bh);
      ctx.restore();
    } else if (bgMode === 'color') {
      ctx.fillStyle = globalBgColor;
      ctx.fillRect(0, 0, width, height);
    }

    // FG
    const scaleBase = Math.min(width / img.naturalWidth, height / img.naturalHeight);
    const finalScale = scaleBase * currentScale;

    const fw = img.naturalWidth * finalScale;
    const fh = img.naturalHeight * finalScale;

    const fx = (width - fw) / 2 + globalPos.x;
    const fy = (height - fh) / 2 + globalPos.y;

    ctx.imageSmoothingEnabled = true;

    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, fx, fy, fw, fh);
  };

  // --- LOOP ---
  useEffect(() => {
    if (!mounted) return;

    let frameId: number;
    const loop = () => {
      const ws = wavesurferRef.current;
      const t = ws ? ws.getCurrentTime() : 0;

      // Sync Playhead inside Loop for 60fps smoothness
      if (playheadRef.current && ws) {
        const dur = ws.getDuration();
        if (dur > 0) {
          const pct = (t / dur) * 100;
          playheadRef.current.style.left = `${pct}%`;
        }
      }

      if (canvasRef.current) {
        const settings = settingsRef.current;
        const canvas = canvasRef.current;
        const dims = RESOLUTIONS[settings.aspectRatio];
        if (canvas.width !== dims.w) canvas.width = dims.w;
        if (canvas.height !== dims.h) canvas.height = dims.h;

        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          drawFrame(ctx, canvas.width, canvas.height, t, settings);
        }
      }

      frameId = requestAnimationFrame(loop);
    };

    loop();
    return () => cancelAnimationFrame(frameId);
  }, [mounted]);

  // --- FFmpeg ---
  useEffect(() => {
    const loadFFmpeg = async () => {
      if (!mounted) return;
      try {
        const { FFmpeg } = await import('@ffmpeg/ffmpeg');
        const { toBlobURL } = await import('@ffmpeg/util');
        const ffmpeg = new FFmpeg();
        ffmpeg.on('log', ({ message }: { message: string }) => console.log(`[FFmpeg] ${message}`));
        const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
        await ffmpeg.load({
          coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
          wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        });
        ffmpegRef.current = ffmpeg;
        console.log("FFmpeg loaded");
      } catch (e) { console.error(e); }
    };
    loadFFmpeg();
  }, [mounted]);

  // --- INTERACTION HANDLERS ---
  const togglePlay = () => wavesurferRef.current?.playPause();

  // Manual Seek Handler on Container
  // This ensures that even if WaveSurfer drag is buggy, we force seek
  const handleTimelineClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!wavesurferRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const pct = x / rect.width;
    wavesurferRef.current.seekTo(pct);
  };

  const handleImagesUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const m: Record<string, string> = {};
      Array.from(e.target.files).forEach(f => {
        const key = f.name.replace(/\.[^/.]+$/, "");
        m[key] = URL.createObjectURL(f);
      });
      setImagesMap(prev => ({ ...prev, ...m }));
    }
  };

  const handleAudioUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      const url = URL.createObjectURL(f);
      setAudioFile(f);
      setAudioUrl(url);
    }
  };

  const handleSRTUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const content = ev.target?.result as string;
        try {
          const items = parseCustomSRT(content);
          setTimeline(items);
        } catch (err) { alert("Error parsing SRT!"); }
      };
      reader.readAsText(f);
    }
  };

  // --- EXPORT ---
  const renderVideo = async () => {
    if (!ffmpegRef.current?.loaded) { alert("FFmpeg Loading..."); return; }
    if (!audioFile || !timeline.length) { alert("Missing Assets!"); return; }

    setIsRendering(true);
    setRenderProgress(0);
    const ffmpeg = ffmpegRef.current;
    const { fetchFile } = await import('@ffmpeg/util');

    const settings = settingsRef.current;
    const dims = RESOLUTIONS[settings.aspectRatio];
    const FPS = 30;

    await ffmpeg.writeFile('audio.mp3', await fetchFile(audioFile));

    const renderCvs = document.createElement('canvas');
    renderCvs.width = dims.w;
    renderCvs.height = dims.h;
    const renderCtx = renderCvs.getContext('2d', { alpha: false });
    if (!renderCtx) { alert("Canvas Error"); setIsRendering(false); return; }

    let concatList = '';
    let totalItems = timeline.length;

    for (let i = 0; i < timeline.length; i++) {
      const item = timeline[i];
      const duration = item.end - item.start;
      const totalFrames = Math.ceil(duration * FPS);
      const img = loadedImagesRef.current[item.id];

      if (!img) { setRenderProgress(Math.round(((i + 1) / totalItems) * 90)); continue; }

      for (let f = 0; f < totalFrames; f++) {
        const time = item.start + (f / FPS);
        drawFrame(renderCtx, dims.w, dims.h, time, settings);

        const blob = await new Promise<Blob | null>(r => renderCvs.toBlob(r, 'image/jpeg', 0.95));
        if (blob) {
          const fname = `frame_${i}_${f.toString().padStart(5, '0')}.jpg`;
          await ffmpeg.writeFile(fname, await fetchFile(blob));
        }
      }

      const outName = `seg${i}.mp4`;
      await ffmpeg.exec([
        '-framerate', `${FPS}`,
        '-i', `frame_${i}_%05d.jpg`,
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'ultrafast',
        outName
      ]);

      for (let f = 0; f < totalFrames; f++) {
        const fname = `frame_${i}_${f.toString().padStart(5, '0')}.jpg`;
        try { await ffmpeg.deleteFile(fname); } catch (e) { }
      }

      concatList += `file '${outName}'\n`;
      setRenderProgress(Math.round(((i + 1) / totalItems) * 90));
    }

    await ffmpeg.writeFile('filelist.txt', concatList);
    await ffmpeg.exec(['-f', 'concat', '-safe', '0', '-i', 'filelist.txt', '-c', 'copy', 'video_only.mp4']);
    await ffmpeg.exec(['-i', 'video_only.mp4', '-i', 'audio.mp3', '-c:v', 'copy', '-c:a', 'aac', '-map', '0:v:0', '-map', '1:a:0', '-shortest', 'output.mp4']);

    setRenderProgress(100);
    const data = await ffmpeg.readFile('output.mp4');
    const blob = new Blob([data as any], { type: 'video/mp4' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'manga_review_stable.mp4';
    a.click();

    for (let i = 0; i < timeline.length; i++) { try { await ffmpeg.deleteFile(`seg${i}.mp4`); } catch (e) { } }
    try { await ffmpeg.deleteFile('video_only.mp4'); } catch (e) { }
    try { await ffmpeg.deleteFile('audio.mp3'); } catch (e) { }

    setIsRendering(false);
  };

  if (!mounted) return <div className="h-screen bg-[#09090b] text-white flex items-center justify-center">Loading Engine...</div>;

  return (
    <div className="flex flex-col h-screen bg-[#09090b] text-slate-300 font-sans overflow-hidden">
      <header className="h-14 border-b border-white/10 flex items-center justify-between px-6 bg-[#09090b] shrink-0 z-10">
        <div className="flex items-center gap-3">
          <div className="bg-blue-600 p-1.5 rounded-lg"><Layout size={18} className="text-white" /></div>
          <h1 className="font-bold text-sm tracking-widest text-white uppercase">Manga Engine <span className="text-blue-500 text-[10px]">STABLE IO</span></h1>
        </div>
        <div className="flex items-center gap-4">
          {isRendering && <span className="text-xs font-mono text-blue-400 animate-pulse">RENDERING: {renderProgress}%</span>}
          <button onClick={renderVideo} disabled={isRendering || !timeline.length} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white px-4 py-1.5 rounded-md text-xs font-bold transition-all disabled:opacity-50">
            {isRendering ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} EXPORT VIDEO
          </button>
        </div>
      </header>
      <div className="flex flex-1 overflow-hidden min-w-0">
        <aside className="w-80 bg-[#0c0c0e] border-r border-white/10 flex flex-col overflow-y-auto scrollbar-hide shrink-0">
          {/* ASSET ASIDE */}
          <div className="p-4 border-b border-white/5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2"><Hash size={12} /> Asset Pool</div>
            <div className="space-y-3">
              <div className="p-3 bg-white/5 rounded-lg border border-white/5 hover:border-blue-500/50 transition-colors group">
                <label className="text-[10px] font-bold text-slate-400 uppercase mb-2 block group-hover:text-blue-400 cursor-pointer"><ImageIcon size={12} className="inline mr-1" /> Images Folder</label>
                <input type="file" multiple onChange={handleImagesUpload} className="hidden" id="img-input" />
                <label htmlFor="img-input" className="block w-full text-[10px] text-slate-500 truncate cursor-pointer hover:underline">{Object.keys(imagesMap).length > 0 ? `${Object.keys(imagesMap).length} parsed` : 'Select images...'}</label>
              </div>
              <div className="p-3 bg-white/5 rounded-lg border border-white/5 hover:border-blue-500/50 transition-colors group">
                <label className="text-[10px] font-bold text-slate-400 uppercase mb-2 block group-hover:text-blue-400 cursor-pointer"><Music size={12} className="inline mr-1" /> Voice Audio</label>
                <input type="file" accept="audio/*" onChange={handleAudioUpload} className="hidden" id="audio-input" />
                <label htmlFor="audio-input" className="block w-full text-[10px] text-slate-500 truncate cursor-pointer hover:underline">{audioFile ? audioFile.name : 'Select audio...'}</label>
              </div>
              <div className="p-3 bg-white/5 rounded-lg border border-white/5 hover:border-blue-500/50 transition-colors group">
                <label className="text-[10px] font-bold text-slate-400 uppercase mb-2 block group-hover:text-blue-400 cursor-pointer"><FileText size={12} className="inline mr-1" /> SRT Timeline</label>
                <input type="file" accept=".srt,.txt" onChange={handleSRTUpload} className="hidden" id="srt-input" />
                <label htmlFor="srt-input" className="block w-full text-[10px] text-slate-500 truncate cursor-pointer hover:underline">{timeline.length > 0 ? `${timeline.length} clips` : 'Select SRT...'}</label>
              </div>
            </div>
          </div>
          {/* SETTINGS ASIDE */}
          <div className="p-4 space-y-5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-500 uppercase tracking-wider mb-2"><Settings size={12} /> Global Controls</div>
            <div className="space-y-2">
              <div className="flex justify-between"><label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-2"><ZoomIn size={12} /> Zoom Amount</label><span className="text-[10px] text-blue-500 font-bold">{globalZoom}%</span></div>
              <input type="range" min="100" max="150" step="1" value={globalZoom} onChange={e => setGlobalZoom(Number(e.target.value))} className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-blue-500" />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-2"><Move size={12} /> Global Offset</label>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" placeholder="X" value={globalPos.x} onChange={e => setGlobalPos(p => ({ ...p, x: Number(e.target.value) }))} className="bg-[#09090b] border border-white/10 text-white text-[10px] p-2 rounded focus:border-blue-500 outline-none" />
                <input type="number" placeholder="Y" value={globalPos.y} onChange={e => setGlobalPos(p => ({ ...p, y: Number(e.target.value) }))} className="bg-[#09090b] border border-white/10 text-white text-[10px] p-2 rounded focus:border-blue-500 outline-none" />
              </div>
            </div>
            <div className="space-y-2 pt-2 border-t border-white/5">
              <label className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-2"><Type size={12} /> Background</label>
              <div className="grid grid-cols-3 gap-1 mb-2">
                {['blur', 'color', 'none'].map(m => (
                  <button key={m} onClick={() => setBgMode(m as any)} className={`text-[10px] font-bold py-1.5 rounded border capitalize ${bgMode === m ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white/5 border-white/5 text-slate-500'}`}>{m}</button>
                ))}
              </div>
              {bgMode === 'blur' && <div className="grid grid-cols-4 gap-1">{[10, 30, 50, 100].map(v => <button key={v} onClick={() => setBlurIntensity(v)} className={`py-1 text-[9px] font-bold rounded border ${blurIntensity === v ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white/5 border-white/5 text-slate-500'}`}>{v}%</button>)}</div>}
              {bgMode === 'color' && <input type="color" value={globalBgColor} onChange={e => setGlobalBgColor(e.target.value)} className="w-full h-6 rounded cursor-pointer bg-transparent" />}
            </div>
          </div>
        </aside>
        <main className="flex-1 flex flex-col bg-[#050505] relative min-w-0">
          <div className="flex-1 flex items-center justify-center p-8 bg-[#050505] overflow-hidden relative">
            {/* PREVIEW CONTAINER */}
            <div className="relative shadow-2xl bg-black border border-white/10 overflow-hidden"
              style={{
                width: '100%',
                maxWidth: aspectRatio === '16:9' ? '800px' : aspectRatio === '9:16' ? '400px' : '600px',
                aspectRatio: aspectRatio.replace(':', '/')
              }}>
              <canvas ref={canvasRef} className="w-full h-full object-contain" />
            </div>
            {/* BOTTOM CONTROLS */}
            <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-4 bg-black/80 backdrop-blur border border-white/10 px-6 py-2 rounded-full z-20">
              <span className="text-xs font-mono text-blue-400 w-[70px] text-center">{(currentTimeUI / 60 >= 1 ? Math.floor(currentTimeUI / 60) : 0).toString().padStart(2, '0')}:{(currentTimeUI % 60).toFixed(2).padStart(5, '0')}</span>
              <button onClick={togglePlay} className="text-white hover:text-blue-500 transition-colors">{isPlayingResult ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}</button>
            </div>
          </div>
          {/* WAVEFORM TIMELINE */}
          <div className="h-48 bg-[#0c0c0e] border-t border-white/10 flex flex-col shrink-0 relative overflow-hidden">
            <div className="w-full h-[60px] bg-slate-900 relative border-b border-white/5 relative overflow-hidden" onClick={handleTimelineClick}>
              <div id="waveform-container" ref={waveformContainerRef} style={{ width: '100%', height: '100%', overflow: 'hidden' }} />
              <div ref={playheadRef} className="absolute top-0 bottom-0 w-[2px] bg-red-500 z-20 pointer-events-none transition-none shadow-[0_0_10px_red]" style={{ left: '0%' }}>
                <div className="absolute -top-1 -left-1.5 w-4 h-0 border-l-[6px] border-r-[6px] border-t-[8px] border-l-transparent border-r-transparent border-t-red-500"></div>
              </div>
            </div>
            <div className="flex-1 overflow-x-auto overflow-y-hidden custom-scrollbar relative px-4 py-2">
              <div className="flex h-12 relative min-w-full" style={{ width: '100%' }}>
                {timeline.length ? timeline.map((item, idx) => {
                  const totalDur = timeline[timeline.length - 1].end;
                  // Simple fallback if bad data
                  const widthPct = totalDur > 0 ? ((item.end - item.start) / totalDur) * 100 : 0;
                  return (
                    <div key={idx} className="h-full border-r border-black/50 bg-blue-900/20 hover:bg-blue-900/40 relative group overflow-hidden transition-colors" style={{ width: `${widthPct}%`, minWidth: '2px' }} title={item.id}>
                      <div className="absolute top-1 left-1 text-[8px] font-bold text-blue-300 truncate px-1 opacity-70 group-hover:opacity-100">{item.id}</div>
                    </div>
                  )
                }) : <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-700 font-bold tracking-widest uppercase">Waiting for SRT...</div>}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}