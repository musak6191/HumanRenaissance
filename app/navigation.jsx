"use client";

export default function CommissionerNavigation({
  menuOpen,
  onToggle,
  onClose,
  onMarket,
  onProfile,
  onArtGroups,
  isCommissioner = false,
  currentScreen,
}) {
  if (isCommissioner) {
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
        <div className="navigation-layer">
          <button
            className="navigation-backdrop"
            type="button"
            aria-label="Close navigation menu"
            onClick={onClose}
          />
          <nav className="navigation-menu" aria-label="Main navigation">
            <div className="navigation-brand">
              <span>H</span>
              <strong>Human renaissance</strong>
            </div>
            <button className="navigation-link" type="button" onClick={onMarket}>
              Market
            </button>
            <button className="navigation-link" type="button" onClick={onProfile}>
              Profile
            </button>
            {onArtGroups && (
              <button className="navigation-link" type="button" onClick={onArtGroups}>
                Artgroup
              </button>
            )}
          </nav>
        </div>
      )}
    </>
  );
}
