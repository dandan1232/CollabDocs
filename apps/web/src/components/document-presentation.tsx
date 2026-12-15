"use client";

import type { Editor } from "@tiptap/react";
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Pause,
  Play,
  Presentation,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { makePlayer } from "@/lib/film-player";
import {
  initialProject,
  frameAt,
  timeline,
  templates,
  moveClip,
  type FilmProject,
  type Template,
} from "@/lib/film-project";
import { createStoryboard, MAX_SCENES } from "@/lib/storyboard";

import { FilmExport } from "./film-export";
import { FilmDraft, FilmTimeline, ClipControls } from "./film-timeline";
import "./document-presentation.css";

const MUSIC = "/paper-weekend.mp3";

function clock(seconds: number) {
  return [Math.floor(seconds / 60), Math.floor(seconds % 60)]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

export default function DocumentPresentation({
  editor,
  draftKey,
  title,
  editable,
  onClose,
}: {
  editor: Editor;
  draftKey: string;
  title: string;
  editable: boolean;
  onClose: () => void;
}) {
  const [snapshot] = useState(() => createStoryboard(title, editor.getJSON()));
  const [project, setProject] = useState(() => initialProject(snapshot.scenes));
  const { scenes, template, portrait, music, yaw } = project;
  const book = template === "book";
  const [images, setImages] = useState(
    () => new Map<string, HTMLImageElement>(),
  );
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [musicError, setMusicError] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof makePlayer> | null>(null);
  const started = useRef(0);
  const { duration, starts } = timeline(scenes);
  const { index } = frameAt(scenes, time);
  const current = scenes[index];
  const imageKey = scenes
    .map((s) => s.imageUrl)
    .filter(Boolean)
    .sort()
    .join(",");

  useEffect(() => {
    const selected = modal.current?.querySelector<HTMLButtonElement>(
      '[aria-current="step"]',
    );
    const list = selected?.parentElement;
    if (!selected || !list) return;
    const item = selected.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (item.bottom > bounds.bottom)
      list.scrollTop += item.bottom - bounds.bottom;
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
  }, [index, expanded]);

  useEffect(() => {
    const dialog = modal.current!;
    dialog.showModal();
    const track = audio.current!;
    return () => {
      track.pause();
      dialog.close();
    };
  }, []);

  useEffect(() => {
    let closed = false;
    const urls = new Set(imageKey.split(","));
    for (const url of urls) {
      if (!url) continue;
      const img = new Image();
      const update = () => {
        if (!closed) setImages((map) => new Map(map).set(url, img));
      };
      img.onload = update;
      img.onerror = update;
      img.src = url;
    }
    return () => {
      closed = true;
    };
  }, [imageKey]);

  useEffect(() => {
    renderer.current = makePlayer(canvas.current!, template);
  }, [template]);

  useEffect(() => {
    renderer.current?.(time, project, snapshot.label, images);
  }, [time, project, snapshot, images]);

  useEffect(() => {
    if (!playing || !music) audio.current?.pause();
  }, [playing, music]);

  useEffect(() => {
    if (!playing) return;
    let request: number;
    const frame = (now: number) => {
      const seconds = Math.min(
        duration,
        Math.max(0, (now - started.current) / 1000),
      );
      setTime(Math.floor(seconds * 30) / 30);
      if (seconds >= duration) setPlaying(false);
      else request = requestAnimationFrame(frame);
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, [playing, duration]);

  function playMusic(seconds: number) {
    const track = audio.current!;
    setMusicError(false);
    track.currentTime = seconds % 15;
    void track.play().catch((error) => {
      if (error.name !== "AbortError") {
        update({ music: false });
        setMusicError(true);
      }
    });
  }
  function togglePlayback() {
    if (!playing) {
      const offset = time >= duration ? 0 : time;
      started.current = performance.now() - offset * 1000;
      setTime(offset);
      if (music) playMusic(offset);
    }
    setPlaying(!playing);
  }
  function jump(to: number) {
    setPlaying(false);
    setTime(Math.max(0, Math.min(duration, to)));
  }
  function selectScene(i: number) {
    if (i >= 0 && i < scenes.length) jump(starts[i] + cue(project, i));
  }
  function cue(next: FilmProject, i: number) {
    if (i === 0) return 0;
    if (next.transition === "fade") return 0.45;
    return next.template === "book" && next.transition === "auto"
      ? next.scenes[i].duration * 0.2
      : 0;
  }
  function update(patch: Partial<FilmProject>) {
    setProject((prev) => ({ ...prev, ...patch }));
  }
  function edit(patch: Partial<typeof current>) {
    update({
      scenes: scenes.map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    });
  }
  function arrange(patch: Partial<FilmProject>, target = index) {
    const next = { ...project, ...patch };
    setProject(next);
    jump(timeline(next.scenes).starts[target] + cue(next, target));
  }
  function move(from: number, to: number) {
    arrange({ scenes: moveClip(scenes, from, to) }, to);
  }

  return (
    <dialog
      ref={modal}
      className={expanded ? "film film-expanded" : "film"}
      aria-label="文档演示"
      onCancel={(event) => {
        event.preventDefault();
        if (expanded) setExpanded(false);
        else onClose();
      }}
      onKeyDown={(event) => {
        if (
          event.target instanceof HTMLInputElement ||
          event.target instanceof HTMLSelectElement ||
          event.target instanceof HTMLTextAreaElement
        )
          return;
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          selectScene(index + (event.key === "ArrowRight" ? 1 : -1));
        }
      }}
    >
      <header className="film-top">
        <Presentation size={19} />
        <strong>文档演示</strong>
        <span className="film-label">{snapshot.label}</span>
        <audio ref={audio} preload="none" loop src={MUSIC} />
        <button
          type="button"
          aria-label="背景配乐"
          aria-pressed={music}
          title={music ? "关闭配乐" : "开启配乐"}
          onClick={() => {
            if (!music && playing) playMusic(time);
            update({ music: !music });
          }}
        >
          {music ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
        {editable ? (
          <FilmExport
            title={snapshot.label}
            duration={duration}
            portrait={portrait}
            musicUrl={music ? MUSIC : undefined}
            loading={
              !book &&
              scenes.some(
                (scene) => scene.imageUrl && !images.has(scene.imageUrl),
              )
            }
            prepare={(output) => {
              setPlaying(false);
              audio.current?.pause();
              const render = makePlayer(output, template);
              return (seconds) =>
                render(seconds, project, snapshot.label, images);
            }}
          />
        ) : null}
        <button type="button" aria-label="关闭演示" onClick={onClose}>
          <X size={19} />
        </button>
      </header>
      <div className="film-body">
        <section className="film-preview" aria-label="画面预览">
          <div className="film-tools">
            <div className="film-tabs" role="group" aria-label="演示模板">
              {(Object.keys(templates) as Template[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={template === key}
                  onClick={() => arrange({ template: key, yaw: 0 })}
                >
                  {templates[key]}
                </button>
              ))}
            </div>
            <div className="film-tabs">
              <button
                type="button"
                aria-pressed={!portrait}
                onClick={() => update({ portrait: false })}
              >
                横屏 16:9
              </button>
              <button
                type="button"
                aria-pressed={portrait}
                onClick={() => update({ portrait: true })}
              >
                竖屏 9:16
              </button>
            </div>
          </div>
          <div className={portrait ? "film-stage film-portrait" : "film-stage"}>
            <canvas
              ref={canvas}
              width={portrait ? 900 : 1600}
              height={portrait ? 1600 : 900}
              role="img"
              aria-label={current.title + " " + current.subtitle}
              className={book ? "film-orbit" : undefined}
              onPointerDown={(e) => {
                if (!book) return;
                drag.current = { x: e.clientX, angle: yaw };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!book || !drag.current) return;
                const delta =
                  (e.clientX - drag.current.x) / e.currentTarget.clientWidth;
                update({
                  yaw: Math.max(
                    -0.32,
                    Math.min(0.32, drag.current.angle + delta * 1.5),
                  ),
                });
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
            />
          </div>
          <div className="film-transport">
            <button
              type="button"
              aria-label="上一幕"
              disabled={index === 0}
              onClick={() => selectScene(index - 1)}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              className="film-play"
              aria-label={playing ? "暂停演示" : "播放演示"}
              onClick={togglePlayback}
            >
              {playing ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <button
              type="button"
              aria-label="下一幕"
              disabled={index === scenes.length - 1}
              onClick={() => selectScene(index + 1)}
            >
              <ChevronRight size={20} />
            </button>
            <span>{clock(time)}</span>
            <input
              type="range"
              aria-label="播放进度"
              min={0}
              max={duration}
              step={0.1}
              value={time}
              onChange={(event) => jump(event.target.valueAsNumber)}
            />
            <span>{clock(duration)}</span>
            <button
              type="button"
              aria-label={expanded ? "退出放映" : "放大演示"}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>
          </div>
          {!expanded && (
            <FilmTimeline
              project={project}
              index={index}
              editable={editable}
              onSelect={selectScene}
              onMove={move}
            />
          )}
        </section>
        <section className="film-script" aria-label="分镜文稿">
          <div className="film-tools">
            <strong>分镜文稿</strong>
            <span>
              {scenes.length} 幕 · {duration} 秒
            </span>
          </div>
          <div className="film-scenes">
            {scenes.map((scene, i) => (
              <button
                type="button"
                key={scene.sourceIndex}
                aria-current={index === i ? "step" : undefined}
                onClick={() => selectScene(i)}
              >
                <b>{String(i + 1).padStart(2, "0")}</b>
                <span>{scene.title || "无标题"}</span>
                <small>{clock(starts[i])}</small>
              </button>
            ))}
          </div>
          {snapshot.limited ? <p>长文仅选取前 {MAX_SCENES} 幕。</p> : null}
          {editable ? (
            <>
              <ClipControls
                project={project}
                index={index}
                duration={duration}
                onMove={move}
                onChange={arrange}
              />
              <label>
                第 {index + 1} 幕标题
                <input
                  maxLength={18}
                  value={current.title}
                  onFocus={() => setPlaying(false)}
                  onChange={(e) => edit({ title: e.target.value })}
                />
              </label>
              <label>
                正文节选
                <textarea
                  rows={3}
                  maxLength={60}
                  value={current.subtitle}
                  onFocus={() => setPlaying(false)}
                  onChange={(e) => edit({ subtitle: e.target.value })}
                />
              </label>
              <FilmDraft
                draftKey={draftKey}
                project={project}
                onLoad={(draft) => {
                  setProject(draft);
                  jump(0);
                }}
              />
            </>
          ) : (
            <p>{current.subtitle}</p>
          )}
          {book ? (
            <p>
              左右拖动画面可转动立体书。山景模板使用文字节选，图片请切到图文查看。
            </p>
          ) : null}
          {musicError ? (
            <p role="status">配乐无法播放，已切换到静音。</p>
          ) : null}
          {!book &&
          current.imageUrl &&
          !images.get(current.imageUrl)?.naturalWidth ? (
            <p role="status">
              {images.has(current.imageUrl)
                ? "图片未能载入，已使用默认插画。"
                : "正在载入图片…"}
            </p>
          ) : null}
        </section>
      </div>
    </dialog>
  );
}
