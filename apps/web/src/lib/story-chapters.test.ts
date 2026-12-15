import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { storyChapters } from "./story-chapters";

const text = (text: string, href?: string) => ({
  type: "text",
  text,
  marks: href ? [{ type: "link", attrs: { href } }] : [],
});
const heading = (title: string) => ({
  type: "heading",
  content: [text(title)],
});
const paragraph = (...content: JSONContent[]) => ({
  type: "paragraph",
  content,
});

describe("沉浸阅读分章", () => {
  it("保留序章，换行和分段的选项按同名标题跳转", () => {
    const chapters = storyChapters({
      content: [
        paragraph(text("从前")),
        heading("出发"),
        paragraph(
          text("【向左】→ "),
          text("森林"),
          { type: "hardBreak" },
          text("【向右】-> 海边"),
        ),
        heading("海边"),
        heading("森林"),
      ],
    });
    expect(chapters.map((c) => c.title)).toEqual([
      "序章",
      "出发",
      "海边",
      "森林",
    ]);
    expect(chapters[1].lines).toEqual([
      [{ text: "向左", target: 3 }],
      [{ text: "向右", target: 2 }],
    ]);
  });

  it("合并被样式分隔的内链，接受编码的中文锚点，重名时跳到第一处", () => {
    const chapters = storyChapters({
      content: [
        heading("海边"),
        heading("海边"),
        heading("森林"),
        paragraph(
          text("回到"),
          text("沙", "#海边"),
          text("滩", "#" + encodeURIComponent("海边")),
        ),
      ],
    });
    expect(chapters[2].lines[0]).toEqual([
      { text: "回到" },
      { text: "沙滩", target: 0 },
    ]);
  });

  it("正文保留未匹配选项与可见文本，不暴露外链、图片路径或作者信息", () => {
    const chapters = storyChapters({
      content: [
        {
          type: "blockquote",
          content: [
            paragraph(
              text("<广告>", "javascript:alert(1)"),
              text("未匹配", "#%xx"),
            ),
          ],
        },
        paragraph(text("【离开】→ 隐藏章节")),
        { type: "image", attrs: { src: "private", alt: "纸船" } },
      ],
    });
    expect(chapters).toEqual([
      {
        title: "正文",
        lines: [
          [{ text: "<广告>未匹配" }],
          [{ text: "【离开】→ 隐藏章节" }],
          [{ text: "纸船" }],
        ],
      },
    ]);
  });

  it("代码里的选项保留原样，空文档仍有可读页", () => {
    const chapters = storyChapters({
      content: [
        heading("森林"),
        { type: "codeBlock", content: [text("【进门】→ 森林")] },
      ],
    });
    expect(chapters[0].lines).toEqual([[{ text: "【进门】→ 森林" }]]);
    expect(storyChapters({})).toEqual([{ title: "正文", lines: [] }]);
  });
});
