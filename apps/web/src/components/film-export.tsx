"use client";

import { Download, Film, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { canRecordFilm, recordFilm, type VoiceClip } from "@/lib/record-film";

type Output = {
  url: string;
  extension: "mp4" | "webm";
  size: number;
};

export function FilmExport({
  title,
  duration,
  portrait,
  musicUrl,
  voices,
  loading,
  disabled,
  prepare,
}: {
  title: string;
  duration: number;
  portrait: boolean;
  musicUrl?: string;
  voices?: VoiceClip[];
  loading: boolean;
  disabled?: boolean;
  prepare: (canvas: HTMLCanvasElement) => (seconds: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const task = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Output | null>(null);
  const [error, setError] = useState("");

  useEffect(() => () => task.current?.abort(), []);
  useEffect(() => {
    if (result) return () => URL.revokeObjectURL(result.url);
  }, [result]);

  function close() {
    task.current?.abort();
    task.current = null;
    dialog.current?.close();
    setResult(null);
  }

  async function start() {
    const controller = new AbortController();
    task.current = controller;
    setProgress(0);
    setError("");
    dialog.current?.showModal();
    try {
      if (!canRecordFilm())
        throw new Error(
          "此浏览器不支持本地视频导出。请使用新版 Chrome 或 Edge 打开文档。",
        );
      const canvas = document.createElement("canvas");
      canvas.width = portrait ? 900 : 1600;
      canvas.height = portrait ? 1600 : 900;
      const { blob, extension } = await recordFilm({
        canvas,
        duration,
        musicUrl,
        voices,
        signal: controller.signal,
        draw: prepare(canvas),
        onProgress: (fraction) => setProgress(Math.floor(fraction * 100)),
      });
      if (!controller.signal.aborted)
        setResult({
          url: URL.createObjectURL(blob),
          size: blob.size,
          extension,
        });
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(
          reason instanceof Error ? reason.message : "导出失败，请重试。",
        );
    }
  }

  const name = title.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, "_").slice(0, 72);
  return (
    <>
      <button
        type="button"
        className="film-generate"
        aria-haspopup="dialog"
        disabled={disabled || loading}
        onClick={() => void start()}
      >
        <Film size={16} />
        {loading ? "图片载入中" : "导出视频"}
      </button>
      <dialog
        className="film-output"
        ref={dialog}
        aria-label="视频导出"
        onKeyDown={(e) => e.stopPropagation()}
        onCancel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          close();
        }}
      >
        <div className="film-tools">
          <strong>
            {result ? "视频已生成" : error ? "导出未完成" : "正在本机生成视频"}
          </strong>
          <button type="button" aria-label="关闭导出" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {error ? (
          <p role="alert">{error}</p>
        ) : result ? (
          <>
            <video
              controls
              playsInline
              src={result.url}
              aria-label="导出视频预览"
            />
            <a href={result.url} download={name + "." + result.extension}>
              <Download size={16} />
              下载 {result.extension.toUpperCase()} ·{" "}
              {(result.size / 1024 / 1024).toFixed(1)} MB
            </a>
          </>
        ) : (
          <>
            <p>
              正在逐帧生成 {duration} 秒短片，请保持页面打开。视频不会上传。
            </p>
            <progress value={progress} max={100} aria-label="导出进度" />
            <div className="film-tools">
              <span>{progress === 100 ? "正在合成视频…" : progress + "%"}</span>
              <button type="button" onClick={close}>
                取消导出
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
