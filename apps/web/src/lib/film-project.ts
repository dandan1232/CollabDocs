import { z } from "zod";

import { controlledAssetPattern } from "./controlled-asset";
import { MAX_SCENES, SCENE_SECONDS, type Scene } from "./storyboard";

export const MAX_SECONDS = 60;
export const templates = {
  slide: "图文",
  book: "3D 立体书",
  gallery: "3D 展厅",
  globe: "旅行地球",
} as const;
export type Template = keyof typeof templates;

const clipSchema = z.object({
  sourceIndex: z
    .number()
    .int()
    .min(0)
    .max(MAX_SCENES - 1),
  title: z.string().max(36),
  subtitle: z.string().max(120),
  imageUrl: z.string().regex(controlledAssetPattern).optional(),
  city: z.string().max(24).optional(),
  duration: z.number().int().min(2).max(15),
  voice: z
    .instanceof(Blob)
    .refine(
      (clip) =>
        clip.size > 0 &&
        clip.size <= 8 * 1024 * 1024 &&
        clip.type.startsWith("audio/"),
    )
    .optional(),
});
export type Clip = z.infer<typeof clipSchema>;
export const projectSchema = z.object({
  scenes: z
    .array(clipSchema)
    .min(1)
    .max(MAX_SCENES)
    .refine(
      (items) =>
        timeline(items).duration <= MAX_SECONDS &&
        new Set(items.map((item) => item.sourceIndex)).size === items.length,
    ),
  template: z.enum(["slide", "book", "gallery", "globe"]),
  portrait: z.boolean(),
  music: z.boolean(),
  yaw: z.number().min(-Math.PI).max(Math.PI),
  transition: z.enum(["auto", "cut", "fade"]),
  captions: z.enum(["none", "highlight", "type"]).default("none"),
});
export type FilmProject = z.infer<typeof projectSchema>;

export function initialProject(scenes: Scene[]): FilmProject {
  return {
    scenes: scenes.map((scene, sourceIndex) => ({
      ...scene,
      sourceIndex,
      duration: SCENE_SECONDS,
    })),
    template: "slide",
    portrait: false,
    music: true,
    yaw: 0,
    transition: "auto",
    captions: "none",
  };
}

export function timeline(scenes: Clip[]) {
  let duration = 0;
  const starts = scenes.map((scene) => {
    const start = duration;
    duration += scene.duration;
    return start;
  });
  return { starts, duration };
}

export function frameAt(scenes: Clip[], seconds: number) {
  const { starts, duration } = timeline(scenes);
  const time = Math.max(0, Math.min(seconds, duration));
  const index = starts.findLastIndex((start) => start <= time);
  const offset = time - starts[index];
  return { index, offset, progress: offset / scenes[index].duration };
}

export function moveClip(scenes: Clip[], from: number, to: number) {
  if (from === to || !scenes[from] || !scenes[to]) return scenes;
  const next = scenes.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

// Keep a single private working copy per document and local guest identity.
// IndexedDB stores binary media directly, without encoding it in document text.
export const draftSchema = projectSchema.extend({
  // Earlier drafts contain only project fields.
  savedAt: z.iso.datetime().optional(),
});

export async function localFilm(
  key: string,
  project?: FilmProject,
): Promise<z.infer<typeof draftSchema> | undefined> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("collabdocs-films", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  try {
    const value = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction("drafts", project ? "readwrite" : "readonly");
      const store = tx.objectStore("drafts");
      const request = project
        ? store.put(
            {
              ...projectSchema.parse(project),
              savedAt: new Date().toISOString(),
            },
            key,
          )
        : store.get(key);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
    return project || value === undefined
      ? undefined
      : draftSchema.parse(value);
  } finally {
    db.close();
  }
}
