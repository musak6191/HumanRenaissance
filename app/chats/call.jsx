"use client";

import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { apiBaseUrl, authFetch } from "../lib/authFetch";

function getParticipantName(participant) {
  return [participant?.familyName, participant?.surname].filter(Boolean).join(" ") || "Participant";
}

function getInitials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

function MediaIcon({ type, active }) {
  if (type === "end") {
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M5 18c6-5 16-5 22 0l-3 7-6-3v-3h-4v3l-6 3-3-7Z" />
      </svg>
    );
  }
  if (type === "screen") {
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect x="3" y="4" width="26" height="19" rx="2" />
        <path d="M11 28h10M16 23v5" />
        {active && <path d="m11 10 5 5 5-5" />}
      </svg>
    );
  }
  if (type === "microphone") {
    return (
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <rect x="12" y="3" width="8" height="16" rx="4" />
        <path d="M7 15a9 9 0 0 0 18 0M16 24v5M12 29h8" />
        {!active && <path d="m5 5 22 22" />}
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <rect x="3" y="7" width="19" height="18" rx="3" />
      <path d="m22 13 7-4v14l-7-4" />
      {!active && <path d="m4 4 24 24" />}
    </svg>
  );
}

function CallParticipantTile({
  participant,
  stream,
  isLocal = false,
  videoEnabled = true,
  microphoneEnabled = true,
  screenSharing = false,
}) {
  const videoRef = useRef(null);
  const [hasVideo, setHasVideo] = useState(false);
  const name = getParticipantName(participant);
  const picture = participant?.portfolioPictures?.[0]?.objectKey;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    video.srcObject = stream || null;

    const updateVideoState = () => {
      const tracks = stream?.getVideoTracks() || [];
      setHasVideo(tracks.some((track) => track.readyState === "live" && track.enabled));
    };

    updateVideoState();
    const tracks = stream?.getVideoTracks() || [];
    tracks.forEach((track) => {
      track.addEventListener("mute", updateVideoState);
      track.addEventListener("unmute", updateVideoState);
      track.addEventListener("ended", updateVideoState);
    });

    return () => {
      tracks.forEach((track) => {
        track.removeEventListener("mute", updateVideoState);
        track.removeEventListener("unmute", updateVideoState);
        track.removeEventListener("ended", updateVideoState);
      });
      video.srcObject = null;
    };
  }, [stream]);

  const showVideo = hasVideo && (screenSharing || videoEnabled);

  return (
    <article className={`call-participant-tile${isLocal ? " is-local" : ""}`}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isLocal}
        className={`call-participant-video${showVideo ? "" : " is-hidden"}`}
        aria-label={`${name}${isLocal ? " (you)" : ""} video`}
      />
      {!showVideo && (
        <div className="call-participant-avatar" aria-hidden="true">
          {picture ? <img src={picture} alt="" /> : <span>{getInitials(name)}</span>}
        </div>
      )}
      <div className="call-participant-name">
        <span>{isLocal ? "You" : name}</span>
        {!videoEnabled && !screenSharing && (
          <span className="call-participant-state" aria-label="Video off">
            <MediaIcon type="video" active={false} />
          </span>
        )}
        {!microphoneEnabled && (
          <span className="call-participant-state" aria-label="Microphone muted">
            <MediaIcon type="microphone" active={false} />
          </span>
        )}
        {isLocal && screenSharing && <span className="call-sharing-label">Sharing screen</span>}
      </div>
    </article>
  );
}

function getIceServers() {
  const stunUrl = process.env.NEXT_PUBLIC_WEBRTC_STUN_URL;
  return stunUrl ? [{ urls: stunUrl }] : [];
}

function getRequestError(error, fallback) {
  if (error?.name === "NotAllowedError" || error?.name === "PermissionDeniedError") {
    return "Allow camera and microphone access in your browser to join the call.";
  }
  if (error?.name === "NotFoundError" || error?.name === "DevicesNotFoundError") {
    return "No camera or microphone was found for this call.";
  }
  return error instanceof Error ? error.message : fallback;
}

export default function Call({ chatId, mode, onEndCall }) {
  const [chat, setChat] = useState(null);
  const [user, setUser] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  const [remoteParticipants, setRemoteParticipants] = useState({});
  const [remoteStreams, setRemoteStreams] = useState({});
  const [remoteMediaStates, setRemoteMediaStates] = useState({});
  const [videoEnabled, setVideoEnabled] = useState(mode === "video");
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const socketRef = useRef(null);
  const localSocketIdRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const peerConnectionsRef = useRef(new Map());
  const videoSendersRef = useRef(new Map());
  const pendingCandidatesRef = useRef(new Map());
  const joinedRef = useRef(false);
  const endingRef = useRef(false);

  useEffect(() => {
    let active = true;
    let callSocket = null;
    setLoading(true);
    setError("");

    async function startCall() {
      try {
        const [userResponse, chatResponse] = await Promise.all([
          authFetch(`${apiBaseUrl}/api/auth/me`),
          authFetch(`${apiBaseUrl}/api/chat/${chatId}?take=1`),
        ]);
        const [userResult, chatResult] = await Promise.all([
          userResponse.json(),
          chatResponse.json(),
        ]);
        if (!userResponse.ok) {
          throw new Error(userResult.message || "Unable to load your account.");
        }
        if (!chatResponse.ok) {
          throw new Error(chatResult.message || "Unable to load this call.");
        }
        if (!active) return;
        setUser(userResult.user);
        setChat(chatResult);

        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Camera and microphone access requires HTTPS or localhost.");
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === "video",
        });
        if (!active) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        localStreamRef.current = stream;
        setLocalStream(stream);
        setVideoEnabled(mode === "video" && stream.getVideoTracks().length > 0);

        callSocket = io(apiBaseUrl, {
          autoConnect: false,
          withCredentials: true,
        });
        socketRef.current = callSocket;

        function sendSignal(targetSocketId, signal) {
          if (!callSocket?.connected) return;
          callSocket.emit(
            "call:signal",
            { chatId, targetSocketId, ...signal },
            (result) => {
              if (active && !result?.ok) {
                setError(result?.message || "Unable to send a call signal.");
              }
            },
          );
        }

        function createPeerConnection(peerSocketId) {
          const current = peerConnectionsRef.current.get(peerSocketId);
          if (current) return current;

          const peerConnection = new RTCPeerConnection({ iceServers: getIceServers() });
          const audioStream = localStreamRef.current;
          audioStream?.getAudioTracks().forEach((track) => {
            peerConnection.addTrack(track, audioStream);
          });
          const videoSender = peerConnection.addTransceiver("video", {
            direction: "sendrecv",
          }).sender;
          const outboundVideo =
            screenStreamRef.current?.getVideoTracks()[0] ||
            audioStream?.getVideoTracks()[0] ||
            null;
          if (outboundVideo) videoSender.replaceTrack(outboundVideo);
          videoSendersRef.current.set(peerSocketId, videoSender);

          peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
              sendSignal(peerSocketId, { candidate: event.candidate.toJSON() });
            }
          };
          peerConnection.ontrack = (event) => {
            const streamWithTrack =
              event.streams[0] || new MediaStream([event.track]);
            if (active) {
              setRemoteStreams((currentStreams) => ({
                ...currentStreams,
                [peerSocketId]: streamWithTrack,
              }));
            }
          };
          peerConnection.onconnectionstatechange = () => {
            if (peerConnection.connectionState === "failed" && active) {
              setError("A caller connection failed. Check your network and try again.");
            }
          };

          peerConnectionsRef.current.set(peerSocketId, peerConnection);
          return peerConnection;
        }

        async function createOffer(peerSocketId) {
          const peerConnection = createPeerConnection(peerSocketId);
          if (peerConnection.signalingState !== "stable") return;
          const offer = await peerConnection.createOffer();
          await peerConnection.setLocalDescription(offer);
          sendSignal(peerSocketId, {
            description: {
              type: peerConnection.localDescription.type,
              sdp: peerConnection.localDescription.sdp,
            },
          });
        }

        function addPeer(peer) {
          if (!peer?.socketId || peer.socketId === localSocketIdRef.current) return;
          setRemoteParticipants((current) => ({
            ...current,
            [peer.socketId]: peer,
          }));
          if (peer.mediaState) {
            setRemoteMediaStates((current) => ({
              ...current,
              [peer.socketId]: peer.mediaState,
            }));
          }
          createPeerConnection(peer.socketId);
          if (localSocketIdRef.current?.localeCompare(peer.socketId) < 0) {
            createOffer(peer.socketId).catch((signalError) => {
              if (active) setError(getRequestError(signalError, "Unable to start the call."));
            });
          }
        }

        async function handleSignal(signal) {
          if (!active || signal.chatId !== chatId || !signal.fromSocketId) return;
          const peerConnection = createPeerConnection(signal.fromSocketId);
          try {
            if (signal.description) {
              await peerConnection.setRemoteDescription(signal.description);
              if (signal.description.type === "offer") {
                const answer = await peerConnection.createAnswer();
                await peerConnection.setLocalDescription(answer);
                sendSignal(signal.fromSocketId, {
                  description: {
                    type: peerConnection.localDescription.type,
                    sdp: peerConnection.localDescription.sdp,
                  },
                });
              }

              const pendingCandidates =
                pendingCandidatesRef.current.get(signal.fromSocketId) || [];
              pendingCandidatesRef.current.delete(signal.fromSocketId);
              for (const candidate of pendingCandidates) {
                await peerConnection.addIceCandidate(candidate);
              }
            } else if (signal.candidate) {
              if (peerConnection.remoteDescription) {
                await peerConnection.addIceCandidate(signal.candidate);
              } else {
                const pending =
                  pendingCandidatesRef.current.get(signal.fromSocketId) || [];
                pending.push(signal.candidate);
                pendingCandidatesRef.current.set(signal.fromSocketId, pending);
              }
            }
          } catch (signalError) {
            setError(getRequestError(signalError, "Unable to connect to another caller."));
          }
        }

        function joinCall() {
          callSocket.emit("call:join", { chatId }, (result) => {
            if (!active) return;
            if (!result?.ok) {
              setError(result?.message || "Unable to join this call.");
              return;
            }

            localSocketIdRef.current = result.socketId;
            joinedRef.current = true;
            setJoined(true);
            (result.peers || []).forEach(addPeer);

            callSocket.emit("call:media-state", {
              chatId,
              videoEnabled: mode === "video" && stream.getVideoTracks().length > 0,
              microphoneEnabled: true,
              screenSharing: false,
            });
            callSocket.emit("call:start", { chatId, mode }, (startResult) => {
              if (active && !startResult?.ok) {
                setError(startResult?.message || "Unable to invite commission participants.");
              }
            });
          });
        }

        callSocket.on("connect", joinCall);
        callSocket.on("connect_error", () => {
          if (active) setError("Unable to connect to call signaling. Reconnecting...");
        });
        callSocket.on("disconnect", () => {
          if (!active) return;
          joinedRef.current = false;
          setJoined(false);
          localSocketIdRef.current = null;
          for (const peerConnection of peerConnectionsRef.current.values()) {
            peerConnection.close();
          }
          peerConnectionsRef.current.clear();
          videoSendersRef.current.clear();
          pendingCandidatesRef.current.clear();
          setRemoteParticipants({});
          setRemoteStreams({});
          setRemoteMediaStates({});
        });
        callSocket.on("call:participant-joined", addPeer);
        callSocket.on("call:participant-left", ({ socketId }) => {
          peerConnectionsRef.current.get(socketId)?.close();
          peerConnectionsRef.current.delete(socketId);
          videoSendersRef.current.delete(socketId);
          pendingCandidatesRef.current.delete(socketId);
          setRemoteParticipants((current) => {
            const updated = { ...current };
            delete updated[socketId];
            return updated;
          });
          setRemoteStreams((current) => {
            const updated = { ...current };
            delete updated[socketId];
            return updated;
          });
          setRemoteMediaStates((current) => {
            const updated = { ...current };
            delete updated[socketId];
            return updated;
          });
        });
        callSocket.on("call:signal", handleSignal);
        callSocket.on("call:media-state", (mediaState) => {
          setRemoteMediaStates((current) => ({
            ...current,
            [mediaState.socketId]: mediaState,
          }));
        });
        callSocket.on("call:declined", ({ participantId }) => {
          const participant = chatResult.commission.artists
            .map(({ artist }) => artist)
            .concat(chatResult.commission.commissioner)
            .find(({ id }) => id === participantId);
          if (active) {
            setError(`${getParticipantName(participant)} declined the call.`);
          }
        });

        callSocket.connect();
        setLoading(false);
      } catch (requestError) {
        if (active) {
          setError(getRequestError(requestError, "Unable to start this call."));
          setLoading(false);
        }
      }
    }

    startCall();
    return () => {
      active = false;
      if (callSocket?.connected && joinedRef.current) {
        callSocket.emit("call:leave", { chatId });
      }
      callSocket?.disconnect();
      if (socketRef.current === callSocket) socketRef.current = null;
      for (const peerConnection of peerConnectionsRef.current.values()) {
        peerConnection.close();
      }
      peerConnectionsRef.current.clear();
      videoSendersRef.current.clear();
      pendingCandidatesRef.current.clear();
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      screenStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      screenStreamRef.current = null;
      joinedRef.current = false;
    };
  }, [chatId, mode, retryKey]);

  async function emitMediaState(nextState) {
    const callSocket = socketRef.current;
    if (!callSocket?.connected || !joinedRef.current) return;
    callSocket.emit("call:media-state", { chatId, ...nextState });
  }

  function toggleVideo() {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (!track) {
      setError("No camera video is available in this call.");
      return;
    }
    const enabled = !track.enabled;
    track.enabled = enabled;
    setVideoEnabled(enabled);
    emitMediaState({ videoEnabled: enabled, microphoneEnabled, screenSharing });
  }

  function toggleMicrophone() {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    if (!tracks.length) {
      setError("No microphone is available in this call.");
      return;
    }
    const enabled = !microphoneEnabled;
    tracks.forEach((track) => {
      track.enabled = enabled;
    });
    setMicrophoneEnabled(enabled);
    emitMediaState({ videoEnabled, microphoneEnabled: enabled, screenSharing });
  }

  async function stopScreenShare() {
    const stream = screenStreamRef.current;
    if (!stream) return;
    stream.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    screenStreamRef.current = null;
    setScreenStream(null);
    const cameraTrack = localStreamRef.current?.getVideoTracks()[0] || null;
    try {
      await Promise.all(
        [...videoSendersRef.current.values()].map((sender) =>
          sender.replaceTrack(cameraTrack),
        ),
      );
    } catch (replaceError) {
      setError(getRequestError(replaceError, "Unable to restore your camera."));
    }
    setScreenSharing(false);
    emitMediaState({ videoEnabled, microphoneEnabled, screenSharing: false });
  }

  async function toggleScreenShare() {
    if (screenSharing) {
      await stopScreenShare();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError("Screen sharing is not available in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      if (!track) {
        stream.getTracks().forEach((item) => item.stop());
        setError("The selected screen could not be shared.");
        return;
      }
      screenStreamRef.current = stream;
      setScreenStream(stream);
      await Promise.all(
        [...videoSendersRef.current.values()].map((sender) => sender.replaceTrack(track)),
      );
      track.onended = () => stopScreenShare();
      setScreenSharing(true);
      emitMediaState({ videoEnabled, microphoneEnabled, screenSharing: true });
      setError("");
    } catch (shareError) {
      setError(getRequestError(shareError, "Unable to share your screen."));
    }
  }

  async function endCall() {
    if (endingRef.current) return;
    endingRef.current = true;
    const callSocket = socketRef.current;
    if (callSocket?.connected && joinedRef.current) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 1500);
        callSocket.emit("call:leave", { chatId }, () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    joinedRef.current = false;
    onEndCall();
  }

  if (loading || !chat || !user) {
    return (
      <main className="call-screen">
        <p className="call-screen-status">{loading ? "Preparing your call..." : error}</p>
        {error && (
          <div className="call-screen-actions">
            <button type="button" onClick={onEndCall}>Return to chat</button>
            <button type="button" onClick={() => setRetryKey((current) => current + 1)}>
              Try again
            </button>
          </div>
        )}
      </main>
    );
  }

  const participants = [
    chat.commission.commissioner,
    ...chat.commission.artists.map(({ artist }) => artist),
  ];
  const participantById = new Map(
    participants.map((participant) => [participant.id, participant]),
  );
  const remotePeers = Object.values(remoteParticipants).sort((first, second) =>
    first.socketId.localeCompare(second.socketId),
  );
  const localParticipant = participantById.get(user.id) || { id: user.id };
  const localPreview = screenStream || localStream;

  return (
    <main className="call-screen">
      <div className={`call-remote-grid${remotePeers.length ? "" : " is-empty"}`}>
        {remotePeers.map((peer) => (
          <CallParticipantTile
            key={peer.socketId}
            participant={participantById.get(peer.userId) || { id: peer.userId }}
            stream={remoteStreams[peer.socketId]}
            videoEnabled={
              remoteMediaStates[peer.socketId]?.screenSharing ||
              remoteMediaStates[peer.socketId]?.videoEnabled !== false
            }
            microphoneEnabled={
              remoteMediaStates[peer.socketId]?.microphoneEnabled !== false
            }
            screenSharing={remoteMediaStates[peer.socketId]?.screenSharing || false}
          />
        ))}
        {!remotePeers.length && (
          <p className="call-waiting-status">
            {joined ? "Waiting for commission participants to join..." : "Connecting to the call..."}
          </p>
        )}
      </div>

      <CallParticipantTile
        participant={localParticipant}
        stream={localPreview}
        isLocal
        videoEnabled={videoEnabled}
        microphoneEnabled={microphoneEnabled}
        screenSharing={screenSharing}
      />

      <div className="call-screen-header">
        <span>{mode === "video" ? "Video call" : "Voice call"}</span>
        <span>{chat.commission.fusionCommission ? "Fusion commission" : "Commission call"}</span>
      </div>

      {(error || !joined) && (
        <p className={`call-status-message${error ? " has-error" : ""}`} role={error ? "alert" : "status"}>
          {error || "Waiting for call connection..."}
          {error && (
            <button type="button" onClick={() => setError("")} aria-label="Dismiss message">
              ×
            </button>
          )}
        </p>
      )}

      <div className="call-controls" role="toolbar" aria-label="Call controls">
        <button
          type="button"
          className={`call-control-button${!videoEnabled ? " is-inactive" : ""}`}
          onClick={toggleVideo}
          disabled={!joined || mode !== "video"}
          aria-label={videoEnabled ? "Turn off your video" : "Turn on your video"}
          title={videoEnabled ? "Turn off video" : "Turn on video"}
        >
          <MediaIcon type="video" active={videoEnabled} />
        </button>
        <button
          type="button"
          className="call-control-button is-end"
          onClick={endCall}
          aria-label="End call"
          title="End call"
        >
          <MediaIcon type="end" />
        </button>
        <button
          type="button"
          className={`call-control-button${!microphoneEnabled ? " is-inactive" : ""}`}
          onClick={toggleMicrophone}
          disabled={!joined}
          aria-label={microphoneEnabled ? "Mute your microphone" : "Unmute your microphone"}
          title={microphoneEnabled ? "Mute microphone" : "Unmute microphone"}
        >
          <MediaIcon type="microphone" active={microphoneEnabled} />
        </button>
        <button
          type="button"
          className={`call-control-button${screenSharing ? " is-active" : ""}`}
          onClick={toggleScreenShare}
          disabled={!joined}
          aria-label={screenSharing ? "Stop sharing your screen" : "Share your screen"}
          title={screenSharing ? "Stop screen sharing" : "Share screen"}
        >
          <MediaIcon type="screen" active={screenSharing} />
        </button>
      </div>
    </main>
  );
}
