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

export default function AdministrateMembers({ navigation, onBack, onLeftGroup }) {
  const [artGroup, setArtGroup] = useState(null);
  const [isOwner, setIsOwner] = useState(false);
  const [joinRequests, setJoinRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [leaveDialogStep, setLeaveDialogStep] = useState("");
  const [nextOwnerId, setNextOwnerId] = useState("");

  useEffect(() => {
    let active = true;

    async function loadAdministration() {
      setLoading(true);
      setError("");
      try {
        const response = await authFetch(`${apiBaseUrl}/api/artgroup/administration`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load art group members.");
        }
        if (active) {
          setArtGroup(result.artGroup);
          setIsOwner(result.isOwner === true);
          setJoinRequests(result.joinRequests || []);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load art group members.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadAdministration();
    return () => {
      active = false;
    };
  }, [retryKey]);

  async function performMemberAction(url, method, actionName) {
    setBusyAction(actionName);
    setError("");
    try {
      const response = await authFetch(url, { method });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || "Unable to update art group members.");
      }
      setRetryKey((current) => current + 1);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update art group members.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function leaveArtGroup(options = {}) {
    setBusyAction("leave");
    setError("");
    try {
      const response = await authFetch(`${apiBaseUrl}/api/artgroup/${artGroup.id}/leave`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(options),
      });
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || "Unable to leave the art group.");
      }
      onLeftGroup();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to leave the art group.",
      );
    } finally {
      setBusyAction("");
    }
  }

  const otherMembers =
    artGroup?.artists.filter(({ artist }) => artist.id !== artGroup.ownerId) || [];
  const isInvitationOnly = artGroup?.visibility === "invitation";

  return (
    <main className="prompt-page administrate-members-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>

      <button className="administrate-members-back" type="button" onClick={onBack}>
        Back to art group
      </button>

      {loading ? (
        <p className="administrate-members-status">Loading members...</p>
      ) : error && !artGroup ? (
        <div className="administrate-members-status" role="alert">
          <p>{error}</p>
          <button
            className="chat-retry-button"
            type="button"
            onClick={() => setRetryKey((current) => current + 1)}
          >
            Try again
          </button>
        </div>
      ) : !artGroup ? (
        <p className="administrate-members-status">You are no longer part of an art group.</p>
      ) : (
        <div className="administrate-members-content">
          <header className="administrate-members-title">
            <h1>Administrate members</h1>
            <p>View, kick and manage members of this art group.</p>
          </header>

          {isOwner && isInvitationOnly && (
            <section className="administrate-members-box" aria-labelledby="requests-title">
              <h2 id="requests-title">Requests</h2>
              {joinRequests.length > 0 ? (
                <ol className="administrate-members-list">
                  {joinRequests.map(({ artist }, index) => {
                    const name = getMemberName(artist);
                    const picture = artist.portfolioPictures[0]?.objectKey;
                    const actionPrefix = `request-${artist.id}`;
                    return (
                      <li key={artist.id}>
                        <span className="administrate-members-number" aria-hidden="true">
                          {index + 1}.
                        </span>
                        {picture ? (
                          <img src={picture} alt="" />
                        ) : (
                          <span className="administrate-member-fallback" aria-hidden="true">
                            {getInitials(name)}
                          </span>
                        )}
                        <span className="administrate-member-name">{name}</span>
                        <div className="administrate-member-actions">
                          <button
                            className="administrate-decline-button"
                            type="button"
                            aria-label={`Decline ${name}'s request`}
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              performMemberAction(
                                `${apiBaseUrl}/api/artgroup/${artGroup.id}/requests/${artist.id}`,
                                "DELETE",
                                `${actionPrefix}-decline`,
                              )
                            }
                          >
                            ×
                          </button>
                          <button
                            className="administrate-accept-button"
                            type="button"
                            aria-label={`Accept ${name}'s request`}
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              performMemberAction(
                                `${apiBaseUrl}/api/artgroup/${artGroup.id}/requests/${artist.id}/accept`,
                                "POST",
                                `${actionPrefix}-accept`,
                              )
                            }
                          >
                            ✓
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              ) : (
                <p className="administrate-members-empty">No pending requests.</p>
              )}
            </section>
          )}

          <section className="administrate-members-box" aria-labelledby="members-title">
            <h2 id="members-title">Members</h2>
            {artGroup.artists.length > 0 ? (
              <ol className="administrate-members-list">
                {artGroup.artists.map(({ artist }, index) => {
                  const name = getMemberName(artist);
                  const picture = artist.portfolioPictures[0]?.objectKey;
                  const isGroupOwner = artist.id === artGroup.ownerId;
                  return (
                    <li key={artist.id}>
                      <span className="administrate-members-number">{index + 1}.</span>
                      {picture ? (
                        <img src={picture} alt="" />
                      ) : (
                        <span className="administrate-member-fallback" aria-hidden="true">
                          {getInitials(name)}
                        </span>
                      )}
                      <span className="administrate-member-name">
                        {name}
                        {isGroupOwner && <span className="administrate-owner-label">Owner</span>}
                      </span>
                      {isOwner && !isGroupOwner && (
                        <button
                          className="administrate-kick-button"
                          type="button"
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            performMemberAction(
                              `${apiBaseUrl}/api/artgroup/${artGroup.id}/members/${artist.id}`,
                              "DELETE",
                              `kick-${artist.id}`,
                            )
                          }
                        >
                          Kick
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="administrate-members-empty">No members.</p>
            )}
          </section>

          {!leaveDialogStep && error && (
            <p className="administrate-members-error" role="alert">
              {error}
            </p>
          )}

          <button
            className="administrate-leave-button"
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => {
              setError("");
              setLeaveDialogStep(isOwner ? "owner-choice" : "member-confirm");
            }}
          >
            Leave art group
          </button>
        </div>
      )}

      {leaveDialogStep && (
        <div className="administrate-leave-backdrop">
          <section
            className="administrate-leave-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-dialog-title"
          >
            {leaveDialogStep === "member-confirm" && (
              <>
                <h2 id="leave-dialog-title">Leave this art group?</h2>
                <p>You will no longer be a member of {artGroup.artStyle}.</p>
                <div className="administrate-leave-actions">
                  <button
                    className="administrate-leave-cancel"
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => setLeaveDialogStep("")}
                  >
                    Cancel
                  </button>
                  <button
                    className="administrate-leave-confirm"
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => leaveArtGroup()}
                  >
                    {busyAction === "leave" ? "Leaving..." : "Leave group"}
                  </button>
                </div>
              </>
            )}

            {leaveDialogStep === "owner-choice" && (
              <>
                <h2 id="leave-dialog-title">Before you leave</h2>
                <p>
                  {otherMembers.length > 0
                    ? "Choose whether to pass ownership to another member or delete the art group."
                    : "There are no other members to take ownership. You can delete the art group."}
                </p>
                <div className="administrate-leave-actions administrate-leave-owner-actions">
                  {otherMembers.length > 0 && (
                    <button
                      className="administrate-leave-confirm"
                      type="button"
                      onClick={() => {
                        setNextOwnerId(otherMembers[0].artist.id);
                        setError("");
                        setLeaveDialogStep("choose-owner");
                      }}
                    >
                      Choose next owner
                    </button>
                  )}
                  <button
                    className="administrate-leave-delete"
                    type="button"
                    onClick={() => {
                      setError("");
                      setLeaveDialogStep("confirm-delete");
                    }}
                  >
                    Delete group and leave
                  </button>
                  <button
                    className="administrate-leave-cancel"
                    type="button"
                    onClick={() => setLeaveDialogStep("")}
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}

            {leaveDialogStep === "choose-owner" && (
              <>
                <h2 id="leave-dialog-title">Choose the next owner</h2>
                <p>Select a current member to own {artGroup.artStyle} after you leave.</p>
                <fieldset className="administrate-next-owner-list">
                  <legend>Art group members</legend>
                  {otherMembers.map(({ artist }) => {
                    const name = getMemberName(artist);
                    return (
                      <label key={artist.id}>
                        <input
                          type="radio"
                          name="next-artgroup-owner"
                          value={artist.id}
                          checked={nextOwnerId === artist.id}
                          onChange={() => setNextOwnerId(artist.id)}
                        />
                        <span>{name}</span>
                      </label>
                    );
                  })}
                </fieldset>
                <div className="administrate-leave-actions">
                  <button
                    className="administrate-leave-cancel"
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => setLeaveDialogStep("owner-choice")}
                  >
                    Back
                  </button>
                  <button
                    className="administrate-leave-confirm"
                    type="button"
                    disabled={Boolean(busyAction) || !nextOwnerId}
                    onClick={() => leaveArtGroup({ nextOwnerId })}
                  >
                    {busyAction === "leave" ? "Transferring..." : "Transfer and leave"}
                  </button>
                </div>
              </>
            )}

            {leaveDialogStep === "confirm-delete" && (
              <>
                <h2 id="leave-dialog-title">Delete {artGroup.artStyle}?</h2>
                <p>
                  This permanently deletes the art group and removes all its members. This
                  cannot be undone.
                </p>
                <div className="administrate-leave-actions">
                  <button
                    className="administrate-leave-cancel"
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => setLeaveDialogStep("owner-choice")}
                  >
                    Back
                  </button>
                  <button
                    className="administrate-leave-delete"
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => leaveArtGroup({ deleteArtGroup: true })}
                  >
                    {busyAction === "leave" ? "Deleting..." : "Delete group"}
                  </button>
                </div>
              </>
            )}

            {error && (
              <p className="administrate-members-error" role="alert">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
