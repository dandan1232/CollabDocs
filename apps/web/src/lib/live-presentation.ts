import { z } from "zod";

import { MAX_SCENES } from "./storyboard";

// Parse outgoing data as well. The preview can hold private edits, images and
// narration, none of which belong in the document's transient presence state.
const positionSchema = z.object({
  sourceIndex: z
    .int()
    .min(0)
    .max(MAX_SCENES - 1),
  progress: z.number().min(0).max(1),
  duration: z.int().min(2).max(15),
  playing: z.boolean(),
  template: z.enum(["slide", "book", "gallery", "globe"]),
  portrait: z.boolean().optional(),
  yaw: z.number().min(-Math.PI).max(Math.PI).optional(),
  transition: z.enum(["auto", "fade", "cut"]).optional(),
});
const sessionId = z.string().regex(/^[0-9a-f]{16}$/);
const clientId = z.uint32();
const pairing = z.object({
  client: clientId,
  session: sessionId,
  grant: sessionId,
});
const coordinate = z.number().min(0).max(1);
const pointer = z.object({ x: coordinate, y: coordinate });
const controls = z.enum(["prev", "next", "toggle"]);
const envelope = z.object({
  grant: sessionId,
  seq: z.int().positive(),
});
const command = z.discriminatedUnion("action", [
  envelope.extend({ action: controls }),
  envelope.extend({ action: z.literal("point"), point: pointer.nullable() }),
]);
const messageSchema = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("host"),
    session: sessionId,
    position: positionSchema,
    pairing: pairing.nullable(),
    point: pointer.nullable(),
  }),
  z.object({
    role: z.literal("remote"),
    session: sessionId,
    target: sessionId,
    command: command.nullable(),
  }),
]);
const identity = z.object({
  socket: z.string().min(1).max(128),
  name: z.string().min(1).max(128),
});

export type LivePosition = z.infer<typeof positionSchema>;
export type LiveAction = z.infer<typeof controls>;
export type LivePointer = z.infer<typeof pointer>;
export type LiveMessage = z.infer<typeof messageSchema>;
export type LivePeer = LiveMessage &
  z.infer<typeof identity> & { client: number };
export type LiveHost = Extract<LivePeer, { role: "host" }>;
export type LiveRemote = Extract<LivePeer, { role: "remote" }>;

export function liveId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) =>
    n.toString(16).padStart(8, "0"),
  ).join("");
}

export function outgoingLiveMessage(message: LiveMessage) {
  return messageSchema.parse(message);
}

export function livePeers(
  states: Map<number, Record<string, unknown>>,
  local: number,
) {
  const peers: LivePeer[] = [];
  for (const [client, state] of states) {
    if (
      client === local ||
      !state?.filmLive ||
      !clientId.safeParse(client).success
    )
      continue;
    const source = identity.safeParse(state.filmLive);
    const message = messageSchema.safeParse(state.filmLive);
    if (source.success && message.success) {
      peers.push({ client, ...source.data, ...message.data });
    }
  }
  return peers;
}

// The server supplies socket and name. A client id or a public session label
// alone must never be enough to take over an existing connection.
export function sameLivePeer(a: LivePeer, b: LivePeer) {
  return (
    a.client === b.client &&
    a.session === b.session &&
    a.socket === b.socket &&
    a.role === b.role
  );
}

export function liveCommand(
  host: Extract<LiveMessage, { role: "host" }>,
  allowed: LiveRemote,
  candidate: LiveRemote,
  lastSeq: number,
) {
  if (
    !sameLivePeer(allowed, candidate) ||
    candidate.target !== host.session ||
    !host.pairing ||
    host.pairing.client !== candidate.client ||
    host.pairing.session !== candidate.session ||
    candidate.command?.grant !== host.pairing.grant ||
    candidate.command.seq <= lastSeq
  )
    return null;
  return candidate.command;
}
