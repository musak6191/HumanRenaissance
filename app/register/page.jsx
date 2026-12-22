"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { apiBaseUrl, authFetch } from "../lib/authFetch";
import { countries, normalizeCountry } from "../lib/countries";
import { usePostalCityLookup } from "../lib/usePostalCityLookup";

export default function RegisterPage() {
  const router = useRouter();
  const cityEdited = useRef(false);
  const [form, setForm] = useState({
    surname: "",
    familyName: "",
    email: "",
    password: "",
    country: "",
    postalCode: "",
    city: "",
    accountType: "",
  });
  const [step, setStep] = useState(1);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const locationLookup = usePostalCityLookup({
    country: form.country,
    postalCode: form.postalCode,
    enabled: true,
    cityEdited,
    setLocation: setForm,
  });

  function updateCountry(value) {
    const country = normalizeCountry(value);
    cityEdited.current = false;
    setForm((currentForm) => ({
      ...currentForm,
      country,
      city: "",
    }));
  }

  function updatePostalCode(value) {
    cityEdited.current = false;
    setForm((currentForm) => ({ ...currentForm, postalCode: value, city: "" }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (step < 3) {
      setStep(step + 1);
      return;
    }

    if (step === 3) {
      setStep(4);
      return;
    }

    setError("");
    setSubmitting(true);

    try {
      const response = await authFetch(`${apiBaseUrl}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        redirectOnUnauthorized: false,
        body: JSON.stringify(form),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Unable to register.");
      }

      router.replace(form.accountType === "commissioner" ? "/?screen=commissions" : "/");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to register.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      className="prompt-page px-5 text-[#4a4a4a]"
      style={{
        backgroundImage:
          "radial-gradient(ellipse at center, transparent 65%, rgb(74 74 74 / 20%) 100%), radial-gradient(rgb(74 74 74 / 15%) .65px, transparent .65px), radial-gradient(rgb(255 255 255 / 70%) .7px, transparent .7px)",
        backgroundPosition: "center, 0 0, 3px 4px",
        backgroundSize: "100% 100%, 7px 7px, 11px 11px",
      }}
    >
      <header className="prompt-header" aria-label="Human Renaissance">H</header>
      <form
        className="mx-auto flex w-full max-w-[500px] flex-col pt-[76px] content-center"
        onSubmit={handleSubmit}
      >
        <div className="mx-auto mb-8 w-full max-w-[430px] font-sans" aria-label={`Registration progress: step ${step} of 4`}>
          <div className="mb-2 flex items-center justify-between text-sm tracking-normal text-[rgb(74_74_74/60%)]">
            <span>Registration progress</span>
            <span>{step} out of 4</span>
          </div>
          <div
            className="h-1 w-full overflow-hidden rounded-full bg-[#4a4a4a]/15"
            role="progressbar"
            aria-label="Registration progress"
            aria-valuemin={1}
            aria-valuemax={4}
            aria-valuenow={step}
          >
            <div
              className="h-full rounded-full bg-[#ff8800] transition-[width] duration-300"
              style={{ width: `${((step / 4) * 100)-25}%` }}
            />
          </div>
        </div>
        {step === 1 ? (
          <h1 className="m-0 text-center font-serif text-[46px] font-normal leading-none tracking-[-0.05em]">
            What&apos;s your{" "}
            <span
              className="relative z-0 inline-block"
              style={{
                backgroundImage:
                  "linear-gradient(transparent 52%, rgb(255 136 0 / 58%) 52%, rgb(255 136 0 / 58%) 88%, transparent 88%)",
              }}
            >
              name?
            </span>
          </h1>
        ) : step === 2 ? (
          <h1 className="m-0 text-center font-serif text-[46px] font-normal leading-[1.05] tracking-[-0.05em]">
            Next, please enter an{" "}
            <span
              className="relative z-0 inline-block"
              style={{
                backgroundImage:
                  "linear-gradient(transparent 52%, rgb(255 136 0 / 58%) 52%, rgb(255 136 0 / 58%) 88%, transparent 88%)",
              }}
            >
              email &amp;
            </span>
            <br />
            <span
              className="relative z-0 inline-block"
              style={{
                backgroundImage:
                  "linear-gradient(transparent 52%, rgb(255 136 0 / 58%) 52%, rgb(255 136 0 / 58%) 88%, transparent 88%)",
              }}
            >
              password
            </span>
          </h1>
        ) : step === 3 ? (
          <h1 className="m-0 text-center font-serif text-[46px] font-normal leading-none tracking-[-0.05em]">
            So{" "}
            <span className="relative z-0 inline-block">
              {form.surname || "there"}
            </span>
            , where are you{" "}
            <span
              className="relative z-0 inline-block"
              style={{
                backgroundImage:
                  "linear-gradient(transparent 52%, rgb(255 136 0 / 58%) 52%, rgb(255 136 0 / 58%) 88%, transparent 88%)",
              }}
            >
              from?
            </span>
          </h1>
        ) : (
          <h1 className="m-0 text-center font-serif text-[46px] font-normal leading-[1.05] tracking-[-0.05em]">
            Finally, are you an{" "}
            <span
              className="relative z-0 inline-block"
              style={{
                backgroundImage:
                  "linear-gradient(transparent 52%, rgb(255 136 0 / 58%) 52%, rgb(255 136 0 / 58%) 88%, transparent 88%)",
              }}
            >
              artist
            </span>{" "}
            or a
            <br />
            <span
              className="relative z-0 inline-block"
              style={{
                backgroundImage:
                  "linear-gradient(transparent 52%, rgb(255 136 0 / 58%) 52%, rgb(255 136 0 / 58%) 88%, transparent 88%)",
              }}
            >
              commissioner?
            </span>
          </h1>
        )}
        {step === 3 && (
          <div className="mx-auto mt-[57px] flex w-full max-w-[430px] flex-col gap-[28px] font-sans text-base tracking-[-0.02em]">
            <label className="flex items-end">
              <span className="w-[130px] shrink-0 text-right">Country:</span>
              <input
                id="country"
                name="country"
                type="text"
                aria-label="Country"
                list="country-options"
                autoComplete="country-name"
                value={form.country}
                onChange={(event) => updateCountry(event.target.value)}
                className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 leading-5 outline-none focus:border-[#ff8800] focus:ring-0"
                required
              />
              <datalist id="country-options">
                {countries.map((country) => (
                  <option key={country.code} value={country.name} />
                ))}
              </datalist>
            </label>
            <label className="flex items-end">
              <span className="w-[130px] shrink-0 text-right">Postal ZIP-Code:</span>
              <input
                id="postal-code"
                name="postalCode"
                type="text"
                aria-label="Postal ZIP-Code"
                value={form.postalCode}
                onChange={(event) => updatePostalCode(event.target.value)}
                autoComplete="postal-code"
                className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 leading-5 outline-none focus:border-[#ff8800] focus:ring-0"
                required
              />
            </label>
            <label className="flex items-end">
              <span className="w-[130px] shrink-0 text-right">City:</span>
              <input
                id="city"
                name="city"
                type="text"
                aria-label="City"
                value={form.city}
                onChange={(event) => {
                  cityEdited.current = true;
                  setForm({ ...form, city: event.target.value });
                }}
                autoComplete="address-level2"
                className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 leading-5 outline-none focus:border-[#ff8800] focus:ring-0"
                required
              />
            </label>
            {locationLookup && (
              <p className="-mt-5 pl-[142px] text-sm text-[#4a4a4a]" role="status">
                {locationLookup}
              </p>
            )}
          </div>
        )}
        {step === 4 && (
          <fieldset className="mx-auto mt-[57px] flex w-full max-w-[190px] flex-col gap-[22px] border-0 p-0 font-sans text-base tracking-[-0.02em]">
            <legend className="sr-only">Account type</legend>
            <label className="flex items-center gap-8">
              <input
                type="radio"
                name="accountType"
                value="artist"
                checked={form.accountType === "artist"}
                onChange={(event) => setForm({ ...form, accountType: event.target.value })}
                className="h-5 w-5 accent-[#ff8800]"
                required
              />
              <span>Artist</span>
            </label>
            <label className="flex items-center gap-8">
              <input
                type="radio"
                name="accountType"
                value="commissioner"
                checked={form.accountType === "commissioner"}
                onChange={(event) => setForm({ ...form, accountType: event.target.value })}
                className="h-5 w-5 accent-[#ff8800]"
              />
              <span>Commissioner</span>
            </label>
          </fieldset>
        )}
        {step < 3 && <div className="mx-auto mt-[57px] flex w-full max-w-[430px] flex-col gap-[28px] font-sans text-base tracking-[-0.02em]">
          {step === 1 ? (
            <>
              <label className="flex items-end">
                <span className="w-[90px] shrink-0 text-right">Surname:</span>
                <input
                  id="surname"
                  name="surname"
                  type="text"
                  aria-label="Surname"
                  value={form.surname}
                  onChange={(event) => setForm({ ...form, surname: event.target.value })}
                  className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 leading-5 outline-none focus:border-[#ff8800] focus:ring-0"
                  required
                />
              </label>
              <label className="flex items-end">
                <span className="w-[90px] shrink-0 text-right">Family Name:</span>
                <input
                  id="family-name"
                  name="familyName"
                  type="text"
                  aria-label="Family Name"
                  value={form.familyName}
                  onChange={(event) => setForm({ ...form, familyName: event.target.value })}
                  className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 leading-5 outline-none focus:border-[#ff8800] focus:ring-0"
                  required
                />
              </label>
            </>
          ) : (
            <>
              <label className="flex items-end">
                <span className="w-[90px] shrink-0 text-right">E-Mail:</span>
                <input
                  id="email"
                  name="email"
                  type="email"
                  aria-label="Email"
                  value={form.email}
                  onChange={(event) => setForm({ ...form, email: event.target.value })}
                  className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 leading-5 outline-none focus:border-[#ff8800] focus:ring-0"
                  required
                />
              </label>
              <label className="flex items-end">
                <span className="w-[90px] shrink-0 text-right">Password:</span>
                <input
                  id="password"
                  name="password"
                  type="password"
                  aria-label="Password"
                  value={form.password}
                  onChange={(event) => setForm({ ...form, password: event.target.value })}
                  className="ml-3 h-6 min-w-0 flex-1 border-0 border-b border-[#4a4a4a] bg-transparent px-1 py-0 leading-5 outline-none focus:border-[#ff8800] focus:ring-0"
                  required
                />
              </label>
            </>
          )}
        </div>}
        {error && <p className="mt-4 text-center text-[#b42318]" role="alert">{error}</p>}
        <div className={`mx-auto flex items-center justify-center gap-[18px] ${step === 1 ? "mt-[124px]" : "mt-[64px]"}`}>
          {step > 1 && (
            <button
              type="button"
              aria-label="Go to previous registration step"
              onClick={() => setStep(step - 1)}
              className="flex h-6 w-9 items-center justify-center border-0 bg-transparent p-0 text-[#4a4a4a] opacity-60 transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-[#4a4a4a] focus-visible:outline-offset-4"
            >
              <svg aria-hidden="true" width="36" height="18" viewBox="0 0 64 32" fill="none">
                <circle cx="56" cy="16" r="4.5" fill="currentColor" />
                <path d="M56 16H3M3 16L15 4M3 16L15 28" stroke="currentColor" strokeWidth="2.5" />
              </svg>
            </button>
          )}
          <button
            type="submit"
            aria-label={submitting ? "Creating account" : "Continue registration"}
            disabled={submitting}
            className="flex h-10 w-16 items-center justify-center border-0 bg-transparent p-0 text-[#ff8800] transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-[#ff8800] focus-visible:outline-offset-4 disabled:cursor-wait disabled:opacity-65"
          >
            <svg aria-hidden="true" width="64" height="32" viewBox="0 0 64 32" fill="none">
              <circle cx="8" cy="16" r="8" fill="currentColor" />
              <path d="M8 16H61M61 16L49 4M61 16L49 28" stroke="currentColor" strokeWidth="3" />
            </svg>
          </button>
        </div>
        <p className="mt-[17px] text-center font-serif text-[18px] tracking-[-0.05em]">
          Already got an account?{" "}
          <Link
            href="/login"
            className="text-[#4a4a4a] underline decoration-[#ff8800] decoration-2 underline-offset-2"
          >
            Log in
          </Link>
        </p>
      </form>
    </main>
  );
}
