"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

function getMemberName(artist) {
  return [artist.familyName, artist.surname].filter(Boolean).join(" ") || "Artist";
}

function getInitials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

export default function ManageArtgroup({ navigation, onBrowseArtgroups }) {
  const [artGroup, setArtGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadArtgroup() {
      setLoading(true);
      setError("");
      try {
        const response = await authFetch(`${apiBaseUrl}/api/artgroup/mine`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load your art group.");
        }
        if (active) setArtGroup(result.artGroup);
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load your art group.",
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
  }, [retryKey]);

  return (
    <main className="prompt-page manage-artgroup-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>

      {loading ? (
        <section className="manage-artgroup-status">
          <p>Loading your art group...</p>
        </section>
      ) : error ? (
        <section className="manage-artgroup-status" role="alert">
          <p>{error}</p>
          <button
            className="chat-retry-button"
            type="button"
            onClick={() => setRetryKey((current) => current + 1)}
          >
            Try again
          </button>
        </section>
      ) : !artGroup ? (
        <section className="manage-artgroup-status">
          <p>You are not part of an art group yet.</p>
          <button
            className="manage-artgroup-browse"
            type="button"
            onClick={onBrowseArtgroups}
          >
            Browse art groups
          </button>
        </section>
      ) : (
        <div className="manage-artgroup-content">
          <section className="manage-artgroup-header" aria-label="Your art group">
            {artGroup.logo ? (
              <img className="manage-artgroup-logo" src={artGroup.logo} alt="" />
            ) : (
              <span className="manage-artgroup-logo" aria-hidden="true" />
            )}
            <div className="manage-artgroup-heading">
              <h1>{artGroup.artStyle}</h1>
              <p>{artGroup.interests.map(({ interest }) => interest).join(", ")}</p>
            </div>
          </section>

          <section className="manage-artgroup-members" aria-labelledby="manage-members-title">
            <div className="manage-artgroup-members-heading">
              <h2 id="manage-members-title">Members</h2>
              <span>
                {artGroup._count.artists}{" "}
                {artGroup._count.artists === 1 ? "member" : "members"}
              </span>
            </div>
            {artGroup.artists.length > 0 ? (
              <ol className="manage-artgroup-member-list">
                {artGroup.artists.map(({ artist }) => {
                  const name = getMemberName(artist);
                  const picture = artist.portfolioPictures[0]?.objectKey;
                  return (
                    <li key={artist.id}>
                      {picture ? (
                        <img src={picture} alt="" />
                      ) : (
                        <span className="manage-artgroup-member-fallback" aria-hidden="true">
                          {getInitials(name)}
                        </span>
                      )}
                      <span>{name}</span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="manage-artgroup-no-members">No members yet.</p>
            )}
            <button
              className="manage-artgroup-manage-button"
              type="button"
              disabled
              title="Member management is coming soon."
            >
              Manage
            </button>
          </section>

          <section className="manage-artgroup-artboard" aria-label="Artboard">
            Artboard
          </section>
        </div>
      )}
    </main>
  );
}
