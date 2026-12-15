"use client";

import type { HocuspocusProvider } from "@hocuspocus/provider";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Radio,
  Smartphone,
  X,
} from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent,
} from "react";

import {
  liveCommand,
  liveId,
  livePeers,
  outgoingLiveMessage,
  sameLivePeer,
  type LiveAction,
  type LiveHost,
  type LivePeer,
  type LivePointer,
  type LivePosition,
  type LiveRemote,
} from "../lib/live-presentation";
import "./film-live.css";

type Mode =
  | { role: "idle" }
  | {
      role: "host";
      session: string;
      paired?: { peer: LiveRemote; grant: string };
    }
  | { role: "follow"; host: LiveHost }
  | { role: "remote"; host: LiveHost; session: string };

type LiveProps = {
  provider: HocuspocusProvider | null;
  editable: boolean;
  nickname: string;
  position: LivePosition;
  onFollow: (position: LivePosition) => void;
  onFollowingChange?: (following: boolean) => void;
  onControl: (action: LiveAction) => void;
  onPointer?: (point: LivePointer | null) => void;
  disabled?: boolean;
};

function device(session: string) {
  return session.slice(-6).toUpperCase();
}

function clearPresence(provider: HocuspocusProvider) {
  if (provider.awareness?.getLocalState()?.filmLive) {
    provider.setAwarenessField("filmLive", null);
  }
}

export function FilmLive({ provider, disabled, ...props }: LiveProps) {
  if (!provider || disabled)
    return (
      <button type="button" aria-label="同步演示" disabled>
        <Radio size={18} />
      </button>
    );
  return (
    <LivePanel
      key={provider.document.clientID + ":" + props.editable}
      {...props}
      provider={provider}
    />
  );
}

function LivePanel({
  provider,
  editable,
  nickname,
  position,
  onFollow,
  onControl,
  onFollowingChange,
  onPointer,
}: LiveProps & { provider: HocuspocusProvider }) {
  const panel = useRef<HTMLDialogElement>(null);
  const [online, setOnline] = useState(false);
  const [peers, setPeers] = useState<LivePeer[]>([]);
  const [mode, setMode] = useState<Mode>({ role: "idle" });
  const [point, setPoint] = useState<LivePointer | null>(null);
  const lastSeq = useRef(0);
  const lastPosition = useRef("");
  const canLead =
    editable && online && provider.authorizedScope === "read-write";
  const hosts = peers.filter((p): p is LiveHost => p.role === "host");
  const host =
    "host" in mode ? hosts.find((p) => sameLivePeer(p, mode.host)) : undefined;
  const requests = peers.filter(
    (p): p is LiveRemote =>
      p.role === "remote" && mode.role === "host" && p.target === mode.session,
  );
  const grant =
    mode.role === "remote" &&
    host?.pairing?.client === provider.document.clientID &&
    host.pairing.session === mode.session
      ? host.pairing.grant
      : null;

  function stop() {
    if (mode.role === "follow") onFollowingChange?.(false);
    setPoint(null);
    setMode({ role: "idle" });
    clearPresence(provider);
  }

  // The listener also receives cursor moves and echoes of our own updates.
  // Only react to new positions or commands from the selected connection.
  const refresh = useEffectEvent(() => {
    const awareness = provider.awareness;
    if (!provider.synced || !provider.isAuthenticated || !awareness) return;
    setOnline(true);
    const next = livePeers(awareness.getStates(), provider.document.clientID);
    setPeers((prior) =>
      JSON.stringify(next) === JSON.stringify(prior) ? prior : next,
    );
    if ("host" in mode) {
      const leader = next.find((p) => sameLivePeer(p, mode.host));
      if (leader?.role !== "host") return stop();
      if (
        mode.role === "follow" &&
        lastPosition.current !== JSON.stringify(leader.position)
      ) {
        lastPosition.current = JSON.stringify(leader.position);
        onFollow(leader.position);
      }
    } else if (mode.role === "host" && mode.paired) {
      const { peer } = mode.paired;
      const remote = next.find((p) => sameLivePeer(p, peer));
      if (remote?.role !== "remote" || remote.target !== mode.session) {
        setPoint(null);
        setMode({ role: "host", session: mode.session });
        return;
      }
      const local = awareness.getLocalState()?.filmLive;
      if (local?.role !== "host" || local.pairing?.grant !== mode.paired.grant)
        return;
      const command = liveCommand(local, peer, remote, lastSeq.current);
      if (command) {
        lastSeq.current = command.seq;
        if (command.action === "point") setPoint(command.point);
        else onControl(command.action);
      }
    }
  });

  const disconnect = useEffectEvent(() => {
    // Clearing local awareness can itself emit a final awarenessChange.
    stop();
    setOnline(false);
    setPeers([]);
  });
  const unmount = useEffectEvent(() => {
    if (mode.role === "follow") onFollowingChange?.(false);
    onPointer?.(null);
  });
  useEffect(() => {
    const read = () => refresh();
    const offline = () => disconnect();
    provider.on("synced", read);
    provider.on("awarenessChange", read);
    provider.on("disconnect", offline);
    provider.on("authenticationFailed", offline);
    provider.on("destroy", offline);
    read();
    return () => {
      provider.off("synced", read);
      provider.off("awarenessChange", read);
      provider.off("disconnect", offline);
      provider.off("authenticationFailed", offline);
      provider.off("destroy", offline);
      clearPresence(provider);
      unmount();
    };
  }, [provider]);

  const activePoint = mode.role === "follow" ? host?.point : point;
  const displayPoint = useEffectEvent(() => onPointer?.(activePoint ?? null));
  useEffect(() => {
    displayPoint();
  }, [activePoint?.x, activePoint?.y]);

  const advertise = useEffectEvent(() => {
    if (mode.role !== "host" || !canLead) return;
    const { paired } = mode;
    provider.setAwarenessField(
      "filmLive",
      outgoingLiveMessage({
        role: "host",
        session: mode.session,
        position,
        point,
        pairing: paired
          ? {
              client: paired.peer.client,
              session: paired.peer.session,
              grant: paired.grant,
            }
          : null,
      }),
    );
  });
  // Broadcast at most three regular playback updates per second, with
  // immediate updates for seeks, template changes and pairing decisions.
  const tick = position.playing
    ? Math.floor(position.progress * position.duration * 3)
    : position.progress;
  useEffect(() => {
    advertise();
  }, [
    mode,
    tick,
    point,
    position.sourceIndex,
    position.playing,
    position.duration,
    position.template,
    position.portrait,
    position.yaw,
    position.transition,
    canLead,
  ]);

  function requestControl(leader: LiveHost) {
    const session = liveId();
    lastSeq.current = 0;
    setMode({ role: "remote", host: leader, session });
    provider.setAwarenessField(
      "filmLive",
      outgoingLiveMessage({
        role: "remote",
        target: leader.session,
        session,
        command: null,
      }),
    );
  }
  function send(action: LiveAction | LivePointer | null) {
    if (!canLead || mode.role !== "remote" || !grant) return;
    const envelope = { grant, seq: ++lastSeq.current };
    provider.setAwarenessField(
      "filmLive",
      outgoingLiveMessage({
        role: "remote",
        target: mode.host.session,
        session: mode.session,
        command:
          typeof action === "string"
            ? { ...envelope, action }
            : { ...envelope, action: "point", point: action },
      }),
    );
    // Each press is a distinct event even if provider batching is enabled.
    if (!action || typeof action === "string") provider.flushPendingUpdates();
  }
  function close() {
    if (mode.role === "remote") stop();
    panel.current?.close();
  }
  const status =
    mode.role === "host"
      ? mode.paired
        ? "已配对"
        : requests.length
          ? "待配对"
          : "主讲中"
      : mode.role === "follow"
        ? "跟随中"
        : "同步演示";

  return (
    <>
      <button
        type="button"
        className="film-live-open"
        aria-haspopup="dialog"
        data-active={mode.role !== "idle"}
        title={status}
        aria-label={status}
        onClick={() => panel.current?.showModal()}
      >
        <Radio size={18} />
        <span>{status}</span>
      </button>
      <dialog
        className="film-live-panel"
        ref={panel}
        aria-label="同步演示"
        onKeyDown={(e) => e.stopPropagation()}
        onCancel={(e) => {
          e.preventDefault();
          e.stopPropagation();
          close();
        }}
      >
        <div className="film-live-row">
          <strong>{mode.role === "remote" ? "手机遥控" : "同步演示"}</strong>
          <button type="button" aria-label="关闭同步面板" onClick={close}>
            <X size={18} />
          </button>
        </div>
        {!online ? <p>正在连接协作服务，连接后即可同步演示。</p> : null}
        {online && mode.role === "idle" ? (
          <>
            <p>
              观众会看到自己设备上的原文。同步画面设置、分镜进度与激光笔，主讲人的分镜改字、选点和配音留在本机。
            </p>
            {canLead ? (
              <button
                type="button"
                className="film-live-primary"
                onClick={() => {
                  setMode({ role: "host", session: liveId() });
                  close();
                }}
              >
                <Radio size={17} />
                开始主讲
              </button>
            ) : null}
            <p>{hosts.length ? "正在主讲" : "暂时没有人主讲。"}</p>
            {hosts.map((leader) => (
              <div className="film-live-row" key={leader.client}>
                <span>
                  {leader.name} · {device(leader.session)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    lastPosition.current = JSON.stringify(leader.position);
                    setMode({ role: "follow", host: leader });
                    onFollowingChange?.(true);
                    onFollow(leader.position);
                    close();
                  }}
                >
                  跟随观看
                </button>
                {canLead ? (
                  <button type="button" onClick={() => requestControl(leader)}>
                    <Smartphone size={16} />
                    申请遥控
                  </button>
                ) : null}
              </div>
            ))}
          </>
        ) : null}
        {mode.role === "follow" ? (
          <>
            <p>正在跟随 {mode.host.name} 的演示。</p>
            <button
              type="button"
              className="film-live-primary"
              onClick={() => {
                stop();
                close();
              }}
            >
              退出跟随
            </button>
          </>
        ) : null}
        {mode.role === "host" ? (
          <>
            <p>
              你正在主讲 · {device(mode.session)}
              。其他人可打开同一文档，在「同步演示」中跟随观看。
            </p>
            {mode.paired ? (
              <div className="film-live-row">
                <span>
                  {mode.paired.peer.name} · {device(mode.paired.peer.session)}{" "}
                  已配对
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPoint(null);
                    setMode({ role: "host", session: mode.session });
                  }}
                >
                  解除遥控
                </button>
              </div>
            ) : (
              <>
                <p>
                  用手机打开同一文档，进入演示，选择「同步演示 →
                  申请遥控」。请核对设备编号后再允许。手机需有编辑权限。
                </p>
                {requests.map((peer) => (
                  <div className="film-live-row" key={peer.client}>
                    <span>
                      {peer.name} · {device(peer.session)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        lastSeq.current = 0;
                        setMode({ ...mode, paired: { peer, grant: liveId() } });
                        close();
                      }}
                    >
                      允许遥控
                    </button>
                  </div>
                ))}
              </>
            )}
            <button
              type="button"
              className="film-live-primary"
              onClick={() => {
                stop();
                close();
              }}
            >
              结束主讲
            </button>
          </>
        ) : null}
        {mode.role === "remote" ? (
          <>
            <p>
              {nickname} · 本机编号 {device(mode.session)}
            </p>
            <p role="status">
              {grant
                ? "正在遥控 " + mode.host.name
                : "等待 " + mode.host.name + " 核对编号并允许遥控。"}
            </p>
            {grant ? (
              <div className="film-live-pad">
                <button type="button" onClick={() => send("prev")}>
                  <ChevronLeft />
                  上一幕
                </button>
                <button type="button" onClick={() => send("toggle")}>
                  {host?.position.playing ? (
                    <>
                      <Pause />
                      暂停
                    </>
                  ) : (
                    <>
                      <Play />
                      播放
                    </>
                  )}
                </button>
                <button type="button" onClick={() => send("next")}>
                  <ChevronRight />
                  下一幕
                </button>
              </div>
            ) : null}
            {grant ? <LaserPad key={grant} onMove={send} /> : null}
            <button type="button" className="film-live-primary" onClick={close}>
              {grant ? "断开遥控" : "取消申请"}
            </button>
          </>
        ) : null}
      </dialog>
    </>
  );
}

function LaserPad({ onMove }: { onMove: (point: LivePointer | null) => void }) {
  const [point, setPoint] = useState<LivePointer | null>(null);
  const lastMove = useRef(0);
  const pending = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(pending.current), []);
  function drag(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const next = {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
    setPoint(next);
    window.clearTimeout(pending.current);
    const delay = 65 - (performance.now() - lastMove.current);
    function publish() {
      lastMove.current = performance.now();
      onMove(next);
    }
    if (event.type === "pointerdown" || delay <= 0) publish();
    else pending.current = window.setTimeout(publish, delay);
  }
  return (
    <div
      role="group"
      aria-label="激光笔触控板"
      className="film-live-laser"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag(event);
      }}
      onPointerMove={drag}
      onLostPointerCapture={() => {
        window.clearTimeout(pending.current);
        setPoint(null);
        onMove(null);
      }}
    >
      {point ? (
        <span style={{ left: point.x * 100 + "%", top: point.y * 100 + "%" }} />
      ) : (
        "按住拖动激光笔"
      )}
    </div>
  );
}
