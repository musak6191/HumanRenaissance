"use client";

export default function CommissionerNavigation({
  menuOpen,
  onToggle,
  onClose,
  onMarket,
  onProfile,
  onArtGroups,
  isCommissioner = false,
  isArtist = false,
  currentScreen,
}) {
  if (isCommissioner) {
    if (currentScreen === "view-commission") return null;

    const isProfile = currentScreen === "profile";

    return (
      <button
        className="menu-button commissioner-navigation-button"
        type="button"
        aria-label={isProfile ? "Go to market" : "Go to my profile"}
        onClick={isProfile ? onMarket : onProfile}
      >
        {isProfile ? (
          <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
            <path d="M19 12H5M12 19l-7-7 7-7" />
          </svg>
        ) : (
          <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
            <circle cx="12" cy="8" r="3.5" />
            <path d="M5 20c.7-3.3 3.2-5 7-5s6.3 1.7 7 5" />
          </svg>
        )}
      </button>
    );
  }

  return (
    <>
      <button
        className={`menu-button${menuOpen ? " is-open" : ""}`}
        type="button"
        aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
        aria-expanded={menuOpen}
        onClick={onToggle}
      >
        <span />
        <span />
        <span />
      </button>

      {menuOpen && (
        <div className={`navigation-layer${isArtist ? " artist-navigation-layer" : ""}`}>
          {!isArtist && (
            <button
              className="navigation-backdrop"
              type="button"
              aria-label="Close navigation menu"
              onClick={onClose}
            />
          )}
          {isArtist && (
            <button
              className="navigation-backdrop artist-navigation-backdrop"
              type="button"
              aria-label="Close navigation menu"
              onClick={onClose}
            />
          )}
          <nav className={`navigation-menu${isArtist ? " artist-navigation-menu" : ""}`} aria-label="Main navigation">
            <div className="navigation-brand">
              <span>H</span>
              <strong>Human renaissance</strong>
            </div>
            <button className={`navigation-link${isArtist ? " artist-navigation-link" : ""}`} type="button" onClick={onMarket}>
              {isArtist && (
                <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
                  <path d="M4 19h16M5 16l4-5 3 2 6-7" />
                  <path d="M15 6h3v3" />
                </svg>
              )}
              Market
            </button>
            {onArtGroups && (
              <button className={`navigation-link${isArtist ? " artist-navigation-link" : ""}`} type="button" onClick={onArtGroups}>
                {isArtist && (
                  <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
                  <circle cx="9" cy="8" r="3" />
                  <circle cx="17" cy="10" r="2.5" />
                  <path d="M3.5 20c.5-3.5 2.4-5.5 5.5-5.5s5 2 5.5 5.5M14 15.5c2.8-.5 5.2 1.1 6 4.5" />
                  </svg>
                )}
                Artgroup
              </button>
            )}
                        <button className={`navigation-link${isArtist ? " artist-navigation-link" : ""}`} type="button" onClick={onProfile}>
              {isArtist && (
                <svg aria-hidden="true" viewBox="0 0 24 24" focusable="false">
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M5 20c.7-3.3 3.2-5 7-5s6.3 1.7 7 5" />
                </svg>
              )}
              Profile
            </button>
          </nav>
        </div>
      )}
    </>
  );
}
