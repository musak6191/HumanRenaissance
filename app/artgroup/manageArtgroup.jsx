"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl, authFetch } from "../lib/authFetch";
import ArtgroupBoard from "./ArtgroupBoard";
import ArtgroupTerritorialArt from "./ArtgroupTerritorialArt";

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

function SectionIcon({ type }) {
  const common = {
    "aria-hidden": true,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    viewBox: "0 0 24 24",
  };

  const paths = {
    contract: <><path d="M7 3h7l4 4v14H7z" /><path d="M14 3v5h5M10 12h5M10 16h5" /></>,
    people: <><circle cx="9" cy="8" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20v-1a6 6 0 0 1 12 0v1M16 14a5 5 0 0 1 5 5v1" /></>,
    flag: <><path d="M5 21V4" /><path d="M5 5c5-4 8 4 14 0v10c-6 4-9-4-14 0" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
    dollar: <><path d="M12 2v20M17 6.5c-1-1.2-2.7-2-5-2-2.8 0-4.5 1.4-4.5 3.5S9.2 11 12 11s4.5 1.2 4.5 3.5S14.8 18 12 18c-2.3 0-4.3-.8-5.5-2" /></>,
  };

  return <svg className="manage-artgroup-section-icon" {...common}>{paths[type]}</svg>;
}

function formatTimeRemaining(endsAt) {
  const endTime = Date.parse(endsAt);
  if (Number.isNaN(endTime)) return "War end time unavailable";

  const remainingMs = Math.max(0, endTime - Date.now());
  const days = Math.floor(remainingMs / 86_400_000);
  const hours = Math.floor((remainingMs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((remainingMs % 3_600_000) / 60_000);
  return `${days}d ${hours}h ${minutes}m remaining`;
}

export default function ManageArtgroup({
  navigation,
  onBrowseArtgroups,
  onManageMembers,
  onOpenArtscape,
  onSelectCommission,
  artistId,
}) {
  const [artGroup, setArtGroup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [warStatus, setWarStatus] = useState(null);
  const [warLoading, setWarLoading] = useState(true);
  const [warError, setWarError] = useState("");
  const [selectedOpponentId, setSelectedOpponentId] = useState("");
  const [declaringWar, setDeclaringWar] = useState(false);
  const [choosingWar, setChoosingWar] = useState(false);
  const [warRefreshKey, setWarRefreshKey] = useState(0);
  const [conventionCommissions, setConventionCommissions] = useState([]);
  const [conventionCommissionsLoading, setConventionCommissionsLoading] = useState(true);
  const [conventionCommissionsError, setConventionCommissionsError] = useState("");
  const [conventionCommissionsRetryKey, setConventionCommissionsRetryKey] = useState(0);
  const [retainers, setRetainers] = useState([]);
  const [retainersLoading, setRetainersLoading] = useState(true);
  const [retainersError, setRetainersError] = useState("");
  const [retainersRetryKey, setRetainersRetryKey] = useState(0);
  const [selectedRetainer, setSelectedRetainer] = useState(null);
  const [approvingRetainerId, setApprovingRetainerId] = useState(null);
  const [cancellingRetainerId, setCancellingRetainerId] = useState(null);
  const [confirmRetainerCancellation, setConfirmRetainerCancellation] = useState(false);
  const [retainerActionMessage, setRetainerActionMessage] = useState("");
  const [retainerActionError, setRetainerActionError] = useState("");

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
        if (active && result.artGroup) {
          setArtGroup(result.artGroup);
        } else if (active) {
          onBrowseArtgroups();
        }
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
  }, [onBrowseArtgroups, retryKey]);

  useEffect(() => {
    if (!artGroup) return undefined;
    let active = true;

    async function loadConventionCommissions() {
      setConventionCommissionsLoading(true);
      setConventionCommissionsError("");
      try {
        const response = await authFetch(`${apiBaseUrl}/api/commission/artgroup`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load Art Convention commissions.");
        }
        if (!Array.isArray(result)) {
          throw new Error("The Art Convention commission response was invalid.");
        }
        if (active) {
          setConventionCommissions(
            result.filter(
              (commission) =>
                !commission.started && !commission.applicantIds?.includes(artistId),
            ),
          );
        }
      } catch (requestError) {
        if (active) {
          setConventionCommissionsError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load Art Convention commissions.",
          );
        }
      } finally {
        if (active) setConventionCommissionsLoading(false);
      }
    }

    loadConventionCommissions();
    return () => {
      active = false;
    };
  }, [artistId, artGroup?.id, conventionCommissionsRetryKey]);

  useEffect(() => {
    if (!artGroup) return undefined;
    let active = true;

    async function loadRetainers() {
      setRetainersLoading(true);
      setRetainersError("");
      try {
        const response = await authFetch(`${apiBaseUrl}/api/retainers/artgroup`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load group retainers.");
        }
        if (!Array.isArray(result)) {
          throw new Error("The retainer response was invalid.");
        }
        if (active) setRetainers(result);
      } catch (requestError) {
        if (active) {
          setRetainersError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load group retainers.",
          );
        }
      } finally {
        if (active) setRetainersLoading(false);
      }
    }

    loadRetainers();
    return () => {
      active = false;
    };
  }, [artGroup?.id, retainersRetryKey]);

  useEffect(() => {
    if (!artGroup) return undefined;
    let active = true;

    async function loadWarStatus() {
      try {
        const response = await authFetch(`${apiBaseUrl}/api/artgroup/war`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load Art-war.");
        }
        if (active) {
          setWarStatus(result);
          setWarError("");
        }
      } catch (requestError) {
        if (active) {
          setWarError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load Art-war.",
          );
        }
      } finally {
        if (active) setWarLoading(false);
      }
    }

    setWarLoading(true);
    loadWarStatus();
    const interval = setInterval(loadWarStatus, 15000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") loadWarStatus();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [artGroup?.id, warRefreshKey]);

  async function declareWar() {
    if (!selectedOpponentId || declaringWar || !warStatus?.canDeclareWar) return;

    setDeclaringWar(true);
    setWarError("");
    try {
      const response = await authFetch(`${apiBaseUrl}/api/artgroup/war`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opponentArtGroupId: selectedOpponentId }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to declare war.");
      }

      setWarStatus((current) => ({
        ...current,
        war: {
          ...result.war,
          status: "active",
          challengerScore: 0,
          challengedScore: 0,
        },
        opponents: current.opponents.map((opponent) => ({
          ...opponent,
          atWar:
            opponent.atWar || opponent.id === selectedOpponentId,
        })),
      }));
      setSelectedOpponentId("");
      setChoosingWar(false);
      setWarRefreshKey((current) => current + 1);
    } catch (requestError) {
      setWarError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to declare war.",
      );
    } finally {
      setDeclaringWar(false);
    }
  }

  async function approveGroupRetainer(retainerId) {
    if (approvingRetainerId) return;

    setApprovingRetainerId(retainerId);
    setRetainerActionMessage("");
    setRetainerActionError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/retainers/${retainerId}/approve`,
        { method: "POST" },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to approve the retainer.");
      }

      setRetainerActionMessage("Retainer approved. An artist has been selected.");
      setRetainersRetryKey((current) => current + 1);
    } catch (requestError) {
      setRetainerActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to approve the retainer.",
      );
    } finally {
      setApprovingRetainerId(null);
    }
  }

  async function cancelGroupRetainer(retainerId) {
    if (cancellingRetainerId) return;

    setCancellingRetainerId(retainerId);
    setRetainerActionMessage("");
    setRetainerActionError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/retainers/${retainerId}/cancel`,
        { method: "POST" },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to cancel the retainer.");
      }

      setRetainerActionMessage(
        "Retainer canceled. Its current commission will continue normally.",
      );
      setSelectedRetainer(null);
      setConfirmRetainerCancellation(false);
      setRetainersRetryKey((current) => current + 1);
    } catch (requestError) {
      setRetainerActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to cancel the retainer.",
      );
    } finally {
      setCancellingRetainerId(null);
    }
  }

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
        <>
          <header className="manage-artgroup-header" aria-label="Your art group">
            {artGroup.logo ? (
              <img className="manage-artgroup-logo" src={artGroup.logo} alt="" />
            ) : (
              <span className="manage-artgroup-logo" aria-hidden="true" />
            )}
            <div className="manage-artgroup-heading">
              <h1>{artGroup.artStyle}</h1>
              <p>{artGroup.interests.map(({ interest }) => interest).join(", ")}</p>
            </div>
          </header>

          <div className="manage-artgroup-content">
            <section
              className="manage-artgroup-commissions"
              aria-labelledby="art-convention-commissions-title"
            >
              <div className="manage-artgroup-section-heading">
                <SectionIcon type="contract" />
                <div>
                  <h2 id="art-convention-commissions-title">Art Convention</h2>
                  <p>These are commissions exclusive to your art group. You can apply to any of them.</p>
                </div>
              </div>
              {conventionCommissionsLoading ? (
                <p className="manage-artgroup-commissions-status">Loading commissions...</p>
              ) : conventionCommissionsError ? (
                <div className="manage-artgroup-commissions-status" role="alert">
                  <p>{conventionCommissionsError}</p>
                  <button
                    type="button"
                    onClick={() =>
                      setConventionCommissionsRetryKey((current) => current + 1)
                    }
                  >
                    Try again
                  </button>
                </div>
              ) : conventionCommissions.length === 0 ? (
                <p className="manage-artgroup-commissions-status">
                  No open commissions right now, come back later.
                </p>
              ) : (
                <ul className="manage-artgroup-commission-list">
                  {conventionCommissions.map((commission) => (
                    <li key={commission.id}>
                      <button
                        type="button"
                        onClick={() => onSelectCommission(commission.id)}
                      >
                        <span>{commission.prompt}</span>
                        <span>Gage: {commission.budget ?? "Not specified"}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <ArtgroupBoard artGroupId={artGroup.id} />

          <section className="manage-artgroup-members" aria-labelledby="manage-members-title">
            <div className="manage-artgroup-section-heading manage-artgroup-members-section-heading">
              <SectionIcon type="people" />
              <div>
                <div className="manage-artgroup-members-heading">
                  <h2 id="manage-members-title">Members</h2>
                  <span>
                    {artGroup._count.artists}{" "}
                    {artGroup._count.artists === 1 ? "member" : "members"}
                  </span>
                </div>
                <div className="manage-artgroup-members-description">
                  <p>Manage your members here.</p>
                </div>
              </div>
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
              onClick={onManageMembers}
            >
              Manage
            </button>
          </section>

          <section className="manage-artgroup-war" aria-labelledby="art-war-title">
            <header className="manage-artgroup-war-heading">
              <SectionIcon type="flag" />
              <div>
                <h2 id="art-war-title">Art War</h2>
                <p>Challenge another art group to a five-day commission contest.</p>
              </div>
            </header>
            {warError && <p className="manage-artgroup-war-error" role="alert">{warError}</p>}
            {warLoading ? (
              <p className="manage-artgroup-war-status">Loading Art-war...</p>
            ) : warStatus?.war && (
              warStatus.war.status === "active" || !choosingWar
            ) ? (
              <div className="manage-artgroup-war-chart">
                <div className="manage-artgroup-war-chart-heading">
                  {warStatus.war.status === "active" ? (
                    <p><em>War in progress</em> - {formatTimeRemaining(warStatus.war.endsAt)}</p>
                  ) : (
                    <p>
                      {warStatus.war.winnerArtGroupId
                        ? `${[warStatus.war.challenger, warStatus.war.challenged]
                            .find(({ id }) => id === warStatus.war.winnerArtGroupId)?.artStyle || "An art group"} won`
                        : "The war ended in a draw"}
                    </p>
                  )}
                </div>
                <div
                  className="manage-artgroup-war-scores"
                  role="img"
                  aria-label={`${warStatus.war.challenger.artStyle}: ${warStatus.war.challengerScore} completed commissions. ${warStatus.war.challenged.artStyle}: ${warStatus.war.challengedScore} completed commissions.`}
                >
                  {[
                    {
                      group: warStatus.war.challenger,
                      score: warStatus.war.challengerScore,
                    },
                    {
                      group: warStatus.war.challenged,
                      score: warStatus.war.challengedScore,
                    },
                  ].map(({ group, score }) => {
                    const maxScore = Math.max(
                      warStatus.war.challengerScore,
                      warStatus.war.challengedScore,
                      1,
                    );
                    return (
                      <div className="manage-artgroup-war-score" key={group.id}>
                        <div className="manage-artgroup-war-score-label">
                          <strong>{group.artStyle}</strong>
                          <span>{score} completed</span>
                        </div>
                        <div className="manage-artgroup-war-track" aria-hidden="true">
                          <span style={{ width: `${(score / maxScore) * 100}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                {warStatus.war.status === "completed" && warStatus.canDeclareWar && (
                  <button
                    className="manage-artgroup-war-secondary"
                    type="button"
                    onClick={() => setChoosingWar(true)}
                  >
                    Challenge another art group
                  </button>
                )}
              </div>
            ) : (
              <div className="manage-artgroup-war-setup">
                {warStatus?.war?.status === "completed" && (
                  <button
                    className="manage-artgroup-war-secondary"
                    type="button"
                    onClick={() => setChoosingWar(false)}
                  >
                    Back to war results
                  </button>
                )}
                <h4>Choose an art group</h4>
                {!warStatus?.canDeclareWar && (
                  <p className="manage-artgroup-war-note">
                    Only your art group owner can declare war.
                  </p>
                )}
                {warStatus?.opponents?.length ? (
                  <ul className="manage-artgroup-war-opponents">
                    {warStatus.opponents.map((opponent) => (
                      <li key={opponent.id}>
                        <button
                          className={`manage-artgroup-war-opponent${
                            selectedOpponentId === opponent.id ? " is-selected" : ""
                          }`}
                          type="button"
                          disabled={opponent.atWar || !warStatus.canDeclareWar || declaringWar}
                          aria-pressed={selectedOpponentId === opponent.id}
                          onClick={() => setSelectedOpponentId(opponent.id)}
                        >
                          {opponent.logo ? (
                            <img src={opponent.logo} alt="" />
                          ) : (
                            <span className="manage-artgroup-war-opponent-fallback" aria-hidden="true">
                              {getInitials(opponent.artStyle)}
                            </span>
                          )}
                          <strong>{opponent.artStyle}</strong>
                          <span>
                            {opponent.atWar
                              ? "Already at war"
                              : `${opponent.memberCount} ${
                                  opponent.memberCount === 1 ? "member" : "members"
                                }`}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="manage-artgroup-war-note">There are no other art groups to challenge.</p>
                )}
                <button
                  className="manage-artgroup-war-declare"
                  type="button"
                  disabled={
                    !selectedOpponentId ||
                    !warStatus?.canDeclareWar ||
                    declaringWar
                  }
                  onClick={declareWar}
                >
                  {declaringWar ? "Declaring war..." : "Declare war"}
                </button>
              </div>
            )}
          </section>

          <section
            className="manage-artgroup-territorial"
            aria-labelledby="territorial-art-title"
          >
            <header className="manage-artgroup-territorial-heading">
              <SectionIcon type="globe" />
              <div>
                <h2 id="territorial-art-title">Territorial Art</h2>
                <p>Draw on the worldmap in your territory, which gets bigger with every commission.</p>
                <button type="button" onClick={onOpenArtscape}>
                Open the Artscape
              </button>
              </div>
            </header>
            <ArtgroupTerritorialArt
              latitude={artGroup.homeLatitude}
              longitude={artGroup.homeLongitude}
              radiusMeters={artGroup.radiusMeters}
            />
          </section>

          <section
            className="manage-artgroup-retainers"
            aria-labelledby="manage-artgroup-retainers-title"
          >
            <header className="manage-artgroup-retainers-heading">
              <SectionIcon type="dollar" />
              <div>
                <h2 id="manage-artgroup-retainers-title">Retainers</h2>
                <p>These commissions will run on a regular basis and choose random artists part of this group.</p>
              </div>
            </header>
            {retainerActionMessage && (
              <p className="manage-artgroup-retainer-success" role="status">
                {retainerActionMessage}
              </p>
            )}
            {retainerActionError && (
              <p className="manage-artgroup-retainer-error" role="alert">
                {retainerActionError}
              </p>
            )}
            {retainersLoading ? (
              <p className="manage-artgroup-retainers-status">Loading retainers...</p>
            ) : retainersError ? (
              <div className="manage-artgroup-retainers-status" role="alert">
                <p>{retainersError}</p>
                <button
                  type="button"
                  onClick={() => setRetainersRetryKey((current) => current + 1)}
                >
                  Try again
                </button>
              </div>
            ) : retainers.length === 0 ? (
              <p className="manage-artgroup-retainers-status">
                No retainers for this art group yet.
              </p>
            ) : (
              <ul className="manage-artgroup-retainer-list">
                {retainers.map((retainer) => (
                  <li key={retainer.id}>
                    <button
                      className="manage-artgroup-retainer-details"
                      type="button"
                      onClick={() => {
                        setSelectedRetainer(retainer);
                        setConfirmRetainerCancellation(false);
                      }}
                    >
                      <strong>{retainer.prompt}</strong>
                      <span>
                        Gage per commission: {retainer.budget} ·{" "}
                        {retainer.cadence === "WEEKLY" ? "Weekly" : "Monthly"}
                      </span>
                      <span>
                        {retainer.approvedAt
                          ? "Approved"
                          : "Waiting for art group owner approval"}
                      </span>
                    </button>
                    {artGroup.ownerId === artistId && !retainer.approvedAt && (
                      <button
                        className="manage-artgroup-retainer-approve"
                        type="button"
                        disabled={approvingRetainerId !== null}
                        onClick={() => approveGroupRetainer(retainer.id)}
                      >
                        {approvingRetainerId === retainer.id
                          ? "Approving..."
                          : "Approve retainer"}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {selectedRetainer && (
            <div className="retainer-details-backdrop">
              <section
                className="retainer-details-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="retainer-details-title"
              >
                <button
                  className="retainer-details-close"
                  type="button"
                  aria-label="Close retainer details"
                  onClick={() => setSelectedRetainer(null)}
                >
                  ×
                </button>
                <p>Retainer details</p>
                <h2 id="retainer-details-title">
                  {selectedRetainer.artGroup.artStyle}
                </h2>
                <p className="retainer-details-prompt">{selectedRetainer.prompt}</p>
                <p>
                  Commissioner:{" "}
                  {[
                    selectedRetainer.commissioner.familyName,
                    selectedRetainer.commissioner.surname,
                  ]
                    .filter(Boolean)
                    .join(" ") || "Commissioner"}
                </p>
                {selectedRetainer.commissioner.city && (
                  <p>{selectedRetainer.commissioner.city}</p>
                )}
                <p>Gage per commission: {selectedRetainer.budget}</p>
                <p>
                  New commission every{" "}
                  {selectedRetainer.cadence === "WEEKLY" ? "week" : "month"}
                </p>
                {selectedRetainer.timeline && (
                  <p>Timeline: {selectedRetainer.timeline}</p>
                )}
                {artGroup.ownerId === artistId && (
                  <>
                    {retainerActionError && (
                      <p className="retainer-cancel-error" role="alert">
                        {retainerActionError}
                      </p>
                    )}
                    {confirmRetainerCancellation ? (
                      <>
                        <p className="retainer-cancel-confirmation">
                          The current commission will continue normally. No future cycles
                          will be created.
                        </p>
                        <div className="retainer-cancel-actions">
                          <button
                            type="button"
                            disabled={cancellingRetainerId === selectedRetainer.id}
                            onClick={() => setConfirmRetainerCancellation(false)}
                          >
                            Keep retainer
                          </button>
                          <button
                            className="retainer-cancel-confirm-button"
                            type="button"
                            disabled={cancellingRetainerId === selectedRetainer.id}
                            onClick={() => cancelGroupRetainer(selectedRetainer.id)}
                          >
                            {cancellingRetainerId === selectedRetainer.id
                              ? "Canceling..."
                              : "Confirm cancellation"}
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="retainer-cancel-actions">
                        <button
                          className="retainer-cancel-button"
                          type="button"
                          onClick={() => setConfirmRetainerCancellation(true)}
                        >
                          Cancel retainer
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>
            </div>
          )}
          </div>
        </>
      )}
    </main>
  );
}
