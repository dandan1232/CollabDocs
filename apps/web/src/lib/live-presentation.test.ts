import { describe, expect, it } from "vitest";

import {
  liveCommand,
  livePeers,
  outgoingLiveMessage,
  sameLivePeer,
  type LiveHost,
  type LiveRemote,
} from "./live-presentation";

const remote: LiveRemote = {
  role: "remote",
  socket: "phone",
  client: 11,
  name: "手机",
  session: "abcdef1234567890",
  target: "0123456789abcdef",
  command: { grant: "9876543210abcdef", seq: 3, action: "next" },
};
const host: LiveHost = {
  role: "host",
  client: 42,
  name: "主讲",
  socket: "laptop",
  session: remote.target,
  point: null,
  position: {
    sourceIndex: 2,
    duration: 5,
    playing: true,
    progress: 0.4,
    template: "gallery",
  },
  pairing: {
    client: remote.client,
    session: remote.session,
    grant: "9876543210abcdef",
  },
};

describe("live presentation", () => {
  it("sends only presentation metadata and no local content or credentials", () => {
    const privateState = {
      ...host,
      token: "local-only",
      position: {
        ...host.position,
        title: "私密草稿",
        voice: new Blob(),
        url: "blob:local",
      },
    };
    expect(outgoingLiveMessage(privateState)).toEqual({
      role: "host",
      session: host.session,
      position: host.position,
      pairing: host.pairing,
      point: null,
    });
  });

  it("keeps laser positions on the slide and accepts release", () => {
    const states = new Map<number, Record<string, unknown>>();
    for (const [index, point] of [
      null,
      { x: 1, y: 0 },
      { x: 1.5, y: 0 },
      { x: 0, y: -1 },
    ].entries()) {
      states.set(index, { filmLive: { ...host, point } });
    }
    expect(
      livePeers(states, 88).map((peer) => peer.role === "host" && peer.point),
    ).toEqual([null, { x: 1, y: 0 }]);
    const command = {
      grant: "9876543210abcdef",
      seq: 4,
      action: "point" as const,
      point: null,
    };
    expect(liveCommand(host, remote, { ...remote, command }, 3)).toEqual(
      command,
    );
  });

  it("ignores own presence, missing identities and invalid playback data", () => {
    const states = new Map<number, Record<string, unknown>>([
      [host.client, { filmLive: host }],
      [remote.client, { filmLive: { ...remote, client: host.client } }],
      [1, { filmLive: { ...host, socket: undefined } }],
      [
        2,
        {
          filmLive: {
            ...remote,
            command: { ...remote.command, action: "save" },
          },
        },
      ],
    ]);
    for (const [index, patch] of [
      { duration: -1 },
      { sourceIndex: 99 },
      { progress: NaN },
      { progress: 1.5 },
      { template: "script" },
      { playing: 1 },
    ].entries()) {
      states.set(index + 3, {
        filmLive: { ...host, position: { ...host.position, ...patch } },
      });
    }
    expect(livePeers(states, host.client)).toEqual([remote]);
  });

  it("requires explicit pairing with the exact connection and discards replays", () => {
    expect(liveCommand(host, remote, remote, 2)).toEqual(remote.command);
    expect(
      liveCommand({ ...host, pairing: null }, remote, remote, 0),
    ).toBeNull();
    expect(liveCommand(host, remote, remote, 3)).toBeNull();
    expect(liveCommand(host, remote, remote, 4)).toBeNull();
    for (const patch of [
      { client: 4 },
      { socket: "different" },
      { session: host.session },
      { target: remote.session },
      { command: null },
      { command: { grant: "old", seq: 5, action: "next" as const } },
    ]) {
      expect(liveCommand(host, remote, { ...remote, ...patch }, 0)).toBeNull();
    }
    expect(sameLivePeer(host, { ...host, socket: "different" })).toBe(false);
  });
});
