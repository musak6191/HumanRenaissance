"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

const pageSize = 20;

export default function ArtgroupOverview({
  navigation,
  onSelectArtgroup,
  onCreateArtgroup,
}) {
  const [artGroups, setArtGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [alreadyMember, setAlreadyMember] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const listRef = useRef(null);
  const sentinelRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function loadArtGroups() {
      setLoading(true);
      setError("");
      setAlreadyMember(false);
      try {
        const query = new URLSearchParams({ take: String(pageSize) });
        const response = await authFetch(`${apiBaseUrl}/api/artgroup/joinable?${query}`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load art groups.");
        }

        if (active) {
          setArtGroups(result.artGroups);
          setHasMore(result.hasMore);
          setNextCursor(result.nextCursor);
          setAlreadyMember(result.alreadyMember === true);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load art groups.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadArtGroups();
    return () => {
      active = false;
    };
  }, [retryKey]);

  const loadMoreArtGroups = useCallback(async () => {
    if (loading || loadingMore || !hasMore || !nextCursor) return;

    setLoadingMore(true);
    setError("");
    try {
      const query = new URLSearchParams({
        take: String(pageSize),
        cursor: nextCursor,
      });
      const response = await authFetch(`${apiBaseUrl}/api/artgroup/joinable?${query}`);
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to load more art groups.");
      }

      if (result.alreadyMember) {
        setArtGroups([]);
        setAlreadyMember(true);
      } else {
        setArtGroups((current) => [...current, ...result.artGroups]);
      }
      setHasMore(result.hasMore);
      setNextCursor(result.nextCursor);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load more art groups.",
      );
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loading, loadingMore, nextCursor]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    const list = listRef.current;
    if (!sentinel || !list || !hasMore) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMoreArtGroups();
      },
      { root: list, rootMargin: "80px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMoreArtGroups]);

  return (
    <main className="prompt-page artgroup-overview-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>
      <div className = "global-header">
        <h1 className="chat-overview-title">Join Artgroup</h1>
        <p>Join different artgroups, depending on your artstyle.</p>
      </div>

      <section className="chat-panel artgroup-panel" aria-label="Joinable art groups">
        <div className="chat-list" ref={listRef}>
          {loading ? (
            <p className="chat-list-status">Loading art groups...</p>
          ) : error && artGroups.length === 0 ? (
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
          ) : alreadyMember ? (
            <p className="chat-list-status">You are already part of an art group.</p>
          ) : artGroups.length === 0 ? (
            <p className="chat-list-status">No art groups to join yet.</p>
          ) : (
            artGroups.map((artGroup) => (
              <button
                className="artgroup-item artgroup-item-button"
                key={artGroup.id}
                type="button"
                onClick={() => onSelectArtgroup(artGroup.id)}
              >
                {artGroup.logo ? (
                  <img className="artgroup-avatar" src={artGroup.logo} alt="" />
                ) : (
                  <span className="artgroup-avatar" aria-hidden="true" />
                )}
                <span className="artgroup-item-copy">
                  <span className="artgroup-item-style">{artGroup.artStyle}</span>
                  <span className="artgroup-item-interests">
                    {(artGroup.interests || [])
                      .slice(0, 3)
                      .map(({ interest }) => interest)
                      .join(", ")}
                  </span>
                </span>
              </button>
            ))
          )}
          {error && artGroups.length > 0 && (
            <p className="chat-list-status" role="alert">
              {error}
              <button className="chat-retry-button" type="button" onClick={loadMoreArtGroups}>
                Try again
              </button>
            </p>
          )}
          {loadingMore && <p className="chat-list-status">Loading more art groups...</p>}
          {hasMore && (
            <div className="chat-list-sentinel" ref={sentinelRef} aria-hidden="true" />
          )}
        </div>
      </section>
      <button
        className="new-commission-button"
        type="button"
        aria-label="Create an art group"
        onClick={onCreateArtgroup}
      >
        <span aria-hidden="true" />
      </button>
    </main>
  );
}
