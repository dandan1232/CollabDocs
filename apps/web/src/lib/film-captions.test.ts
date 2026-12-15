import { expect, it } from "vitest";
import { captionLine } from "./film-captions";
import { initialProject, projectSchema } from "./film-project";

it("字幕按字素换行，拖到末尾仍显示最后一句", () => {
  const text = "去🏕️看日出";
  expect(captionLine(text, 0.2, 3)).toEqual({ line: "去🏕️看", spoken: "去🏕️" });
  expect(captionLine(text, 0.6, 3)).toEqual({ line: "日出", spoken: "日" });
  expect(captionLine(text, 1, 3)).toEqual({ line: "日出", spoken: "日出" });
});

it("旧草稿默认关闭动效，配音只接受有效大小的音频文件", () => {
  const project = {
    ...initialProject([{ title: "山", subtitle: "出发" }]),
    captions: undefined,
  };
  expect(projectSchema.parse(project).captions).toBe("none");
  const clip = project.scenes[0];
  clip.voice = new Blob(["a"], { type: "audio/webm" });
  expect(projectSchema.parse(project).scenes[0].voice).toBe(clip.voice);
  clip.voice = new Blob(["a"], { type: "text/html" });
  expect(projectSchema.safeParse(project).success).toBe(false);
});
