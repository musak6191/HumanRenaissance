import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { models, service } = vi.hoisted(() => ({
  models: { chat: {}, message: {}, chatRead: {}, priceOfferResponse: {}, commission: {}, $transaction: vi.fn() },
  service: {
    createChatMessage: vi.fn(),
    respondToPriceOffer: vi.fn(),
    broadcastChatEvent: vi.fn(),
  },
}));

vi.mock("../prisma.js", () => ({ default: models }));
vi.mock("../modules/commission/chat.service.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    createChatMessage: (...args) => service.createChatMessage(...args),
    respondToPriceOffer: (...args) => service.respondToPriceOffer(...args),
  };
});
vi.mock("../socket.js", () => ({ broadcastChatEvent: (...args) => service.broadcastChatEvent(...args) }));
vi.mock("../services/webPushService.js", () => ({ sendChatMessagePushNotifications: vi.fn().mockResolvedValue(undefined) }));

import router from "../routes/chat.js";
import { ChatServiceError } from "../modules/commission/chat.service.js";

function route(method, path) {
  const layer = router.stack.find((entry) => entry.route?.path === path && entry.route.methods[method]);
  return layer.route.stack.map(({ handle }) => handle);
}

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
}

async function run(stack, request) {
  const res = response();
  for (const handler of stack) await handler(request, res, () => {});
  return res;
}

const artist = { userId: "artist-1", accountType: "artist" };
const commissioner = { userId: "commissioner-1", accountType: "commissioner" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const model of Object.values(models)) {
    if (model && typeof model === "object") {
      for (const key of Object.keys(model)) delete model[key];
    }
  }
});
afterEach(() => vi.restoreAllMocks());

describe("GET /chat", () => {
  it("returns an empty list for empty database results", async () => {
    models.chat.findMany = vi.fn().mockResolvedValue([]);
    const res = await run(route("get", "/chat"), { user: artist, query: {} });
    expect(res.body).toEqual({ chats: [], hasMore: false, nextCursor: null });
  });
  it("rejects invalid pagination and cursor input", async () => {
    models.chat.findMany = vi.fn();
    const badTake = await run(route("get", "/chat"), { user: artist, query: { take: "51" } });
    expect(badTake.statusCode).toBe(400);
    const badCursor = await run(route("get", "/chat"), { user: artist, query: { cursor: "bad" } });
    expect(badCursor.statusCode).toBe(400);
    expect(models.chat.findMany).not.toHaveBeenCalled();
  });
  it("returns chats and pagination cursor for correct input", async () => {
    models.chat.findMany = vi.fn().mockResolvedValue([
      { id: "chat-1", lastMessageAt: new Date("2026-01-01T00:00:00Z") },
      { id: "chat-2", lastMessageAt: new Date("2025-12-31T00:00:00Z") },
    ]);
    const res = await run(route("get", "/chat"), { user: commissioner, query: { take: "1", cursor: JSON.stringify({ chatId: "chat-9", lastMessageAt: "2026-01-02T00:00:00Z" }) } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ chats: [{ id: "chat-1" }], hasMore: true, nextCursor: expect.any(String) });
  });
  it("rejects users without chat access", async () => {
    const res = await run(route("get", "/chat"), { user: { userId: "other", accountType: "admin" }, query: {} });
    expect(res.statusCode).toBe(403);
  });
});

describe("GET chat details and media", () => {
  it("returns 404 for absent commission chat media and valid media on correct input", async () => {
    expect((await run(route("get", "/chat/commission/:commissionId"), { user: { userId: "other", accountType: "admin" }, params: { commissionId: "c1" } })).statusCode).toBe(403);
    models.chat.findFirst = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "chat-1", messages: [{ id: "m1", picture: "pic" }] });
    expect((await run(route("get", "/chat/commission/:commissionId"), { user: artist, params: { commissionId: "c1" } })).statusCode).toBe(404);
    const res = await run(route("get", "/chat/commission/:commissionId"), { user: artist, params: { commissionId: "c1" } });
    expect(res.body).toEqual({ chatId: "chat-1", pictures: [{ id: "m1", picture: "pic" }] });
  });
  it("rejects invalid message pagination and missing chats", async () => {
    expect((await run(route("get", "/chat/:id"), { user: { userId: "other", accountType: "admin" }, params: { id: "c1" }, query: {} })).statusCode).toBe(403);
    expect((await run(route("get", "/chat/:id"), { user: artist, params: { id: "c1" }, query: { take: "0" } })).statusCode).toBe(400);
    models.chat.findFirst = vi.fn().mockResolvedValue(null);
    expect((await run(route("get", "/chat/:id"), { user: artist, params: { id: "c1" }, query: {} })).statusCode).toBe(404);
  });
  it("rejects a cursor from another chat and returns correct messages/read state", async () => {
    models.chat.findFirst = vi.fn().mockResolvedValue({ id: "chat-1", createdAt: new Date("2026-01-01T00:00:00Z") });
    models.message.findFirst = vi.fn().mockResolvedValueOnce(null);
    expect((await run(route("get", "/chat/:id"), { user: artist, params: { id: "chat-1" }, query: { cursor: "foreign" } })).statusCode).toBe(400);
    models.message.findFirst = vi.fn().mockResolvedValueOnce({ id: "m0" }).mockResolvedValueOnce({ id: "m2" });
    models.message.findMany = vi.fn().mockResolvedValue([{ id: "m1" }, { id: "m2" }]);
    models.chatRead.findUnique = vi.fn().mockResolvedValue({ lastReadAt: new Date("2026-01-01T00:00:00Z"), lastReadMessageId: "m0" });
    const res = await run(route("get", "/chat/:id"), { user: artist, params: { id: "chat-1" }, query: { take: "1", cursor: "m0" } });
    expect(res.body).toMatchObject({ messages: [{ id: "m1" }], hasMoreMessages: true, nextCursor: "m1", newMessagesStartId: "m2" });
  });
});

describe("read state and chat message actions", () => {
  it("requires a message ID and rejects an ID outside the chat", async () => {
    const stack = route("post", "/chat/:id/read");
    expect((await run(stack, { user: { userId: "other", accountType: "admin" }, params: { id: "chat-1" }, body: { messageId: "m1" } })).statusCode).toBe(403);
    expect((await run(stack, { user: artist, params: { id: "chat-1" }, body: {} })).statusCode).toBe(400);
    models.chat.findFirst = vi.fn().mockResolvedValue({ id: "chat-1" });
    models.message.findFirst = vi.fn().mockResolvedValue(null);
    expect((await run(stack, { user: artist, params: { id: "chat-1" }, body: { messageId: "x" } })).statusCode).toBe(400);
  });
  it("stores a later read position and returns 204", async () => {
    models.chat.findFirst = vi.fn().mockResolvedValue({ id: "chat-1" });
    models.message.findFirst = vi.fn().mockResolvedValue({ id: "m1", sentAt: new Date("2026-01-02T00:00:00Z") });
    models.chatRead.findUnique = vi.fn().mockResolvedValue(null);
    models.chatRead.upsert = vi.fn().mockResolvedValue({});
    const res = await run(route("post", "/chat/:id/read"), { user: artist, params: { id: "chat-1" }, body: { messageId: "m1" } });
    expect(res.statusCode).toBe(204);
    expect(models.chatRead.upsert).toHaveBeenCalledOnce();
  });
  it("delegates correct message and offer inputs and returns service validation errors", async () => {
    service.createChatMessage.mockRejectedValueOnce(new ChatServiceError(400, "Message text is required."));
    const invalidMessage = await run(route("post", "/chat/:id/message"), { user: artist, params: { id: "chat-1" }, body: {} });
    expect(invalidMessage.statusCode).toBe(400);
    service.createChatMessage.mockResolvedValue({ id: "m1", text: "Hello" });
    const message = await run(route("post", "/chat/:id/message"), { user: artist, params: { id: "chat-1" }, body: { text: "Hello" } });
    expect(message.statusCode).toBe(201);
    expect(service.broadcastChatEvent).toHaveBeenCalledWith("chat-1", "chat:message", { id: "m1", text: "Hello" });
    service.respondToPriceOffer.mockRejectedValueOnce(new ChatServiceError(400, "Invalid response."));
    expect((await run(route("post", "/chat/:id/message/:messageId/offer-response"), { user: artist, params: { id: "chat-1", messageId: "m1" }, body: {} })).statusCode).toBe(400);
    service.respondToPriceOffer.mockResolvedValue({ response: "accepted" });
    const offer = await run(route("post", "/chat/:id/message/:messageId/offer-response"), { user: commissioner, params: { id: "chat-1", messageId: "m1" }, body: { response: "accepted" } });
    expect(offer.body).toEqual({ response: "accepted" });
  });
  it("disallows creating, updating, or deleting chats directly", async () => {
    expect((await run(route("post", "/chat"), { user: artist, body: {} })).statusCode).toBe(405);
    expect((await run(route("put", "/chat/:id"), { user: artist, params: { id: "chat-1" }, body: {} })).statusCode).toBe(405);
    expect((await run(route("delete", "/chat/:id"), { user: artist, params: { id: "chat-1" } })).statusCode).toBe(405);
  });

  it("returns 500 when chat list, media, detail, or read-state database calls fail", async () => {
    models.chat.findMany = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("get", "/chat"), { user: artist, query: {} })).statusCode).toBe(500);

    models.chat.findFirst = vi.fn().mockRejectedValue(new Error("db"));
    expect((await run(route("get", "/chat/commission/:commissionId"), { user: artist, params: { commissionId: "commission-1" } })).statusCode).toBe(500);
    expect((await run(route("get", "/chat/:id"), { user: artist, params: { id: "chat-1" }, query: {} })).statusCode).toBe(500);
    expect((await run(route("post", "/chat/:id/read"), { user: artist, params: { id: "chat-1" }, body: { messageId: "message-1" } })).statusCode).toBe(500);
  });

  it("returns 500 when message or price-offer service calls fail unexpectedly", async () => {
    service.createChatMessage.mockRejectedValue(new Error("service error"));
    const message = await run(route("post", "/chat/:id/message"), { user: artist, params: { id: "chat-1" }, body: { text: "hello" } });
    expect(message.statusCode).toBe(500);
    expect(message.body).toEqual({ message: "Failed to create message." });

    service.respondToPriceOffer.mockRejectedValue(new Error("service error"));
    const offer = await run(route("post", "/chat/:id/message/:messageId/offer-response"), { user: commissioner, params: { id: "chat-1", messageId: "message-1" }, body: { response: "accepted" } });
    expect(offer.statusCode).toBe(500);
    expect(offer.body).toEqual({ message: "Failed to respond to price offer." });
  });
});

describe("chat.service unit cases", () => {
  it("rejects empty and invalid messages, and creates a valid participant message", async () => {
    const { createChatMessage, ChatServiceError } = await vi.importActual("../modules/commission/chat.service.js");
    models.$transaction.mockImplementation((callback) => callback(models));
    models.chat.findFirst = vi.fn().mockResolvedValue({ commission: { commissionerId: "commissioner-1", artists: [{ artistId: "artist-1" }] } });
    await expect(createChatMessage("chat-1", artist, { senderId: "artist-1", senderType: "artist", type: "text" })).rejects.toMatchObject({ status: 400 });
    await expect(createChatMessage("chat-1", artist, { senderId: "someone-else", senderType: "artist", type: "text", content: "hi" })).rejects.toMatchObject({ status: 403 });
    expect(ChatServiceError).toBeTypeOf("function");

    models.message.create = vi.fn().mockResolvedValue({ id: "message-1", type: "text", content: "hello" });
    models.chat.update = vi.fn().mockResolvedValue({ id: "chat-1" });
    const result = await createChatMessage("chat-1", artist, { senderId: "artist-1", senderType: "artist", type: "text", content: " hello " });
    expect(result).toEqual({ id: "message-1", type: "text", content: "hello" });
    expect(models.message.create).toHaveBeenCalledWith({ data: expect.objectContaining({ chatId: "chat-1", content: "hello" }), include: { offerResponses: { select: { participantId: true, response: true } } } });
  });

  it("rejects invalid price-offer responses and stores a correct acceptance", async () => {
    const { respondToPriceOffer } = await vi.importActual("../modules/commission/chat.service.js");
    models.$transaction.mockImplementation((callback) => callback(models));
    await expect(respondToPriceOffer("chat-1", "offer-1", artist, "maybe")).rejects.toMatchObject({ status: 400 });
    models.chat.findFirst = vi.fn().mockResolvedValue({ commission: { id: "commission-1", budget: 50, commissionerId: "commissioner-1", artists: [{ artistId: "artist-1" }] } });
    models.message.findFirst = vi.fn().mockResolvedValue({ id: "offer-1", senderId: "commissioner-1", content: "125", offerStatus: "pending", offerResponses: [] });
    models.priceOfferResponse.create = vi.fn().mockResolvedValue({});
    models.commission.update = vi.fn().mockResolvedValue({});
    models.message.update = vi.fn().mockResolvedValue({ id: "offer-1", offerStatus: "accepted" });
    await expect(respondToPriceOffer("chat-1", "offer-1", artist, "accepted")).resolves.toEqual({ message: { id: "offer-1", offerStatus: "accepted" }, commissionBudget: 125 });
    expect(models.commission.update).toHaveBeenCalledWith({ where: { id: "commission-1" }, data: { budget: 125 } });
  });
});
