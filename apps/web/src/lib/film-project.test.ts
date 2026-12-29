import { describe, expect, it } from "vitest";
import {
  draftSchema,
  frameAt,
  initialProject,
  moveClip,
  projectSchema,
  timeline,
} from "./film-project";

describe("影片时间轴", () => {
  const project = initialProject(
    ["出发", "抵达", "归来"].map((title) => ({ title, subtitle: "" })),
  );
  const scenes = project.scenes.map((s, i) => ({
    ...s,
    duration: [3, 8, 4][i],
  }));
  it("兼容旧草稿并保留新草稿的保存时间和配音", () => {
    expect(draftSchema.parse(project).savedAt).toBeUndefined();
    const savedAt = "2026-02-03T01:02:03.000Z";
    const voice = new Blob(["sample"], { type: "audio/ogg" });
    const draft = draftSchema.parse({
      ...project,
      scenes: [{ ...scenes[0], voice }],
      savedAt,
    });
    expect(draft.savedAt).toBe(savedAt);
    expect(draft.scenes[0].voice).toBe(voice);
    expect(projectSchema.parse(draft)).not.toHaveProperty("savedAt");
    expect(draftSchema.safeParse({ ...draft, scenes: [] }).success).toBe(false);
  });
  it("按每幕时长定位，边界切到下一幕，片尾保持最后一帧", () => {
    expect(timeline(scenes)).toEqual({ starts: [0, 3, 11], duration: 15 });
    expect(frameAt(scenes, 3)).toEqual({ index: 1, offset: 0, progress: 0 });
    expect(frameAt(scenes, 7).progress).toBe(0.5);
    expect(frameAt(scenes, 16)).toEqual({ index: 2, offset: 4, progress: 1 });
  });
  it("调整顺序时保留原分镜标识及各自时长", () => {
    const next = moveClip(scenes, 0, 2);
    expect(next.map((clip) => clip.sourceIndex)).toEqual([1, 2, 0]);
    expect(timeline(next).starts).toEqual([0, 8, 12]);
    expect(scenes[0].title).toBe("出发");
  });
  it("拒绝无效时长、重复分镜及不受控图片", () => {
    expect(projectSchema.safeParse(project).success).toBe(true);
    for (const invalid of [
      { duration: 0 },
      { sourceIndex: 2 },
      { imageUrl: "https://example.com/a.png" },
    ])
      expect(
        projectSchema.safeParse({
          ...project,
          scenes: [{ ...scenes[0], ...invalid }, scenes[2]],
        }).success,
      ).toBe(false);
    const tooLong = Array.from({ length: 5 }, (_, i) => ({
      ...scenes[0],
      sourceIndex: i,
      duration: 15,
    }));
    expect(
      projectSchema.safeParse({ ...project, scenes: tooLong }).success,
    ).toBe(false);
  });
});
