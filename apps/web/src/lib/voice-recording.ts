function microphoneError(reason: unknown) {
  if (reason instanceof DOMException) {
    if (reason.name === "NotAllowedError") {
      return new Error("未获得录音权限，请在浏览器里允许使用麦克风后重试。");
    }
    if (reason.name === "NotFoundError") return new Error("没有找到麦克风。");
  }
  return new Error("无法使用麦克风，请检查设备是否被占用。");
}

// Only call from a user gesture. A permission prompt may resolve after
// cancellation, so also check the signal once we have the stream.
export async function recordVoice(
  duration: number,
  signal: AbortSignal,
  onStart: (stop: () => void) => void,
): Promise<Blob> {
  if (
    !navigator.mediaDevices?.getUserMedia ||
    typeof MediaRecorder === "undefined"
  ) {
    throw new Error("此页面无法录音，请用支持录音的浏览器打开 HTTPS 链接。");
  }
  signal.throwIfAborted();
  const stream = await navigator.mediaDevices
    .getUserMedia({ audio: true })
    .catch((reason) => {
      throw microphoneError(reason);
    });
  let timer: number | undefined;
  let recorder: MediaRecorder | undefined;
  function stop() {
    if (recorder?.state === "recording") recorder.stop();
  }
  function release() {
    stop();
    for (const track of stream.getTracks()) {
      if (track.readyState !== "ended") track.stop();
    }
  }
  try {
    signal.throwIfAborted();
    if (document.hidden) throw new Error("请回到当前页面后重新录制。");
    const mic = new MediaRecorder(stream);
    recorder = mic;
    const chunks: Blob[] = [];
    const result = await new Promise<Blob>((resolve, reject) => {
      mic.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      mic.onerror = () => reject(new Error("录音中断，请重试。"));
      mic.onstop = () =>
        resolve(new Blob(chunks, { type: chunks[0]?.type || mic.mimeType }));
      mic.start();
      signal.addEventListener("abort", release);
      document.addEventListener("visibilitychange", stop);
      timer = window.setTimeout(stop, duration * 1000);
      onStart(stop);
    });
    signal.throwIfAborted();
    if (!result.size) throw new Error("录音过短，请重新录制。");
    return result;
  } finally {
    window.clearTimeout(timer);
    signal.removeEventListener("abort", release);
    document.removeEventListener("visibilitychange", stop);
    release();
  }
}
