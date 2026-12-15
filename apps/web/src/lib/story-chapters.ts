import type { JSONContent } from "@tiptap/core";

type Span = { text: string; target?: number };
type Chapter = { title: string; lines: Span[][] };

function anchor(node: JSONContent) {
  const href = node.marks?.find((mark) => mark.type === "link")?.attrs?.href;
  if (typeof href !== "string" || !href.startsWith("#")) return;
  try {
    return decodeURIComponent(href.slice(1)).trim();
  } catch {
    return;
  }
}

function textOf(node: JSONContent): string {
  if (node.type === "hardBreak") return "\n";
  if (node.type === "image") {
    return typeof node.attrs?.alt === "string" ? node.attrs.alt : "";
  }
  return node.text ?? node.content?.map(textOf).join("") ?? "";
}

// Resolve destinations before reading the paragraphs so choices may point
// ahead. Only visible strings and local chapter numbers reach the reader.
export function storyChapters(doc: JSONContent): Chapter[] {
  const chapters: Chapter[] = [];
  const targets = new Map<string, number>();
  const sections: JSONContent[][] = [];

  function begin(title: string) {
    chapters.push({ title, lines: [] });
    sections.push([]);
  }
  for (const block of doc.content ?? []) {
    if (block.type === "heading") {
      const title = textOf(block).trim();
      if (!title) continue;
      if (!targets.has(title)) targets.set(title, chapters.length);
      begin(title);
    } else if (textOf(block).trim()) {
      if (!chapters.length) begin("序章");
      sections.at(-1)!.push(block);
    }
  }
  if (!targets.size) {
    if (!chapters.length) begin("正文");
    else chapters[0].title = "正文";
  }

  function read(node: JSONContent, lines: Span[][]) {
    if (node.type !== "paragraph") {
      if (node.type === "codeBlock" || node.type === "image") {
        lines.push([{ text: textOf(node) }]);
      } else {
        node.content?.forEach((child) => read(child, lines));
      }
      return;
    }
    let line: Span[] = [];
    function finish() {
      const text = line
        .map((span) => span.text)
        .join("")
        .trim();
      const choice = /^【([^】]+)】\s*(?:→|->)\s*(.+)$/u.exec(text);
      const target = choice && targets.get(choice[2].trim());
      const label = choice?.[1].trim();
      if (label && typeof target === "number") {
        lines.push([{ text: label, target }]);
      } else if (text) {
        lines.push(line);
      }
      line = [];
    }
    for (const child of node.content ?? []) {
      const target = targets.get(anchor(child) ?? "");
      textOf(child)
        .split("\n")
        .forEach((text, i) => {
          if (i) finish();
          if (!text) return;
          const last = line.at(-1);
          if (last && last.target === target) last.text += text;
          else line.push({ text, target });
        });
    }
    finish();
  }
  sections.forEach((blocks, i) => {
    for (const block of blocks) read(block, chapters[i].lines);
  });
  return chapters;
}
