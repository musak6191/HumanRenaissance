"use client";

import { useEffect, useMemo, useState } from "react";
import { apiBaseUrl, authFetch } from "../../lib/authFetch";

async function fetchJson(path) {
  const response = await authFetch(`${apiBaseUrl}${path}`);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || "Unable to load commission data.");
  }

  return result;
}

export default function ViewCommission({ commissionId, isActive, onBack, navigation }) {
  const [commission, setCommission] = useState(null);
  const [artists, setArtists] = useState([]);
  const [currentApplicant, setCurrentApplicant] = useState(0);
  const [acceptedArtists, setAcceptedArtists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function loadCommission() {
      try {
        const [commissionResult, artistsResult] = await Promise.all([
          fetchJson(`/api/commission/${commissionId}`),
          fetchJson("/api/artist"),
        ]);

        if (active) {
          setCommission(commissionResult);
          setArtists(artistsResult);
        }
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load commission data.",
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadCommission();

    return () => {
      active = false;
    };
  }, [commissionId]);

  const applicants = useMemo(() => {
    if (!commission) {
      return [];
    }

    const applicantIds = isActive
      ? Array.isArray(commission.artistIds)
        ? commission.artistIds
        : []
      : Array.isArray(commission.applicantIds)
      ? commission.applicantIds
      : [];

    return applicantIds
      .map((artistId) => artists.find((artist) => artist.id === artistId))
      .filter(Boolean)
      .filter((artist) => isActive || !acceptedArtists.includes(artist.id))
      .filter((artist) => isActive || !commission.declinedApplicantIds?.includes(artist.id));
  }, [artists, commission, acceptedArtists, isActive]);

  const applicant = applicants[currentApplicant];
  const applicantGroup = applicant?.artGroupMembership?.artGroup;
  const isFusionSecondApplicant = !isActive && Boolean(
    commission?.fusionCommission && acceptedArtists.length === 1,
  );

  useEffect(() => {
    setCurrentApplicant(0);
  }, [acceptedArtists]);

  async function updateAcceptedArtists(nextAcceptedArtists) {
    if (!commission) {
      return false;
    }

    setSaving(true);
    setError("");

    try {
      const response = await authFetch(`${apiBaseUrl}/api/commission/${commission.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...commission,
          artistIds: nextAcceptedArtists,
          started: true,
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Unable to accept this applicant.");
      }

      setCommission(result);
      setAcceptedArtists(nextAcceptedArtists);
      return true;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to accept this applicant.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function declineApplicant() {
    if (!applicant || !commission) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/commission/${commission.id}/applicants/${encodeURIComponent(applicant.id)}/decline`,
        { method: "POST" },
      );
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Unable to decline this applicant.");
      }

      setCommission((current) => ({
        ...current,
        declinedApplicantIds: result.declinedApplicantIds,
      }));
      setCurrentApplicant((current) =>
        Math.max(0, Math.min(current, applicants.length - 2)),
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to decline this applicant.",
      );
    } finally {
      setSaving(false);
    }
  }

  function acceptApplicant() {
    if (!applicant) {
      return;
    }

    const nextAcceptedArtists = [...acceptedArtists, applicant.id];

    if (commission.fusionCommission && nextAcceptedArtists.length < 2) {
      setAcceptedArtists(nextAcceptedArtists);
      return;
    }

    updateAcceptedArtists(nextAcceptedArtists).then((updated) => {
      if (updated) {
        onBack();
      }
    });
  }

  async function closeCommission() {
    if (!commission || closing) return;

    setClosing(true);
    setError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/commission/${commission.id}/close`,
        { method: "POST" },
      );
      if (!response.ok) {
        const result = await response.json();
        throw new Error(result.message || "Unable to close commission.");
      }

      onBack();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to close commission.",
      );
    } finally {
      setClosing(false);
    }
  }

  return (
    <main className="prompt-page view-commission-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>

      {loading ? (
        <p className="commission-view-message">Loading commission...</p>
      ) : error && !commission ? (
        <p className="commission-view-message" role="alert">{error}</p>
      ) : (
        <>
          <h1 className="commission-view-title">Your Commission</h1>
          <p className="commission-view-prompt">{commission.prompt}</p>
          <p className="commission-view-gage">
            Gage: <span>{commission.budget ?? "Not specified"}</span>
          </p>
          <section className="applicant-panel" aria-labelledby="applicants-title">
            <h2 id="applicants-title"><span>{isActive ? "Artists" : "Applicants"}</span></h2>
            {isFusionSecondApplicant && (
              <p className="fusion-applicant-note">
                Choose the 2. artist for this fusion commission.
              </p>
            )}
            {applicant ? (
              <>
                <div className={`portfolio-carousel${isActive ? " artist-carousel" : ""}`}>
                  {isActive && applicants.length > 1 && (
                    <button
                      className="carousel-arrow carousel-arrow-previous"
                      type="button"
                      aria-label="Previous artist"
                      onClick={() =>
                        setCurrentApplicant(
                          (current) => (current - 1 + applicants.length) % applicants.length,
                        )
                      }
                    >
                      ←
                    </button>
                  )}
                  {(applicant.portfolioPictures || []).map((picture) => (
                    <img key={picture.id} src={picture.objectKey} alt={picture.altText || ""} />
                  ))}
                  {(!applicant.portfolioPictures || applicant.portfolioPictures.length === 0) && (
                    <div className="portfolio-placeholder">Portfolio</div>
                  )}
                  {isActive && applicants.length > 1 && (
                    <button
                      className="carousel-arrow carousel-arrow-next"
                      type="button"
                      aria-label="Next artist"
                      onClick={() =>
                        setCurrentApplicant((current) => (current + 1) % applicants.length)
                      }
                    >
                      →
                    </button>
                  )}
                </div>
                <h3>{applicant.familyName} {applicant.surname}</h3>
                <p className="artist-group">{applicantGroup?.artStyle || "No art group"}</p>
                <p className="artist-biography">{applicant.biography || "No biography provided."}</p>
              </>
            ) : (
              <p className="no-more-applicants">No more applicants</p>
            )}
            {error && commission && <p className="prompt-status" role="alert">{error}</p>}
            {!isActive && applicants.length > 0 && <div className="applicant-actions">
              <button type="button" className="decline-applicant" aria-label="Decline applicant" onClick={declineApplicant} disabled={!applicant || saving}>×</button>
              <button type="button" className="accept-applicant" aria-label="Accept applicant" onClick={acceptApplicant} disabled={!applicant || saving}>✓</button>
            </div>}
          </section>
          <div className="commissioner-commission-actions">
            <button
              className="close-commission-button"
              type="button"
              onClick={closeCommission}
              disabled={closing || saving}
            >
              {closing ? "Closing commission..." : "Close commission"}
            </button>
            <button
              className="commission-back-button"
              type="button"
              aria-label="Back to commissions"
              onClick={onBack}
            >
              <span aria-hidden="true">←</span>
            </button>
          </div>
        </>
      )}
    </main>
  );
}
