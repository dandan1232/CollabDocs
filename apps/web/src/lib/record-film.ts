type FilmOptions = {
  canvas: HTMLCanvasElement;
  duration: number;
  draw: (seconds: number) => void;
  musicUrl?: string;
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
};

const FPS = 24;
const sampleRate = 48_000;

export function canRecordFilm() {
  return (
    typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined"
  );
}

async function soundtrack(url: string, duration: number, signal: AbortSignal) {
  try {
    const response = await fetch(url, { signal, mode: "same-origin" });
    if (!response.ok) throw new Error("配乐下载失败");
    const context = new OfflineAudioContext(
      2,
      sampleRate * duration,
      sampleRate,
    );
    const music = context.createBufferSource();
    music.buffer = await context.decodeAudioData(await response.arrayBuffer());
    music.loop = true;
    music.connect(context.destination);
    music.start();
    return await context.startRendering();
  } catch (error) {
    signal.throwIfAborted();
    throw new Error("配乐无法加载，请关闭配乐后重试。", { cause: error });
  }
}

export async function recordFilm({
  canvas,
  duration,
  draw,
  musicUrl,
  signal,
  onProgress,
}: FilmOptions): Promise<{ blob: Blob; extension: "mp4" | "webm" }> {
  signal.throwIfAborted();
  const media = await import("mediabunny").catch((cause) => {
    throw new Error("视频组件加载失败，请联网后重试。", { cause });
  });
  const size = { width: canvas.width, height: canvas.height };
  const audioConfig = { numberOfChannels: 2, sampleRate };
  const mp4 =
    (await media.canEncodeVideo("avc", size)) &&
    (!musicUrl || (await media.canEncodeAudio("aac", audioConfig)));
  if (
    !mp4 &&
    (!(await media.canEncodeVideo("vp9", size)) ||
      (musicUrl && !(await media.canEncodeAudio("opus", audioConfig))))
  ) {
    throw new Error(
      musicUrl
        ? "当前浏览器不支持此组合，请关闭配乐后重试。"
        : "当前浏览器不支持导出，请改用新版 Chrome 或 Edge。",
    );
  }
  signal.throwIfAborted();
  const music = musicUrl ? await soundtrack(musicUrl, duration, signal) : null;
  signal.throwIfAborted();
  const target = new media.BufferTarget();
  const output = new media.Output({
    target,
    format: mp4
      ? new media.Mp4OutputFormat({ fastStart: "in-memory" })
      : new media.WebMOutputFormat(),
  });
  const video = new media.CanvasSource(canvas, {
    codec: mp4 ? "avc" : "vp9",
    bitrate: 5_000_000,
  });
  const audio = music
    ? new media.AudioBufferSource({
        codec: mp4 ? "aac" : "opus",
        bitrate: 160_000,
      })
    : null;
  output.addVideoTrack(video, { frameRate: FPS });
  if (audio) output.addAudioTrack(audio);

  try {
    await output.start();
    if (audio && music) {
      await audio.add(music);
      audio.close();
    }
    // Use media time, not the wall clock. Await every frame so slow devices
    // take longer to encode instead of dropping the final scenes.
    const frames = duration * FPS;
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      draw(i / FPS);
      await video.add(i / FPS, 1 / FPS);
      onProgress((i + 1) / frames);
    }
    video.close();
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
    if (!target.buffer?.byteLength) throw new Error("视频为空");
    const extension = mp4 ? "mp4" : "webm";
    return {
      extension,
      blob: new Blob([target.buffer], { type: "video/" + extension }),
    };
  } catch (error) {
    if (output.state === "started") await output.cancel();
    signal.throwIfAborted();
    throw new Error("视频生成失败，请关闭其他占用资源的程序后重试。", {
      cause: error,
    });
  }
}
