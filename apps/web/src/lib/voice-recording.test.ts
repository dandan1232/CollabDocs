import { afterEach, describe, expect, it, vi } from "vitest";

import { recordVoice } from "./voice-recording";

function setup() {
  const controller = new AbortController();
  const track = {
    readyState: "live",
    stop: vi.fn(() => {
      track.readyState = "ended";
    }),
  };
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [track] });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal(
    "MediaRecorder",
    class {
      state = "inactive";
      ondataavailable!: (event: { data: Blob }) => void;
      onstop!: () => void;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable({
          data: new Blob(["voice"], { type: "audio/webm" }),
        });
        this.onstop();
      }
    },
  );
  const started = vi.fn();
  return { controller, track, getUserMedia, started };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("分幕录音", () => {
  it("只请求声音，到达幕长时自动结束并释放麦克风", async () => {
    vi.useFakeTimers();
    const { controller, track, getUserMedia, started } = setup();
    const recording = recordVoice(3, controller.signal, started);
    await vi.advanceTimersByTimeAsync(2999);
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(started).toHaveBeenCalledOnce();
    expect(track.stop).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await recording).type).toBe("audio/webm");
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it("取消后才获得授权时，立即释放麦克风且不开始录音", async () => {
    const { controller, track, started } = setup();
    const recording = recordVoice(5, controller.signal, started);
    controller.abort();
    await expect(recording).rejects.toMatchObject({ name: "AbortError" });
    expect(started).not.toHaveBeenCalled();
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it("中途取消时立刻关闭设备，不保存本次录音", async () => {
    const { controller, track } = setup();
    const recording = recordVoice(5, controller.signal, () =>
      controller.abort(),
    );
    await expect(recording).rejects.toMatchObject({ name: "AbortError" });
    expect(track.stop).toHaveBeenCalledOnce();
  });

  it("拒绝授权时给出恢复提示", async () => {
    const { controller, getUserMedia, started } = setup();
    getUserMedia.mockRejectedValueOnce(
      new DOMException("denied", "NotAllowedError"),
    );
    await expect(recordVoice(5, controller.signal, started)).rejects.toThrow(
      "允许使用麦克风",
    );
    expect(started).not.toHaveBeenCalled();
  });
});
