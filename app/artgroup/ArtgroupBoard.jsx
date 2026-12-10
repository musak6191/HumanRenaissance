"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

const canvasWidth = 1200;
const canvasHeight = 675;

function getPoint(canvas, event) {
  const bounds = canvas.getBoundingClientRect();
  const scale = Math.min(bounds.width / canvas.width, bounds.height / canvas.height);
  const renderedWidth = canvas.width * scale;
  const renderedHeight = canvas.height * scale;
  const offsetX = (bounds.width - renderedWidth) / 2;
  const offsetY = (bounds.height - renderedHeight) / 2;
  return {
    x: ((event.clientX - bounds.left - offsetX) / renderedWidth) * canvas.width,
    y: ((event.clientY - bounds.top - offsetY) / renderedHeight) * canvas.height,
  };
}

function paintBoard(canvas, imageData) {
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (!imageData) return;

  const image = new Image();
  image.onload = () => {
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
  };
  image.src = imageData;
}

export default function ArtgroupBoard({ artGroupId }) {
  const [board, setBoard] = useState(null);
  const [isOwner, setIsOwner] = useState(false);
  const [isMember, setIsMember] = useState(false);
  const [membersCanEditBoard, setMembersCanEditBoard] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingPermission, setUpdatingPermission] = useState(false);
  const [error, setError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const canvasRef = useRef(null);
  const boardSectionRef = useRef(null);
  const drawingRef = useRef(false);
  const savingRef = useRef(false);
  const dirtyRef = useRef(false);
  const pointRef = useRef(null);
  const boardRef = useRef(null);

  const loadBoard = useCallback(async (silent = false) => {
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/artgroup/${encodeURIComponent(artGroupId)}/board`,
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to load the artboard.");
      }

      setIsOwner(result.isOwner);
      setIsMember(result.isMember);
      setMembersCanEditBoard(result.membersCanEditBoard);
      setCanEdit(result.canEdit);
      if (
        !drawingRef.current &&
        !savingRef.current &&
        !dirtyRef.current &&
        result.artboard !== boardRef.current
      ) {
        boardRef.current = result.artboard;
        setBoard(result.artboard);
      }
      if (!silent) setError("");
    } catch (requestError) {
      if (!silent) {
        setError(
          requestError instanceof Error ? requestError.message : "Unable to load the artboard.",
        );
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [artGroupId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    paintBoard(canvas, null);
    loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    function updateFullscreenState() {
      setIsFullscreen(document.fullscreenElement === boardSectionRef.current);
    }

    document.addEventListener("fullscreenchange", updateFullscreenState);
    return () => document.removeEventListener("fullscreenchange", updateFullscreenState);
  }, []);

  useEffect(() => {
    if (canvasRef.current && !drawingRef.current) {
      paintBoard(canvasRef.current, board);
    }
  }, [board]);

  async function saveBoard() {
    const imageData = canvasRef.current.toDataURL("image/png");
    dirtyRef.current = true;
    boardRef.current = imageData;
    savingRef.current = true;
    setSaving(true);
    setSaveMessage("");
    setError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/artgroup/${encodeURIComponent(artGroupId)}/board`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ artboard: imageData }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to save the artboard.");
      }
      dirtyRef.current = false;
      boardRef.current = result.artboard;
      setBoard(result.artboard);
      setSaveMessage("Saved");
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Unable to save the artboard.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function startDrawing(event) {
    if (!canEdit || saving || event.button !== 0) return;
    event.preventDefault();
    const canvas = canvasRef.current;
    drawingRef.current = true;
    pointRef.current = getPoint(canvas, event);
    canvas.setPointerCapture(event.pointerId);

    const context = canvas.getContext("2d");
    context.fillStyle = "#4a4a4a";
    context.beginPath();
    context.arc(pointRef.current.x, pointRef.current.y, 3, 0, Math.PI * 2);
    context.fill();
  }

  function draw(event) {
    if (!drawingRef.current) return;
    event.preventDefault();
    const point = getPoint(canvasRef.current, event);
    const context = canvasRef.current.getContext("2d");
    context.strokeStyle = "#4a4a4a";
    context.lineWidth = 5;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(pointRef.current.x, pointRef.current.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    pointRef.current = point;
  }

  function stopDrawing() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    pointRef.current = null;
    saveBoard();
  }

  async function clearBoard() {
    if (!canEdit || saving) return;
    const canvas = canvasRef.current;
    paintBoard(canvas, null);
    await saveBoard();
  }

  async function toggleFullscreen() {
    const section = boardSectionRef.current;
    if (!section) return;

    try {
      if (document.fullscreenElement === section) {
        await document.exitFullscreen();
      } else {
        await section.requestFullscreen();
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to change artboard display mode.",
      );
    }
  }

  async function changeMemberPermission(event) {
    const nextPermission = event.target.checked;
    setUpdatingPermission(true);
    setError("");
    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/artgroup/${encodeURIComponent(artGroupId)}/board-permissions`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ membersCanEditBoard: nextPermission }),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.message || "Unable to update artboard permissions.");
      }
      setMembersCanEditBoard(result.membersCanEditBoard);
      setCanEdit(true);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to update artboard permissions.",
      );
    } finally {
      setUpdatingPermission(false);
    }
  }

  return (
    <section
      ref={boardSectionRef}
      className="artgroup-board-section"
      aria-label="Art group artboard"
    >
      {isOwner && (
        <label className="artgroup-board-permission">
          <input
            type="checkbox"
            checked={membersCanEditBoard}
            onChange={changeMemberPermission}
            disabled={updatingPermission}
          />
          <span>Allow members to edit the artboard</span>
        </label>
      )}
      {loading && <div className="artgroup-board-loading">Loading artboard...</div>}
      <canvas
        ref={canvasRef}
        className={`artgroup-board-canvas${canEdit ? " is-editable" : ""}`}
        style={{ display: loading ? "none" : "block" }}
        aria-label={canEdit ? "Shared artboard. Draw to add to it." : "Shared artboard"}
        onPointerDown={startDrawing}
        onPointerMove={draw}
        onPointerUp={stopDrawing}
        onPointerCancel={stopDrawing}
        onLostPointerCapture={stopDrawing}
      />
      {(canEdit || isOwner || isMember) && (
        <div className="artgroup-board-actions">
          {canEdit && (
            <>
              <button type="button" onClick={clearBoard} disabled={saving}>
                Clear board
              </button>
              {dirtyRef.current && error && (
                <button type="button" onClick={saveBoard} disabled={saving}>
                  Retry save
                </button>
              )}
              {saving && <span role="status">Saving...</span>}
              {saveMessage && <span role="status">{saveMessage}</span>}
            </>
          )}
          <button
            className="artgroup-board-fullscreen"
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? "Exit full screen" : "Enter full screen"}
            aria-pressed={isFullscreen}
            title={isFullscreen ? "Exit full screen" : "Enter full screen"}
          >
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
              {isFullscreen ? (
                <path d="M8 3v5H3m13-5v5h5M3 16h5v5m13-5h-5v5" />
              ) : (
                <path d="M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5" />
              )}
            </svg>
          </button>
        </div>
      )}
      {error && (
        <p className="artgroup-board-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
