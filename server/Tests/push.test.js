import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { upsertMock, findManyMock, deleteManyMock, webPushMock } = vi.hoisted(() => ({
  upsertMock: vi.fn(), findManyMock: vi.fn(), deleteManyMock: vi.fn(),
  webPushMock: { setVapidDetails: vi.fn(), sendNotification: vi.fn() },
}));
vi.mock("../prisma.js", () => ({ default: { pushSubscription: {
  upsert: (...args) => upsertMock(...args),
  findMany: (...args) => findManyMock(...args),
  deleteMany: (...args) => deleteManyMock(...args),
} } }));
vi.mock("web-push", () => ({
  setVapidDetails: (...args) => webPushMock.setVapidDetails(...args),
  sendNotification: (...args) => webPushMock.sendNotification(...args),
}));

import router from "../routes/push.js";

function getRoute(method, path) {
  return router.stack.find((entry) => entry.route?.path === path && entry.route.methods[method]).route.stack[0].handle;
}
function makeResponse() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}
async function run(handler, request) {
  const response = makeResponse();
  await handler(request, response);
  return response;
}

const validSubscription = {
  endpoint: "https://push.example.test/subscription/123",
  keys: { p256dh: "public-key", auth: "auth-key" },
};

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
});

describe("GET /push/vapid-public-key", () => {
  it("returns 503 when push configuration is empty or incomplete", async () => {
    const handler = getRoute("get", "/push/vapid-public-key");
    expect((await run(handler, {})).statusCode).toBe(503);
    process.env.VAPID_PUBLIC_KEY = "public-key";
    expect((await run(handler, {})).statusCode).toBe(503);
  });
  it("returns the configured public key", async () => {
    process.env.VAPID_PUBLIC_KEY = "public-key";
    process.env.VAPID_PRIVATE_KEY = "private-key";
    const response = await run(getRoute("get", "/push/vapid-public-key"), {});
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ publicKey: "public-key" });
  });
});

describe("POST /push/subscribe", () => {
  it("rejects empty and malformed subscriptions", async () => {
    const handler = getRoute("post", "/push/subscribe");
    expect((await run(handler, { body: {}, user: { userId: "user-1" } })).statusCode).toBe(400);
    expect((await run(handler, { body: { ...validSubscription, endpoint: "http://push.example.test/sub" }, user: { userId: "user-1" } })).statusCode).toBe(400);
    expect((await run(handler, { body: { ...validSubscription, keys: { p256dh: "", auth: "a" } }, user: { userId: "user-1" } })).statusCode).toBe(400);
    expect(upsertMock).not.toHaveBeenCalled();
  });
  it("saves a correct subscription for the authenticated user", async () => {
    upsertMock.mockResolvedValue({});
    const response = await run(getRoute("post", "/push/subscribe"), { body: validSubscription, user: { userId: "user-1" } });
    expect(response.statusCode).toBe(201);
    expect(response.body).toEqual({ message: "Push subscription saved." });
    expect(upsertMock).toHaveBeenCalledWith({
      where: { endpoint: validSubscription.endpoint },
      create: expect.objectContaining({ endpoint: validSubscription.endpoint, p256dh: "public-key", auth: "auth-key", userId: "user-1", id: expect.any(String) }),
      update: { p256dh: "public-key", auth: "auth-key", userId: "user-1" },
    });
  });
  it("returns 500 if saving the subscription fails", async () => {
    upsertMock.mockRejectedValue(new Error("db"));
    const response = await run(getRoute("post", "/push/subscribe"), { body: validSubscription, user: { userId: "user-1" } });
    expect(response.statusCode).toBe(500);
    expect(response.body).toEqual({ message: "Failed to save push subscription." });
  });
});

describe("webPushService notification helpers", () => {
  beforeEach(() => {
    process.env.VAPID_PUBLIC_KEY = "public-key";
    process.env.VAPID_PRIVATE_KEY = "private-key";
    process.env.FRONTEND_URL = "https://human.example.test";
  });

  it("does nothing for empty recipients and reports invalid message input", async () => {
    const { sendChatMessagePushNotifications, sendIncomingCallPushNotifications } = await vi.importActual("../services/webPushService.js");
    await sendChatMessagePushNotifications([], "chat-1", { type: "text", content: "hello" });
    await sendIncomingCallPushNotifications([], "chat-1", "video", "Ada");
    expect(findManyMock).not.toHaveBeenCalled();
    await expect(sendChatMessagePushNotifications(["user-1"], "chat-1", null)).rejects.toThrow();
  });

  it("sends correct chat and incoming-call notifications", async () => {
    const { sendChatMessagePushNotifications, sendIncomingCallPushNotifications } = await vi.importActual("../services/webPushService.js");
    findManyMock.mockResolvedValue([{ id: "sub-1", endpoint: "https://push.example.test/a", p256dh: "p", auth: "a" }]);
    webPushMock.sendNotification.mockResolvedValue({});

    await sendChatMessagePushNotifications(["user-1", "user-1"], "chat/one", { type: "text", content: "hello" });
    await sendIncomingCallPushNotifications(["user-2"], "chat-2", "video", "Ada Lovelace");

    expect(findManyMock).toHaveBeenNthCalledWith(1, expect.objectContaining({ where: { userId: { in: ["user-1"] } } }));
    const chatPayload = JSON.parse(webPushMock.sendNotification.mock.calls[0][1]);
    expect(chatPayload).toEqual({ title: "New chat message", body: "hello", url: "https://human.example.test/?chatId=chat%2Fone" });
    const callPayload = JSON.parse(webPushMock.sendNotification.mock.calls[1][1]);
    expect(callPayload).toMatchObject({ title: "Incoming video call", body: "Ada Lovelace is calling you." });
  });

  it("handles wrong/empty notification data and removes expired subscriptions", async () => {
    const { sendChatMessagePushNotifications, sendIncomingCallPushNotifications } = await vi.importActual("../services/webPushService.js");
    findManyMock.mockResolvedValue([]);
    await sendChatMessagePushNotifications(["user-1"], "chat-1", { type: "picture" });
    expect(webPushMock.sendNotification).not.toHaveBeenCalled();

    findManyMock.mockResolvedValue([{ id: "expired-1", endpoint: "https://push.example.test/a", p256dh: "p", auth: "a" }]);
    webPushMock.sendNotification.mockRejectedValue({ statusCode: 410 });
    deleteManyMock.mockResolvedValue({ count: 1 });
    await sendIncomingCallPushNotifications(["user-1"], "chat-1", "audio", "Artist");
    expect(deleteManyMock).toHaveBeenCalledWith({ where: { id: "expired-1" } });
  });
});
