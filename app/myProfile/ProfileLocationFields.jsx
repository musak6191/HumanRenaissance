"use client";

import { useRef } from "react";
import { countries, normalizeCountry } from "../lib/countries";
import { usePostalCityLookup } from "../lib/usePostalCityLookup";

export default function ProfileLocationFields({ profile, setProfile, editing }) {
  const cityEdited = useRef(false);
  const locationLookup = usePostalCityLookup({
    country: profile.country || "",
    postalCode: profile.zipCode || "",
    enabled: editing,
    cityEdited,
    setLocation: setProfile,
  });

  function updateCountry(value) {
    cityEdited.current = false;
    setProfile((current) => ({
      ...current,
      country: normalizeCountry(value),
      city: "",
    }));
  }

  function updatePostalCode(value) {
    cityEdited.current = false;
    setProfile((current) => ({ ...current, zipCode: value, city: "" }));
  }

  function updateCity(value) {
    cityEdited.current = true;
    setProfile((current) => ({ ...current, city: value }));
  }

  function normalizeCountryOnBlur() {
    const country = normalizeCountry(profile.country || "");
    if (country !== profile.country) updateCountry(country);
  }

  return (
    <>
      <div className="profile-location">
        <label>
          <span>City:</span>
          <input
            name="city"
            value={profile.city || ""}
            onChange={(event) => updateCity(event.target.value)}
            readOnly={!editing}
            autoComplete="address-level2"
          />
        </label>
        <label>
          <span>Country:</span>
          <input
            name="country"
            value={profile.country || ""}
            onChange={(event) => updateCountry(event.target.value)}
            onBlur={normalizeCountryOnBlur}
            readOnly={!editing}
            list="profile-country-options"
            autoComplete="country-name"
          />
          <datalist id="profile-country-options">
            {countries.map((country) => (
              <option key={country.code} value={country.name} />
            ))}
          </datalist>
        </label>
        <label>
          <span>ZIP Code:</span>
          <input
            name="zipCode"
            value={profile.zipCode || ""}
            onChange={(event) => updatePostalCode(event.target.value)}
            readOnly={!editing}
            autoComplete="postal-code"
          />
        </label>
      </div>
      {locationLookup && (
        <p className="prompt-status" role="status">{locationLookup}</p>
      )}
    </>
  );
}
