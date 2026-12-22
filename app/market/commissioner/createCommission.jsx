"use client";

export default function CreateCommission({
  form,
  submitting,
  error,
  onFieldChange,
  onFusionToggle,
  artConvention,
  onArtConventionToggle,
  retainer,
  onRetainerToggle,
  retainerCadence,
  onRetainerCadenceChange,
  selectedRetainerArtGroupId,
  onSelectRetainerArtGroup,
  artGroups,
  artGroupsLoading,
  artGroupsError,
  selectedArtGroupIds,
  onSelectArtGroup,
  onSubmit,
  onBack,
  navigation,
}) {
  return (
    <main className="prompt-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>

      <form className="prompt-form" onSubmit={onSubmit}>
        <section className="commission-form-section commission-prompt-section">
        <div className="prompt-introduction">
          <h1>
            Write your <em>prompt.</em>
          </h1>
          <p>This is what the freelancer will use to create your artwork.</p>
        </div>

        <label className="sr-only" htmlFor="prompt">
          Your prompt
        </label>
        <textarea
          id="prompt"
          name="prompt"
          value={form.prompt}
          onChange={onFieldChange}
          placeholder={'“I want a Studio Ghibli themed poster!”'}
          required
        />
        </section>

        <section className="commission-form-section commission-gage-section">
        <label
          className={retainer ? "gage-field retainer-gage-field" : "gage-field"}
          htmlFor="gage"
        >
          <span>{retainer ? "Gage per commission:" : "Gage:"}</span>
          <input
            id="gage"
            name="gage"
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={form.gage}
            onChange={onFieldChange}
            required
            aria-label="Gage"
          />
        </label>
        <p className="gage-field-description">
            {retainer
              ? "This is the amount you pay for each commission in the retainer cycle."
              : "This is the amount you pay for this commission."}
          </p>
        </section>

        <div className="commission-form-divider" aria-hidden="true" />

        <section className="commission-form-section commission-options-section">
        <div className="prompt-options">
        <h2 className="prompt-options-title"><em>Specifiy</em> your prompt</h2>
        <p>Here you can add more details to your prompt.</p>
        </div>
        {!retainer && (
          <label className="fusion-toggle">
            <input
              type="checkbox"
              name="fusion"
              checked={form.fusion}
              onChange={onFusionToggle}
            />
            <span className="toggle-indicator" aria-hidden="true" />
            <span className="fusion-copy">
              <strong>Fusion - commission</strong>
              <span>
                Fusioncommission lets you accept more than one applicant. The entered gage is split equally between them.
              </span>
            </span>
          </label>
        )}

        <label className="fusion-toggle art-convention-toggle">
          <input
            type="checkbox"
            name="artConvention"
            checked={artConvention}
            onChange={onArtConventionToggle}
          />
          <span className="toggle-indicator" aria-hidden="true" />
          <span className="fusion-copy">
            <strong>Art Convention</strong>
            <span>
              Share this commission only with artists from up to two selected art groups.
            </span>
          </span>
        </label>

        {artConvention && (
          <div className="art-convention-groups">
            {[0, 1].map((groupIndex) => (
              <section
                className="art-convention-group-column"
                key={groupIndex}
                aria-labelledby={`art-convention-group-title-${groupIndex}`}
              >
                <h2 id={`art-convention-group-title-${groupIndex}`}>
                  {groupIndex === 0 ? "First art group" : "Second art group (optional)"}
                </h2>
                {artGroupsLoading ? (
                  <p className="art-convention-group-status">Loading art groups...</p>
                ) : artGroupsError ? (
                  <p className="art-convention-group-status" role="alert">
                    {artGroupsError}
                  </p>
                ) : artGroups.length === 0 ? (
                  <p className="art-convention-group-status">No art groups available.</p>
                ) : (
                  <div className="art-convention-group-list">
                    {artGroups.map((artGroup) => {
                      const selected = selectedArtGroupIds[groupIndex] === artGroup.id;
                      const selectedInOtherColumn =
                        selectedArtGroupIds[1 - groupIndex] === artGroup.id;
                      return (
                        <button
                          className="art-convention-group-option"
                          type="button"
                          key={artGroup.id}
                          aria-pressed={selected}
                          disabled={selectedInOtherColumn}
                          onClick={() =>
                            onSelectArtGroup(groupIndex, selected ? null : artGroup.id)
                          }
                        >
                          {artGroup.artStyle}
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}

        <label className="fusion-toggle art-convention-toggle">
          <input
            type="checkbox"
            name="retainer"
            checked={retainer}
            onChange={onRetainerToggle}
          />
          <span className="toggle-indicator" aria-hidden="true" />
          <span className="fusion-copy">
            <strong>Retainer</strong>
            <span>
              Set up recurring commissions for one art group. Each cycle has a new artist, commission, and chat.
            </span>
          </span>
        </label>

        {retainer && (
          <div className="retainer-options">
            <label className="retainer-cadence" htmlFor="retainer-cadence">
              <span>New commission every</span>
              <select
                id="retainer-cadence"
                name="retainerCadence"
                value={retainerCadence}
                onChange={onRetainerCadenceChange}
              >
                <option value="WEEKLY">Week</option>
                <option value="MONTHLY">Month</option>
              </select>
            </label>

            <section
              className="retainer-group-column"
              aria-labelledby="retainer-group-title"
            >
              <h2 id="retainer-group-title">Choose one art group</h2>
              {artGroupsLoading ? (
                <p className="art-convention-group-status">Loading art groups...</p>
              ) : artGroupsError ? (
                <p className="art-convention-group-status" role="alert">
                  {artGroupsError}
                </p>
              ) : artGroups.length === 0 ? (
                <p className="art-convention-group-status">No art groups available.</p>
              ) : (
                <div className="art-convention-group-list">
                  {artGroups.map((artGroup) => {
                    const selected = selectedRetainerArtGroupId === artGroup.id;
                    return (
                      <button
                        className="art-convention-group-option"
                        type="button"
                        key={artGroup.id}
                        aria-pressed={selected}
                        onClick={() =>
                          onSelectRetainerArtGroup(selected ? null : artGroup.id)
                        }
                      >
                        {artGroup.artStyle}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
        </section>

        <div className="create-commission-actions">
          <button className="create-commission-back-button" type="button" aria-label="Back to commissions" onClick={onBack}>
            <span aria-hidden="true">←</span>
          </button>
          <button
            className="next-button"
            type="submit"
            aria-label="Continue"
            disabled={submitting}
          >
            <span aria-hidden="true" />
          </button>
        </div>
        {error && (
          <p className="prompt-status" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
