import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canRecordFilm, recordFilm } from "./record-film";

const encoder = vi.hoisted(() => ({
  add: vi.fn(),
  cancel: vi.fn(),
  finalize: vi.fn(),
  supported: vi.fn(),
  audioSupported: vi.fn(),
  addAudio: vi.fn(),
}));
vi.mock("mediabunny", () => ({
  canEncodeVideo: encoder.supported,
  canEncodeAudio: encoder.audioSupported,
  BufferTarget: class {
    buffer = new ArrayBuffer(12);
  },
  Mp4OutputFormat: class {},
  WebMOutputFormat: class {},
  CanvasSource: class {
    add = encoder.add;
    close = vi.fn();
  },
  AudioBufferSource: class {
    add = encoder.addAudio;
    close = vi.fn();
  },
  Output: class {
    state = "started";
    addVideoTrack = vi.fn();
    addAudioTrack = vi.fn();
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
  encoder.audioSupported.mockResolvedValue(true);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function mockAudio() {
  const start = vi.fn();
  const volume = vi.fn();
  const decode = vi.fn().mockResolvedValue({ duration: 3 });
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      decodeAudioData = decode;
      createBufferSource = () => ({ connect: vi.fn(), start });
      createGain = () => ({
        gain: { setValueAtTime: volume },
        connect: vi.fn(),
      });
      startRendering = async () => "mixed";
    },
  );
  return { start, volume, decode };
}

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
  it("关闭配乐时仍按幕写入配音，并在缩短的幕末截断", async () => {
    const audio = mockAudio();
    const blob = new Blob(["take"]);
    await recordFilm({
      ...setup().options,
      voices: [
        { start: 1, duration: 5, blob },
        { start: 6, duration: 2, blob },
      ],
    });
    expect(audio.start.mock.calls).toEqual([
      [1, 0, 3],
      [6, 0, 2],
    ]);
    expect(encoder.addAudio).toHaveBeenCalledWith("mixed");
  });
  it("在配音幕降低配乐，下一幕恢复音量", async () => {
    const audio = mockAudio();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("music")));
    await recordFilm({
      ...setup().options,
      musicUrl: "/music.mp3",
      voices: [{ start: 5, duration: 5, blob: new Blob(["take"]) }],
    });
    expect(audio.volume.mock.calls).toEqual([
      [0.22, 5],
      [1, 10],
    ]);
    expect(encoder.addAudio).toHaveBeenCalledOnce();
  });
  it("无法读取配音或无法编码音频时不生成无声成片", async () => {
    mockAudio().decode.mockRejectedValueOnce(new Error("damaged"));
    const options = {
      ...setup().options,
      voices: [{ start: 5, duration: 5, blob: new Blob(["damaged"]) }],
    };
    await expect(recordFilm(options)).rejects.toThrow("配音读取失败");
    encoder.audioSupported.mockResolvedValue(false);
    await expect(recordFilm(options)).rejects.toThrow("不支持导出配音视频");
    expect(encoder.finalize).not.toHaveBeenCalled();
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
