"use client";

import type { Editor } from "@tiptap/react";
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  List,
  Moon,
  Sun,
  Waves,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { storyChapters } from "@/lib/story-chapters";
import "./story-reader.css";

// Filtered noise rises and falls gently with the tide. The audio device is
// only opened in response to the reader pressing the waves button.
function WavesButton() {
  const audio = useRef<AudioContext | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState(false);
  useEffect(
    () => () => {
      void audio.current?.close();
    },
    [],
  );

  async function toggle() {
    if (audio.current) {
      void audio.current.close();
      audio.current = null;
      setActive(false);
      return;
    }
    setError(false);
    try {
      const context = new AudioContext();
      audio.current = context;
      const buffer = context.createBuffer(
        1,
        context.sampleRate * 5,
        context.sampleRate,
      );
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const surf = context.createBufferSource();
      surf.buffer = buffer;
      surf.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 1100;
      const volume = context.createGain();
      volume.gain.value = 0.14;
      const tide = context.createOscillator();
      tide.frequency.value = 0.12;
      const swell = context.createGain();
      swell.gain.value = 0.09;
      tide.connect(swell).connect(volume.gain);
      surf.connect(filter).connect(volume).connect(context.destination);
      surf.start();
      tide.start();
      setActive(true);
      await context.resume();
    } catch {
      void audio.current?.close();
      audio.current = null;
      setActive(false);
      setError(true);
    }
  }
  return (
    <>
      <button
        type="button"
        aria-pressed={active}
        aria-label="海浪声"
        title={active ? "关闭海浪声" : "开启海浪声"}
        onClick={() => void toggle()}
      >
        <Waves size={19} />
      </button>
      {error && (
        <span className="story-error" role="alert">
          无法播放海浪声，请检查浏览器声音设置。
        </span>
      )}
    </>
  );
}

export function StoryReader({
  editor,
  onClose,
}: {
  editor: Editor;
  onClose: () => void;
}) {
  const [chapters] = useState(() => storyChapters(editor.getJSON()));
  const [index, setIndex] = useState(0);
  const [trail, setTrail] = useState<{ index: number; scroll: number }[]>([]);
  const [size, setSize] = useState(20);
  const [night, setNight] = useState(
    () => document.documentElement.dataset.theme === "dark",
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const page = useRef<HTMLElement>(null);
  const chapter = chapters[index];
  const previous = trail.at(-1);
  useEffect(() => {
    const reader = dialog.current!;
    reader.showModal();
    page.current?.focus();
    return () => reader.close();
  }, []);

  function turn(to: number, scroll = 0) {
    if (to < 0 || to >= chapters.length) return;
    setIndex(to);
    requestAnimationFrame(() => {
      if (!page.current) return;
      page.current.scrollTop = scroll;
      page.current.focus({ preventScroll: true });
    });
  }
  function follow(to: number) {
    const scroll = page.current?.scrollTop ?? 0;
    setTrail([...trail, { index, scroll }]);
    turn(to);
  }

  return (
    <dialog
      ref={dialog}
      className="story-reader"
      aria-label="沉浸阅读"
      data-night={night}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        if (
          event.target instanceof HTMLSelectElement ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          turn(index + (event.key === "ArrowLeft" ? -1 : 1));
        }
      }}
    >
      <header className="story-tools">
        <strong>
          <BookOpen size={20} />
          <span>沉浸阅读</span>
        </strong>
        <button
          type="button"
          aria-label="减小字号"
          title="减小字号"
          disabled={size <= 16}
          onClick={() => setSize(size - 2)}
        >
          A−
        </button>
        <button
          type="button"
          aria-label="增大字号"
          title="增大字号"
          disabled={size >= 32}
          onClick={() => setSize(size + 2)}
        >
          A+
        </button>
        <WavesButton />
        <button
          type="button"
          aria-label={night ? "白天模式" : "夜间模式"}
          title={night ? "白天模式" : "夜间模式"}
          onClick={() => setNight(!night)}
        >
          {night ? <Sun size={18} /> : <Moon size={18} />}
        </button>
        <button
          type="button"
          aria-label="关闭阅读"
          title="关闭阅读"
          onClick={onClose}
        >
          <X size={20} />
        </button>
      </header>
      <section
        className="story-page"
        ref={page}
        tabIndex={-1}
        aria-label={chapter.title}
      >
        <article key={index} style={{ fontSize: size }}>
          <div className="story-number">
            第 {index + 1} 章
            {previous && (
              <button
                type="button"
                onClick={() => {
                  setTrail(trail.slice(0, -1));
                  turn(previous.index, previous.scroll);
                }}
              >
                <CornerUpLeft size={15} />
                返回上次选择
              </button>
            )}
          </div>
          <h1 aria-live="polite">{chapter.title}</h1>
          {chapter.lines.length ? (
            chapter.lines.map((line, row) => (
              <p key={row}>
                {line.map(({ text, target }, i) =>
                  target === undefined ? (
                    text
                  ) : (
                    <button
                      key={i}
                      type="button"
                      className={
                        line.length === 1 ? "story-choice" : "story-anchor"
                      }
                      onClick={() => follow(target)}
                    >
                      {text}
                      {line.length === 1 && <ArrowRight size={18} />}
                    </button>
                  ),
                )}
              </p>
            ))
          ) : (
            <p className="story-empty">还没有正文。</p>
          )}
          <details>
            <summary>如何添加分支？</summary>
            在文档里把“森林”设为标题，再在其他章节单独写一行“【去森林】→
            森林”。已有指向“#森林”的文内链接也能跳转。改完后重新打开阅读即可。
          </details>
        </article>
      </section>
      <nav aria-label="章节导航">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => turn(index - 1)}
        >
          <ChevronLeft size={16} />
          上一章
        </button>
        <label>
          <List size={16} />
          {index + 1} / {chapters.length}
          <select
            aria-label="章节目录"
            value={index}
            onChange={(event) => turn(Number(event.target.value))}
          >
            {chapters.map((item, i) => (
              <option key={i} value={i}>
                {i + 1} · {item.title}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={index + 1 === chapters.length}
          onClick={() => turn(index + 1)}
        >
          下一章
          <ChevronRight size={16} />
        </button>
      </nav>
    </dialog>
  );
}

export default StoryReader;
