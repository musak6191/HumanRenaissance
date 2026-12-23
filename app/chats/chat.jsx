"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

const messagePageSize = 30;

function emitSocketEvent(socket, event, payload) {
  return new Promise((resolve, reject) => {
    if (!socket?.connected) {
      reject(new Error("The live chat connection is unavailable."));
      return;
    }

    const timer = setTimeout(() => reject(new Error("The chat server did not respond.")), 10000);
    socket.volatile.emit(event, payload, (result) => {
      clearTimeout(timer);
      if (result?.ok) {
        resolve(result);
      } else {
        reject(new Error(result?.message || "Unable to complete this chat action."));
      }
    });
  });
}

function getParticipantName(participant) {
  return [participant?.familyName, participant?.surname].filter(Boolean).join(" ") || "Unknown user";
}

function formatTime(sentAt) {
  const date = new Date(sentAt);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatGage(value) {
  if (value === null || value === undefined || value === "") return "Not specified";
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function CallIcon({ video }) {
  return video ? (
    <svg viewBox="0 0 42 32" aria-hidden="true">
      <rect x="2" y="5" width="25" height="22" rx="3" />
      <path d="m27 12 12-6v20l-12-6" />
      <path d="M12 16h8M16 12v8" />
    </svg>
  ) : (
    <svg viewBox="0 0 36 36" aria-hidden="true">
      <path d="M10 4 5 7c-2 2 0 9 7 16s14 9 16 7l4-5-8-6-4 4c-3-1-6-4-7-7l4-4-7-8Z" />
      <path d="M21 5h9v9M30 5l-8 8" />
    </svg>
  );
}

function MessageContent({ message }) {
  if (message.type === "picture") {
    return <img className="chat-message-picture" src={message.picture} alt="Shared image" />;
  }
  if (message.type === "speechMemo") {
    return <audio controls src={message.speechMemo}>Audio message</audio>;
  }
  if (message.type === "priceOffer") {
    return (
      <div className="chat-price-offer-message">
        <strong>Price offer</strong>
        <span>Gage: {formatGage(message.content)}</span>
      </div>
    );
  }
  return <p>{message.content}</p>;
}

function ChatMessage({
  message,
  senderName,
  isOwnMessage,
  showSender,
  participants,
  userId,
  onOfferResponse,
  respondingOfferId,
}) {
  const offerResponses = message.offerResponses || [];
  const offerRecipients = participants.filter(
    (participant) => participant.id !== message.senderId,
  );
  const acceptedCount = offerResponses.filter(
    (offerResponse) =>
      offerResponse.response === "accepted" &&
      offerRecipients.some((participant) => participant.id === offerResponse.participantId),
  ).length;
  const myResponse = offerResponses.find(
    (offerResponse) => offerResponse.participantId === userId,
  );
  const canRespondToOffer =
    message.type === "priceOffer" &&
    message.offerStatus === "pending" &&
    message.senderId !== userId &&
    !myResponse;

  return (
    <article className={`chat-message-row${isOwnMessage ? " is-own-message" : ""}`}>
      <div className="chat-message-bubble">
        {showSender && <span className="chat-message-sender">{senderName}</span>}
        <MessageContent message={message} />
        {message.type === "priceOffer" && (
          <div className="chat-offer-response">
            {message.offerStatus === "accepted" ? (
              <span>Accepted · Gage updated to {formatGage(message.content)}</span>
            ) : message.offerStatus === "declined" ? (
              <span>Offer declined</span>
            ) : (
              <>
                <span>
                  {myResponse?.response === "accepted"
                    ? `You accepted · ${acceptedCount} of ${offerRecipients.length} accepted`
                    : `${acceptedCount} of ${offerRecipients.length} recipients accepted`}
                </span>
                {canRespondToOffer && (
                  <div className="chat-offer-response-actions">
                    <button
                      type="button"
                      disabled={respondingOfferId === message.id}
                      onClick={() => onOfferResponse(message.id, "accepted")}
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={respondingOfferId === message.id}
                      onClick={() => onOfferResponse(message.id, "declined")}
                    >
                      Decline
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        <time className="chat-message-time" dateTime={message.sentAt}>
          {formatTime(message.sentAt)}
        </time>
      </div>
    </article>
  );
}

export default function Chat({
  chatId,
  navigation,
  onBack,
  onStartCall,
  embedded = false,
  onMessagesChange,
}) {
  const [user, setUser] = useState(null);
  const [chat, setChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessagesStartId, setNewMessagesStartId] = useState(null);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [respondingOfferId, setRespondingOfferId] = useState(null);
  const [socketJoined, setSocketJoined] = useState(false);
  const [socketError, setSocketError] = useState("");
  const [messageText, setMessageText] = useState("");
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [offerOpen, setOfferOpen] = useState(false);
  const [offerAmount, setOfferAmount] = useState("");
  const messageScrollerRef = useRef(null);
  const socketRef = useRef(null);
  const topSentinelRef = useRef(null);
  const scrollRestoreRef = useRef(null);
  const scrollToBottomRef = useRef(false);
  const loadingOlderRef = useRef(false);
  const mediaInputRef = useRef(null);
  const Screen = embedded ? "section" : "main";

  useEffect(() => {
    onMessagesChange?.(messages.filter((message) => message.type === "picture"));
  }, [messages, onMessagesChange]);

  useEffect(() => {
    let active = true;

    async function loadChat() {
      setLoading(true);
      setLoadError("");
      setActionError("");
      try {
        const [userResponse, chatResponse] = await Promise.all([
          authFetch(`${apiBaseUrl}/api/auth/me`),
          authFetch(`${apiBaseUrl}/api/chat/${chatId}?take=${messagePageSize}`),
        ]);
        const [userResult, chatResult] = await Promise.all([
          userResponse.json(),
          chatResponse.json(),
        ]);

        if (!userResponse.ok) {
          throw new Error(userResult.message || "Unable to load your account.");
        }
        if (!chatResponse.ok) {
          throw new Error(chatResult.message || "Unable to load this chat.");
        }

        if (active) {
          setUser(userResult.user);
          setChat(chatResult);
          setMessages(chatResult.messages.slice().reverse());
          setNewMessagesStartId(chatResult.newMessagesStartId);
          setHasMoreMessages(chatResult.hasMoreMessages);
          setNextCursor(chatResult.nextCursor);
          scrollToBottomRef.current = true;

          const latestMessage = chatResult.messages[0];
          if (latestMessage) {
            try {
              const readResponse = await authFetch(
                `${apiBaseUrl}/api/chat/${chatId}/read`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ messageId: latestMessage.id }),
                },
              );
              if (!readResponse.ok) {
                const readResult = await readResponse.json();
                throw new Error(readResult.message || "Unable to mark chat as read.");
              }
            } catch (requestError) {
              if (active) {
                setActionError(
                  requestError instanceof Error
                    ? requestError.message
                    : "Unable to mark chat as read.",
                );
              }
            }
          }
        }
      } catch (requestError) {
        if (active) {
          setLoadError(requestError instanceof Error ? requestError.message : "Unable to load this chat.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadChat();
    return () => {
      active = false;
    };
  }, [chatId, retryKey]);

  useEffect(() => {
    if (!chat || !user) return undefined;
    let active = true;
    setSocketError("Connecting to the live chat...");
    const socket = io(apiBaseUrl, {
      autoConnect: false,
      withCredentials: true,
    });
    socketRef.current = socket;

    function joinChat() {
      setSocketJoined(false);
      setSocketError("Joining the live chat...");
      socket.emit("chat:join", { chatId }, (result) => {
        if (!active) return;
        if (!result?.ok) {
          setSocketError(result?.message || "Unable to join the live chat.");
          return;
        }
        setSocketError("");
        setSocketJoined(true);
      });
    }

    function receiveMessage(message) {
      if (!active || message.chatId !== chatId) return;
      const scroller = messageScrollerRef.current;
      const isNearBottom =
        !scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
      if (isNearBottom) scrollToBottomRef.current = true;
      setMessages((current) =>
        current.some((existing) => existing.id === message.id)
          ? current
          : [...current, message],
      );
    }

    function receiveOfferUpdate(update) {
      if (!active || update.chatId !== chatId) return;
      setMessages((current) =>
        current.map((message) =>
          message.id === update.message.id ? update.message : message,
        ),
      );
      setChat((current) =>
        current
          ? {
              ...current,
              commission: { ...current.commission, budget: update.commissionBudget },
            }
          : current,
      );
    }

    socket.on("connect", joinChat);
    socket.on("disconnect", () => {
      if (active) {
        setSocketJoined(false);
        setSocketError("Live chat disconnected. Reconnecting...");
      }
    });
    socket.on("connect_error", () => {
      if (active) {
        setSocketJoined(false);
        setSocketError("Unable to connect to the live chat. Reconnecting...");
      }
    });
    socket.on("chat:message", receiveMessage);
    socket.on("chat:offer-updated", receiveOfferUpdate);
    socket.connect();

    return () => {
      active = false;
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [chat?.id, chatId, user?.id]);

  useLayoutEffect(() => {
    const scroller = messageScrollerRef.current;
    if (!scroller) return;

    if (scrollRestoreRef.current) {
      const { height, top } = scrollRestoreRef.current;
      scroller.scrollTop = top + scroller.scrollHeight - height;
      scrollRestoreRef.current = null;
    } else if (scrollToBottomRef.current) {
      scroller.scrollTop = scroller.scrollHeight;
      scrollToBottomRef.current = false;
    }
  }, [messages]);

  const loadOlderMessages = useCallback(async () => {
    if (!chat || !hasMoreMessages || !nextCursor || loadingOlderRef.current) return;
    loadingOlderRef.current = true;
    const scroller = messageScrollerRef.current;
    if (scroller) {
      scrollRestoreRef.current = {
        height: scroller.scrollHeight,
        top: scroller.scrollTop,
      };
    }

    setLoadingOlder(true);
    setActionError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/chat/${chatId}?take=${messagePageSize}&cursor=${encodeURIComponent(nextCursor)}`,
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to load older messages.");
      }

      setMessages((current) => [...result.messages.slice().reverse(), ...current]);
      setHasMoreMessages(result.hasMoreMessages);
      setNextCursor(result.nextCursor);
    } catch (requestError) {
      scrollRestoreRef.current = null;
      setActionError(
        requestError instanceof Error ? requestError.message : "Unable to load older messages.",
      );
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [chat, chatId, hasMoreMessages, nextCursor]);

  useEffect(() => {
    const sentinel = topSentinelRef.current;
    const scroller = messageScrollerRef.current;
    if (!sentinel || !scroller || !hasMoreMessages) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadOlderMessages();
      },
      { root: scroller, rootMargin: "100px 0px 0px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreMessages, loadOlderMessages]);

  const sendMessage = useCallback(async (type, content) => {
    if (!user || sending) return false;
    if (!socketJoined) {
      setActionError("Connecting to the live chat. Please try again shortly.");
      return false;
    }
    setSending(true);
    setActionError("");

    try {
      const result = await emitSocketEvent(socketRef.current, "chat:send-message", {
        chatId,
        type,
        ...(type === "text" || type === "priceOffer" ? { content } : {}),
        ...(type === "picture" ? { picture: content } : {}),
      });

      scrollToBottomRef.current = true;
      setMessages((current) =>
        current.some((message) => message.id === result.message.id)
          ? current
          : [...current, result.message],
      );
      return true;
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : "Unable to send your message.");
      return false;
    } finally {
      setSending(false);
    }
  }, [chatId, sending, socketJoined, user]);

  async function respondToOffer(messageId, decision) {
    if (!socketJoined) {
      setActionError("Connecting to the live chat. Please try again shortly.");
      return;
    }
    setRespondingOfferId(messageId);
    setActionError("");
    try {
      const result = await emitSocketEvent(
        socketRef.current,
        "chat:respond-to-offer",
        { chatId, messageId, response: decision },
      );

      setMessages((current) =>
        current.map((message) =>
          message.id === messageId ? result.message : message,
        ),
      );
      setChat((current) => ({
        ...current,
        commission: { ...current.commission, budget: result.commissionBudget },
      }));
    } catch (requestError) {
      setActionError(
        requestError instanceof Error
      ? requestError.message
      : "Unable to respond to this price offer.",
      );
    } finally {
      setRespondingOfferId(null);
    }
  }

  async function submitMessage(event) {
    event.preventDefault();
    const content = messageText.trim();
    if (!content) return;

    if (await sendMessage("text", content)) setMessageText("");
  }

  async function submitPriceOffer(event) {
    event.preventDefault();
    const amount = Number(offerAmount);
    if (!Number.isFinite(amount) || amount < 0) return;

    if (await sendMessage("priceOffer", String(amount))) {
      setOfferOpen(false);
      setOfferAmount("");
    }
  }

  function handleMediaSelect(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setActionError("Choose an image to share.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setActionError("Images must be 3 MB or smaller.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        sendMessage("picture", reader.result);
      } else {
        setActionError("Unable to read the selected image.");
      }
    };
    reader.onerror = () => setActionError("Unable to read the selected image.");
    reader.readAsDataURL(file);
  }

  if (!chat && loading) {
    return (
      <Screen className={`prompt-page chat-conversation-page${embedded ? " chat-embedded" : ""}`} aria-label={embedded ? "Commission chat" : undefined}>
        {!embedded && navigation}
        {!embedded && <header className="prompt-header" aria-label="Human Renaissance">H</header>}
        <p className="chat-screen-status">Loading chat...</p>
      </Screen>
    );
  }

  if (!chat && loadError) {
    return (
      <Screen className={`prompt-page chat-conversation-page${embedded ? " chat-embedded" : ""}`} aria-label={embedded ? "Commission chat" : undefined}>
        {!embedded && navigation}
        {!embedded && <header className="prompt-header" aria-label="Human Renaissance">H</header>}
        <p className="chat-screen-status" role="alert">
          {loadError}
          {!embedded && <button type="button" className="chat-retry-button" onClick={onBack}>Back to chats</button>}
          <button
            type="button"
            className="chat-retry-button"
            onClick={() => setRetryKey((current) => current + 1)}
          >
            Try again
          </button>
        </p>
      </Screen>
    );
  }

  if (!chat) return null;

  const commission = chat.commission;
  const participants = [
    commission.commissioner,
    ...commission.artists.map(({ artist }) => artist),
  ];
  const otherParticipants = participants.filter((participant) => participant.id !== user?.id);
  const participantNames = otherParticipants.map(getParticipantName).join(", ");
  const isGroupChat = otherParticipants.length > 1;
  const participantById = new Map(
    participants.map((participant) => [participant.id, getParticipantName(participant)]),
  );

  return (
    <Screen className={`prompt-page chat-conversation-page${embedded ? " chat-embedded" : ""}`} aria-label={embedded ? "Commission chat" : undefined}>
      {!embedded && navigation}
      {!embedded && <header className="prompt-header" aria-label="Human Renaissance">H</header>}

      <div className="chat-conversation-toolbar">
        {!embedded && <button
          className="chat-back-button"
          type="button"
          onClick={onBack}
          aria-label="Back to chats"
        >
          <span aria-hidden="true">‹</span>
        </button>}
        <span className="chat-participant-icon" aria-hidden="true">
          {isGroupChat ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="9" cy="8" r="3" />
              <path d="M3 20v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.8M18 14a4.5 4.5 0 0 1 3 4.2V20" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20v-1a7 7 0 0 1 14 0v1" />
            </svg>
          )}
        </span>
        <h1>{participantNames || "Commission participants"}</h1>
        <div className="chat-call-actions">
          <button type="button" aria-label="Start a video call" onClick={() => onStartCall("video")}>
            <CallIcon video />
          </button>
          <button type="button" aria-label="Start a voice call" onClick={() => onStartCall("audio")}>
            <CallIcon />
          </button>
        </div>
      </div>

      <section className="chat-conversation-panel" aria-label="Commission conversation">
        <div className="chat-price-panel">
          <p>Gage: <strong>{formatGage(commission.budget)}</strong></p>
          <button
            className="chat-price-offer-button"
            type="button"
            disabled={!socketJoined}
            onClick={() => {
              setOfferAmount(commission.budget === null ? "" : String(commission.budget));
              setActionError("");
              setOfferOpen(true);
            }}
          >
            Price offer
          </button>
        </div>

        <div className="chat-messages-scroller" ref={messageScrollerRef}>
          <div className="chat-message-top-sentinel" ref={topSentinelRef} />
          {loadingOlder && <p className="chat-history-status">Loading earlier messages...</p>}
          {actionError && !offerOpen && (
            <p className="chat-history-status" role="alert">{actionError}</p>
          )}
          {!hasMoreMessages}
          <div className="chat-message-list" aria-live="polite">
            {messages.map((message) => (
              <Fragment key={message.id}>
                {message.id === newMessagesStartId && (
                  <p className="chat-new-messages-divider" role="separator">
                    New messages
                  </p>
                )}
                <ChatMessage
                  message={message}
                  senderName={participantById.get(message.senderId) || "Participant"}
                  isOwnMessage={message.senderId === user?.id}
                  showSender={isGroupChat}
                  participants={participants}
                  userId={user?.id}
                  onOfferResponse={respondToOffer}
                  respondingOfferId={respondingOfferId}
                />
              </Fragment>
            ))}
          </div>
        </div>

        {socketError && !offerOpen && (
          <p className="chat-action-error" role="status">{socketError}</p>
        )}
        <form className="chat-composer" onSubmit={submitMessage}>
          <label className="sr-only" htmlFor="chat-message-input">Write a message</label>
          <input
            id="chat-message-input"
            value={messageText}
            onChange={(event) => setMessageText(event.target.value)}
            placeholder="Write message..."
            autoComplete="off"
          />
          <button
            className="chat-media-button"
            type="button"
            aria-label="Attach an image"
            onClick={() => mediaInputRef.current?.click()}
            disabled={sending || !socketJoined}
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <circle cx="8.5" cy="9" r="1.5" />
              <path d="m21 15-4.5-4.5L8 19" />
            </svg>
          </button>
          <input
            ref={mediaInputRef}
            className="sr-only"
            type="file"
            accept="image/*"
            aria-label="Attach an image"
            onChange={handleMediaSelect}
          />
          <button
            className="chat-send-button"
            type="submit"
            disabled={sending || !messageText.trim() || !socketJoined}
            aria-label="Send message"
          >
            <span aria-hidden="true">➤</span>
          </button>
        </form>
      </section>

      {offerOpen && (
        <div className="chat-modal-backdrop">
          <section
            className="chat-price-offer-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-price-offer-title"
          >
            <h2 id="chat-price-offer-title">Make a price offer</h2>
            <form onSubmit={submitPriceOffer}>
              {actionError && <p className="chat-action-error" role="alert">{actionError}</p>}
              {socketError && <p className="chat-action-error" role="status">{socketError}</p>}
              <label htmlFor="chat-price-offer-amount">Gage</label>
              <input
                id="chat-price-offer-amount"
                type="number"
                min="0"
                step="0.01"
                required
                value={offerAmount}
                onChange={(event) => setOfferAmount(event.target.value)}
              />
              <div className="chat-price-offer-actions">
                <button type="button" onClick={() => setOfferOpen(false)}>Cancel</button>
                <button type="submit" disabled={sending || !socketJoined}>Send offer</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </Screen>
  );
}
