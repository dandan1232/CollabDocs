"use client";

import { useEffect, useRef, useState } from "react";
import { FlipHorizontal2, Pause, Play, RotateCcw, X } from "lucide-react";

export function FilmPrompter({
  text,
  onClose,
}: {
  text: string;
  onClose: () => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const copy = useRef<HTMLDivElement>(null);
  const [running, setRunning] = useState(false);
  const [size, setSize] = useState(40);
  const [speed, setSpeed] = useState(35);
  const [mirror, setMirror] = useState(false);
  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    if (!running) return;
    const area = copy.current!;
    let last = performance.now(),
      distance = 0,
      frame: number;
    function tick(now: number) {
      distance += (Math.min(100, Math.max(0, now - last)) * speed) / 1000;
      last = now;
      const step = Math.floor(distance);
      distance -= step;
      if (step) area.scrollTop += step;
      if (area.scrollTop + area.clientHeight >= area.scrollHeight - 1)
        setRunning(false);
      else frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running, speed]);
  return (
    <dialog
      className="film-prompter"
      ref={modal}
      aria-label="提词器"
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div
        ref={copy}
        tabIndex={0}
        className="film-prose"
        style={{ fontSize: size, transform: mirror ? "scaleX(-1)" : undefined }}
      >
        {text}
      </div>
      <footer>
        <button type="button" onClick={() => setRunning(!running)}>
          {running ? <Pause size={16} /> : <Play size={16} />}
          {running ? "暂停滚动" : "开始滚动"}
        </button>
        <button
          type="button"
          aria-label="回到开头"
          onClick={() => {
            setRunning(false);
            copy.current!.scrollTop = 0;
          }}
        >
          <RotateCcw size={17} />
        </button>
        <button
          type="button"
          aria-pressed={mirror}
          onClick={() => setMirror(!mirror)}
        >
          <FlipHorizontal2 size={16} />
          镜像
        </button>
        <label>
          字号
          <input
            type="range"
            min={22}
            max={80}
            value={size}
            onChange={(e) => setSize(e.target.valueAsNumber)}
          />
        </label>
        <label>
          速度
          <input
            type="range"
            min={10}
            max={130}
            value={speed}
            onChange={(e) => setSpeed(e.target.valueAsNumber)}
          />
        </label>
        <button type="button" aria-label="关闭提词器" onClick={onClose}>
          <X size={18} />
        </button>
      </footer>
    </dialog>
  );
}
