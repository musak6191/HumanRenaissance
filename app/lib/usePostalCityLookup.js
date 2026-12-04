import { useEffect, useRef, useState } from "react";

export function usePostalCityLookup({
  country,
  postalCode,
  enabled,
  cityEdited,
  setLocation,
}) {
  const [status, setStatus] = useState("");
  const lastLocation = useRef(null);

  useEffect(() => {
    const trimmedCountry = country.trim();
    const trimmedPostalCode = postalCode.trim();
    const locationKey = `${trimmedCountry}\u0000${trimmedPostalCode}`;

    if (!enabled) {
      lastLocation.current = locationKey;
      setStatus("");
      return undefined;
    }

    if (lastLocation.current === locationKey) return undefined;
    lastLocation.current = locationKey;

    if (!trimmedCountry || !trimmedPostalCode) {
      setStatus("");
      return undefined;
    }

    const controller = new AbortController();
    setStatus("Looking up city…");

    const timeout = setTimeout(async () => {
      try {
        const url = new URL("https://nominatim.openstreetmap.org/search");
        url.searchParams.set("postalcode", trimmedPostalCode);
        url.searchParams.set("country", trimmedCountry);
        url.searchParams.set("format", "jsonv2");
        url.searchParams.set("addressdetails", "1");
        url.searchParams.set("limit", "1");
        url.searchParams.set("accept-language", "en");

        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          throw new Error("The city lookup service is unavailable.");
        }

        const results = await response.json();
        const address = results[0]?.address;
        const city =
          address?.city ||
          address?.town ||
          address?.village ||
          address?.municipality ||
          address?.hamlet ||
          address?.suburb;

        if (city) {
          if (!cityEdited.current) {
            setLocation((current) => ({ ...current, city }));
          }
          setStatus("City found. You can edit it if needed.");
        } else {
          setStatus("City not found. Please enter it manually.");
        }
      } catch (lookupError) {
        if (lookupError.name === "AbortError") return;
        setStatus("City lookup unavailable. Please enter it manually.");
      }
    }, 1000);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [country, postalCode, enabled, cityEdited, setLocation]);

  return status;
}
