"use client";

import { useEffect, useRef, useState } from "react";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

const canvasSize = 512;

function getCanvasPoint(canvas, event) {
  const bounds = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - bounds.left) / bounds.width) * canvas.width,
    y: ((event.clientY - bounds.top) / bounds.height) * canvas.height,
  };
}

function clipToCircle(context) {
  context.beginPath();
  context.arc(canvasSize / 2, canvasSize / 2, canvasSize / 2 - 3, 0, Math.PI * 2);
  context.clip();
}

export default function CreateArtgroup({ artistId, navigation, onBack, onCreated }) {
  const [step, setStep] = useState(1);
  const [artStyle, setArtStyle] = useState("");
  const [interests, setInterests] = useState(["", "", ""]);
  const [visibility, setVisibility] = useState("");
  const [hasLogo, setHasLogo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const previousPointRef = useRef(null);
  const questionContent = [
    <>What <span>artstyle</span> will your group be most known for?</>,
    <>What are the <span>interests</span> of your group?</>,
    <>How should people be able to <span>join</span> your art group?</>,
    <>Draw your <span>logo</span>.</>,
  ];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = canvasSize;
    canvas.height = canvasSize;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvasSize, canvasSize);
  }, []);

  function updateInterest(index, value) {
    setInterests((current) =>
      current.map((interest, interestIndex) =>
        interestIndex === index ? value : interest,
      ),
    );
  }

  function startDrawing(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    const canvas = canvasRef.current;
    const point = getCanvasPoint(canvas, event);
    const radius = canvas.width / 2 - 3;
    if ((point.x - canvas.width / 2) ** 2 + (point.y - canvas.height / 2) ** 2 > radius ** 2) {
      return;
    }

    drawingRef.current = true;
    previousPointRef.current = point;
    canvas.setPointerCapture(event.pointerId);
    setHasLogo(true);

    const context = canvas.getContext("2d");
    context.save();
    clipToCircle(context);
    context.fillStyle = "#4a4a4a";
    context.beginPath();
    context.arc(point.x, point.y, 3, 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  function draw(event) {
    if (!drawingRef.current) return;
    event.preventDefault();
    const canvas = canvasRef.current;
    const point = getCanvasPoint(canvas, event);
    const previousPoint = previousPointRef.current;
    const context = canvas.getContext("2d");

    context.save();
    clipToCircle(context);
    context.strokeStyle = "#4a4a4a";
    context.lineWidth = 6;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(previousPoint.x, previousPoint.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    context.restore();

    previousPointRef.current = point;
  }

  function stopDrawing() {
    drawingRef.current = false;
    previousPointRef.current = null;
  }

  function clearLogo() {
    const canvas = canvasRef.current;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, canvasSize, canvasSize);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvasSize, canvasSize);
    setHasLogo(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (step < questionContent.length) {
      setStep((current) => current + 1);
      return;
    }

    if (!hasLogo) {
      setError("Draw a logo before creating your art group.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await authFetch(`${apiBaseUrl}/api/artgroup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          artStyle: artStyle.trim(),
          interests: interests.map((interest) => interest.trim()),
          artistIds: [artistId],
          visibility,
          logo: canvasRef.current.toDataURL("image/png"),
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to create the art group.");
      }

      onCreated(result.id);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to create the art group.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="prompt-page artgroup-create-page">
      {navigation}
      <header className="prompt-header" aria-label="Human Renaissance">
        H
      </header>
      <form
        className={`artgroup-create-form${step === 4 ? " artgroup-create-logo-form" : ""}`}
        onSubmit={handleSubmit}
      >
        <div
          className="mx-auto mb-8 w-full max-w-[430px] font-sans"
          aria-label={`Art group creation progress: step ${step} of ${questionContent.length}`}
        >
          <div className="mb-2 flex items-center justify-between text-sm tracking-normal text-[rgb(74_74_74/60%)]">
            <span>Art group creation progress</span>
            <span>{step} out of {questionContent.length}</span>
          </div>
          <div
            className="h-1 w-full overflow-hidden rounded-full bg-[#4a4a4a]/15"
            role="progressbar"
            aria-label="Art group creation progress"
            aria-valuemin={1}
            aria-valuemax={questionContent.length}
            aria-valuenow={step}
          >
            <div
              className="h-full rounded-full bg-[#ff8800] transition-[width] duration-300"
              style={{ width: `${((step / questionContent.length) * 100) - 25}%` }}
            />
          </div>
        </div>
        <h1 className="artgroup-create-question">{questionContent[step - 1]}</h1>

        {step === 1 && (
          <div className="artgroup-create-fields">
            <label>
              <span>Artstyle:</span>
              <input
                type="text"
                value={artStyle}
                onChange={(event) => setArtStyle(event.target.value)}
                autoComplete="off"
                required
              />
            </label>
          </div>
        )}

        {step === 2 && (
          <div className="artgroup-create-fields">
            {interests.map((interest, index) => (
              <label key={index}>
                <span>Interest {index + 1}:</span>
                <input
                  type="text"
                  value={interest}
                  onChange={(event) => updateInterest(index, event.target.value)}
                  autoComplete="off"
                  required
                />
              </label>
            ))}
          </div>
        )}

        {step === 3 && (
          <fieldset className="artgroup-visibility-options">
            <legend className="sr-only">Who can join this art group?</legend>
            <label>
              <input
                type="radio"
                name="visibility"
                value="public"
                checked={visibility === "public"}
                onChange={(event) => setVisibility(event.target.value)}
                required
              />
              <span>Everyone should join freely!</span>
            </label>
            <label>
              <input
                type="radio"
                name="visibility"
                value="invitation"
                checked={visibility === "invitation"}
                onChange={(event) => setVisibility(event.target.value)}
              />
              <span>Only if I accept them.</span>
            </label>
            <label>
              <input
                type="radio"
                name="visibility"
                value="private"
                checked={visibility === "private"}
                onChange={(event) => setVisibility(event.target.value)}
              />
              <span>Noone should join for now.</span>
            </label>
          </fieldset>
        )}

        <canvas
          ref={canvasRef}
          className="artgroup-logo-canvas"
          style={{ display: step === 4 ? "block" : "none" }}
          aria-label="Draw your art group logo"
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          onLostPointerCapture={stopDrawing}
        />
        {step === 4 && (
          <button
            className="artgroup-logo-clear"
            type="button"
            onClick={clearLogo}
            disabled={!hasLogo}
          >
            Clear logo
          </button>
        )}

        {error && (
          <p className="artgroup-create-error" role="alert">
            {error}
          </p>
        )}

        <div className={`artgroup-create-actions${step === 4 ? " is-logo-step" : ""}`}>
          <button
            className="artgroup-create-back"
            type="button"
            aria-label={step === 1 ? "Cancel group creation" : "Go to previous question"}
            onClick={() => (step === 1 ? onBack() : setStep((current) => current - 1))}
          >
            <svg aria-hidden="true" width="36" height="18" viewBox="0 0 64 32" fill="none">
              <circle cx="56" cy="16" r="4.5" fill="currentColor" />
              <path d="M56 16H3M3 16L15 4M3 16L15 28" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </button>
          <button
            className="artgroup-create-next"
            type="submit"
            aria-label={step === 4 ? "Create art group" : "Continue"}
            disabled={submitting}
          >
            <svg aria-hidden="true" width="64" height="32" viewBox="0 0 64 32" fill="none">
              <circle cx="8" cy="16" r="8" fill="currentColor" />
              <path d="M8 16H61M61 16L49 4M61 16L49 28" stroke="currentColor" strokeWidth="3" />
            </svg>
          </button>
        </div>
      </form>
    </main>
  );
}
