import type { JSONContent } from "@tiptap/core";

import { controlledAssetPattern } from "./controlled-asset";

export const MAX_SCENES = 12;
export const SCENE_SECONDS = 5;

export type Scene = {
  title: string;
  subtitle: string;
  imageUrl?: string;
};

function excerpt(text: string, size: number) {
  const chars = Array.from(text);
  return chars.length > size ? chars.slice(0, size - 1).join("") + "…" : text;
}

function readText(node: JSONContent): string {
  if (node.type === "hardBreak") return " ";
  if (node.type === "text") return node.text ?? "";
  const separator =
    node.type === "paragraph" || node.type === "heading" ? "" : " ";
  return node.content?.map(readText).join(separator) ?? "";
}

// Only copy visible text and the first controlled image. Author marks,
// link destinations and collaboration state never enter a presentation.
export function createStoryboard(title: string, doc: JSONContent) {
  const nodes = doc.content ?? [];
  const byHeading = nodes.some((node) => node.type === "heading");
  const scenes: Scene[] = [];
  let current: Scene | undefined;
  const label = title.trim() || "无标题文档";
  const start = (heading = label) => {
    const scene: Scene = { title: excerpt(heading, 18), subtitle: "" };
    scenes.push(scene);
    return scene;
  };
  for (const node of nodes) {
    if (scenes.length > MAX_SCENES) break;
    if (node.type === "horizontalRule") {
      current = undefined;
      continue;
    }
    if (node.type === "image") {
      const src = node.attrs?.src;
      if (typeof src === "string" && controlledAssetPattern.test(src)) {
        if (!current || current.imageUrl) current = start();
        current.imageUrl = src;
      }
      continue;
    }
    const text = readText(node).replace(/\s+/gu, " ").trim();
    if (!text) continue;
    if (node.type === "heading") {
      current = start(text);
      continue;
    }
    if (!current || (!byHeading && current.subtitle)) current = start();
    current.subtitle = excerpt(
      [current.subtitle, text].filter(Boolean).join(" "),
      60,
    );
  }
  if (!scenes.length) start();
  return {
    label,
    scenes: scenes.slice(0, MAX_SCENES),
    limited: scenes.length > MAX_SCENES,
  };
}
