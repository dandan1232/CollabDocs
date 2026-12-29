"use client";

import { ArrowLeft, ArrowRight, Save, FolderOpen } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { localFilm, MAX_SECONDS, type FilmProject } from "@/lib/film-project";

export function FilmTimeline({
  project,
  index,
  onSelect,
  onMove,
  editable,
}: {
  project: FilmProject;
  index: number;
  onSelect: (i: number) => void;
  onMove: (from: number, to: number) => void;
  editable: boolean;
}) {
  const [dragging, setDragging] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = track.current;
    const clip = strip?.children[index];
    if (!strip || !clip) return;
    const item = clip.getBoundingClientRect();
    const view = strip.getBoundingClientRect();
    if (item.right > view.right) strip.scrollLeft += item.right - view.right;
    if (item.left < view.left) strip.scrollLeft += item.left - view.left;
  }, [index]);
  return (
    <div
      ref={track}
      className="film-track"
      role="group"
      aria-label="分镜时间轴"
    >
      {project.scenes.map((scene, i) => (
        <button
          type="button"
          key={scene.sourceIndex}
          style={{ flexGrow: scene.duration }}
          aria-label={`第 ${i + 1} 幕，${scene.title}，${scene.duration} 秒`}
          aria-pressed={index === i}
          draggable={editable}
          onClick={() => onSelect(i)}
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", String(i));
            setDragging(i);
          }}
          onDragOver={(e) => {
            if (dragging !== null) e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (editable && dragging !== null) onMove(dragging, i);
            setDragging(null);
          }}
          onDragEnd={() => setDragging(null)}
        >
          <span>
            {i + 1} · {scene.duration}s
          </span>
        </button>
      ))}
    </div>
  );
}

export function ClipControls({
  project,
  index,
  duration,
  onMove,
  onChange,
}: {
  project: FilmProject;
  index: number;
  duration: number;
  onMove: (from: number, to: number) => void;
  onChange: (patch: Partial<FilmProject>) => void;
}) {
  const scene = project.scenes[index];
  const maximum = Math.min(15, MAX_SECONDS - duration + scene.duration);
  return (
    <>
      <div className="film-edit-row">
        <button
          type="button"
          aria-label="前移一幕"
          disabled={!index}
          onClick={() => onMove(index, index - 1)}
        >
          <ArrowLeft size={16} />
        </button>
        <button
          type="button"
          aria-label="后移一幕"
          disabled={index === project.scenes.length - 1}
          onClick={() => onMove(index, index + 1)}
        >
          <ArrowRight size={16} />
        </button>
        <label>
          时长
          <select
            aria-label="本幕时长"
            value={scene.duration}
            onChange={(e) =>
              onChange({
                scenes: project.scenes.map((item, i) =>
                  i === index
                    ? { ...item, duration: Number(e.target.value) }
                    : item,
                ),
              })
            }
          >
            {Array.from({ length: maximum - 1 }, (_, i) => (
              <option key={i} value={i + 2}>
                {i + 2} 秒
              </option>
            ))}
          </select>
        </label>
        <label>
          转场
          <select
            aria-label="全片转场"
            value={project.transition}
            onChange={(e) =>
              onChange({
                transition: e.target.value as FilmProject["transition"],
              })
            }
          >
            <option value="auto">默认</option>
            <option value="cut">直切</option>
            <option value="fade">淡入</option>
          </select>
        </label>
      </div>
      {duration === MAX_SECONDS ? (
        <p>全片最长 60 秒，每幕可设 2 至 15 秒。</p>
      ) : null}
    </>
  );
}

export function FilmDraft({
  draftKey,
  original,
  project,
  onLoad,
}: {
  draftKey: string;
  original: FilmProject;
  project: FilmProject;
  onLoad: (project: FilmProject) => void;
}) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(original);
  const current = useRef<FilmProject | null>(project);
  useLayoutEffect(() => {
    current.current = project;
    return () => {
      current.current = null;
    };
  }, [project]);

  async function handle(save: boolean) {
    setBusy(true);
    try {
      const draft = await localFilm(draftKey, save ? project : undefined);
      // Reading a recording can take time. Protect edits made during the read.
      const latest = current.current;
      if (!latest) return;
      if (save) {
        setSaved(project);
        setStatus("已保存到此浏览器");
      } else if (draft) {
        const { savedAt, ...next } = draft;
        if (latest !== saved) {
          const date = savedAt
            ? new Date(savedAt).toLocaleString("zh-CN")
            : "旧版草稿，保存时间未知";
          const voices = latest.scenes.filter((scene) => scene.voice).length;
          const confirmLoad = window.confirm(
            `载入本机草稿？\n保存时间：${date}\n草稿共 ${next.scenes.length} 幕。\n\n` +
              `当前 ${latest.scenes.length} 幕分镜、${voices} 段配音及播放设置将被替换，未保存的修改会丢失。取消可继续编辑。`,
          );
          if (!confirmLoad) {
            setStatus("已取消载入，当前改动尚未保存。");
            return;
          }
        }
        onLoad(next);
        setSaved(next);
        setStatus("已载入本机草稿");
      } else setStatus("此浏览器还没有保存过这篇文档的草稿。");
    } catch {
      setStatus(
        save
          ? "草稿保存失败，请检查浏览器存储权限与可用空间。"
          : "无法读取本机草稿，当前内容已保留。请检查浏览器存储权限或草稿格式。",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="film-draft">
      <button type="button" disabled={busy} onClick={() => void handle(true)}>
        <Save size={15} />
        保存草稿
      </button>
      <button type="button" disabled={busy} onClick={() => void handle(false)}>
        <FolderOpen size={15} />
        载入草稿
      </button>
      <span role="status">
        {saved !== project &&
        (!status || status.startsWith("已保存") || status.startsWith("已载入"))
          ? "改动尚未保存"
          : status || "草稿仅存此浏览器，不更改原文。"}
      </span>
    </div>
  );
}
