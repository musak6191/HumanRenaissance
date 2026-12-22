"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { io } from "socket.io-client";
import CreateCommission from "./market/commissioner/createCommission";
import OverviewCommission from "./market/commissioner/overviewCommission";
import ViewCommission from "./market/commissioner/viewCommission";
import OverviewCommissionArtist from "./market/artist/overviewCommission";
import ViewCommissionArtist from "./market/artist/viewCommission";
import ViewRunningCommission from "./market/viewRunningCommission";
import ProfileCommissioner from "./myProfile/profileCommissioner";
import ProfileArtist from "./myProfile/profileArtist";
import CallScreen from "./chats/call";
import ArtgroupOverview from "./artgroup/ArtgroupOverview";
import ViewArtgroup from "./artgroup/viewArtgroup";
import CreateArtgroup from "./artgroup/createArtgroup";
import ManageArtgroup from "./artgroup/manageArtgroup";
import AdministrateMembers from "./artgroup/administrateMemebers";
import Artscape from "./artscape/artscape";
import CommissionerNavigation from "./navigation";
import { apiBaseUrl, authFetch } from "./lib/authFetch";
import { requestPushNotifications } from "./lib/pushNotifications";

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

function RetainerOfferDialog({
  offer,
  submitting,
  error,
  onDecision,
}) {
  const { cycle } = offer;
  const { retainer } = cycle;
  const commissionerName = [
    retainer.commissioner.familyName,
    retainer.commissioner.surname,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className="retainer-offer-backdrop">
      <section
        className="retainer-offer-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="retainer-offer-title"
        aria-describedby="retainer-offer-prompt"
      >
        <p>Retainer commission offer</p>
        <h2 id="retainer-offer-title">{retainer.artGroup.artStyle}</h2>
        <p id="retainer-offer-prompt" className="retainer-offer-prompt">
          {retainer.prompt}
        </p>
        <dl className="retainer-offer-details">
          <div>
            <dt>Commissioner</dt>
            <dd>{commissionerName || "Commissioner"}</dd>
          </div>
          <div>
            <dt>Gage per commission</dt>
            <dd>{retainer.budget}</dd>
          </div>
          <div>
            <dt>Cycle</dt>
            <dd>
              {retainer.cadence === "WEEKLY" ? "Weekly" : "Monthly"} · ends{" "}
              {new Date(cycle.endsAt).toLocaleDateString()}
            </dd>
          </div>
          {retainer.timeline && (
            <div>
              <dt>Timeline</dt>
              <dd>{retainer.timeline}</dd>
            </div>
          )}
        </dl>
        {error && <p className="retainer-offer-error" role="alert">{error}</p>}
        <div className="retainer-offer-actions">
          <button
            type="button"
            className="retainer-offer-decline"
            disabled={submitting}
            onClick={() => onDecision("decline")}
          >
            Decline
          </button>
          <button
            type="button"
            className="retainer-offer-accept"
            disabled={submitting}
            onClick={() => onDecision("accept")}
          >
            {submitting ? "Sending..." : "Accept"}
          </button>
        </div>
      </section>
    </div>
  );
}

export default function HomePage() {
  const router = useRouter();
  const [form, setForm] = useState(initialForm);
  const [artConvention, setArtConvention] = useState(false);
  const [selectedArtGroupIds, setSelectedArtGroupIds] = useState([null, null]);
  const [retainer, setRetainer] = useState(false);
  const [retainerCadence, setRetainerCadence] = useState("WEEKLY");
  const [selectedRetainerArtGroupId, setSelectedRetainerArtGroupId] = useState(null);
  const [artGroups, setArtGroups] = useState([]);
  const [artGroupsLoading, setArtGroupsLoading] = useState(false);
  const [artGroupsError, setArtGroupsError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [screen, setScreen] = useState("prompt");
  const [selectedCommissionId, setSelectedCommissionId] = useState(null);
  const [selectedChatId, setSelectedChatId] = useState(null);
  const [selectedArtgroupId, setSelectedArtgroupId] = useState(null);
  const [selectedCommissionIsActive, setSelectedCommissionIsActive] = useState(false);
  const [artistCommissionBackScreen, setArtistCommissionBackScreen] = useState("artist-market");
  const [callReturnScreen, setCallReturnScreen] = useState("commissions");
  const [artistNotification, setArtistNotification] = useState("");
  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState(null);
  const [retainerOffer, setRetainerOffer] = useState(null);
  const [retainerOfferRefreshKey, setRetainerOfferRefreshKey] = useState(0);
  const [retainerOfferSubmitting, setRetainerOfferSubmitting] = useState(false);
  const [retainerOfferError, setRetainerOfferError] = useState("");
  const [callMode, setCallMode] = useState("video");
  const [incomingCall, setIncomingCall] = useState(null);
  const screenRef = useRef(screen);
  const callSocketRef = useRef(null);
  const browseArtgroups = useCallback(() => setScreen("artgroups"), []);

  useEffect(() => {
    setMenuOpen(window.matchMedia("(min-width: 1025px)").matches);
  }, []);

  useEffect(() => {
    const notificationChatId = new URLSearchParams(window.location.search).get("chatId");
    authFetch(`${apiBaseUrl}/api/auth/me`, { redirectOnUnauthorized: false })
      .then(async (response) => {
        if (!response.ok) {
          const next = notificationChatId
            ? `/?chatId=${encodeURIComponent(notificationChatId)}`
            : null;
          router.replace(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
          return;
        }
        const result = await response.json();
        setUser(result.user);
        if ("Notification" in window && Notification.permission === "granted") {
          requestPushNotifications().catch((pushError) => {
            console.error("Unable to sync chat notifications.", pushError);
          });
        }
        if (notificationChatId) {
          try {
            const chatResponse = await authFetch(
              `${apiBaseUrl}/api/chat/${encodeURIComponent(notificationChatId)}?take=1`,
              { redirectOnUnauthorized: false },
            );
            const chatResult = await chatResponse.json();
            if (!chatResponse.ok) {
              if (chatResponse.status === 401) {
                const next = `/?chatId=${encodeURIComponent(notificationChatId)}`;
                router.replace(`/login?next=${encodeURIComponent(next)}`);
                return;
              }
              throw new Error(chatResult.message || "Unable to open this chat.");
            }
            setSelectedChatId(notificationChatId);
            setSelectedCommissionId(chatResult.commission.id);
            setSelectedCommissionIsActive(true);
            setScreen("running-commission");
          } catch (chatError) {
            console.error("Unable to open the chat from its notification.", chatError);
            if (result.user.accountType === "commissioner") {
              setScreen("commissions");
            }
          }
        } else if (result.user.accountType === "commissioner") {
          setScreen("commissions");
        }
        setAuthChecked(true);
      })
      .catch(() => router.replace("/login"));
  }, [router]);

  useEffect(() => {
    if (user?.accountType !== "commissioner") return undefined;
    let active = true;

    async function loadArtGroups() {
      setArtGroupsLoading(true);
      setArtGroupsError("");
      try {
        const response = await authFetch(`${apiBaseUrl}/api/artgroup`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load art groups.");
        }
        if (!Array.isArray(result)) {
          throw new Error("The art group response was invalid.");
        }
        if (active) setArtGroups(result);
      } catch (requestError) {
        if (active) {
          setArtGroupsError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load art groups.",
          );
        }
      } finally {
        if (active) setArtGroupsLoading(false);
      }
    }

    loadArtGroups();
    return () => {
      active = false;
    };
  }, [user?.accountType]);

  useEffect(() => {
    if (user?.accountType !== "artist") return undefined;
    let active = true;
    let loadingOffers = false;

    async function loadRetainerOffers() {
      if (loadingOffers) return;
      loadingOffers = true;
      try {
        const response = await authFetch(`${apiBaseUrl}/api/retainers/offers`);
        const result = await response.json();
        if (!response.ok) {
          throw new Error(result.message || "Unable to load retainer offers.");
        }
        if (!Array.isArray(result)) {
          throw new Error("The retainer offer response was invalid.");
        }
        if (active) {
          setRetainerOffer(result[0] || null);
          setRetainerOfferError("");
        }
      } catch (requestError) {
        if (active) {
          console.error("Failed to load pending retainer offers.", requestError);
          setRetainerOfferError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load retainer offers.",
          );
        }
      } finally {
        loadingOffers = false;
      }
    }

    loadRetainerOffers();
    const interval = setInterval(loadRetainerOffers, 30000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") loadRetainerOffers();
    };
    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      clearInterval(interval);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [user?.accountType, retainerOfferRefreshKey]);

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

  function toggleArtConvention(event) {
    const checked = event.target.checked;
    setArtConvention(checked);
    if (checked) {
      setRetainer(false);
    }
    setError("");
  }

  function toggleRetainer(event) {
    const checked = event.target.checked;
    setRetainer(checked);
    if (checked) {
      setArtConvention(false);
      setSelectedArtGroupIds([null, null]);
      setForm((current) => ({ ...current, fusion: false }));
    }
    setError("");
  }

  function updateRetainerCadence(event) {
    setRetainerCadence(event.target.value);
    setError("");
  }

  function selectArtGroup(index, artGroupId) {
    setSelectedArtGroupIds((current) =>
      current.map((selectedId, selectedIndex) =>
        selectedIndex === index ? artGroupId : selectedId,
      ),
    );
    setError("");
  }

  function selectRetainerArtGroup(artGroupId) {
    setSelectedRetainerArtGroupId(artGroupId);
    setError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    if (retainer && !selectedRetainerArtGroupId) {
      setError("Select an art group for the Retainer.");
      return;
    }
    if (artConvention && !selectedArtGroupIds[0]) {
      setError("Select a first art group for the Art Convention.");
      return;
    }
    setSubmitting(true);

    try {
      const response = await authFetch(
        `${apiBaseUrl}/api/${retainer ? "retainers" : "commission"}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(
            retainer
              ? {
                  prompt: form.prompt,
                  budget: Number(form.gage),
                  cadence: retainerCadence,
                  artGroupId: selectedRetainerArtGroupId,
                }
              : {
                  prompt: form.prompt,
                  budget: Number(form.gage),
                  fusionCommission: form.fusion,
                  artGroupIds: artConvention
                    ? selectedArtGroupIds.filter(Boolean)
                    : [],
                },
          ),
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message ||
            `Unable to create the ${retainer ? "retainer" : "commission"}.`,
        );
      }

      setForm(initialForm);
      setArtConvention(false);
      setSelectedArtGroupIds([null, null]);
      setRetainer(false);
      setRetainerCadence("WEEKLY");
      setSelectedRetainerArtGroupId(null);
      setScreen("commissions");
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : `Unable to create the ${retainer ? "retainer" : "commission"}.`,
      );
    } finally {
      setSubmitting(false);
    }
  }

  function startCall(mode) {
    setCallReturnScreen(screenRef.current);
    setCallMode(mode);
    setScreen("call");
  }

  function acceptIncomingCall() {
    if (!incomingCall) return;
    setSelectedChatId(incomingCall.chatId);
    setCallReturnScreen(screenRef.current);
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

  async function respondToRetainerOffer(decision) {
    if (!retainerOffer || retainerOfferSubmitting) return;

    setRetainerOfferSubmitting(true);
    setRetainerOfferError("");
    try {
      const { cycle } = retainerOffer;
      const response = await authFetch(
        `${apiBaseUrl}/api/retainers/${cycle.retainer.id}/cycles/${cycle.id}/${decision}`,
        { method: "POST" },
      );
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 409) {
          setRetainerOffer(null);
          setArtistNotification(result.message || "This retainer offer is no longer available.");
          setRetainerOfferRefreshKey((current) => current + 1);
          return;
        }
        throw new Error(result.message || "Unable to respond to retainer offer.");
      }

      setRetainerOffer(null);
      if (decision === "accept") {
        if (result.outcome !== "accepted" || !result.commission?.id) {
          throw new Error("The accepted retainer did not return a commission.");
        }
        setSelectedCommissionId(result.commission.id);
        setSelectedCommissionIsActive(true);
        setArtistNotification("");
        setScreen("running-commission");
        return;
      }

      setRetainerOfferRefreshKey((current) => current + 1);
    } catch (requestError) {
      setRetainerOfferError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to respond to retainer offer.",
      );
    } finally {
      setRetainerOfferSubmitting(false);
    }
  }

  const callInvitation = incomingCall ? (
    <IncomingCallDialog
      call={incomingCall}
      onAccept={acceptIncomingCall}
      onDecline={declineIncomingCall}
    />
  ) : null;

  const closeArtistNavigationOnMobile = () => {
    if (window.matchMedia("(max-width: 1024px)").matches) {
      setMenuOpen(false);
    }
  };

  const retainerOfferInvitation = retainerOffer ? (
    <RetainerOfferDialog
      offer={retainerOffer}
      submitting={retainerOfferSubmitting}
      error={retainerOfferError}
      onDecision={respondToRetainerOffer}
    />
  ) : null;

  const navigation = (
    <>
      <CommissionerNavigation
        isCommissioner
        currentScreen={screen}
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
      />
      {callInvitation}
    </>
  );

  if (user.accountType === "artist") {
    const artistNavigation = (
      <>
        <CommissionerNavigation
          isArtist
          menuOpen={menuOpen}
          onToggle={() => setMenuOpen((current) => !current)}
          onClose={() => setMenuOpen(false)}
          onMarket={() => {
            setScreen("artist-market");
            closeArtistNavigationOnMobile();
          }}
          onProfile={() => {
            setScreen("artist-profile");
            closeArtistNavigationOnMobile();
          }}
          onArtGroups={() => {
            setScreen("artgroup-manage");
            closeArtistNavigationOnMobile();
          }}
        />
        {callInvitation}
        {retainerOfferInvitation}
        {retainerOfferError && !retainerOffer && (
          <div className="retainer-offer-load-error" role="alert">
            <span>Unable to check for retainer offers: {retainerOfferError}</span>
            <button
              type="button"
              onClick={() => setRetainerOfferRefreshKey((current) => current + 1)}
            >
              Retry
            </button>
          </div>
        )}
      </>
    );

    if (screen === "call") {
      return (
        <CallScreen
          chatId={selectedChatId}
          mode={callMode}
          onEndCall={() => setScreen(callReturnScreen)}
        />
      );
    }

    if (screen === "artscape") {
      return (
        <Artscape
          navigation={artistNavigation}
          onBack={() => setScreen("artgroup-manage")}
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
          artistId={user.id}
          navigation={artistNavigation}
          onBrowseArtgroups={browseArtgroups}
          onManageMembers={() => setScreen("artgroup-members")}
          onOpenArtscape={() => setScreen("artscape")}
          onSelectCommission={(commissionId) => {
            setSelectedCommissionId(commissionId);
            setSelectedCommissionIsActive(false);
            setArtistCommissionBackScreen("artgroup-manage");
            setScreen("artist-commission");
          }}
        />
      );
    }

    if (screen === "artgroup-members") {
      return (
        <AdministrateMembers
          navigation={artistNavigation}
          onBack={() => setScreen("artgroup-manage")}
          onLeftGroup={() => setScreen("artgroups")}
        />
      );
    }

    if (screen === "artgroup-create") {
      return (
        <CreateArtgroup
          artistId={user.id}
          navigation={artistNavigation}
          onBack={() => setScreen("artgroups")}
          onCreated={() => setScreen("artgroup-manage")}
        />
      );
    }

    if (screen === "artgroup-detail") {
      return (
        <ViewArtgroup
          artGroupId={selectedArtgroupId}
          navigation={artistNavigation}
          onBack={() => setScreen("artgroups")}
          onJoined={() => setScreen("artgroup-manage")}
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
          onBack={() => setScreen(artistCommissionBackScreen)}
          onApplicationSent={(message) => {
            setArtistNotification(message);
            setScreen("artist-market");
          }}
          navigation={artistNavigation}
        />
      );
    }

    if (screen === "running-commission") {
      return (
        <ViewRunningCommission
          commissionId={selectedCommissionId}
          canClose={false}
          navigation={artistNavigation}
          onBack={() => setScreen("artist-market")}
          onChatReady={setSelectedChatId}
          onStartCall={startCall}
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
          setArtistCommissionBackScreen("artist-market");
          setScreen(isActive ? "running-commission" : "artist-commission");
        }}
      />
    );
  }

  if (screen === "call") {
    return (
      <CallScreen
        chatId={selectedChatId}
        mode={callMode}
        onEndCall={() => setScreen(callReturnScreen)}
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
          setScreen(isActive ? "running-commission" : "view-commission");
        }}
        navigation={navigation}
      />
    );
  }

  if (screen === "running-commission") {
    return (
      <ViewRunningCommission
        commissionId={selectedCommissionId}
        canClose={user.accountType === "commissioner"}
        navigation={navigation}
        onBack={() => setScreen("commissions")}
        onChatReady={setSelectedChatId}
        onStartCall={startCall}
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
      artConvention={artConvention}
      onArtConventionToggle={toggleArtConvention}
      retainer={retainer}
      onRetainerToggle={toggleRetainer}
      retainerCadence={retainerCadence}
      onRetainerCadenceChange={updateRetainerCadence}
      selectedRetainerArtGroupId={selectedRetainerArtGroupId}
      onSelectRetainerArtGroup={selectRetainerArtGroup}
      artGroups={artGroups}
      artGroupsLoading={artGroupsLoading}
      artGroupsError={artGroupsError}
      selectedArtGroupIds={selectedArtGroupIds}
      onSelectArtGroup={selectArtGroup}
      onSubmit={handleSubmit}
      navigation={navigation}
    />
  );
}
