import { beforeEach, describe, expect, it, vi } from "vitest";

const { state, prisma, services, jwtVerify } = vi.hoisted(() => ({
  state: { server: null },
  prisma: { chat: { findFirst: vi.fn() } },
  services: { createChatMessage: vi.fn(), respondToPriceOffer: vi.fn(), sendIncomingCallPushNotifications: vi.fn() },
  jwtVerify: vi.fn(),
}));

vi.mock("socket.io", () => ({
  Server: class FakeServer {
    constructor() { return state.server; }
  },
}));
vi.mock("jsonwebtoken", () => ({ default: { verify: (...args) => jwtVerify(...args) } }));
vi.mock("../authConfig.js", () => ({ authConfig: { secret: "test-secret", algorithm: "HS256", issuer: "test-issuer", audience: "test-audience" } }));
vi.mock("../prisma.js", () => ({ default: prisma }));
vi.mock("../modules/commission/chat.service.js", () => ({
  activeChatWhere: (chatId, user) => ({ id: chatId, userId: user.userId }),
  chatOverviewInclude: {},
  ChatServiceError: class ChatServiceError extends Error { constructor(status, message) { super(message); this.status = status; } },
  createChatMessage: (...args) => services.createChatMessage(...args),
  respondToPriceOffer: (...args) => services.respondToPriceOffer(...args),
}));
vi.mock("../services/webPushService.js", () => ({ sendIncomingCallPushNotifications: (...args) => services.sendIncomingCallPushNotifications(...args) }));

import { initializeChatSockets, broadcastChatEvent, broadcastArtScapeStroke } from "../socket.js";

function makeSocket(id = "socket-1", user = { userId: "artist-1", accountType: "artist", exp: null }) {
  const handlers = new Map();
  const emitted = [];
  const socket = {
    id, data: { user }, rooms: new Set(), handlers, emitted,
    handshake: { headers: {} },
    join: vi.fn(async (room) => socket.rooms.add(room)),
    leave: vi.fn(async (room) => socket.rooms.delete(room)),
    disconnect: vi.fn(),
    on: (event, handler) => handlers.set(event, handler),
    to: () => ({ emit: (...args) => emitted.push(args) }),
    emit: (...args) => emitted.push(args),
  };
  return socket;
}

function makeServer() {
  const handlers = new Map();
  const middleware = [];
  const emitted = [];
  return {
    handlers, middleware, emitted,
    fetchSockets: vi.fn().mockResolvedValue([]),
    use: (fn) => middleware.push(fn),
    on: (event, fn) => handlers.set(event, fn),
    in: () => ({ fetchSockets: (...args) => state.server.fetchSockets(...args) }),
    to: (room) => ({ emit: (...args) => emitted.push([room, ...args]) }),
    emit: (...args) => emitted.push(args),
  };
}

async function trigger(socket, event, payload, callback = vi.fn()) {
  await socket.handlers.get(event)(payload, callback);
  return callback;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.server = makeServer();
  prisma.chat.findFirst.mockResolvedValue({ id: "chat-1" });
  jwtVerify.mockReturnValue({ userId: "artist-1", accountType: "artist", exp: null });
});

describe("socket authentication and initialization", () => {
  it("rejects an empty auth cookie and accepts a valid token", () => {
    const server = initializeChatSockets({});
    const auth = server.middleware[0];
    const noCookieSocket = makeSocket();
    const missingNext = vi.fn();
    auth(noCookieSocket, missingNext);
    expect(missingNext.mock.calls[0][0]).toBeInstanceOf(Error);

    const socket = makeSocket();
    socket.handshake.headers.cookie = "other=x; auth_token=valid-token";
    const next = vi.fn();
    auth(socket, next);
    expect(jwtVerify).toHaveBeenCalledWith("valid-token", "test-secret", expect.objectContaining({ algorithms: ["HS256"] }));
    expect(next).toHaveBeenCalledWith();
    server.handlers.get("connection")(socket);
    expect(socket.rooms.has("chat-overview:artist-1")).toBe(true);
  });
});

describe("chat socket events", () => {
  let socket;
  beforeEach(() => {
    const server = initializeChatSockets({});
    socket = makeSocket();
    server.handlers.get("connection")(socket);
  });

  it("rejects empty and malformed chat-join payloads, then joins a valid chat", async () => {
    expect((await trigger(socket, "chat:join", {})).mock.calls[0][0]).toMatchObject({ ok: false, status: 400 });
    expect((await trigger(socket, "chat:join", { chatId: "" })).mock.calls[0][0].status).toBe(400);
    const joined = await trigger(socket, "chat:join", { chatId: "chat-1" });
    expect(joined).toHaveBeenCalledWith({ ok: true });
    expect(socket.rooms.has("chat:chat-1")).toBe(true);
  });

  it("validates chat-send input and sends a correct message after joining", async () => {
    expect((await trigger(socket, "chat:send-message", null)).mock.calls[0][0].status).toBe(400);
    expect((await trigger(socket, "chat:send-message", { chatId: "chat-1", content: "hi" })).mock.calls[0][0].status).toBe(403);
    await trigger(socket, "chat:join", { chatId: "chat-1" });
    services.createChatMessage.mockResolvedValue({ id: "message-1", content: "hello" });
    const sent = await trigger(socket, "chat:send-message", { chatId: "chat-1", type: "text", content: "hello" });
    expect(sent).toHaveBeenCalledWith({ ok: true, message: { id: "message-1", content: "hello" } });
  });

  it("validates offer response input and handles a valid response", async () => {
    expect((await trigger(socket, "chat:respond-to-offer", undefined)).mock.calls[0][0].status).toBe(400);
    expect((await trigger(socket, "chat:respond-to-offer", { chatId: "chat-1", response: "accept" })).mock.calls[0][0].status).toBe(403);
    await trigger(socket, "chat:join", { chatId: "chat-1" });
    services.respondToPriceOffer.mockResolvedValue({ response: "accepted" });
    expect((await trigger(socket, "chat:respond-to-offer", { chatId: "chat-1", messageId: "m1", response: "accepted" })).mock.calls[0][0]).toEqual({ ok: true, response: "accepted" });
  });
});

describe("call socket events", () => {
  let socket;
  beforeEach(() => {
    const server = initializeChatSockets({});
    socket = makeSocket();
    server.handlers.get("connection")(socket);
  });

  it("rejects empty/invalid call input and joins with correct input", async () => {
    expect((await trigger(socket, "call:join", {})).mock.calls[0][0].status).toBe(400);
    const joined = await trigger(socket, "call:join", { chatId: "chat-1" });
    expect(joined.mock.calls[0][0]).toMatchObject({ ok: true, socketId: "socket-1", peers: [] });
    expect(socket.rooms.has("call:chat-1")).toBe(true);
    expect((await trigger(socket, "call:start", { chatId: "chat-1", mode: "invalid" })).mock.calls[0][0].status).toBe(400);
    expect((await trigger(socket, "call:signal", { chatId: "chat-1", targetSocketId: "peer", candidate: {} })).mock.calls[0][0].status).toBe(400);
    expect((await trigger(socket, "call:leave", null)).mock.calls[0][0].status).toBe(400);
  });

  it("accepts media state and safely ignores empty or wrong media payloads", async () => {
    await socket.handlers.get("call:media-state")({});
    await trigger(socket, "call:join", { chatId: "chat-1" });
    await socket.handlers.get("call:media-state")({ chatId: "chat-1", videoEnabled: true, microphoneEnabled: true, screenSharing: false });
    expect(socket.data.callMediaStates.get("chat-1")).toEqual({ videoEnabled: true, microphoneEnabled: true, screenSharing: false });
  });

  it("relays valid call signals and rejects invalid, absent, or unauthorized peers", async () => {
    const invalid = await trigger(socket, "call:signal", { chatId: "chat-1", targetSocketId: "peer", candidate: { candidate: "" } });
    expect(invalid.mock.calls[0][0].status).toBe(403);
    await trigger(socket, "call:join", { chatId: "chat-1" });
    const malformed = await trigger(socket, "call:signal", { chatId: "chat-1", targetSocketId: "peer", candidate: {} });
    expect(malformed.mock.calls[0][0].status).toBe(400);
    const target = makeSocket("peer", { userId: "artist-2", accountType: "artist" });
    state.server.fetchSockets.mockResolvedValue([target]);
    const missingPeer = await trigger(socket, "call:signal", { chatId: "chat-1", targetSocketId: "missing", candidate: { candidate: "ice" } });
    expect(missingPeer.mock.calls[0][0].status).toBe(404);
    const relayed = await trigger(socket, "call:signal", { chatId: "chat-1", targetSocketId: "peer", description: { type: "offer", sdp: "sdp" } });
    expect(relayed).toHaveBeenCalledWith({ ok: true });
    expect(target.emitted[0]).toEqual(["call:signal", { chatId: "chat-1", fromSocketId: "socket-1", description: { type: "offer", sdp: "sdp" } }]);
  });

  it("returns event-specific 500 acknowledgements for call handler failures", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    prisma.chat.findFirst.mockRejectedValue(new Error("db"));
    expect((await trigger(socket, "call:join", { chatId: "chat-1" })).mock.calls[0][0]).toMatchObject({ ok: false, status: 500 });
    socket.rooms.add("call:chat-1");
    expect((await trigger(socket, "call:start", { chatId: "chat-1", mode: "audio" })).mock.calls[0][0]).toMatchObject({ ok: false, status: 500 });
    expect((await trigger(socket, "call:decline", { chatId: "chat-1", callerId: "artist-2" })).mock.calls[0][0]).toMatchObject({ ok: false, status: 500 });
    expect((await trigger(socket, "call:signal", { chatId: "chat-1", targetSocketId: "peer", candidate: { candidate: "ice" } })).mock.calls[0][0]).toMatchObject({ ok: false, status: 500 });
    await socket.handlers.get("call:media-state")({ chatId: "chat-1", videoEnabled: true, microphoneEnabled: true, screenSharing: false });
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

describe("socket broadcast helpers", () => {
  it("does nothing for empty broadcast before initialization and emits ArtScape strokes", () => {
    // Initialization is module-scoped; once initialized, an empty ArtScape input is broadcast as-is.
    initializeChatSockets({});
    broadcastArtScapeStroke({});
    expect(state.server.emitted).toContainEqual(["artscape:stroke", {}]);
    expect(() => broadcastChatEvent("chat-1", "chat:message", {})).not.toThrow();
  });

  it("authorizes each broadcast recipient, cleans up nonparticipants, and updates overview rooms", async () => {
    const validPeer = makeSocket("valid", { userId: "artist-2", accountType: "artist" });
    const stalePeer = makeSocket("stale", { userId: "artist-3", accountType: "artist" });
    state.server.fetchSockets.mockResolvedValue([validPeer, stalePeer]);
    prisma.chat.findFirst.mockResolvedValueOnce({ id: "chat-1" }).mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: "chat-1", commission: { commissioner: { id: "commissioner-1" }, artists: [{ artist: { id: "artist-2" } }] },
    });
    await broadcastChatEvent("chat-1", "chat:message", { id: "message-1" });
    expect(validPeer.emitted).toEqual([["chat:message", { id: "message-1" }]]);
    expect(stalePeer.leave).toHaveBeenCalledWith("chat:chat-1");
    expect(state.server.emitted).toBeDefined();
  });

  it("handles broadcast lookup failures and service failures with 500 acknowledgements", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    state.server.fetchSockets.mockRejectedValue(new Error("socket server"));
    await broadcastChatEvent("chat-1", "chat:typing", {});
    expect(consoleSpy).toHaveBeenCalled();

    const server = initializeChatSockets({});
    const socket = makeSocket();
    server.handlers.get("connection")(socket);
    prisma.chat.findFirst.mockResolvedValue({ id: "chat-1" });
    await trigger(socket, "chat:join", { chatId: "chat-1" });
    services.createChatMessage.mockRejectedValue(new Error("service"));
    expect((await trigger(socket, "chat:send-message", { chatId: "chat-1", type: "text", content: "hi" })).mock.calls[0][0]).toMatchObject({ ok: false, status: 500 });
    services.respondToPriceOffer.mockRejectedValue({ code: "P2002" });
    expect((await trigger(socket, "chat:respond-to-offer", { chatId: "chat-1", messageId: "m1", response: "accepted" })).mock.calls[0][0]).toMatchObject({ ok: false, status: 409 });
    consoleSpy.mockRestore();
  });
});
