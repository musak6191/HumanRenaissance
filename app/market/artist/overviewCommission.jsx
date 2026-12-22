"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl, authFetch } from "../../lib/authFetch";

function CommissionList({ commissions, emptyMessage, onSelect, onOpenDetails }) {
  if (commissions.length === 0) {
    return <p className="commission-item">{emptyMessage}</p>;
  }

  return commissions.map((commission) => (
    <button
      className="commission-item commission-item-button artist-market-item"
      key={commission.id}
      type="button"
      onClick={() => onOpenDetails ? onOpenDetails(commission) : onSelect(commission.id, commission.started)}
    >
      <p>{commission.prompt}</p>
      {commission.hasUnreadMessages && (
        <span className="commission-unread-indicator">New messages</span>
      )}
      <span className="artist-market-meta">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="8" r="3.5" />
          <path d="M5 20v-1a7 7 0 0 1 14 0v1" />
        </svg>
        {commission.commissioner?.familyName}, {commission.commissioner?.surname}
      </span>
      <span className="artist-market-meta">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        {commission.commissioner?.city}
      </span>
    </button>
  ));
}

export default function OverviewCommissionArtist({
  artistId,
  onSelectCommission,
  navigation,
  notification,
}) {
  const [commissions, setCommissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detailCommission, setDetailCommission] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [sending, setSending] = useState(false);

  async function openDetails(summary) {
    setDetailCommission(null);
    setDetailError("");
    setDetailLoading(true);
    try {
      const response = await authFetch(`${apiBaseUrl}/api/commission/${summary.id}`);
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to load commission.");
      setDetailCommission(result);
    } catch (requestError) {
      setDetailError(requestError instanceof Error ? requestError.message : "Unable to load commission.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function sendApplication() {
    if (!detailCommission) return;
    setSending(true);
    setDetailError("");
    try {
      const response = await authFetch(`${apiBaseUrl}/api/commission/${detailCommission.id}/apply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ artistId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Unable to send portfolio.");
      setCommissions((current) => current.map((item) => item.id === detailCommission.id
        ? { ...item, applicantIds: [...(item.applicantIds || []), artistId] } : item));
      setDetailCommission((current) => ({ ...current, applicantIds: [...(current.applicantIds || []), artistId] }));
      setDetailError(result.message || "Application sent successfully.");
    } catch (requestError) {
      setDetailError(requestError instanceof Error ? requestError.message : "Unable to send portfolio.");
    } finally {
      setSending(false);
    }
  }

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

  const activeCommissions = commissions.filter((commission) => commission.started);
  const displayedCommissions = commissions.filter(
    (commission) =>
      !commission.started &&
      (!Array.isArray(commission.artGroupIds) || commission.artGroupIds.length === 0) &&
      (!Array.isArray(commission.applicantIds) || commission.applicantIds.length === 0),
  );
  const appliedCommissions = commissions.filter(
    (commission) =>
      !commission.started &&
      Array.isArray(commission.applicantIds) &&
      commission.applicantIds.length > 0,
  );

  return (
    <main className="prompt-page artist-market-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">H</header>
      <div className="global-header">
        <h1 className="commissions-title">Market</h1>
        <p>Here you can view and apply to available commissions.</p>
      </div>
      {notification && <p className="prompt-status artist-market-notification" role="status">{notification}</p>}

      <div className="artist-market-secondary-panels">
        <section className="commission-panel artist-market-panel" aria-labelledby="active-commissions-title">
          <h2 id="active-commissions-title">
            <span>Currently running</span> commissions
          </h2>
          <div className="commission-list">
            {loading ? (
              <p className="commission-item">Loading commissions...</p>
            ) : error ? (
              <p className="commission-item" role="alert">{error}</p>
            ) : (
              <CommissionList
                commissions={activeCommissions}
                emptyMessage="No active commissions."
                onSelect={onSelectCommission}
              />
            )}
          </div>
        </section>

        <section className="commission-panel artist-market-panel" aria-labelledby="applied-prompts-title">
          <h2 id="applied-prompts-title">Prompts you <span>applied</span> to</h2>
          <div className="commission-list">
            {loading ? (
              <p className="commission-item">Loading commissions...</p>
            ) : error ? (
              <p className="commission-item" role="alert">{error}</p>
            ) : (
              <CommissionList
                commissions={appliedCommissions}
                emptyMessage="You haven't applied to any prompts yet."
                onOpenDetails={openDetails}
              />
            )}
          </div>
        </section>
      </div>

      <section className="commission-panel artist-market-panel" aria-labelledby="market-title">
        <h2 id="market-title">Prompts - <span>Apply</span> to these!</h2>
        <div className="commission-list">
          {loading ? (
            <p className="commission-item">Loading commissions...</p>
          ) : error ? (
            <p className="commission-item" role="alert">{error}</p>
          ) : (
            <CommissionList
              commissions={displayedCommissions}
              emptyMessage="No commissions available."
              onOpenDetails={openDetails}
            />
          )}
        </div>
      </section>

      {(detailLoading || detailCommission || detailError) && (
        <div className="artist-commission-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setDetailCommission(null); setDetailError(""); } }}>
          <section className="artist-commission-modal" role="dialog" aria-modal="true" aria-labelledby="artist-modal-title">
            <button type="button" className="artist-commission-modal-close" aria-label="Close details" onClick={() => { setDetailCommission(null); setDetailError(""); }}>×</button>
            {detailLoading ? <p role="status">Loading commission...</p> : detailCommission ? <>
              <h2 id="artist-modal-title">Commission details</h2>
              <h3>"{detailCommission.prompt}"</h3>
              <hr className="artist-commission-modal-divider" />
              <p className="artist-commission-modal-meta">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M5 20v-1a7 7 0 0 1 14 0v1" />
                </svg>
                {detailCommission.commissioner?.familyName} {detailCommission.commissioner?.surname}
              </p>
              <p className="artist-commission-modal-meta">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                  <circle cx="12" cy="10" r="2.5" />
                </svg>
                {detailCommission.commissioner?.city}
              </p>
              <p className="gage-field artist-commission-gage"><svg className="artist-commission-dollar-icon" aria-label="Budget" role="img" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5c-.7-.8-1.6-1.2-3-1.2-1.7 0-2.8.8-2.8 2s1.1 1.8 2.8 2.2 2.8 1 2.8 2.2-1.1 2-2.8 2c-1.4 0-2.5-.5-3.2-1.4M12.5 5.5v13" /></svg><strong>{detailCommission.budget ?? "Not specified"} €</strong></p>
              {detailError && <p className="prompt-status" role="status">{detailError}</p>}
              {!detailCommission.applicantIds?.includes(artistId) && <button className="next-button artist-send-portfolio" type="button" disabled={sending} onClick={sendApplication}><span>{sending ? "Sending..." : "Send Portfolio"}</span><span aria-hidden="true" /></button>}
            </> : <p role="alert">{detailError}</p>}
          </section>
        </div>
      )}

    </main>
  );
}
