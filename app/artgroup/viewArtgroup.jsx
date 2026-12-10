"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl, authFetch } from "../lib/authFetch";
import ArtgroupBoard from "./ArtgroupBoard";

const accessDescription = {
  public: "Open to artists — you can join immediately.",
  invitation: "The group owner must accept new members.",
  private: "This group is private and is not open for joining.",
};

export default function ViewArtgroup({ artGroupId, navigation, onBack, onJoined }) {
  const [artGroup, setArtGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadArtgroup() {
      setLoading(true);
      setError("");
      try {
        const response = await authFetch(
          `${apiBaseUrl}/api/artgroup/${encodeURIComponent(artGroupId)}`,
        );
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load this art group.");
        }
        if (active) setArtGroup(result);
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load this art group.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadArtgroup();
    return () => {
      active = false;
    };
  }, [artGroupId, retryKey]);

  async function joinArtgroup() {
    if (
      !artGroup ||
      joining ||
      artGroup.alreadyMember ||
      artGroup.alreadyRequested ||
      !["public", "invitation"].includes(artGroup.visibility)
    ) {
      return;
    }

    setJoining(true);
    setError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/artgroup/${encodeURIComponent(artGroupId)}/join`,
        { method: "POST" },
      );
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setArtGroup((current) => {
            if (!current) return current;
            return result.message === "Your request is already pending."
              ? { ...current, alreadyRequested: true }
              : { ...current, alreadyMember: true };
          });
        }
        throw new Error(result.message || "Unable to join this art group.");
      }

      if (result.requested) {
        setArtGroup((current) =>
          current ? { ...current, alreadyRequested: true } : current,
        );
      } else {
        setArtGroup((current) => ({
          ...current,
          alreadyMember: true,
          _count: { ...current._count, artists: current._count.artists + 1 },
        }));
        if (artGroup.visibility === "public") {
          onJoined();
        }
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to join this art group.",
      );
    } finally {
      setJoining(false);
    }
  }

  const memberCount = artGroup?._count?.artists ?? 0;
  const canJoin =
    ["public", "invitation"].includes(artGroup?.visibility) &&
    !artGroup?.alreadyMember &&
    !artGroup?.alreadyRequested;
  let joinButtonLabel = "Private group";
  if (joining) {
    joinButtonLabel = "Joining...";
  } else if (artGroup?.alreadyMember) {
    joinButtonLabel = "Already a member";
  } else if (artGroup?.alreadyRequested) {
    joinButtonLabel = "Request sent";
  } else if (canJoin) {
    joinButtonLabel = artGroup.visibility === "invitation" ? "Request to join" : "Join";
  } else if (artGroup?.visibility === "invitation") {
    joinButtonLabel = "Invitation required";
  }

  return (
    <main className="prompt-page artgroup-detail-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>

      <button className="artgroup-back-button" type="button" onClick={onBack}>
        Back to art groups
      </button>

      {loading ? (
        <section className="artgroup-detail-panel" aria-label="Art group details">
          <p className="chat-list-status">Loading art group...</p>
        </section>
      ) : error && !artGroup ? (
        <section className="artgroup-detail-panel" aria-label="Art group details">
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
        </section>
      ) : artGroup ? (
        <section className="artgroup-detail-panel" aria-label={`${artGroup.artStyle} art group`}>
          <header className="artgroup-detail-header">
            {artGroup.logo ? (
              <img className="artgroup-detail-avatar" src={artGroup.logo} alt="" />
            ) : (
              <span className="artgroup-detail-avatar" aria-hidden="true" />
            )}
            <div className="artgroup-detail-heading">
              <div className="artgroup-detail-title-row">
                <h1>{artGroup.artStyle}</h1>
                <button
                  className="artgroup-join-button"
                  type="button"
                  onClick={joinArtgroup}
                  disabled={!canJoin || joining}
                >
                  {joinButtonLabel}
                </button>
              </div>
              <p>
                {memberCount} {memberCount === 1 ? "member" : "members"}
              </p>
            </div>
          </header>

          <div className="artgroup-detail-info">
            <section aria-labelledby="artgroup-interests-heading">
              <h2 id="artgroup-interests-heading">Interests</h2>
              {artGroup.interests?.length ? (
                <ul className="artgroup-interest-list">
                  {artGroup.interests.map(({ interest }) => (
                    <li key={interest}>{interest}</li>
                  ))}
                </ul>
              ) : (
                <p>No interests added yet.</p>
              )}
            </section>

            <section aria-labelledby="artgroup-access-heading">
              <h2 id="artgroup-access-heading">Joining</h2>
              <p>{accessDescription[artGroup.visibility] || "Joining information unavailable."}</p>
            </section>
          </div>

          <ArtgroupBoard
            key={artGroup.alreadyMember ? "member" : "visitor"}
            artGroupId={artGroup.id}
          />

          {error && (
            <p className="artgroup-join-error" role="alert">
              {error}
            </p>
          )}
          {artGroup.alreadyMember && (
            <p className="artgroup-join-success" role="status">
              You are already a member of an art group.
            </p>
          )}
        </section>
      ) : null}
    </main>
  );
}
