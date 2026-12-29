"use client";

import type { Editor } from "@tiptap/react";
import type { HocuspocusProvider } from "@hocuspocus/provider";
import type { LivePointer, LivePosition } from "@/lib/live-presentation";
import { FilmLive } from "./film-live";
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
import { cityNames, sceneCity } from "@/lib/travel-cities";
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
import { FilmVoice, useVoicePlayback } from "./film-voice";
import { FilmPrompter } from "./film-prompter";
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
  provider,
  nickname,
  title,
  editable,
  onClose,
}: {
  editor: Editor;
  draftKey: string;
  provider: HocuspocusProvider;
  nickname: string;
  title: string;
  editable: boolean;
  onClose: () => void;
}) {
  const [snapshot] = useState(() => createStoryboard(title, editor.getJSON()));
  const [original] = useState(() => initialProject(snapshot.scenes));
  const [localProject, setProject] = useState(original);
  const [broadcast, setBroadcast] = useState<FilmProject>();
  const [pointer, setPointer] = useState<LivePointer | null>(null);
  const [missingScene, setMissingScene] = useState(false);
  const previousTime = useRef(0);
  const following = !!broadcast;
  const project = broadcast ?? localProject;
  const { scenes, template, portrait, music, yaw } = project;
  const book = template === "book";
  const orbit = template !== "slide";
  const angleLimit = book ? 0.32 : Math.PI;
  const [images, setImages] = useState(
    () => new Map<string, HTMLImageElement>(),
  );
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [recording, setRecording] = useState(false);
  const [prompter, setPrompter] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [musicError, setMusicError] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const drag = useRef<{ x: number; angle: number } | null>(null);
  const modal = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof makePlayer> | null>(null);
  const started = useRef(0);
  const { duration, starts } = timeline(scenes);
  const { index, offset, progress } = frameAt(scenes, time);
  const current = scenes[index];
  // Hold at the end of the current clip until the host picks the next one.
  // Their local draft order may differ from the source document.
  const playUntil = following
    ? starts[index] + current.duration - 0.001
    : duration;
  const voiceError = useVoicePlayback(current.voice, playing, offset);
  useEffect(() => {
    audio.current!.volume = current.voice ? 0.22 : 1;
  }, [current.voice]);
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
        playUntil,
        Math.max(0, (now - started.current) / 1000),
      );
      setTime(Math.floor(seconds * 30) / 30);
      if (seconds >= playUntil) setPlaying(false);
      else request = requestAnimationFrame(frame);
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, [playing, playUntil]);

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
  function togglePlayback(now: number) {
    if (!playing) {
      const offset =
        time >= duration
          ? 0
          : current.voice && time === starts[index] + cue(project, index)
            ? starts[index]
            : time;
      started.current = now - offset * 1000;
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
    if (recording || following) return;
    if (i >= 0 && i < scenes.length) jump(starts[i] + cue(project, i));
  }
  function cue(next: FilmProject, i: number) {
    if (i === 0) return 0;
    if (
      next.transition === "auto" &&
      (next.template === "gallery" || next.template === "globe")
    )
      return next.scenes[i].duration * 0.41;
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

  function follow(position: LivePosition) {
    const next = initialProject(snapshot.scenes);
    const clip = next.scenes[position.sourceIndex];
    if (!clip) {
      setPlaying(false);
      setBroadcast({ ...next, music: false });
      setTime(0);
      setMissingScene(true);
      return;
    }
    setMissingScene(false);
    clip.duration = position.duration;
    next.music = false;
    next.template = position.template;
    next.portrait = !!position.portrait;
    next.yaw = position.yaw ?? 0;
    next.transition = position.transition ?? "auto";
    const at =
      timeline(next.scenes).starts[position.sourceIndex] +
      Math.min(clip.duration - 0.001, position.progress * clip.duration);
    started.current = performance.now() - at * 1000;
    setBroadcast(next);
    setTime(at);
    setPlaying(position.playing);
  }

  return (
    <dialog
      ref={modal}
      className={expanded ? "film film-expanded" : "film"}
      aria-label="文档演示"
      onCancel={(event) => {
        event.preventDefault();
        if (event.target !== modal.current) return;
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
        <FilmLive
          provider={provider}
          nickname={nickname}
          editable={editable}
          disabled={recording}
          position={{
            sourceIndex: current.sourceIndex,
            progress,
            playing,
            template,
            duration: current.duration,
            portrait,
            yaw,
            transition: project.transition,
          }}
          onFollow={follow}
          onPointer={setPointer}
          onFollowingChange={(active) => {
            if (active) previousTime.current = time;
            else {
              setBroadcast(undefined);
              setPlaying(false);
              setTime(previousTime.current);
              setMissingScene(false);
            }
          }}
          onControl={(action) => {
            if (prompter || modal.current?.querySelector("dialog[open]"))
              return;
            if (action === "toggle") togglePlayback(performance.now());
            else selectScene(index + (action === "next" ? 1 : -1));
          }}
        />
        <button
          type="button"
          aria-label="背景配乐"
          disabled={following || recording}
          aria-pressed={music}
          title={music ? "关闭配乐" : "开启配乐"}
          onClick={() => {
            if (!music && playing) playMusic(time);
            update({ music: !music });
          }}
        >
          {music ? <Volume2 size={18} /> : <VolumeX size={18} />}
        </button>
        {editable && !following ? (
          <FilmExport
            disabled={recording}
            voices={scenes.flatMap((scene, i) =>
              scene.voice
                ? [
                    {
                      start: starts[i],
                      duration: scene.duration,
                      blob: scene.voice,
                    },
                  ]
                : [],
            )}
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
        <section
          className="film-preview"
          aria-label="画面预览"
          inert={recording}
        >
          <div className="film-tools" inert={following}>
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
              className={orbit && !following ? "film-orbit" : undefined}
              onPointerDown={(e) => {
                if (!orbit || following) return;
                drag.current = { x: e.clientX, angle: yaw };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!orbit || !drag.current) return;
                const delta =
                  (e.clientX - drag.current.x) / e.currentTarget.clientWidth;
                update({
                  yaw: Math.max(
                    -angleLimit,
                    Math.min(
                      angleLimit,
                      drag.current.angle +
                        delta * (book ? 1.5 : template === "gallery" ? -5 : 5),
                    ),
                  ),
                });
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
            />
            {pointer && (
              <div className="film-laser-area" aria-hidden="true">
                <span
                  style={{
                    left: pointer.x * 100 + "%",
                    top: pointer.y * 100 + "%",
                  }}
                />
              </div>
            )}
          </div>
          <div className="film-transport">
            <button
              type="button"
              aria-label="上一幕"
              disabled={following || index === 0}
              onClick={() => selectScene(index - 1)}
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              className="film-play"
              aria-label={playing ? "暂停演示" : "播放演示"}
              disabled={following}
              onClick={(event) => togglePlayback(event.timeStamp)}
            >
              {playing ? <Pause size={17} /> : <Play size={17} />}
            </button>
            <button
              type="button"
              aria-label="下一幕"
              disabled={following || index === scenes.length - 1}
              onClick={() => selectScene(index + 1)}
            >
              <ChevronRight size={20} />
            </button>
            <span>{clock(time)}</span>
            <input
              type="range"
              aria-label="播放进度"
              disabled={following}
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
          {!expanded && !following && (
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
          <div className="film-scenes" inert={recording || following}>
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
          {following && (
            <p role="status">
              {missingScene
                ? "本机没有主讲人正在展示的分镜，请同步原文后重新打开。"
                : "正在跟随主讲人，显示本机原文。退出跟随后会恢复自己的分镜。"}
            </p>
          )}
          {editable && !following ? (
            <>
              <div inert={recording}>
                <ClipControls
                  project={project}
                  index={index}
                  duration={duration}
                  onMove={move}
                  onChange={arrange}
                />
                {template === "globe" && (
                  <div className="film-edit-row film-caption">
                    <label>
                      本幕地点
                      <select
                        aria-label="本幕地点"
                        value={current.city ?? "auto"}
                        onChange={(e) =>
                          edit({
                            city:
                              e.target.value === "auto"
                                ? undefined
                                : e.target.value,
                          })
                        }
                      >
                        <option value="auto">
                          自动 ·{" "}
                          {sceneCity({ ...current, city: undefined }) ||
                            "未匹配"}
                        </option>
                        <option value="">不标记</option>
                        {cityNames.map((city) => (
                          <option key={city}>{city}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
                <div className="film-edit-row film-caption">
                  <label>
                    字幕
                    <select
                      aria-label="全片字幕"
                      value={project.captions}
                      onChange={(e) =>
                        update({
                          captions: e.target.value as FilmProject["captions"],
                        })
                      }
                    >
                      <option value="none">原版排版</option>
                      <option value="highlight">逐字高亮</option>
                      <option value="type">打字机</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setPrompter(
                        editor.getText({ blockSeparator: "\n\n" }).trim() ||
                          snapshot.label,
                      );
                    }}
                  >
                    全文提词器
                  </button>
                </div>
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
              </div>
              <FilmVoice
                key={current.sourceIndex}
                voice={current.voice}
                duration={current.duration}
                playing={playing}
                onRecording={setRecording}
                onChange={(voice) => edit({ voice })}
              />
              {voiceError && <p role="alert">{voiceError}</p>}
              <div inert={recording}>
                <FilmDraft
                  key={draftKey}
                  draftKey={draftKey}
                  original={original}
                  project={project}
                  onLoad={(draft) => {
                    setProject(draft);
                    jump(0);
                  }}
                />
              </div>
            </>
          ) : (
            <p>{current.subtitle}</p>
          )}
          {book ? (
            <p>
              左右拖动画面可转动立体书。山景模板使用文字节选，其他模板可展示文档图片。
            </p>
          ) : null}
          {template === "gallery" && (
            <p>左右拖动可环顾展厅。播放时镜头会依次转向每幕的画框。</p>
          )}
          {template === "globe" && (
            <p>
              左右拖动可旋转地球。相邻两幕都标有城市时，播放会展示飞行路线。
            </p>
          )}
          {orbit && yaw !== 0 && !following && (
            <button type="button" onClick={() => update({ yaw: 0 })}>
              恢复视角
            </button>
          )}
          {musicError ? (
            <p role="status">背景配乐暂时无法播放，已关闭配乐。</p>
          ) : null}
          {!book &&
          current.imageUrl &&
          !images.get(current.imageUrl)?.naturalWidth ? (
            <p role="status">
              {images.has(current.imageUrl)
                ? "图片未能载入，将继续展示本幕其他内容。"
                : "正在载入图片…"}
            </p>
          ) : null}
        </section>
      </div>
      {prompter && (
        <FilmPrompter text={prompter} onClose={() => setPrompter("")} />
      )}
    </dialog>
  );
}
