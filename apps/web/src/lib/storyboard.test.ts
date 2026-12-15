import { describe, expect, it } from "vitest";

import { createStoryboard, MAX_SCENES } from "./storyboard";

const block = (text: string, type = "paragraph") => ({
  type,
  content: [{ type: "text", text }],
});

describe("文档分镜", () => {
  it("按标题分组，保留前言、列表和行内文字，排除作者等标记", () => {
    const { scenes } = createStoryboard("旅行", {
      content: [
        block("序言"),
        block("清晨", "heading"),
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "出",
              marks: [{ type: "author", attrs: { name: "小林" } }],
            },
            { type: "text", text: "发" },
          ],
        },
        { type: "bulletList", content: [block("车票"), block("背包")] },
        block("傍晚", "heading"),
      ],
    });
    expect(scenes).toEqual([
      { title: "旅行", subtitle: "序言" },
      { title: "清晨", subtitle: "出发 车票 背包" },
      { title: "傍晚", subtitle: "" },
    ]);
  });
  it("只使用受控图片，不将外链和令牌放入分镜", () => {
    const url = "/api/assets/7ecbfdab-107c-4282-8020-e4b0465dbae5/content";
    const image = (src: string) => ({ type: "image", attrs: { src } });
    expect(
      createStoryboard("图册", {
        content: [
          image("https://example.com/1"),
          image(url + "?token=123"),
          image(url),
          block("春日"),
          block("夏日"),
        ],
      }).scenes,
    ).toEqual([
      { title: "图册", subtitle: "春日", imageUrl: url },
      { title: "图册", subtitle: "夏日" },
    ]);
  });
  it("空文档可用标题演示，长稿限制在一分钟并提示节选", () => {
    expect(createStoryboard("封面", {}).scenes).toEqual([
      { title: "封面", subtitle: "" },
    ]);
    const story = createStoryboard("长稿", {
      content: Array.from({ length: 20 }, () => block("🐋".repeat(90))),
    });
    expect(story.limited).toBe(true);
    expect(story.scenes).toHaveLength(MAX_SCENES);
    expect(story.scenes[0]?.subtitle).toBe("🐋".repeat(59) + "…");
  });
});
