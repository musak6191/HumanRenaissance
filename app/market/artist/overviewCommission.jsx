"use client";

import { useEffect, useState } from "react";
import { apiBaseUrl, authFetch } from "../../lib/authFetch";

function CommissionList({ commissions, emptyMessage, onSelect }) {
  if (commissions.length === 0) {
    return <p className="commission-item">{emptyMessage}</p>;
  }

  return commissions.map((commission) => (
    <button
      className="commission-item commission-item-button artist-market-item"
      key={commission.id}
      type="button"
      onClick={() => onSelect(commission.id, commission.started)}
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
  onSelectCommission,
  navigation,
  notification,
}) {
  const [commissions, setCommissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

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
                onSelect={onSelectCommission}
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
              onSelect={onSelectCommission}
            />
          )}
        </div>
      </section>

    </main>
  );
}
