"use client";
import dynamic from 'next/dynamic';

/**
 * Sử dụng dynamic import với ssr: false để khắc phục lỗi 
 * "ffmpeg.wasm does not support nodejs" khi chạy trên Next.js.
 */
const VideoEditor = dynamic(() => import('./editor'), {
  ssr: false,
  loading: () => (
    <div className="h-screen bg-[#050505] flex flex-col items-center justify-center gap-4">
      <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
      <h2 className="text-blue-500 font-black tracking-widest text-sm uppercase">
        Đang khởi tạo hệ thống Render...
      </h2>
      <p className="text-slate-500 text-[10px]">Vui lòng chờ trong giây lát (Web V1)</p>
    </div>
  )
});

export default function Page() {
  return (
    <main className="h-screen w-full overflow-hidden">
      <VideoEditor />
    </main>
  );
}