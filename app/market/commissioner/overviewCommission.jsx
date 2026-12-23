"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl, authFetch } from "../../lib/authFetch";

function getArtistName(artist) {
  return [artist.familyName, artist.surname].filter(Boolean).join(" ") || "Artist";
}

function CommissionList({
  commissions,
  emptyMessage,
  onSelect,
  showUnread,
  showArtistCount,
  showGage,
}) {
  if (commissions.length === 0) {
    return <p className="commission-item">{emptyMessage}</p>;
  }

  return commissions.map((commission) => (
    <button
      className="commission-item commission-item-button"
      key={commission.id}
      type="button"
      onClick={() => onSelect(commission.id, commission.started)}
    >
      <p>{commission.prompt}</p>
      {showUnread && commission.hasUnreadMessages && (
        <span
          className="commission-unread-indicator"
          aria-label="New messages"
          role="img"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 11a8 8 0 0 1-8 8H7l-3 2v-5a8 8 0 1 1 16-5Z" />
          </svg>
        </span>
      )}
      {showArtistCount && (
        <span className="commission-artist-count">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="3.5" />
            <path d="M5 20v-1a7 7 0 0 1 14 0v1" />
          </svg>
          : {Array.isArray(commission.artistIds) ? commission.artistIds.length : 0}
        </span>
      )}
      {showGage && (
        <span className="commission-gage">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="M15.5 8.5c-.7-.8-1.6-1.2-3-1.2-1.7 0-2.8.8-2.8 2s1.1 1.8 2.8 2.2 2.8 1 2.8 2.2-1.1 2-2.8 2c-1.4 0-2.5-.5-3.2-1.4M12.5 5.5v13" />
          </svg>
          : {commission.budget ?? "Not specified"} €
        </span>
      )}
    </button>
  ));
}

export default function OverviewCommission({ onCreate, onSelectCommission, navigation }) {
  const [commissions, setCommissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retainers, setRetainers] = useState([]);
  const [retainersLoading, setRetainersLoading] = useState(true);
  const [retainersError, setRetainersError] = useState("");
  const [selectedRetainerId, setSelectedRetainerId] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [cancellingRetainer, setCancellingRetainer] = useState(false);
  const [retainerActionError, setRetainerActionError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadCommissions() {
      try {
        const response = await authFetch(`${apiBaseUrl}/api/commission`);
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Unable to load commissions.");
        }

        if (active) {
          setCommissions(result);
          setError("");
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load commissions.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadCommissions();
    const interval = setInterval(loadCommissions, 15000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") loadCommissions();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadRetainers() {
      try {
        const response = await authFetch(`${apiBaseUrl}/api/retainers`);
        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message || "Unable to load retainers.");
        }
        if (!Array.isArray(result)) {
          throw new Error("The retainer response was invalid.");
        }

        if (active) {
          setRetainers(result);
          setRetainersError("");
        }
      } catch (requestError) {
        if (active) {
          setRetainersError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load retainers.",
          );
        }
      } finally {
        if (active) setRetainersLoading(false);
      }
    }

    loadRetainers();
    const interval = setInterval(loadRetainers, 15000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") loadRetainers();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  async function cancelSelectedRetainer() {
    if (!selectedRetainerId || cancellingRetainer) return;

    setCancellingRetainer(true);
    setRetainerActionError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/retainers/${selectedRetainerId}/cancel`,
        { method: "POST" },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to cancel the retainer.");
      }

      setRetainers((current) =>
        current.filter((retainer) => retainer.id !== selectedRetainerId),
      );
      setSelectedRetainerId(null);
      setConfirmCancel(false);
    } catch (requestError) {
      setRetainerActionError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to cancel the retainer.",
      );
    } finally {
      setCancellingRetainer(false);
    }
  }

  const activeCommissions = commissions.filter((commission) => commission.started);
  const displayedCommissions = commissions.filter((commission) => !commission.started);
  const activeRetainers = retainers.filter((retainer) => retainer.active);
  const selectedRetainer = retainers.find(
    (retainer) => retainer.id === selectedRetainerId,
  );
  const currentCycle = selectedRetainer?.cycles?.[0];

  return (
    <main className="prompt-page commissions-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>
      <div className="global-header">
        <h1 className="commissions-title">Commissions</h1>
        <p>Here you can view and manage your active commissions and retainers.</p>
      </div>

      <div className="commissioner-current-panels">
        <section className="commission-panel" aria-labelledby="active-commissions-title">
          <h2 id="active-commissions-title">
            <span>Currently running</span> commissions
          </h2>
          <div className="commission-list">
            {loading ? (
              <p className="commission-item">Loading commissions...</p>
            ) : error ? (
              <p className="commission-item" role="alert">
                {error}
              </p>
            ) : (
              <CommissionList
                commissions={activeCommissions}
                emptyMessage="No active commissions."
                onSelect={onSelectCommission}
                showUnread
                showGage
              />
            )}
          </div>
        </section>

        <section className="commission-panel" aria-labelledby="active-retainers-title">
          <h2 id="active-retainers-title">
            Currently running <span>Retainers</span>
          </h2>
          <div className="commission-list">
            {retainersLoading ? (
              <p className="commission-item">Loading retainers...</p>
            ) : retainersError ? (
              <p className="commission-item" role="alert">
                {retainersError}
              </p>
            ) : activeRetainers.length === 0 ? (
              <p className="commission-item">No active retainers.</p>
            ) : (
              activeRetainers.map((retainer) => (
                <button
                  className="commission-item commission-item-button retainer-list-item"
                  key={retainer.id}
                  type="button"
                  onClick={() => {
                    setSelectedRetainerId(retainer.id);
                    setRetainerActionError("");
                    setConfirmCancel(false);
                  }}
                >
                  <p>{retainer.prompt}</p>
                  <span>
                    "{retainer.artGroup?.artStyle || "Art group"}" · <svg className="retainer-meta-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="9" />
                      <path d="M15.5 8.5c-.7-.8-1.6-1.2-3-1.2-1.7 0-2.8.8-2.8 2s1.1 1.8 2.8 2.2 2.8 1 2.8 2.2-1.1 2-2.8 2c-1.4 0-2.5-.5-3.2-1.4M12.5 5.5v13" />
                    </svg>: {retainer.budget} € {retainer.cadence === "WEEKLY" ? "weekly" : "monthly"}
                  </span>
                  <span>
                    <svg className="retainer-meta-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                          <path d="m5 12 4 4L19 6" />
                        </svg>:
                    {retainer.approvedAt ? " Approved" : " Awaiting approval"}
                  </span>
                </button>
              ))
            )}
          </div>
        </section>
      </div>

      <section className="commission-panel" aria-labelledby="displayed-commissions-title">
        <h2 id="displayed-commissions-title">
          Your <span>posted</span> commissions
        </h2>
        <div className="commission-list">
          {loading ? (
            <p className="commission-item">Loading commissions...</p>
          ) : error ? (
            <p className="commission-item" role="alert">
              {error}
            </p>
          ) : (
            <CommissionList
              commissions={displayedCommissions}
              emptyMessage="No displayed commissions."
              onSelect={onSelectCommission}
              showArtistCount
            />
          )}
        </div>
      </section>

      <button
        className="new-commission-button"
        type="button"
        aria-label="Create a new commission"
        onClick={onCreate}
      >
        <span aria-hidden="true" />
      </button>

      {selectedRetainer && (
        <div className="retainer-details-backdrop">
          <section
            className="retainer-details-dialog commissioner-retainer-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="commissioner-retainer-title"
          >
            <button
              className="retainer-details-close"
              type="button"
              aria-label="Close retainer details"
              onClick={() => {
                setSelectedRetainerId(null);
                setConfirmCancel(false);
                setRetainerActionError("");
              }}
            >
              ×
            </button>
            <p className="retainer-details-section-label">Retainer details</p>
            <h3 className="retainer-details-title" id="commissioner-retainer-title">
              "{selectedRetainer.prompt}"
            </h3>
            <p className="artist-commission-modal-meta retainer-details-artgroup">Artgroup: {selectedRetainer.artGroup?.artStyle || "Retainer"}</p>
            <p className="artist-commission-modal-meta">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m5 12 4 4L19 6" />
                </svg>
              {selectedRetainer.approvedAt
                ? `: Approved ${new Date(selectedRetainer.approvedAt).toLocaleDateString()}`
                : ": Waiting for the art-group owner"}
            </p>
            <p className="artist-commission-modal-meta">
              <svg className="artist-commission-dollar-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M15.5 8.5c-.7-.8-1.6-1.2-3-1.2-1.7 0-2.8.8-2.8 2s1.1 1.8 2.8 2.2 2.8 1 2.8 2.2-1.1 2-2.8 2c-1.4 0-2.5-.5-3.2-1.4M12.5 5.5v13" />
              </svg>
              : {selectedRetainer.budget} € per commission
            </p>
            <p className="artist-commission-modal-meta retainer-details-cadence">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3 2" />
              </svg>
              New commission every{" "}
              {selectedRetainer.cadence === "WEEKLY" ? "week" : "month"}
            </p>
            {selectedRetainer.timeline && <p className="artist-commission-modal-meta">Timeline: {selectedRetainer.timeline}</p>}

            <p className="retainer-details-section-label">Current cycle</p>
            {!currentCycle ? (
              <p>No cycle has started yet.</p>
            ) : (
              <>
                <p>
                  Status: {currentCycle.status.toLowerCase().replaceAll("_", " ")}
                  {currentCycle.endsAt &&
                    ` · ends ${new Date(currentCycle.endsAt).toLocaleDateString()}`}
                </p>
                <p>
                  Current artist:{" "}
                  {currentCycle.currentArtist
                    ? getArtistName(currentCycle.currentArtist)
                    : "No artist currently assigned"}
                </p>
              </>
            )}

            {retainerActionError && (
              <p className="retainer-cancel-error" role="alert">
                {retainerActionError}
              </p>
            )}
            {confirmCancel ? (
              <div className="retainer-cancel-confirmation">
                <p>
                  The current commission will continue normally. No future cycles will
                  be created.
                </p>
                <div className="retainer-cancel-actions">
                  <button
                    type="button"
                    disabled={cancellingRetainer}
                    onClick={() => setConfirmCancel(false)}
                  >
                    Keep retainer
                  </button>
                  <button
                    className="retainer-cancel-confirm-button"
                    type="button"
                    disabled={cancellingRetainer}
                    onClick={cancelSelectedRetainer}
                  >
                    {cancellingRetainer ? "Canceling..." : "Confirm cancellation"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="retainer-cancel-actions">
                <button
                  className="retainer-cancel-button"
                  type="button"
                  onClick={() => setConfirmCancel(true)}
                >
                  Cancel retainer
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
