"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

const pageSize = 20;

function getParticipantName(participant) {
  return [participant?.familyName, participant?.surname].filter(Boolean).join(" ") || "Unknown user";
}

function getInitials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function getLatestMessagePreview(message) {
  if (!message) return "No messages yet";
  if (message.type === "picture") return "Image";
  if (message.type === "speechMemo") return "Voice message";
  if (message.type === "priceOffer") return `Price offer: ${message.content}`;
  return message.content || "No messages yet";
}

function ChatItem({ chat, participants, onSelectChat }) {
  const name = participants.map(getParticipantName).join(", ") || "Unknown user";
  const picture = participants.find((participant) => participant.portfolioPictures?.length)
    ?.portfolioPictures[0].objectKey;
  const Item = onSelectChat ? "button" : "article";

  return (
    <Item
      className={`chat-item${onSelectChat ? " chat-item-button" : ""}`}
      {...(onSelectChat ? { type: "button", onClick: () => onSelectChat(chat.id) } : {})}
    >
      {picture ? (
        <img className="chat-avatar" src={picture} alt="" />
      ) : (
        <span className="chat-avatar chat-avatar-fallback" aria-hidden="true">
          {getInitials(name)}
        </span>
      )}
      <span className="chat-item-copy">
        <span className="chat-item-name">{name}</span>
        <span className="chat-item-message">
          {getLatestMessagePreview(chat.messages?.[0])}
        </span>
      </span>
    </Item>
  );
}

export default function ChatOverview({ navigation, onSelectChat }) {
  const [user, setUser] = useState(null);
  const [chats, setChats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const listRef = useRef(null);
  const sentinelRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function loadInitialChats() {
      setLoading(true);
      setError("");
      try {
        const userResponse = await authFetch(`${apiBaseUrl}/api/auth/me`);
        const userResult = await userResponse.json();
        if (!userResponse.ok) {
          throw new Error(userResult.message || "Unable to load your account.");
        }

        if (!active) return;
        setUser(userResult.user);

        const response = await authFetch(`${apiBaseUrl}/api/chat?skip=0&take=${pageSize}`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load chats.");
        }

        if (active) {
          setChats(result);
          setHasMore(result.length === pageSize);
        }
      } catch (requestError) {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Unable to load chats.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadInitialChats();
    return () => {
      active = false;
    };
  }, [retryKey]);

  const loadMoreChats = useCallback(async () => {
    if (!user || loading || loadingMore || !hasMore) return;

    setLoadingMore(true);
    setError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/chat?skip=${chats.length}&take=${pageSize}`,
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to load more chats.");
      }

      setChats((current) => [...current, ...result]);
      setHasMore(result.length === pageSize);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load more chats.");
    } finally {
      setLoadingMore(false);
    }
  }, [chats.length, hasMore, loading, loadingMore, user]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const list = listRef.current;
    if (!sentinel || !list || !hasMore) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMoreChats();
      },
      { root: list, rootMargin: "80px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMoreChats]);

  return (
    <main className="prompt-page chat-overview-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>
      <h1 className="chat-overview-title">Your Chats</h1>

      <section className="chat-panel" aria-label="Your chats">
        <div className="chat-list" ref={listRef}>
          {loading ? (
            <p className="chat-list-status">Loading chats...</p>
          ) : error && chats.length === 0 ? (
            <p className="chat-list-status" role="alert">
              {error}
              <button
                className="chat-retry-button"
                type="button"
                onClick={() => setRetryKey((current) => current + 1)}
              >
                Try again
              </button>
            </p>
          ) : chats.length === 0 ? (
            <p className="chat-list-status">No chats yet.</p>
          ) : (
            chats.map((chat) => {
              const participants = [
                chat.commission?.commissioner,
                ...(chat.commission?.artists || []).map(({ artist }) => artist),
              ].filter((participant) => participant && participant.id !== user?.id);
              return (
                <ChatItem
                  key={chat.id}
                  chat={chat}
                  participants={participants}
                  onSelectChat={onSelectChat}
                />
              );
            })
          )}
          {error && chats.length > 0 && (
            <p className="chat-list-status" role="alert">
              {error}
              <button className="chat-retry-button" type="button" onClick={loadMoreChats}>
                Try again
              </button>
            </p>
          )}
          {loadingMore && <p className="chat-list-status">Loading more chats...</p>}
          {hasMore && <div className="chat-list-sentinel" ref={sentinelRef} aria-hidden="true" />}
        </div>
      </section>
    </main>
  );
}
