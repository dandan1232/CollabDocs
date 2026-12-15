import { beforeEach, describe, expect, it, vi } from "vitest";
import { canRecordFilm, recordFilm } from "./record-film";

const encoder = vi.hoisted(() => ({
  add: vi.fn(),
  cancel: vi.fn(),
  finalize: vi.fn(),
  supported: vi.fn(),
}));
vi.mock("mediabunny", () => ({
  canEncodeVideo: encoder.supported,
  BufferTarget: class {
    buffer = new ArrayBuffer(12);
  },
  Mp4OutputFormat: class {},
  WebMOutputFormat: class {},
  CanvasSource: class {
    add = encoder.add;
    close = vi.fn();
  },
  Output: class {
    state = "started";
    addVideoTrack = vi.fn();
    start = vi.fn();
    finalize = encoder.finalize;
    cancel = encoder.cancel;
  },
}));

function setup() {
  const controller = new AbortController();
  const options = {
    canvas: { width: 1600, height: 900 } as HTMLCanvasElement,
    duration: 15,
    draw: vi.fn(),
    onProgress: vi.fn(),
    signal: controller.signal,
  };
  return { options, controller };
}

beforeEach(() => {
  vi.resetAllMocks();
  encoder.supported.mockResolvedValue(true);
});

describe("本地导出视频", () => {
  it("在服务端不依赖浏览器", () => expect(canRecordFilm()).toBe(false));
  it("逐帧写完三幕，包括最后一帧才结束", async () => {
    const { options } = setup();
    const result = await recordFilm(options);
    expect(result.extension).toBe("mp4");
    expect(result.blob.type).toBe("video/mp4");
    expect(encoder.add).toHaveBeenCalledTimes(360);
    expect(encoder.add).toHaveBeenNthCalledWith(1, 0, 1 / 24);
    expect(encoder.add).toHaveBeenLastCalledWith(359 / 24, 1 / 24);
    expect(options.draw).toHaveBeenLastCalledWith(359 / 24);
    expect(options.onProgress).toHaveBeenLastCalledWith(1);
    expect(encoder.finalize).toHaveBeenCalledOnce();
  });
  it("没有 H.264 编码能力时生成 WebM", async () => {
    encoder.supported.mockResolvedValueOnce(false);
    const { options } = setup();
    expect((await recordFilm(options)).extension).toBe("webm");
  });
  it("不支持任何可用编码时明确提示", async () => {
    encoder.supported.mockResolvedValue(false);
    await expect(recordFilm(setup().options)).rejects.toThrow("不支持");
  });
  it("取消之后停止画面并释放编码器", async () => {
    const { controller, options } = setup();
    encoder.add.mockImplementationOnce(() => controller.abort());
    await expect(recordFilm(options)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(encoder.add).toHaveBeenCalledOnce();
    expect(encoder.cancel).toHaveBeenCalledOnce();
    expect(encoder.finalize).not.toHaveBeenCalled();
  });
  it("写入失败时不给出残缺文件", async () => {
    encoder.add.mockRejectedValueOnce(new Error("encoder failed"));
    await expect(recordFilm(setup().options)).rejects.toThrow("视频生成失败");
    expect(encoder.cancel).toHaveBeenCalledOnce();
    expect(encoder.finalize).not.toHaveBeenCalled();
  });
});
