"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { io } from "socket.io-client";
import CreateCommission from "./market/commissioner/createCommission";
import OverviewCommission from "./market/commissioner/overviewCommission";
import ViewCommission from "./market/commissioner/viewCommission";
import OverviewCommissionArtist from "./market/artist/overviewCommission";
import ViewCommissionArtist from "./market/artist/viewCommission";
import ProfileCommissioner from "./myProfile/profileCommissioner";
import ProfileArtist from "./myProfile/profileArtist";
import ChatOverview from "./chats/chatOverview";
import Chat from "./chats/chat";
import CallScreen from "./chats/call";
import ArtgroupOverview from "./artgroup/ArtgroupOverview";
import ViewArtgroup from "./artgroup/viewArtgroup";
import CreateArtgroup from "./artgroup/createArtgroup";
import ManageArtgroup from "./artgroup/manageArtgroup";
import AdministrateMembers from "./artgroup/administrateMemebers";
import Artscape from "./artscape/artscape";
import CommissionerNavigation from "./navigation";
import { apiBaseUrl, authFetch } from "./lib/authFetch";

const initialForm = {
  prompt: "",
  gage: "",
  fusion: false,
};

function IncomingCallDialog({ call, onAccept, onDecline }) {
  return (
    <div className="call-incoming-backdrop">
      <section
        className="call-incoming-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="call-incoming-title"
      >
        <p>Incoming {call.mode === "video" ? "video" : "voice"} call</p>
        <h2 id="call-incoming-title">{call.callerName} is calling</h2>
        <div className="call-incoming-actions">
          <button type="button" className="call-incoming-decline" onClick={onDecline}>
            Decline
          </button>
          <button type="button" className="call-incoming-accept" onClick={onAccept}>
            Accept
          </button>
        </div>
      </section>
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();
  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [screen, setScreen] = useState("prompt");
  const [selectedCommissionId, setSelectedCommissionId] = useState(null);
  const [selectedChatId, setSelectedChatId] = useState(null);
  const [selectedArtgroupId, setSelectedArtgroupId] = useState(null);
  const [selectedCommissionIsActive, setSelectedCommissionIsActive] = useState(false);
  const [artistNotification, setArtistNotification] = useState("");
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(null);
  const [callMode, setCallMode] = useState("video");
  const [incomingCall, setIncomingCall] = useState(null);
  const screenRef = useRef(screen);
  const callSocketRef = useRef(null);
  const browseArtgroups = useCallback(() => setScreen("artgroups"), []);

  useEffect(() => {
    authFetch(`${apiBaseUrl}/api/auth/me`)
      .then(async (response) => {
        if (!response.ok) {
          router.replace("/login");
          return;
        }
        const result = await response.json();
        setUser(result.user);
        if (
          result.user.accountType === "commissioner" &&
          new URLSearchParams(window.location.search).get("screen") === "commissions"
        ) {
          setScreen("commissions");
        }
        setAuthChecked(true);
      })
      .catch(() => router.replace("/login"));
  }, [router]);

  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);

  useEffect(() => {
    if (!user?.id) return undefined;
    const socket = io(apiBaseUrl, { withCredentials: true });
    callSocketRef.current = socket;
    socket.on("call:incoming", (call) => {
      if (screenRef.current !== "call" && typeof call.chatId === "string") {
        setIncomingCall((current) => current || call);
      }
    });
    return () => {
      socket.disconnect();
      if (callSocketRef.current === socket) callSocketRef.current = null;
    };
  }, [user?.id]);

  if (!authChecked) {
    return null;
  }

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
    setError("");
  }

  function toggleFusion(event) {
    setForm((current) => ({ ...current, fusion: event.target.checked }));
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await authFetch(`${apiBaseUrl}/api/commission`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: form.prompt,
          budget: Number(form.gage),
          fusionCommission: form.fusion,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Unable to create the commission.");
      }

      setForm(initialForm);
      setScreen("commissions");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to create the commission.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function startCall(mode) {
    setCallMode(mode);
    setScreen("call");
  }

  function acceptIncomingCall() {
    if (!incomingCall) return;
    setSelectedChatId(incomingCall.chatId);
    setCallMode(incomingCall.mode);
    setIncomingCall(null);
    setScreen("call");
  }

  function declineIncomingCall() {
    if (!incomingCall) return;
    const call = incomingCall;
    setIncomingCall(null);
    callSocketRef.current?.emit(
      "call:decline",
      { chatId: call.chatId, callerId: call.callerId },
      (result) => {
        if (!result?.ok) {
          console.error("Unable to decline the incoming call.", result?.message);
        }
      },
    );
  }

  const callInvitation = incomingCall ? (
    <IncomingCallDialog
      call={incomingCall}
      onAccept={acceptIncomingCall}
      onDecline={declineIncomingCall}
    />
  ) : null;

  const navigation = (
    <>
      <CommissionerNavigation
        menuOpen={menuOpen}
        onToggle={() => setMenuOpen((current) => !current)}
        onClose={() => setMenuOpen(false)}
        onMarket={() => {
          setMenuOpen(false);
          setScreen("commissions");
        }}
        onProfile={() => {
          setMenuOpen(false);
          setScreen("profile");
        }}
        onChats={() => {
          setMenuOpen(false);
          setScreen("chats");
        }}
        onArtScape={() => {
          setMenuOpen(false);
          setScreen("artscape");
        }}
      />
      {callInvitation}
    </>
  );

  if (user.accountType === "artist") {
    const artistNavigation = (
      <>
        <CommissionerNavigation
          menuOpen={menuOpen}
          onToggle={() => setMenuOpen((current) => !current)}
          onClose={() => setMenuOpen(false)}
          onMarket={() => {
            setMenuOpen(false);
            setScreen("artist-market");
          }}
          onProfile={() => {
            setMenuOpen(false);
            setScreen("artist-profile");
          }}
          onChats={() => {
            setMenuOpen(false);
            setScreen("chats");
          }}
          onArtScape={() => {
            setMenuOpen(false);
            setScreen("artscape");
          }}
          onArtGroups={() => {
            setMenuOpen(false);
            setScreen("artgroup-manage");
          }}
        />
        {callInvitation}
      </>
    );

    if (screen === "call") {
      return (
        <CallScreen
          chatId={selectedChatId}
          mode={callMode}
          onEndCall={() => setScreen("chat-detail")}
        />
      );
    }

    if (screen === "artscape") {
      return <Artscape navigation={artistNavigation} />;
    }

    if (screen === "chat-detail") {
      return (
        <Chat
          chatId={selectedChatId}
          navigation={artistNavigation}
          onBack={() => setScreen("chats")}
          onStartCall={startCall}
        />
      );
    }

    if (screen === "chats") {
      return (
        <ChatOverview
          navigation={artistNavigation}
          onSelectChat={(chatId) => {
            setSelectedChatId(chatId);
            setScreen("chat-detail");
          }}
        />
      );
    }

    if (screen === "artgroups") {
      return (
        <ArtgroupOverview
          navigation={artistNavigation}
          onSelectArtgroup={(artGroupId) => {
            setSelectedArtgroupId(artGroupId);
            setScreen("artgroup-detail");
          }}
          onCreateArtgroup={() => setScreen("artgroup-create")}
        />
      );
    }

    if (screen === "artgroup-manage") {
      return (
        <ManageArtgroup
          navigation={artistNavigation}
          onBrowseArtgroups={browseArtgroups}
          onManageMembers={() => setScreen("artgroup-members")}
        />
      );
    }

    if (screen === "artgroup-members") {
      return (
        <AdministrateMembers
          navigation={artistNavigation}
          onBack={() => setScreen("artgroup-manage")}
        />
      );
    }

    if (screen === "artgroup-create") {
      return (
        <CreateArtgroup
          artistId={user.id}
          navigation={artistNavigation}
          onBack={() => setScreen("artgroups")}
          onCreated={(artGroupId) => {
            setSelectedArtgroupId(artGroupId);
            setScreen("artgroup-detail");
          }}
        />
      );
    }

    if (screen === "artgroup-detail") {
      return (
        <ViewArtgroup
          artGroupId={selectedArtgroupId}
          navigation={artistNavigation}
          onBack={() => setScreen("artgroups")}
        />
      );
    }

    if (screen === "artist-profile") {
      return <ProfileArtist artistId={user.id} navigation={artistNavigation} />;
    }

    if (screen === "artist-commission") {
      return (
        <ViewCommissionArtist
          commissionId={selectedCommissionId}
          artistId={user.id}
          isActive={selectedCommissionIsActive}
          onBack={() => setScreen("artist-market")}
          onApplicationSent={(message) => {
            setArtistNotification(message);
            setScreen("artist-market");
          }}
          navigation={artistNavigation}
        />
      );
    }

    return (
      <OverviewCommissionArtist
        navigation={artistNavigation}
        notification={artistNotification}
        onSelectCommission={(commissionId, isActive) => {
          setArtistNotification("");
          setSelectedCommissionId(commissionId);
          setSelectedCommissionIsActive(isActive);
          setScreen("artist-commission");
        }}
      />
    );
  }

  if (screen === "artscape") {
    return <Artscape navigation={navigation} />;
  }

  if (screen === "chat-detail") {
    return (
      <Chat
        chatId={selectedChatId}
        navigation={navigation}
        onBack={() => setScreen("chats")}
        onStartCall={startCall}
      />
    );
  }

  if (screen === "call") {
    return (
      <CallScreen
        chatId={selectedChatId}
        mode={callMode}
        onEndCall={() => setScreen("chat-detail")}
      />
    );
  }

  if (screen === "chats") {
    return (
      <ChatOverview
        navigation={navigation}
        onSelectChat={(chatId) => {
          setSelectedChatId(chatId);
          setScreen("chat-detail");
        }}
      />
    );
  }

  if (screen === "commissions") {
    return (
      <OverviewCommission
        onCreate={() => setScreen("prompt")}
        onSelectCommission={(commissionId, isActive) => {
          setSelectedCommissionId(commissionId);
          setSelectedCommissionIsActive(isActive);
          setScreen("view-commission");
        }}
        navigation={navigation}
      />
    );
  }

  if (screen === "view-commission") {
    return (
      <ViewCommission
        commissionId={selectedCommissionId}
        isActive={selectedCommissionIsActive}
        onBack={() => setScreen("commissions")}
        navigation={navigation}
      />
    );
  }

  if (screen === "profile") {
    return (
      <ProfileCommissioner
        commissionerId={user.id}
        onBack={() => setScreen("commissions")}
        navigation={navigation}
      />
    );
  }

  return (
    <CreateCommission
      form={form}
      submitting={submitting}
      error={error}
      onFieldChange={updateField}
      onFusionToggle={toggleFusion}
      onSubmit={handleSubmit}
      navigation={navigation}
    />
  );
}
