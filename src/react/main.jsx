import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
const AuthModal = lazy(() => import("./components/AuthModal"));
const AdminDashboard = lazy(() => import("./components/AdminDashboard"));
const DeliveryDashboard = lazy(() => import("./components/DeliveryDashboard"));
const KitchenPortal = lazy(() => import("./components/KitchenPortal"));
const ProfileModal = lazy(() => import("./components/ProfileModal"));
const CartDrawer = lazy(() => import("./components/CartDrawer"));
const CustomerOrdersModal = lazy(() => import("./components/CustomerOrdersModal"));
const OrderTrackerModal = lazy(() => import("./components/OrderTrackerModal"));
const MenuModal = lazy(() => import("./components/MenuModal"));
const InvoiceModal = lazy(() => import("./components/InvoiceModal"));
const ReviewModal = lazy(() => import("./components/ReviewModal"));
const RestaurantReviewsModal = lazy(() => import("./components/RestaurantReviewsModal"));
const RootAdminDashboard = lazy(() => import("./components/RootAdminDashboard"));
const SupportModal = lazy(() => import("./components/SupportModal"));
const BrandAdModal = lazy(() => import("./components/BrandAdModal"));

// Web Audio synthesizer chime for status updates & notifications
function playOrderChime() {
  try {
    if (localStorage.getItem("truehomes_sound_muted") === "true") return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.setValueAtTime(880, now + 0.12); // A5

    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.35);
  } catch (_) {}
}

function sendWebNotification(title, body) {
  playOrderChime();
  try {
    if ("Notification" in window && Notification.permission === "granted") {
      // In mobile Chrome / Android PWA, new Notification() throws 'Illegal constructor'.
      // The standard and cross-platform way is serviceWorkerRegistration.showNotification()
      if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready
          .then((reg) => reg.showNotification(title, { body, icon: "/favicon.ico", badge: "/favicon.ico" }))
          .catch(() => {
            try { new Notification(title, { body, icon: "/favicon.ico" }); } catch (_) {}
          });
      } else {
        try { new Notification(title, { body, icon: "/favicon.ico" }); } catch (_) {}
      }
    }
  } catch (_) {}
}

function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // distance in km
}

function LiveDeliveryMap({ order }) {
  const location = order?.deliveryLocation;
  const latitude = Number(location?.latitude);
  const longitude = Number(location?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return <p className="muted">Delivery partner GPS has not been shared yet.</p>;
  }

  // Use customer's exact destination pin if provided, else Indirapuram hub reference
  const hasDest = Number.isFinite(Number(order?.destinationLocation?.latitude)) && Number.isFinite(Number(order?.destinationLocation?.longitude));
  const destLat = hasDest ? Number(order.destinationLocation.latitude) : 28.6327;
  const destLon = hasDest ? Number(order.destinationLocation.longitude) : 77.3653;
  const distanceKm = Number.isFinite(Number(location.distanceKm))
    ? Number(location.distanceKm)
    : calculateHaversineDistance(latitude, longitude, destLat, destLon);
  const speedKmh = Number(location.speedKmh);
  const effectiveSpeed = Number.isFinite(speedKmh) && speedKmh >= 4 ? speedKmh : 18;
  const estMins = Number.isFinite(Number(location.etaMinutes))
    ? Number(location.etaMinutes)
    : Math.max(2, Math.round((distanceKm / effectiveSpeed) * 60) + 2);

  const milestoneLabels = {
    REACHED_KITCHEN: "📍 Reached Kitchen",
    PICKED_UP: "🛍️ Order Picked Up",
    ON_THE_WAY: "🛵 On the Way",
    NEAR_DESTINATION: "⚡ Nearing Destination",
    AT_DOORSTEP: "🏠 Arrived at Doorstep",
  };
  const activeMilestone = location.milestone || order?.deliveryStage;
  const milestoneText = milestoneLabels[activeMilestone] || "🛵 Live GPS Active";
  const progressPct = activeMilestone === "AT_DOORSTEP" ? 96 : activeMilestone === "NEAR_DESTINATION" ? 84 : Math.max(25, Math.min(90, Math.round(100 - distanceKm * 12)));

  const offset = 0.005;
  const bounds = [
    longitude - offset,
    latitude - offset,
    longitude + offset,
    latitude + offset,
  ].join("%2C");
  const mapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bounds}&layer=mapnik&marker=${latitude}%2C${longitude}`;
  const mapLink = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=15/${latitude}/${longitude}`;
  const gmapsRoute = hasDest
    ? `https://www.google.com/maps/dir/?api=1&origin=${latitude},${longitude}&destination=${destLat},${destLon}`
    : `https://www.google.com/maps/dir/?api=1&origin=${latitude},${longitude}&destination=${encodeURIComponent(order?.deliveryAddress || `${destLat},${destLon}`)}`;
  const updatedAt = location.updatedAt
    ? new Date(location.updatedAt).toLocaleTimeString()
    : "recently";
  const breadcrumbs = Array.isArray(order?.deliveryLocationHistory) ? order.deliveryLocationHistory.length : 0;

  return (
    <div className="delivery-location">
      <div className="rider-eta-banner">
        <span>🛵 Rider is <b>{distanceKm.toFixed(1)} km</b> away</span>
        <span>ETA: <b>~{estMins} mins</b></span>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11, margin: "6px 0", color: "#334155" }}>
        <span style={{ background: "#eff6ff", color: "#1d4ed8", padding: "3px 9px", borderRadius: 999, fontWeight: 700 }}>
          {milestoneText}
        </span>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {Number.isFinite(speedKmh) && <span>⚡ {speedKmh.toFixed(0)} km/h</span>}
          {Number.isFinite(Number(location.accuracyMeters)) && <span>📡 ±{Math.round(Number(location.accuracyMeters))}m</span>}
          {breadcrumbs > 1 && <span>🧭 {breadcrumbs} GPS pts</span>}
        </div>
      </div>
      <div style={{ width: "100%", height: 6, background: "#e2e8f0", borderRadius: 999, overflow: "hidden", marginBottom: 8 }}>
        <div style={{ width: `${progressPct}%`, height: "100%", background: "linear-gradient(90deg, #f97316, #16a34a)", transition: "width 0.4s ease" }} />
      </div>
      <iframe title={`Delivery partner location for ${order.orderCode}`} src={mapUrl} loading="lazy" />
      <p style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <span>Last GPS update: {updatedAt}</span>
        <span>
          <a href={mapLink} target="_blank" rel="noreferrer">OpenStreetMap</a>
          {" · "}
          <a href={gmapsRoute} target="_blank" rel="noreferrer">Google Maps Route</a>
        </span>
      </p>
    </div>
  );
}

async function followOrder(orderCode, signal, onOrder) {
  const token = localStorage.getItem("truehomes_token");
  const response = await fetch(`/api/orders/${encodeURIComponent(orderCode)}/stream`, {
    headers: { Authorization: `Bearer ${token}` },
    credentials: "include",
    signal,
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Could not connect to live order updates");
  }
  if (!response.body) throw new Error("Live order updates are unavailable");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  while (!signal.aborted) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() || "";
    for (const frame of frames) {
      const data = frame
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice(5).trim())
        .join("\n");
      if (data) onOrder(JSON.parse(data));
    }
  }
}

async function api(path, options = {}) {
  const token = localStorage.getItem("truehomes_token");
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body) headers.set("Content-Type", "application/json");

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: "include",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data;
}

function App() {
  const [restaurants, setRestaurants] = useState([]);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authRole, setAuthRole] = useState("customer");
  const [authCategory, setAuthCategory] = useState("non_admin"); // "non_admin" | "admin"
  const [authAdminType, setAuthAdminType] = useState("root"); // "root" | "normal"
  const [rootAdminRegistered, setRootAdminRegistered] = useState(true);
  const [user, setUser] = useState(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [deliveryOpen, setDeliveryOpen] = useState(false);
  const [customerOrdersOpen, setCustomerOrdersOpen] = useState(false);
  const [customerOrders, setCustomerOrders] = useState([]);
  const [customerOrdersError, setCustomerOrdersError] = useState("");
  const [partnerOrders, setPartnerOrders] = useState([]);
  const [partnerOrdersError, setPartnerOrdersError] = useState("");
  const [partnerApplications, setPartnerApplications] = useState([]);
  const [partnerApplicationsError, setPartnerApplicationsError] = useState("");
  const [pendingKitchenOwners, setPendingKitchenOwners] = useState([]);
  const [pendingKitchens, setPendingKitchens] = useState([]);
  const [sharingOrderId, setSharingOrderId] = useState("");
  const [locationError, setLocationError] = useState("");
  const [adminOrders, setAdminOrders] = useState([]);
  const [adminStreamStatus, setAdminStreamStatus] = useState("offline");
  const [adminStreamError, setAdminStreamError] = useState("");
  const [liveStreamStatus, setLiveStreamStatus] = useState("connecting");
  const [liveReconnectKey, setLiveReconnectKey] = useState(0);
  const [liveRefreshTick, setLiveRefreshTick] = useState(0);
  const [soundMuted, setSoundMuted] = useState(() => {
    try { return localStorage.getItem("truehomes_sound_muted") === "true"; } catch (_) { return false; }
  });
  const [darkMode, setDarkMode] = useState(() => {
    try { return localStorage.getItem("truehomes_theme") === "dark"; } catch (_) { return false; }
  });
  const [notice, setNotice] = useState("");
  const [rootMasterOpen, setRootMasterOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [notificationsList, setNotificationsList] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const unreadNotificationCount = useMemo(
    () => notificationsList.filter((n) => !n.read).length,
    [notificationsList]
  );

  function pushNotification(title, message) {
    setNotificationsList((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title,
        message,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        read: false,
      },
      ...prev,
    ].slice(0, 30));
  }

  function toggleNotificationsPanel() {
    setNotifOpen((open) => {
      const next = !open;
      if (next) {
        setNotificationsList((prev) => prev.map((n) => (n.read ? n : { ...n, read: true })));
        if (user) {
          api("/api/notifications/read-all", { method: "PATCH" }).catch(() => {});
        }
      }
      return next;
    });
  }
  const [sortBy, setSortBy] = useState("recommended");
  const [cookingInstructions, setCookingInstructions] = useState("");
  const [deliveryPreference, setDeliveryPreference] = useState("HAND_TO_ME");
  const [noCutlery, setNoCutlery] = useState(false);
  const [scheduledFor, setScheduledFor] = useState("");
  const [activeOffers, setActiveOffers] = useState([]);
  const [brandAds, setBrandAds] = useState([]);
  const [brandAdModalOpen, setBrandAdModalOpen] = useState(false);
  const [menuBestsellerOnly, setMenuBestsellerOnly] = useState(false);
  const [confirmDeleteModal, setConfirmDeleteModal] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [reviewModalOrder, setReviewModalOrder] = useState(null);
  const [foodRating, setFoodRating] = useState(5);
  const [deliveryRating, setDeliveryRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewedOrders, setReviewedOrders] = useState(new Set());
  const [viewingRestaurantReviews, setViewingRestaurantReviews] = useState(null);
  const [restaurantReviewsList, setRestaurantReviewsList] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  // New States: Full Categorized Menu View
  const [activeMenuRestaurant, setActiveMenuRestaurant] = useState(null);
  const [menuSearch, setMenuSearch] = useState("");
  const [menuVegOnly, setMenuVegOnly] = useState(false);

  // New States: Promo Coupons
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState("");

  // New States: Standalone Order Tracker by Code
  const [trackerOpen, setTrackerOpen] = useState(false);
  const [trackerCodeInput, setTrackerCodeInput] = useState("");
  const [trackedOrder, setTrackedOrder] = useState(null);
  const [trackerError, setTrackerError] = useState("");
  const [trackerConnecting, setTrackerConnecting] = useState(false);
  const trackerAbortRef = useRef(null);

  // New States: Tip, Address, Payment Method, and Favorites
  const [riderTip, setRiderTip] = useState(0);
  const [selectedAddress, setSelectedAddress] = useState("Indirapuram, Ghaziabad");
  const [destinationCoords, setDestinationCoords] = useState(null);
  const [locatingCustomer, setLocatingCustomer] = useState(false);
  const [newAddressInput, setNewAddressInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [invoiceOrder, setInvoiceOrder] = useState(null);
  const [favorites, setFavorites] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem("truehomes_favs") || "[]"));
    } catch (_) {
      return new Set();
    }
  });

  // New States: Cuisine & Dietary Filter Pills
  const [selectedCuisineFilter, setSelectedCuisineFilter] = useState("All");
  const [globalVegOnly, setGlobalVegOnly] = useState(false);

  // New States: Profile & Address Manager Modal (Swiggy/Zomato/Zepto-style)
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileActiveTab, setProfileActiveTab] = useState("overview"); // overview, edit, addresses, preferences
  const [profileNameInput, setProfileNameInput] = useState("");
  const [profilePhoneInput, setProfilePhoneInput] = useState("");
  const [profileAvatarInput, setProfileAvatarInput] = useState("");
  const [profileBioInput, setProfileBioInput] = useState("");
  const [profileDietaryInput, setProfileDietaryInput] = useState("all");
  const [profileDobInput, setProfileDobInput] = useState("");
  const [profileGenderInput, setProfileGenderInput] = useState("prefer_not_to_say");
  const [profileAddrLabel, setProfileAddrLabel] = useState("Home");
  const [profileAddrText, setProfileAddrText] = useState("");
  const [editingAddrId, setEditingAddrId] = useState(null);
  const [editAddrLabel, setEditAddrLabel] = useState("Home");
  const [editAddrText, setEditAddrText] = useState("");

  // New States: Admin Dashboard Tabs & Forms
  const [adminActiveTab, setAdminActiveTab] = useState("orders"); // "orders", "applications", "add-kitchen", "add-dish", "coupons", "analytics"
  const [adminAnalytics, setAdminAnalytics] = useState(null);
  const [riderDeliveryOtp, setRiderDeliveryOtp] = useState({});
  const [newKitchenName, setNewKitchenName] = useState("");
  const [newKitchenCuisines, setNewKitchenCuisines] = useState("");
  const [newKitchenTime, setNewKitchenTime] = useState(30);
  const [newKitchenCost, setNewKitchenCost] = useState(350);
  const [newKitchenLocation, setNewKitchenLocation] = useState("Indirapuram, Ghaziabad");
  const [newKitchenImage, setNewKitchenImage] = useState("");

  const [dishTargetRestaurantId, setDishTargetRestaurantId] = useState("");
  const [newDishName, setNewDishName] = useState("");
  const [newDishPrice, setNewDishPrice] = useState(180);
  const [newDishCategory, setNewDishCategory] = useState("Mains");
  const [newDishIsVeg, setNewDishIsVeg] = useState(true);
  const [newDishIsBestseller, setNewDishIsBestseller] = useState(false);
  const [newDishDesc, setNewDishDesc] = useState("");

  // New States: Admin Coupon Creator
  const [adminCouponsList, setAdminCouponsList] = useState([]);
  const [newCouponCode, setNewCouponCode] = useState("");
  const [newCouponDiscount, setNewCouponDiscount] = useState(30);
  const [newCouponMaxDisc, setNewCouponMaxDisc] = useState(150);
  const [newCouponMinOrder, setNewCouponMinOrder] = useState(199);
  const [newCouponFreeDel, setNewCouponFreeDel] = useState(false);
  const [newCouponDesc, setNewCouponDesc] = useState("");

  // Feature 1: Kitchen Owner Portal States
  const [kitchenOpen, setKitchenOpen] = useState(false);
  const [myKitchen, setMyKitchen] = useState(null);
  const [kitchenOrders, setKitchenOrders] = useState([]);
  const [kitchenTab, setKitchenTab] = useState("orders"); // "orders", "menu", "reviews"
  const [kitchenReviews, setKitchenReviews] = useState([]);
  const [deliveryReviews, setDeliveryReviews] = useState([]);
  const [adminReviews, setAdminReviews] = useState([]);

  // Users Directory & Root Admin Console
  const [adminUsersList, setAdminUsersList] = useState([]);
  const [adminAdminsList, setAdminAdminsList] = useState([]);
  const [adminUserFilter, setAdminUserFilter] = useState("all");
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminPhone, setNewAdminPhone] = useState("");
  const [newAdminPassword, setNewAdminPassword] = useState("");

  // Feature 2: Live In-App Chat States
  const [chatOrderCode, setChatOrderCode] = useState(null);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const chatAbortRef = useRef(null);

  // Feature 3: Customer Wallet, Cashback & Referral States
  const [walletData, setWalletData] = useState({ balance: 0, transactions: [] });
  const [referralData, setReferralData] = useState({ referralCode: "", referralCount: 0 });
  const [useWalletBalance, setUseWalletBalance] = useState(false);

  // Feature 4: PWA Web Push & Offline States
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showPushPrompt, setShowPushPrompt] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);

  const locationWatchId = useRef(null);
  const lastLocationSentAt = useRef(0);
  const isCheckingOutRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api(`/api/restaurants?search=${encodeURIComponent(search)}`)
        .then((data) => {
          if (!cancelled) setRestaurants(data);
        })
        .catch(() => {
          if (!cancelled) setNotice("Unable to load kitchens");
        });
    }, search ? 200 : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search]);

  useEffect(() => {
    const token = localStorage.getItem("truehomes_token");
    if (token) {
      api("/api/auth/me")
        .then((restoredUser) => {
          setUser(restoredUser);
          if (restoredUser.role === "admin") setAdminOpen(true);
          if (restoredUser.role === "delivery_partner") setDeliveryOpen(true);
          if (restoredUser.role === "kitchen_owner") setKitchenOpen(true);
        })
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    // Support PWA shortcuts and direct URLs (e.g. /?action=track, /?action=cart, /?action=profile)
    try {
      const params = new URLSearchParams(window.location.search);
      const action = params.get("action");
      if (action === "track") setTrackerOpen(true);
      else if (action === "cart") setCartOpen(true);
      else if (action === "profile") setProfileOpen(true);
    } catch (_) {}

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Auto-dismiss alert popups (notices) after at most 3 seconds
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => {
      setNotice("");
    }, 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (user && "Notification" in window && Notification.permission === "default") {
      const alreadyAsked = localStorage.getItem("truehomes_push_subscribed");
      if (!alreadyAsked) setShowPushPrompt(true);
    }
  }, [user]);

  useEffect(() => {
    if (!authOpen) return;
    api("/api/auth/root-status")
      .then((data) => {
        setRootAdminRegistered(Boolean(data?.rootAdminRegistered));
      })
      .catch(() => {});
  }, [authOpen]);

  useEffect(() => {
    if (!kitchenOpen || (user?.role !== "kitchen_owner" && user?.role !== "admin")) return;
    api("/api/kitchen/my")
      .then(setMyKitchen)
      .catch(() => setMyKitchen(null));
    api("/api/kitchen/my/orders")
      .then(setKitchenOrders)
      .catch(() => {});
    api("/api/kitchen/my/reviews")
      .then(setKitchenReviews)
      .catch(() => {});
  }, [kitchenOpen, user?.role]);

  useEffect(() => {
    if (!user) return;
    api("/api/user/wallet")
      .then(setWalletData)
      .catch(() => {});
    api("/api/user/referral")
      .then(setReferralData)
      .catch(() => {});
    if (profileOpen) {
      if (user.role === "customer") {
        api("/api/orders/my").then(setCustomerOrders).catch(() => {});
      } else if (user.role === "delivery_partner") {
        api("/api/delivery/orders").then(setPartnerOrders).catch(() => {});
      } else if (user.role === "kitchen_owner") {
        api("/api/kitchen/my/orders").then(setKitchenOrders).catch(() => {});
      }
    }
  }, [user, profileOpen, accountOpen, cartOpen]);

  useEffect(() => {
    if (!chatOrderCode) return;
    api(`/api/orders/${chatOrderCode}/chat`)
      .then(setChatMessages)
      .catch((err) => setNotice(err.message));

    const controller = new AbortController();
    chatAbortRef.current = controller;

    async function streamChat() {
      try {
        const token = localStorage.getItem("truehomes_token");
        const res = await fetch(`/api/orders/${chatOrderCode}/chat/stream?token=${encodeURIComponent(token || "")}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal
        });
        if (!res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() || "";
          for (const part of parts) {
            const line = part.trim();
            if (line.startsWith("data: ")) {
              try {
                const msg = JSON.parse(line.slice(6));
                setChatMessages((prev) => [...prev, msg]);
                playOrderChime();
              } catch (_) {}
            }
          }
        }
      } catch (_) {}
    }

    streamChat();
    return () => {
      controller.abort();
    };
  }, [chatOrderCode]);

  useEffect(() => {
    if (!adminOpen || user?.role !== "admin") return;
    api("/api/admin/delivery-partners/pending")
      .then(setPartnerApplications)
      .catch((error) => setPartnerApplicationsError(error.message));
    api("/api/admin/kitchen-owners/pending")
      .then(setPendingKitchenOwners)
      .catch(() => {});
    api("/api/admin/kitchens/pending")
      .then(setPendingKitchens)
      .catch(() => {});
    api("/api/coupons/active")
      .then(setAdminCouponsList)
      .catch(() => {});
    api("/api/admin/reviews")
      .then(setAdminReviews)
      .catch(() => {});
    api("/api/admin/users")
      .then(setAdminUsersList)
      .catch(() => {});
    api("/api/admin/admins")
      .then((data) => setAdminAdminsList(data.admins || []))
      .catch(() => {});
  }, [adminOpen, user?.role]);

  // Real-time SSE notifications for Kitchen Owner when customers place orders
  useEffect(() => {
    if (user?.role !== "kitchen_owner") return;
    const controller = new AbortController();
    const seenOrderIds = new Set();

    async function connectKitchenStream() {
      try {
        const token = localStorage.getItem("truehomes_token");
        const res = await fetch("/api/kitchen/my/orders/stream", {
          headers: { Authorization: `Bearer ${token}` },
          credentials: "include",
          signal: controller.signal
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() || "";
          for (const evt of events) {
            const line = evt.trim();
            if (!line.startsWith("data: ")) continue;
            try {
              const payload = JSON.parse(line.slice(6));
              if (payload.type === "snapshot" && Array.isArray(payload.orders)) {
                payload.orders.forEach((o) => seenOrderIds.add(String(o._id)));
                setKitchenOrders(payload.orders);
              } else if (payload.type === "order" && payload.order) {
                const ord = payload.order;
                const isNew = !seenOrderIds.has(String(ord._id));
                seenOrderIds.add(String(ord._id));
                setKitchenOrders((prev) => {
                  const exists = prev.some((x) => String(x._id) === String(ord._id));
                  if (exists) return prev.map((x) => (String(x._id) === String(ord._id) ? ord : x));
                  return [ord, ...prev];
                });
                if (isNew && ["PLACED", "CONFIRMED"].includes(ord.status)) {
                  setNotice(`🔔 New Order #${ord.orderCode} from ${ord.customerName || "Customer"} (₹${ord.grandTotal})!`);
                  pushNotification(`New Order #${ord.orderCode}`, `₹${ord.grandTotal} · ${ord.customerName || "Customer"}`);
                  playOrderChime();
                  sendWebNotification(`New Order #${ord.orderCode}`, `Amount ₹${ord.grandTotal} · ${(ord.items || []).map((i) => `${i.name} ×${i.qty}`).join(", ")}`);
                }
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    }

    connectKitchenStream();
    return () => controller.abort();
  }, [user?.id, user?.role]);

  // Real-time SSE notifications for Delivery Partner when kitchens approve orders
  useEffect(() => {
    if (user?.role !== "delivery_partner") return;
    const controller = new AbortController();

    async function connectDeliveryStream() {
      try {
        const token = localStorage.getItem("truehomes_token");
        const res = await fetch("/api/delivery/orders/stream", {
          headers: { Authorization: `Bearer ${token}` },
          credentials: "include",
          signal: controller.signal
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() || "";
          for (const evt of events) {
            const line = evt.trim();
            if (!line.startsWith("data: ")) continue;
            try {
              const payload = JSON.parse(line.slice(6));
              if (payload.type === "order_ready" && payload.order) {
                const ord = payload.order;
                setNotice(`🛵 Order #${ord.orderCode} approved by ${ord.restaurantName || "Kitchen"}! Ready to claim (₹${ord.grandTotal}).`);
                pushNotification(`Order #${ord.orderCode} Ready`, `${ord.restaurantName || "Kitchen"} · ₹${ord.grandTotal}`);
                playOrderChime();
                sendWebNotification(`Order #${ord.orderCode} Ready for Pickup`, `${ord.restaurantName || "Kitchen"} · ₹${ord.grandTotal}`);
                api("/api/delivery/orders").then(setPartnerOrders).catch(() => {});
              }
            } catch (_) {}
          }
        }
      } catch (_) {}
    }

    connectDeliveryStream();
    return () => controller.abort();
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (!deliveryOpen || user?.role !== "delivery_partner") {
      setPartnerOrdersError("");
      return;
    }

    api("/api/delivery/reviews")
      .then(setDeliveryReviews)
      .catch(() => {});

    let active = true;
    let refreshTimer;
    async function refreshPartnerOrders() {
      try {
        const orders = await api("/api/delivery/orders");
        if (active) {
          setPartnerOrders(orders);
          setPartnerOrdersError("");
        }
      } catch (error) {
        if (active) setPartnerOrdersError(error.message);
      }
    }
    refreshPartnerOrders();
    refreshTimer = setInterval(refreshPartnerOrders, 5000);
    return () => {
      active = false;
      clearInterval(refreshTimer);
    };
  }, [deliveryOpen, user?.id, user?.role]);

  useEffect(() => {
    if (!customerOrdersOpen || user?.role !== "customer") return;
    let active = true;
    let refreshTimer;
    const streams = new Map();
    const updateOrder = (order) => {
      if (!order?._id) return;
      setCustomerOrders((current) => {
        const exists = current.some((item) => String(item._id) === String(order._id));
        return exists
          ? current.map((item) => String(item._id) === String(order._id) ? order : item)
          : [order, ...current];
      });
    };
    async function refreshCustomerOrders() {
      try {
        const orders = await api("/api/orders/my");
        if (!active) return;
        setCustomerOrders(orders);
        setCustomerOrdersError("");
        for (const order of orders) {
          if (!streams.has(order.orderCode)) {
            const controller = new AbortController();
            streams.set(order.orderCode, controller);
            followOrder(order.orderCode, controller.signal, updateOrder)
              .catch((error) => {
                if (active && !controller.signal.aborted) {
                  setCustomerOrdersError(error.message);
                }
              });
          }
        }
      } catch (error) {
        if (active) setCustomerOrdersError(error.message);
      }
    }
    refreshCustomerOrders();
    refreshTimer = setInterval(refreshCustomerOrders, 10000);
    return () => {
      active = false;
      clearInterval(refreshTimer);
      streams.forEach((controller) => controller.abort());
    };
  }, [customerOrdersOpen, user?.id, user?.role]);

  useEffect(() => () => {
    if (locationWatchId.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locationWatchId.current);
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", darkMode ? "dark" : "light");
    try { localStorage.setItem("truehomes_theme", darkMode ? "dark" : "light"); } catch (_) {}
  }, [darkMode]);

  function toggleSoundMuted() {
    setSoundMuted((prev) => {
      const next = !prev;
      try { localStorage.setItem("truehomes_sound_muted", String(next)); } catch (_) {}
      setNotice(next ? "🔕 Order & notification sounds muted" : "🔊 Order & notification sounds enabled");
      return next;
    });
  }

  function reconnectLiveStream() {
    setLiveStreamStatus("connecting");
    setLiveReconnectKey((k) => k + 1);
    setLiveRefreshTick((t) => t + 1);
    api(`/api/restaurants?search=${encodeURIComponent(search)}`).then(setRestaurants).catch(() => {});
    if (user?.role === "admin") {
      api("/api/admin/users").then(setAdminUsersList).catch(() => {});
      api("/api/admin/delivery-partners/pending").then(setPartnerApplications).catch(() => {});
      api("/api/admin/kitchen-owners/pending").then(setPendingKitchenOwners).catch(() => {});
      api("/api/admin/kitchens/pending").then(setPendingKitchens).catch(() => {});
    } else if (user?.role === "kitchen_owner") {
      api("/api/kitchen/my").then(setMyKitchen).catch(() => {});
      api("/api/kitchen/my/orders").then(setKitchenOrders).catch(() => {});
    } else if (user?.role === "delivery_partner") {
      api("/api/delivery/orders").then(setPartnerOrders).catch(() => {});
    } else if (user?.role === "customer") {
      api("/api/orders/my").then(setCustomerOrders).catch(() => {});
    }
    if (user) {
      api("/api/notifications/my")
        .then((d) => {
          if (Array.isArray(d?.notifications)) {
            setNotificationsList(
              d.notifications.map((n) => ({
                id: n._id || `${Date.now()}`,
                title: n.title,
                message: n.message,
                read: Boolean(n.read),
                time: n.createdAt ? new Date(n.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""
              }))
            );
          }
        })
        .catch(() => {});
    }
  }

  // Universal Live Updates SSE stream for ALL users (Admin, Root Admin, Kitchen Owner, Delivery Partner, Customer & Guest)
  useEffect(() => {
    api("/api/coupons/active").then((list) => { if (Array.isArray(list)) setActiveOffers(list); }).catch(() => {});
    api("/api/ads/active").then((list) => {
      if (Array.isArray(list)) {
        setBrandAds(list);
        list.slice(0, 6).forEach((ad) => {
          fetch(`/api/ads/${ad._id}/track`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ event: "impression" }),
          }).catch(() => {});
        });
      }
    }).catch(() => {});
  }, []);

  function handleBrandAdClick(ad) {
    if (!ad?._id) return;
    fetch(`/api/ads/${ad._id}/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "click" }),
    }).catch(() => {});
    if (ad.promoCode) {
      setCouponInput(ad.promoCode);
      navigator.clipboard?.writeText(ad.promoCode).catch(() => {});
      setNotice(`Sponsored promo ${ad.promoCode} copied! Apply in Cart.`);
    }
    if (ad.targetUrl) {
      window.open(ad.targetUrl, "_blank", "noopener,noreferrer");
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    let retryTimer;
    let hasConnected = false;

    async function connectUniversalLiveStream() {
      while (!controller.signal.aborted) {
        setLiveStreamStatus(hasConnected ? "reconnecting" : "connecting");
        try {
          const token = localStorage.getItem("truehomes_token");
          const headers = token ? { Authorization: `Bearer ${token}` } : {};
          const response = await fetch("/api/live/stream", {
            headers,
            credentials: "include",
            signal: controller.signal,
          });
          if (!response.ok || !response.body) {
            throw new Error("Live stream unavailable");
          }

          hasConnected = true;
          setLiveStreamStatus("live");

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (!controller.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() || "";

            for (const frame of frames) {
              const data = frame
                .split(/\r?\n/)
                .filter((line) => line.startsWith("data:"))
                .map((line) => line.slice(5).trim())
                .join("\n");
              if (!data) continue;

              let evt;
              try {
                evt = JSON.parse(data);
              } catch (_) {
                continue;
              }

              if (evt.type === "restaurant_updated" || evt.type === "ad_updated") {
                setLiveRefreshTick((t) => t + 1);
                if (evt.type === "ad_updated") {
                  api("/api/ads/active").then((list) => { if (Array.isArray(list)) setBrandAds(list); }).catch(() => {});
                  continue;
                }
                api("/api/restaurants")
                  .then((list) => {
                    if (Array.isArray(list)) {
                      setRestaurants(list);
                      setActiveMenuRestaurant((prev) =>
                        prev ? list.find((r) => String(r._id) === String(prev._id)) || prev : prev
                      );
                    }
                  })
                  .catch(() => {});
                if (user?.role === "kitchen_owner") {
                  api("/api/kitchen/my").then(setMyKitchen).catch(() => {});
                }
                if (user?.role === "admin") {
                  api("/api/admin/kitchens/pending").then(setPendingKitchens).catch(() => {});
                }
              } else if (evt.type === "order_created" || evt.type === "order_updated") {
                const ord = evt.order;
                if (!ord?._id) continue;
                setLiveRefreshTick((t) => t + 1);

                if (user?.role === "admin") {
                  setAdminOrders((curr) => {
                    const idx = curr.findIndex((o) => String(o._id) === String(ord._id));
                    const next = idx >= 0 ? curr.map((o, i) => (i === idx ? ord : o)) : [ord, ...curr];
                    return next.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
                  });
                } else if (user?.role === "customer") {
                  setCustomerOrders((curr) => {
                    const idx = curr.findIndex((o) => String(o._id) === String(ord._id));
                    if (idx >= 0 && curr[idx].status !== ord.status) {
                      setNotice(`Order #${ord.orderCode} is now ${String(ord.status).replace(/_/g, " ")}`);
                      pushNotification(`Order #${ord.orderCode}`, `Status: ${String(ord.status).replace(/_/g, " ")}`);
                    }
                    return idx >= 0 ? curr.map((o, i) => (i === idx ? ord : o)) : [ord, ...curr];
                  });
                  setTrackedOrder((prev) =>
                    prev && String(prev._id) === String(ord._id) ? ord : prev
                  );
                } else if (user?.role === "delivery_partner") {
                  setPartnerOrders((curr) => {
                    const idx = curr.findIndex((o) => String(o._id) === String(ord._id));
                    return idx >= 0 ? curr.map((o, i) => (i === idx ? ord : o)) : [ord, ...curr];
                  });
                }
              } else if (evt.type === "order_deleted" && evt.orderId) {
                setLiveRefreshTick((t) => t + 1);
                setAdminOrders((curr) => curr.filter((o) => String(o._id) !== String(evt.orderId)));
                setKitchenOrders((curr) => curr.filter((o) => String(o._id) !== String(evt.orderId)));
                setPartnerOrders((curr) => curr.filter((o) => String(o._id) !== String(evt.orderId)));
                setCustomerOrders((curr) => curr.filter((o) => String(o._id) !== String(evt.orderId)));
              } else if (evt.type === "user_updated") {
                setLiveRefreshTick((t) => t + 1);
                if (user?.role === "admin") {
                  api("/api/admin/users").then(setAdminUsersList).catch(() => {});
                  api("/api/admin/delivery-partners/pending").then(setPartnerApplications).catch(() => {});
                  api("/api/admin/kitchen-owners/pending").then(setPendingKitchenOwners).catch(() => {});
                  if (user?.isRootAdmin) {
                    api("/api/admin/admins").then((d) => setAdminAdminsList(d.admins || [])).catch(() => {});
                  }
                }
                if (user && String(evt.userId || "") === String(user.id)) {
                  api("/api/auth/me").then((u) => { if (u?.id) setUser(u); }).catch(() => {});
                }
              } else if (evt.type === "support_updated") {
                setLiveRefreshTick((t) => t + 1);
              } else if (evt.type === "notification" && evt.notification) {
                const n = evt.notification;
                setNotificationsList((prev) => [
                  {
                    id: n._id || `${Date.now()}`,
                    title: n.title,
                    message: n.message,
                    read: false,
                    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                  },
                  ...prev.filter((item) => String(item.id) !== String(n._id)),
                ].slice(0, 30));
              }
            }
          }
        } catch (_) {
          if (controller.signal.aborted) return;
        }
        if (!controller.signal.aborted) {
          setLiveStreamStatus("reconnecting");
          await new Promise((resolve) => {
            retryTimer = setTimeout(resolve, 2000);
          });
        }
      }
    }

    connectUniversalLiveStream();
    return () => {
      controller.abort();
      clearTimeout(retryTimer);
    };
  }, [user?.id, user?.role, liveReconnectKey]);

  useEffect(() => {
    if (!adminOpen || user?.role !== "admin") {
      setAdminStreamStatus("offline");
      return;
    }

    api("/api/admin/users").then(setAdminUsersList).catch(() => {});
    api("/api/admin/delivery-partners/pending").then(setPartnerApplications).catch(() => {});
    api("/api/admin/kitchen-owners/pending").then(setPendingKitchenOwners).catch(() => {});
    api("/api/admin/kitchens/pending").then(setPendingKitchens).catch(() => {});

    const controller = new AbortController();
    let retryTimer;
    let hasConnected = false;

    async function connectToAdminOrderStream() {
      while (!controller.signal.aborted) {
        setAdminStreamStatus(hasConnected ? "reconnecting" : "connecting");

        try {
          const token = localStorage.getItem("truehomes_token");
          const response = await fetch("/api/admin/orders/stream", {
            headers: { Authorization: `Bearer ${token}` },
            credentials: "include",
            signal: controller.signal,
          });

          if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            const error = new Error(data.error || "Could not connect to live orders");
            error.status = response.status;
            throw error;
          }
          if (!response.body) throw new Error("Live order stream is unavailable");

          hasConnected = true;
          setAdminStreamStatus("live");
          setAdminStreamError("");

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (!controller.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() || "";

            for (const frame of frames) {
              const data = frame
                .split(/\r?\n/)
                .filter((line) => line.startsWith("data:"))
                .map((line) => line.slice(5).trim())
                .join("\n");
              if (!data) continue;

              const event = JSON.parse(data);
              if (event.type === "snapshot" && Array.isArray(event.orders)) {
                setAdminOrders(event.orders);
              } else if (event.type === "order_deleted" && event.orderId) {
                setAdminOrders((current) =>
                  current.filter((order) => String(order._id) !== String(event.orderId))
                );
              } else if (event.type === "order" && event.order?._id) {
                setAdminOrders((current) => {
                  const existingIndex = current.findIndex(
                    (order) => String(order._id) === String(event.order._id),
                  );
                  if (existingIndex === -1) {
                    pushNotification(
                      `New Live Order #${event.order.orderCode}`,
                      `${event.order.restaurantName || "Kitchen"} · ₹${event.order.grandTotal}`
                    );
                  }
                  const updated =
                    existingIndex >= 0
                      ? current.map((order, index) =>
                          index === existingIndex ? event.order : order,
                        )
                      : [event.order, ...current];
                  return updated
                    .sort(
                      (a, b) =>
                        new Date(b.createdAt || 0).getTime() -
                        new Date(a.createdAt || 0).getTime(),
                    );
                });
              } else {
                throw new Error("Received an invalid live order event");
              }
            }
          }

          if (!controller.signal.aborted) {
            setAdminStreamStatus("reconnecting");
            setAdminStreamError("Live connection closed. Reconnecting…");
          }
        } catch (error) {
          if (controller.signal.aborted) return;
          if (error.status === 401 || error.status === 403) {
            setAdminStreamStatus("error");
            setAdminStreamError(error.message);
            return;
          }
          setAdminStreamStatus("reconnecting");
          setAdminStreamError(error.message || "Live order connection failed");
        }

        await new Promise((resolve) => {
          retryTimer = setTimeout(resolve, 2000);
        });
      }
    }

    connectToAdminOrderStream();
    return () => {
      controller.abort();
      clearTimeout(retryTimer);
    };
  }, [adminOpen, user?.id, user?.role]);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.qty, 0),
    [cart]
  );

  const deliveryFee = useMemo(() => {
    if (appliedCoupon?.isFreeDelivery) return 0;
    return subtotal >= 299 ? 0 : 35;
  }, [subtotal, appliedCoupon]);

  const discount = useMemo(() => {
    if (!appliedCoupon) return 0;
    return appliedCoupon.discount || 0;
  }, [appliedCoupon]);

  const walletAvailable = user?.walletBalance || walletData.balance || 0;
  const baseOrderTotal = useMemo(() => {
    return Math.max(0, subtotal - discount + deliveryFee + riderTip);
  }, [subtotal, discount, deliveryFee, riderTip]);

  const walletDeduction = useMemo(() => {
    if (!useWalletBalance || walletAvailable <= 0) return 0;
    return Math.min(walletAvailable, baseOrderTotal);
  }, [useWalletBalance, walletAvailable, baseOrderTotal]);

  const finalTotal = useMemo(() => {
    return Math.max(0, baseOrderTotal - walletDeduction);
  }, [baseOrderTotal, walletDeduction]);

  const hasActiveTransaction = useMemo(() => {
    if (!user) return false;
    const activeStatuses = ["PLACED", "CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "placed", "confirmed", "preparing", "out_for_delivery"];
    const activePartnerStatuses = ["CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "confirmed", "preparing", "out_for_delivery"];
    if (user.role === "customer") {
      return (customerOrders || []).some((o) => activeStatuses.includes(o.status));
    }
    if (user.role === "delivery_partner") {
      return (partnerOrders || []).some((o) => activePartnerStatuses.includes(o.status));
    }
    if (user.role === "kitchen_owner") {
      return (kitchenOrders || []).some((o) => activeStatuses.includes(o.status));
    }
    return false;
  }, [user, customerOrders, partnerOrders, kitchenOrders]);

  async function toggleKitchenDuty() {
    try {
      const data = await api("/api/kitchen/my/toggle", { method: "PATCH" });
      setMyKitchen((prev) => prev ? { ...prev, isOpen: data.isOpen } : prev);
      setNotice(`Kitchen is now ${data.isOpen ? "OPEN (Accepting Orders)" : "CLOSED"}`);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function toggleDishStock(dishId) {
    try {
      const updatedDish = await api(`/api/kitchen/my/menu/${dishId}/toggle`, { method: "PATCH" });
      setMyKitchen((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          menu: prev.menu.map((d) => d._id === dishId ? { ...d, isAvailable: updatedDish.isAvailable } : d)
        };
      });
      setNotice(`${updatedDish.name} marked ${updatedDish.isAvailable !== false ? "In Stock" : "Out of Stock"}`);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function sendChatMessage(e) {
    e.preventDefault();
    if (!chatInput.trim() || !chatOrderCode) return;
    const textToSend = chatInput.trim();
    setChatInput("");
    try {
      const msg = await api(`/api/orders/${chatOrderCode}/chat`, {
        method: "POST",
        body: JSON.stringify({ text: textToSend })
      });
      setChatMessages((prev) => [...prev, msg]);
    } catch (err) {
      setNotice(err.message);
    }
  }

  async function requestPushSubscription() {
    try {
      setShowPushPrompt(false);
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        setNotice("Push notifications not supported on this browser");
        return;
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setNotice("Notification permission was not granted");
        return;
      }
      const vapidRes = await api("/api/push/vapid-public-key");
      if (!vapidRes.publicKey) return;

      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidRes.publicKey
      });
      await api("/api/user/push-subscribe", {
        method: "POST",
        body: JSON.stringify({ subscription: sub })
      });
      localStorage.setItem("truehomes_push_subscribed", "true");
      setPushSubscribed(true);
      setNotice("🔔 Push notifications activated! You will receive live delivery updates.");
    } catch (err) {
      setNotice(`Push setup: ${err.message}`);
    }
  }

  function toggleFavorite(id) {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      localStorage.setItem("truehomes_favs", JSON.stringify([...next]));
      return next;
    });
  }

  function reorderItems(order) {
    if (!order?.items || !order.restaurantId) return;
    const itemsToAdd = order.items.map((it) => ({
      _id: it.menuItemId,
      name: it.name,
      price: it.unitPrice || 150,
      qty: it.qty || 1,
      restaurantId: order.restaurantId,
      restaurantName: order.restaurantName
    }));
    setCart(itemsToAdd);
    setCustomerOrdersOpen(false);
    setCartOpen(true);
    setNotice(`Added items from order ${order.orderCode} to cart`);
    playOrderChime();
  }

  async function saveNewAddress() {
    if (!newAddressInput.trim()) return;
    try {
      const res = await api("/api/user/addresses", {
        method: "POST",
        body: JSON.stringify({ label: "Custom", address: newAddressInput.trim() })
      });
      setUser((u) => u ? { ...u, addresses: res.addresses } : u);
      setSelectedAddress(newAddressInput.trim());
      setNewAddressInput("");
      setNotice("Address saved successfully");
    } catch (err) {
      setNotice(err.message || "Failed to save address");
    }
  }

  async function applyCoupon(codeOverride) {
    const codeToUse = (typeof codeOverride === "string" ? codeOverride : couponInput).trim().toUpperCase();
    if (!codeToUse) return;
    setCouponError("");
    try {
      const result = await api("/api/coupons/validate", {
        method: "POST",
        body: JSON.stringify({
          code: codeToUse,
          itemTotal: subtotal,
        }),
      });
      setAppliedCoupon(result);
      setNotice(`Applied coupon ${result.code}: ₹${result.discount} OFF`);
    } catch (err) {
      setCouponError(err.message || "Invalid coupon");
    }
  }

  function removeCoupon() {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError("");
  }

  async function updateProfile(e) {
    if (e) e.preventDefault();
    try {
      const updated = await api("/api/user/profile", {
        method: "PATCH",
        body: JSON.stringify({
          name: profileNameInput.trim() || undefined,
          phone: profilePhoneInput.trim() || undefined,
          avatar: profileAvatarInput.trim(),
          bio: profileBioInput.trim(),
          dietaryPreference: profileDietaryInput,
          dateOfBirth: profileDobInput.trim(),
          gender: profileGenderInput
        })
      });
      setUser((prev) => ({ ...prev, ...updated }));
      setNotice("Profile updated successfully!");
      setProfileActiveTab("overview");
    } catch (err) {
      setNotice(err.message || "Failed to update profile");
    }
  }

  async function addProfileAddress(e) {
    e.preventDefault();
    if (!profileAddrText.trim()) return;
    try {
      const res = await api("/api/user/addresses", {
        method: "POST",
        body: JSON.stringify({
          label: profileAddrLabel,
          address: profileAddrText.trim()
        })
      });
      setUser((prev) => ({ ...prev, addresses: res.addresses }));
      setProfileAddrText("");
      setNotice("Address added!");
    } catch (err) {
      setNotice(err.message || "Failed to add address");
    }
  }

  async function saveEditedAddress(e) {
    e.preventDefault();
    if (!editAddrText.trim() || !editingAddrId) return;
    try {
      const res = await api(`/api/user/addresses/${editingAddrId}`, {
        method: "PUT",
        body: JSON.stringify({
          label: editAddrLabel,
          address: editAddrText.trim()
        })
      });
      setUser((prev) => ({ ...prev, addresses: res.addresses }));
      setEditingAddrId(null);
      setNotice("Address updated successfully!");
    } catch (err) {
      setNotice(err.message || "Failed to update address");
    }
  }

  function deleteProfileAddress(addressId) {
    const addrObj = (user?.addresses || []).find((a) => String(a._id) === String(addressId));
    const addrLabel = addrObj?.label || "this saved address";
    setConfirmDeleteModal({
      title: "Delete Saved Address?",
      message: `Are you sure you really want to delete "${addrLabel}"? This cannot be undone.`,
      confirmLabel: "Yes, Delete",
      onConfirm: async () => {
        const res = await api(`/api/user/addresses/${addressId}`, {
          method: "DELETE"
        });
        setUser((prev) => ({ ...prev, addresses: res.addresses }));
        setNotice("Address deleted");
      },
    });
  }

  async function toggleRiderAvailability() {
    try {
      const res = await api("/api/delivery/availability", {
        method: "PATCH",
        body: JSON.stringify({ isAvailable: !user?.isAvailable })
      });
      setUser((prev) => ({ ...prev, isAvailable: res.isAvailable }));
      setNotice(`You are now ${res.isAvailable ? "Online (Receiving orders)" : "Offline (Duty paused)"}`);
    } catch (err) {
      setNotice(err.message || "Failed to toggle duty availability");
    }
  }

  async function lookupTrackOrder(e) {
    if (e) e.preventDefault();
    const code = trackerCodeInput.trim().toUpperCase();
    if (!code) return;
    setTrackerError("");
    setTrackerConnecting(true);

    if (trackerAbortRef.current) {
      trackerAbortRef.current.abort();
    }
    const controller = new AbortController();
    trackerAbortRef.current = controller;

    try {
      const order = await api(`/api/orders/${encodeURIComponent(code)}`);
      setTrackedOrder(order);
      setTrackerConnecting(false);

      // Connect to SSE live stream for this order
      followOrder(code, controller.signal, (updated) => {
        setTrackedOrder(updated);
        sendWebNotification(
          `Order ${updated.orderCode} update`,
          `Status is now: ${updated.status}`
        );
      }).catch((err) => {
        if (!controller.signal.aborted) {
          setTrackerError(err.message || "Live stream disconnected");
        }
      });
    } catch (err) {
      setTrackerConnecting(false);
      setTrackerError(err.message || "Order not found. Please log in if this is your order.");
    }
  }

  function addItem(restaurant, dish) {
    if (!user) {
      setNotice("Please sign in or sign up to order food.");
      setActiveMenuRestaurant(null);
      setCartOpen(false);
      setAuthMode("login");
      setAuthOpen(true);
      return false;
    }
    if (restaurant.isOpen === false) {
      setNotice(`${restaurant.name} is currently closed.`);
      return false;
    }
    if (dish.isAvailable === false) {
      setNotice(`${dish.name} is currently out of stock.`);
      return false;
    }
    if (cart.length > 0 && String(cart[0].restaurantId) !== String(restaurant._id)) {
      setConfirmDeleteModal({
        title: "Replace Cart Items?",
        message: `Your cart contains items from ${cart[0].restaurantName}. Discard them and add ${dish.name} from ${restaurant.name}?`,
        confirmLabel: "Replace Cart",
        onConfirm: async () => {
          setAppliedCoupon(null);
          setCart([{ ...dish, qty: 1, restaurantId: restaurant._id, restaurantName: restaurant.name }]);
          setNotice(`Cart replaced with ${dish.name} from ${restaurant.name}`);
        },
      });
      return false;
    }
    setCart((current) => {
      const existing = current.find(
        (item) => item._id === dish._id && (item.customization || "") === (dish.customization || "")
      );
      if (existing) {
        return current.map((item) =>
          item._id === dish._id && (item.customization || "") === (dish.customization || "")
            ? { ...item, qty: item.qty + 1 }
            : item
        );
      }
      return [
        ...current,
        {
          ...dish,
          qty: 1,
          restaurantId: restaurant._id,
          restaurantName: restaurant.name,
        },
      ];
    });
    return true;
  }

  function updateCartItemQty(dishId, delta) {
    setCart((current) => {
      return current
        .map((item) => {
          if (item._id === dishId) {
            const nextQty = item.qty + delta;
            return nextQty > 0 ? { ...item, qty: nextQty } : null;
          }
          return item;
        })
        .filter(Boolean);
    });
  }

  function clearCart() {
    setCart([]);
    setAppliedCoupon(null);
    setRiderTip(0);
  }

  function requestClearCart() {
    setConfirmDeleteModal({
      title: "Clear Your Cart?",
      message: "Are you sure you really want to remove all items from your cart?",
      confirmLabel: "Yes, Clear Cart",
      onConfirm: async () => {
        clearCart();
        setNotice("Cart cleared");
      },
    });
  }

  async function approveKitchenOwner(ownerId) {
    try {
      const res = await api(`/api/admin/kitchen-owners/${ownerId}/approve`, { method: "PATCH" });
      setNotice(`Kitchen owner ${res.name} approved!`);
      api("/api/admin/kitchen-owners/pending").then(setPendingKitchenOwners).catch(() => {});
      api("/api/admin/users").then(setAdminUsersList).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to approve kitchen owner");
    }
  }

  async function approveSubmittedKitchen(restaurantId) {
    try {
      const res = await api(`/api/admin/kitchens/${restaurantId}/approve`, { method: "PATCH" });
      setNotice(res.message || "Kitchen approved and live!");
      api("/api/admin/kitchens/pending").then(setPendingKitchens).catch(() => {});
      api(`/api/restaurants?search=${encodeURIComponent(search)}`).then(setRestaurants).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to approve kitchen");
    }
  }

  function rejectSubmittedKitchen(restaurantId, kitchenName) {
    setConfirmDeleteModal({
      title: "Reject Kitchen Application?",
      message: `Are you sure you really want to reject "${kitchenName || "this kitchen"}"? It will not appear on TrueHomes.`,
      confirmLabel: "Yes, Reject",
      onConfirm: async () => {
        const res = await api(`/api/admin/kitchens/${restaurantId}/reject`, { method: "PATCH" });
        setNotice(res.message || "Kitchen application rejected.");
        api("/api/admin/kitchens/pending").then(setPendingKitchens).catch(() => {});
      },
    });
  }

  function deleteCoupon(couponId, code) {
    setConfirmDeleteModal({
      title: "Delete Promo Coupon?",
      message: `Are you sure you really want to delete coupon "${code}"? Customers will no longer be able to redeem it.`,
      confirmLabel: "Yes, Delete",
      onConfirm: async () => {
        const res = await api(`/api/admin/coupons/${couponId}`, { method: "DELETE" });
        setNotice(res.message || "Coupon deleted");
        api("/api/coupons/active").then(setAdminCouponsList).catch(() => {});
      },
    });
  }

  function deleteKitchenDish(dishId, dishName) {
    setConfirmDeleteModal({
      title: "Delete Menu Dish?",
      message: `Are you sure you really want to delete "${dishName || "this dish"}" from your menu?`,
      confirmLabel: "Yes, Delete",
      onConfirm: async () => {
        const res = await api(`/api/kitchen/my/menu/${dishId}`, { method: "DELETE" });
        setMyKitchen((prev) => (prev ? { ...prev, menu: res.menu } : prev));
        setNotice(res.message || "Dish deleted");
      },
    });
  }

  function deleteRestaurant(restaurantId, kitchenName) {
    setConfirmDeleteModal({
      title: "Delete Restaurant?",
      message: `Are you sure you really want to delete "${kitchenName || "this restaurant"}" permanently?`,
      confirmLabel: "Yes, Delete",
      onConfirm: async () => {
        const res = await api(`/api/admin/restaurants/${restaurantId}`, { method: "DELETE" });
        setNotice(res.message || "Restaurant deleted");
        api(`/api/restaurants?search=${encodeURIComponent(search)}`).then(setRestaurants).catch(() => {});
      },
    });
  }

  async function approveKitchenOrder(orderId) {
    try {
      const res = await api(`/api/kitchen/my/orders/${orderId}/approve`, { method: "PATCH" });
      setNotice(res.message || "Order approved & delivery partners notified!");
      if (res.order) {
        setKitchenOrders((prev) => prev.map((o) => (String(o._id) === String(res.order._id) ? res.order : o)));
      }
      playOrderChime();
    } catch (err) {
      setNotice(err.message || "Failed to approve order");
    }
  }

  async function approveUser(userId) {
    try {
      const res = await api(`/api/admin/users/${userId}/approve`, { method: "PATCH" });
      setNotice(res.message || "User approved");
      api("/api/admin/users").then(setAdminUsersList).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to approve user");
    }
  }

  async function toggleUserStatus(userId) {
    try {
      const res = await api(`/api/admin/users/${userId}/status`, { method: "PATCH" });
      setNotice(res.message || "User status updated");
      api("/api/admin/users").then(setAdminUsersList).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to update user status");
    }
  }

  async function approveAdmin(adminId) {
    try {
      const res = await api(`/api/admin/admins/${adminId}/approve`, { method: "PATCH" });
      setNotice(res.message || "Admin approved");
      api("/api/admin/admins").then((d) => setAdminAdminsList(d.admins || [])).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to approve admin");
    }
  }

  function revokeAdmin(adminId) {
    setConfirmDeleteModal({
      title: "Revoke Administrator Access?",
      message: "Are you sure you really want to revoke administrator privileges for this account? They will lose access immediately.",
      confirmLabel: "Yes, Revoke",
      onConfirm: async () => {
        const res = await api(`/api/admin/admins/${adminId}/revoke`, { method: "PATCH" });
        setNotice(res.message || "Admin revoked");
        api("/api/admin/admins").then((d) => setAdminAdminsList(d.admins || [])).catch(() => {});
      },
    });
  }

  async function createAdmin(e) {
    e.preventDefault();
    try {
      const res = await api("/api/admin/admins", {
        method: "POST",
        body: JSON.stringify({
          name: newAdminName,
          email: newAdminEmail,
          phone: newAdminPhone,
          password: newAdminPassword
        })
      });
      setNotice(res.message || "Administrator created");
      setNewAdminName("");
      setNewAdminEmail("");
      setNewAdminPhone("");
      setNewAdminPassword("");
      api("/api/admin/admins").then((d) => setAdminAdminsList(d.admins || [])).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to create administrator");
    }
  }

  async function login(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const effectiveRole = authCategory === "admin" ? "admin" : authRole;
      const endpoint =
        authMode === "register"
          ? "/api/auth/register"
          : "/api/auth/login";
      const payload = authMode === "register"
        ? {
            name: form.get("name"),
            email: form.get("email"),
            phone: form.get("phone"),
            password: form.get("password"),
            role: effectiveRole,
            adminType: authCategory === "admin" ? authAdminType : undefined,
            rootHashPassword: authCategory === "admin" && authAdminType === "root"
              ? form.get("rootHashPassword")
              : undefined,
            referralCode: form.get("referralCode") || undefined
          }
        : {
            email: form.get("email"),
            password: form.get("password"),
            role: effectiveRole,
            adminType: authCategory === "admin" ? authAdminType : undefined,
            rootHashPassword: authCategory === "admin" && authAdminType === "root"
              ? form.get("rootHashPassword")
              : undefined,
          };
      const data = await api(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (data.pendingApproval) {
        setAuthOpen(false);
        setNotice(data.message);
        return;
      }
      if (data.user?.isRootAdmin) {
        setRootAdminRegistered(true);
      }
      if (data.user.role !== effectiveRole) {
        throw new Error(
          `This account is registered as ${String(data.user.role).replace("_", " ")}. Choose that login option.`,
        );
      }
      localStorage.setItem("truehomes_token", data.token);
      setUser(data.user);
      setAdminOpen(data.user.role === "admin");
      setDeliveryOpen(data.user.role === "delivery_partner");
      setKitchenOpen(data.user.role === "kitchen_owner");
      setCustomerOrdersOpen(false);
      setAuthOpen(false);
      setNotice(
        authMode === "register"
          ? `Account created, welcome ${data.user.name}`
          : `Welcome, ${data.user.name}${data.user.isRootAdmin ? " (Root Admin)" : ""}`
      );
    } catch (error) {
      setNotice(
        authMode === "login" && /invalid email or password/i.test(error.message)
          ? "Invalid email or password. Register if you do not have an account."
          : error.message
      );
    }
  }

  async function checkout() {
    if (!user) {
      setNotice("Please sign in or sign up before placing an order.");
      setCartOpen(false);
      setAuthMode("login");
      setAuthOpen(true);
      return;
    }
    if (!cart.length || isCheckingOutRef.current) return;
    isCheckingOutRef.current = true;
    try {
      const restaurantId = cart[0].restaurantId;
      const order = await api("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          restaurantId,
          items: cart.map((item) => ({
            menuItemId: item._id,
            qty: item.qty,
            ...(item.customization ? { customization: item.customization } : {}),
          })),
          couponCode: appliedCoupon?.code || undefined,
          tip: riderTip,
          paymentMethod,
          walletAmountToUse: useWalletBalance && walletDeduction > 0 ? walletDeduction : undefined,
          customerName: user?.name || "React Customer",
          customerPhone: user?.phone || "9876543210",
          deliveryAddress: selectedAddress,
          destinationLocation: destinationCoords || undefined,
          cookingInstructions: cookingInstructions.trim() || undefined,
          deliveryPreference,
          noCutlery,
          ...(scheduledFor ? { scheduledFor } : {}),
        }),
      });
      setCookingInstructions("");
      setDeliveryPreference("HAND_TO_ME");
      setNoCutlery(false);
      setScheduledFor("");

      api("/api/auth/me").then(setUser).catch(() => {});
      api("/api/user/wallet").then(setWalletData).catch(() => {});

      if (paymentMethod === "RAZORPAY") {
        // Initiate Razorpay flow
        const initData = await api("/api/payments/razorpay/order", {
          method: "POST",
          body: JSON.stringify({ orderId: order._id, orderCode: order.orderCode })
        });

        if (initData.mode === "simulator") {
          // Simulator auto-verify
          await api("/api/payments/razorpay/verify", {
            method: "POST",
            body: JSON.stringify({
              orderId: order._id,
              orderCode: order.orderCode,
              simulated: true
            })
          });
          setNotice(`Payment simulated & Order ${order.orderCode} confirmed!`);
        } else if (window.Razorpay && initData.razorpayOrderId) {
          const options = {
            key: initData.keyId,
            amount: initData.amount,
            currency: initData.currency,
            name: "TrueHomes Delivery",
            description: `Order ${order.orderCode}`,
            order_id: initData.razorpayOrderId,
            handler: async function (response) {
              try {
                await api("/api/payments/razorpay/verify", {
                  method: "POST",
                  body: JSON.stringify({
                    orderId: order._id,
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature
                  })
                });
                setNotice(`Payment verified! Order ${order.orderCode} placed.`);
              } catch (_) {
                setNotice("Payment verification failed");
              }
            },
            prefill: {
              name: user?.name || "TrueHomes Customer",
              email: user?.email || "",
              contact: user?.phone || ""
            },
            theme: { color: "#ea580c" }
          };
          const rzp = new window.Razorpay(options);
          rzp.open();
        }
      } else {
        setNotice(`Order ${order.orderCode} placed successfully (COD)`);
      }

      setCart([]);
      setAppliedCoupon(null);
      setRiderTip(0);
      setCartOpen(false);
      pushNotification(`Order Placed #${order.orderCode}`, `${order.restaurantName || "Kitchen"} · ₹${order.grandTotal}`);
      playOrderChime();
    } catch (error) {
      setNotice(error.message);
    } finally {
      isCheckingOutRef.current = false;
    }
  }

  async function logout() {
    await stopLocationSharing();
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch (_) {}
    localStorage.removeItem("truehomes_token");
    setUser(null);
    setCart([]);
    setAppliedCoupon(null);
    setRiderTip(0);
    setAccountOpen(false);
    setAdminOpen(false);
    setDeliveryOpen(false);
    setCustomerOrdersOpen(false);
    setNotificationsList([]);
    setNotifOpen(false);
    setNotice("Signed out");
  }

  async function openAdminOrders() {
    setAccountOpen(false);
    setAdminOrders([]);
    setAdminStreamError("");
    setAdminOpen(true);
  }

  async function stopLocationSharing(clearRemote = true) {
    const orderId = sharingOrderId;
    if (locationWatchId.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(locationWatchId.current);
      locationWatchId.current = null;
    }
    setSharingOrderId("");
    if (clearRemote && orderId) {
      try {
        const updated = await api(`/api/delivery/orders/${orderId}/location`, { method: "DELETE" });
        setPartnerOrders((current) =>
          current.map((item) => String(item._id) === String(updated._id) ? updated : item),
        );
      } catch (error) {
        setLocationError(error.message);
      }
    }
  }

  function startLocationSharing(order) {
    if (!navigator.geolocation) {
      setLocationError("This browser does not support GPS location.");
      return;
    }
    stopLocationSharing();
    setLocationError("");
    setSharingOrderId(String(order._id));
    lastLocationSentAt.current = 0;
    try {
      locationWatchId.current = navigator.geolocation.watchPosition(
        async ({ coords }) => {
          if (Date.now() - lastLocationSentAt.current < 5000) return;
          lastLocationSentAt.current = Date.now();
          const speedKmh = Number.isFinite(coords.speed) && coords.speed >= 0
            ? Math.round(coords.speed * 3.6 * 10) / 10
            : null;
          const heading = Number.isFinite(coords.heading) && coords.heading >= 0
            ? Math.round(coords.heading)
            : null;
          const accuracyMeters = Number.isFinite(coords.accuracy) && coords.accuracy >= 0
            ? Math.round(coords.accuracy)
            : null;
          const targetLat = Number.isFinite(Number(order?.destinationLocation?.latitude)) ? Number(order.destinationLocation.latitude) : 28.6327;
          const targetLon = Number.isFinite(Number(order?.destinationLocation?.longitude)) ? Number(order.destinationLocation.longitude) : 77.3653;
          const distanceKm = Math.round(calculateHaversineDistance(coords.latitude, coords.longitude, targetLat, targetLon) * 100) / 100;
          const effectiveSpeed = speedKmh && speedKmh >= 4 ? speedKmh : 18;
          const etaMinutes = Math.max(2, Math.round((distanceKm / effectiveSpeed) * 60) + 2);
          try {
            const updated = await api(`/api/delivery/orders/${order._id}/location`, {
              method: "PATCH",
              body: JSON.stringify({
                latitude: coords.latitude,
                longitude: coords.longitude,
                speedKmh,
                heading,
                accuracyMeters,
                distanceKm,
                etaMinutes,
              }),
            });
            setPartnerOrders((current) =>
              current.map((item) => String(item._id) === String(updated._id) ? updated : item),
            );
          } catch (error) {
            setLocationError(error.message);
            stopLocationSharing();
          }
        },
        (error) => {
          setLocationError(error.message || "GPS permission was not granted.");
          stopLocationSharing();
        },
        { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 },
      );
    } catch (error) {
      setLocationError(error.message || "Could not start GPS sharing.");
      stopLocationSharing();
    }
  }

  function cancelCustomerOrder(order) {
    setConfirmDeleteModal({
      title: `Cancel Order ${order.orderCode}?`,
      message: `Are you sure you really want to cancel your order from ${order.restaurantName || "this kitchen"}?`,
      confirmLabel: "Yes, Cancel Order",
      onConfirm: async () => {
        const res = await api(`/api/orders/${order.orderCode}/cancel`, {
          method: "POST",
          body: JSON.stringify({ reason: "Customer cancelled from orders modal" })
        });
        setCustomerOrders((current) =>
          current.map((item) => String(item._id) === String(order._id) ? res.order : item)
        );
        setNotice(`Order ${order.orderCode} has been cancelled.`);
      },
    });
  }

  async function updateDeliveryStatus(order, status) {
    try {
      const payload = { status };
      if (status === "DELIVERED" && riderDeliveryOtp[order._id]) {
        payload.otp = riderDeliveryOtp[order._id].trim();
      }
      const updated = await api(`/api/delivery/orders/${order._id}/status`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      setPartnerOrders((current) =>
        current.map((item) => String(item._id) === String(updated._id) ? updated : item),
      );
      if (status === "OUT_FOR_DELIVERY" && navigator.geolocation) {
        startLocationSharing(updated);
      } else if (status === "DELIVERED" && sharingOrderId === String(order._id)) {
        await stopLocationSharing(false);
      }
    } catch (error) {
      setPartnerOrdersError(error.message);
    }
  }

  async function updateDeliveryMilestone(order, milestone) {
    try {
      const updated = await api(`/api/delivery/orders/${order._id}/milestone`, {
        method: "PATCH",
        body: JSON.stringify({ milestone }),
      });
      setPartnerOrders((current) =>
        current.map((item) => (String(item._id) === String(updated._id) ? updated : item))
      );
      setNotice(`Live checkpoint updated for #${order.orderCode}`);
    } catch (error) {
      setPartnerOrdersError(error.message);
    }
  }

  async function claimDeliveryOrder(order) {
    try {
      await api(`/api/delivery/orders/${order._id}/claim`, { method: "PATCH" });
      const orders = await api("/api/delivery/orders");
      setPartnerOrders(orders);
      setPartnerOrdersError("");
    } catch (error) {
      setPartnerOrdersError(error.message);
    }
  }

  function cancelAdminOrder(order) {
    setConfirmDeleteModal({
      title: `Cancel Live Order ${order.orderCode}?`,
      message: `Are you sure you really want to cancel this live order from ${order.restaurantName || "this kitchen"}?`,
      confirmLabel: "Yes, Cancel Order",
      onConfirm: async () => {
        const res = await api(`/api/admin/orders/${order._id}/cancel`, {
          method: "PATCH",
          body: JSON.stringify({ reason: "Cancelled by Root Admin from Live Orders" }),
        });
        setAdminOrders((current) =>
          current.map((item) => (String(item._id) === String(order._id) ? res.order : item))
        );
        setNotice(res.message || `Order ${order.orderCode} cancelled`);
      },
    });
  }

  function deleteAdminOrder(order) {
    setConfirmDeleteModal({
      title: `Permanently Delete Order ${order.orderCode}?`,
      message: "Are you sure you want to delete this record? This action may permanently remove associated data and cannot be undone.",
      confirmLabel: "Yes, Delete",
      onConfirm: async () => {
        const res = await api(`/api/admin/orders/${order._id}`, { method: "DELETE" });
        setAdminOrders((current) =>
          current.filter((item) => String(item._id) !== String(order._id))
        );
        setNotice(res.message || `Order ${order.orderCode} permanently deleted`);
      },
    });
  }

  function bulkDeleteAdminRecords(entity, ids, onCleared) {
    if (!ids?.length) return;
    setConfirmDeleteModal({
      title: `Permanently Delete ${ids.length} Selected ${entity.replace("_", " ")}?`,
      message: `Are you sure you want to permanently delete ${ids.length} selected record(s)? This action cannot be undone.`,
      confirmLabel: `Yes, Delete (${ids.length})`,
      onConfirm: async () => {
        const res = await api("/api/root/bulk-delete", {
          method: "POST",
          body: JSON.stringify({ entity, ids }),
        });
        const removed = new Set((res.deletedIds || ids).map(String));
        if (entity === "orders") {
          setAdminOrders((prev) => prev.filter((o) => !removed.has(String(o._id))));
        } else if (entity === "restaurants") {
          setRestaurants((prev) => prev.filter((r) => !removed.has(String(r._id))));
        } else {
          setAdminUsersList((prev) => prev.filter((u) => !removed.has(String(u._id))));
          setAdminAdminsList((prev) => prev.filter((a) => !removed.has(String(a._id))));
        }
        setNotice(res.message || `Deleted ${res.deletedCount} record(s)`);
        if (onCleared) onCleared();
      },
    });
  }

  function deleteAdminUser(userObj) {
    setConfirmDeleteModal({
      title: `Permanently Delete ${userObj.name || userObj.email}?`,
      message: "Are you sure you want to delete this record? This action may permanently remove associated data and cannot be undone.",
      confirmLabel: "Yes, Delete",
      onConfirm: async () => {
        const res = await api(`/api/admin/users/${userObj._id}`, { method: "DELETE" });
        setAdminUsersList((prev) => prev.filter((u) => String(u._id) !== String(userObj._id)));
        setAdminAdminsList((prev) => prev.filter((a) => String(a._id) !== String(userObj._id)));
        setNotice(res.message || "User and related data deleted");
      },
    });
  }

  async function approvePartner(partnerId) {
    try {
      await api(`/api/admin/delivery-partners/${partnerId}/approve`, { method: "PATCH" });
      setPartnerApplications((current) =>
        current.filter((partner) => String(partner._id) !== String(partnerId)),
      );
      setPartnerApplicationsError("");
    } catch (error) {
      setPartnerApplicationsError(error.message);
    }
  }

  async function createRestaurant(e) {
    e.preventDefault();
    if (!newKitchenName.trim()) return;
    try {
      const payload = {
        name: newKitchenName.trim(),
        cuisines: newKitchenCuisines.split(",").map((c) => c.trim()).filter(Boolean),
        deliveryTime: Number(newKitchenTime) || 30,
        costForTwo: Number(newKitchenCost) || 350,
        location: newKitchenLocation.trim(),
        image: newKitchenImage.trim() || undefined,
      };
      await api("/api/admin/restaurants", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setNotice(`Kitchen "${newKitchenName}" created successfully!`);
      setNewKitchenName("");
      setNewKitchenCuisines("");
      setNewKitchenImage("");
      setAdminActiveTab("orders");
      // Refresh restaurant listing
      api(`/api/restaurants?search=${encodeURIComponent(search)}`).then(setRestaurants).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to create kitchen");
    }
  }

  async function createDish(e) {
    e.preventDefault();
    const restId = dishTargetRestaurantId || restaurants[0]?._id;
    if (!restId || !newDishName.trim()) return;
    try {
      const payload = {
        name: newDishName.trim(),
        price: Number(newDishPrice) || 150,
        category: newDishCategory.trim() || "Mains",
        isVeg: Boolean(newDishIsVeg),
        isBestseller: Boolean(newDishIsBestseller),
        description: newDishDesc.trim() || undefined,
      };
      await api(`/api/admin/restaurants/${restId}/menu`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setNotice(`Dish "${newDishName}" added to menu!`);
      setNewDishName("");
      setNewDishDesc("");
      setAdminActiveTab("orders");
      // Refresh restaurant listing
      api(`/api/restaurants?search=${encodeURIComponent(search)}`).then(setRestaurants).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to add dish");
    }
  }

  async function createCoupon(e) {
    e.preventDefault();
    if (!newCouponCode.trim()) return;
    try {
      const payload = {
        code: newCouponCode.trim().toUpperCase(),
        discountPercent: Number(newCouponDiscount) || 0,
        maxDiscount: Number(newCouponMaxDisc) || 500,
        minOrderValue: Number(newCouponMinOrder) || 0,
        isFreeDelivery: Boolean(newCouponFreeDel),
        description: newCouponDesc.trim() || undefined,
      };
      await api("/api/admin/coupons", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setNotice(`Coupon ${payload.code} created successfully!`);
      setNewCouponCode("");
      setNewCouponDesc("");
      const updated = await api("/api/coupons/active");
      setAdminCouponsList(updated);
    } catch (err) {
      setNotice(err.message || "Failed to create coupon");
    }
  }

  async function sendOrderToPartnerQueue(order) {
    try {
      const updated = await api(`/api/admin/orders/${order._id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: "PREPARING" }),
      });
      setAdminOrders((current) =>
        current.map((item) => String(item._id) === String(updated._id) ? updated : item),
      );
    } catch (error) {
      setAdminStreamError(error.message);
    }
  }

  async function openRestaurantReviews(restaurant) {
    setViewingRestaurantReviews(restaurant);
    setReviewsLoading(true);
    try {
      const reviews = await api(`/api/restaurants/${restaurant._id}/reviews`);
      setRestaurantReviewsList(Array.isArray(reviews) ? reviews : []);
    } catch (_) {
      setRestaurantReviewsList([]);
    } finally {
      setReviewsLoading(false);
    }
  }

  async function submitOrderReview(event) {
    event.preventDefault();
    if (!reviewModalOrder) return;
    try {
      await api(`/api/orders/${reviewModalOrder.orderCode}/review`, {
        method: "POST",
        body: JSON.stringify({
          foodRating: Number(foodRating),
          deliveryRating: Number(deliveryRating),
          comment: reviewComment.trim(),
        }),
      });
      setReviewedOrders((prev) => new Set([...prev, reviewModalOrder.orderCode]));
      setNotice("Review submitted successfully! Thank you.");
      setReviewModalOrder(null);
      setReviewComment("");
      // Refresh restaurants to update the star rating and reviewCount
      api(`/api/restaurants?search=${encodeURIComponent(search)}`)
        .then(setRestaurants)
        .catch(() => {});
    } catch (error) {
      setNotice(error.message || "Failed to submit review");
    }
  }

  const filteredRestaurants = useMemo(() => {
    return restaurants
      .filter((restaurant) => {
        if (globalVegOnly && !restaurant.isPureVeg) return false;
        if (selectedCuisineFilter === "All") return true;
        if (selectedCuisineFilter === "Favorites") return favorites.has(restaurant._id);
        if (selectedCuisineFilter === "Pure Veg") return restaurant.isPureVeg;
        if (selectedCuisineFilter === "Fast") return Number(restaurant.deliveryTime) <= 30;
        if (selectedCuisineFilter === "Budget") return Number(restaurant.costForTwo) <= 350;
        return (restaurant.cuisines || []).some((c) =>
          c.toLowerCase().includes(selectedCuisineFilter.toLowerCase())
        );
      })
      .slice()
      .sort((a, b) => {
        if (sortBy === "rating") return (b.rating || 0) - (a.rating || 0);
        if (sortBy === "time") return (a.deliveryTime || 99) - (b.deliveryTime || 99);
        if (sortBy === "cost") return (a.costForTwo || 9999) - (b.costForTwo || 9999);
        return 0;
      });
  }, [restaurants, globalVegOnly, selectedCuisineFilter, favorites, sortBy]);

  return (
    <div className="app">
      {isOffline && (
        <div className="offline-banner">
          <span>🔌 <b>You are offline.</b> Browsing cached restaurant menus and local history.</span>
        </div>
      )}
      {showPushPrompt && (
        <div className="push-prompt-banner">
          <span>🔔 Receive live background order and delivery status alerts?</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="push-btn-yes" onClick={requestPushSubscription}>Enable</button>
            <button type="button" className="push-btn-no" onClick={() => setShowPushPrompt(false)}>Later</button>
          </div>
        </div>
      )}
      <header className="topbar">
        <div className="brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} style={{ cursor: "pointer" }}>
          True<span>Homes</span>
        </div>
        <div className="search-wrap" style={{ position: "relative", display: "flex", alignItems: "center", width: "100%" }}>
          <input
            id="restaurant-search"
            name="restaurantSearch"
            aria-label="Search restaurants and dishes"
            className="search"
            style={{ width: "100%", paddingRight: search ? 34 : undefined }}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search biryani, thali, pizza..."
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch("")}
              style={{
                position: "absolute",
                right: 10,
                background: "#e2e8f0",
                color: "#334155",
                border: 0,
                borderRadius: "50%",
                width: 22,
                height: 22,
                fontSize: 14,
                lineHeight: 1,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              ×
            </button>
          )}
        </div>
        <div className="actions">
          <button
            type="button"
            className={`live-status-pill ${liveStreamStatus}`}
            onClick={reconnectLiveStream}
            title="Real-time live updates across orders, kitchens & notifications (click to refresh)"
          >
            <span className="live-dot" aria-hidden="true" />
            <span>
              {liveStreamStatus === "live"
                ? "Live updates"
                : liveStreamStatus === "connecting"
                  ? "Connecting…"
                  : liveStreamStatus === "reconnecting"
                    ? "Reconnecting…"
                    : "Offline"}
            </span>
          </button>
          <button
            type="button"
            className="desktop-only"
            onClick={() => setDarkMode((d) => !d)}
            title={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            aria-label={darkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            style={{ padding: "6px 10px", fontSize: 13 }}
          >
            {darkMode ? "☀️" : "🌙"}
          </button>
          <button
            type="button"
            className="desktop-only"
            onClick={toggleSoundMuted}
            title={soundMuted ? "Unmute notification sounds" : "Mute notification sounds"}
            aria-label={soundMuted ? "Unmute notification sounds" : "Mute notification sounds"}
            style={{ padding: "6px 10px", fontSize: 13 }}
          >
            {soundMuted ? "🔕" : "🔊"}
          </button>
          <button
            type="button"
            className={`veg-mode-toggle desktop-only ${globalVegOnly ? "active" : ""}`}
            onClick={() => setGlobalVegOnly(!globalVegOnly)}
            title="Toggle Pure Vegetarian Kitchens & Items"
          >
            <span className="veg-icon">🌱</span>
            <span>{globalVegOnly ? "Veg Only ON" : "Veg Only"}</span>
          </button>
          <button type="button" className="desktop-only" onClick={() => setBrandAdModalOpen(true)}>
            📢 Advertise
          </button>
          <button type="button" className="desktop-only" onClick={() => setTrackerOpen(true)}>
            Track Order
          </button>
          {user && (
            <button
              type="button"
              className="notif-bell-btn"
              onClick={toggleNotificationsPanel}
              aria-label={`Notifications (${unreadNotificationCount} unread)`}
              title="Notifications"
            >
              🔔
              {unreadNotificationCount > 0 && (
                <span className="notif-count-badge">{unreadNotificationCount}</span>
              )}
            </button>
          )}
          <button
            className="user-profile-btn"
            onClick={() => user ? setAccountOpen((open) => !open) : setAuthOpen(true)}
            style={{ display: "inline-flex", alignItems: "center", gap: 7 }}
          >
            {user?.avatar ? (
              <img src={user.avatar} alt="" style={{ width: 22, height: 22, borderRadius: "50%", objectFit: "cover" }} />
            ) : user ? (
              <span style={{ width: 22, height: 22, borderRadius: "50%", background: "#ea580c", color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 800 }}>
                {user.name ? user.name.charAt(0).toUpperCase() : "U"}
              </span>
            ) : null}
            <span>{user ? user.name.split(" ")[0] : "Sign in"}</span>
          </button>
          <button className="cart-button desktop-only" onClick={() => setCartOpen(true)}>
            Cart <b>{cart.reduce((sum, item) => sum + item.qty, 0)}</b>
          </button>
        </div>
        {accountOpen && user && (
          <div className="account-menu">
            <strong>{user.name}</strong>
            <span>{user.email}</span>
            <small>{String(user.role).replace("_", " ").toUpperCase()}</small>
            <div style={{ background: "#ecfdf5", color: "#065f46", padding: "6px 10px", borderRadius: 8, fontSize: 12, fontWeight: 700, margin: "6px 0" }}>
              💰 Wallet: ₹{user.walletBalance || walletData.balance || 0}
            </div>
            <button
              type="button"
              onClick={() => {
                setAccountOpen(false);
                setProfileNameInput(user.name || "");
                setProfilePhoneInput(user.phone || "");
                setProfileAvatarInput(user.avatar || "");
                setProfileBioInput(user.bio || "");
                setProfileDietaryInput(user.dietaryPreference || "all");
                setProfileDobInput(user.dateOfBirth || "");
                setProfileGenderInput(user.gender || "prefer_not_to_say");
                setProfileActiveTab("overview");
                setProfileOpen(true);
              }}
            >
              👤 Profile & Account Details
            </button>
            {user.role === "kitchen_owner" && (
              <button type="button" onClick={() => {
                setAccountOpen(false);
                setKitchenOpen(true);
              }}>🍳 Kitchen Partner Portal</button>
            )}

        
            {user.role === "customer" && (
              <button type="button" onClick={() => {
                setAccountOpen(false);
                setCustomerOrdersOpen(true);
              }}>My orders</button>
            )}
            <button type="button" onClick={() => {
              setAccountOpen(false);
              setSupportOpen(true);
            }}>🎧 Support Center</button>
            {user.isRootAdmin && (
              <button type="button" onClick={() => {
                setAccountOpen(false);
                setRootMasterOpen(true);
              }}>👑 Root Master Suite</button>
            )}

        
            {user.role === "admin" && (
              <button type="button" onClick={openAdminOrders}>Admin orders</button>
            )}

        
            {user.role === "delivery_partner" && (
              <button type="button" onClick={() => {
                setAccountOpen(false);
                setDeliveryOpen(true);
              }}>Delivery partner dashboard</button>
            )}

        
            <button type="button" className="logout" onClick={logout}>Logout</button>
          </div>
        )}
        {notifOpen && user && (
          <div className="account-menu notif-dropdown" role="dialog" aria-label="Notifications">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <strong>Notifications ({unreadNotificationCount} unread)</strong>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {notificationsList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setNotificationsList([])}
                    style={{ width: "auto", padding: "2px 8px", fontSize: 11, background: "#f1f5f9", color: "#334155" }}
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  style={{ width: "auto", padding: "2px 8px", fontSize: 13 }}
                >
                  ×
                </button>
              </div>
            </div>
            {notificationsList.length === 0 ? (
              <p className="muted" style={{ fontSize: 12, margin: "6px 0" }}>No notifications yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                {notificationsList.map((n) => (
                  <div
                    key={n.id}
                    style={{
                      background: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: 8,
                      padding: "8px 10px",
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ fontSize: 12 }}>{n.title}</strong>
                      <span className="muted" style={{ fontSize: 11 }}>{n.time}</span>
                    </div>
                    <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>{n.message}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        
      </header>

      {notice && (
        <div
          className={`snackbar notice ${
            /fail|error|invalid|unable|block|lock|denied|cannot|required|missing|too many/i.test(notice)
              ? "snackbar-error"
              : "snackbar-success"
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="snackbar-icon" aria-hidden="true">
            {/fail|error|invalid|unable|block|lock|denied|cannot|required|missing|too many/i.test(notice) ? "⚠️" : "✅"}
          </span>
          <span className="snackbar-text">{notice}</span>
          <button
            type="button"
            className="snackbar-close"
            onClick={() => setNotice("")}
            aria-label="Dismiss notification"
          >
            ×
          </button>
        </div>
      )}

      <main>
        <section className="hero">
          <div>
            <p>Fresh near you</p>
            <h1>Homestyle food,<br />delivered warm.</h1>
          </div>
          <div className="offer">50% OFF</div>
        </section>

        {activeOffers.length > 0 && (
          <div style={{ display: "flex", gap: 8, overflowX: "auto", padding: "6px 2px 10px", alignItems: "center" }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: "#9a3412", whiteSpace: "nowrap" }}>🎟️ Live Offers:</span>
            {activeOffers.map((c) => (
              <button
                key={c._id || c.code}
                type="button"
                className="coupon-badge"
                style={{ cursor: "pointer", whiteSpace: "nowrap", fontSize: 11 }}
                onClick={() => {
                  setCouponInput(c.code);
                  navigator.clipboard?.writeText(c.code).catch(() => {});
                  setNotice(`Promo ${c.code} copied! Apply in Cart.`);
                }}
              >
                {c.code} · {c.isFreeDelivery ? "Free Delivery" : `${c.discountPercent}% OFF`}
              </button>
            ))}
          </div>
        )}

        {user?.role === "customer" && customerOrders.length > 0 && (
          <div style={{ margin: "6px 0 12px", padding: "10px 12px", background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: "#9a3412", marginBottom: 6 }}>🔁 Order Again</div>
            <div style={{ display: "flex", gap: 8, overflowX: "auto" }}>
              {customerOrders.slice(0, 4).map((ord) => (
                <button
                  key={ord._id}
                  type="button"
                  className="ghost-btn"
                  style={{ whiteSpace: "nowrap", fontSize: 11, padding: "6px 10px", background: "#fff" }}
                  onClick={() => reorderItems(ord)}
                >
                  {ord.restaurantName} · ₹{ord.grandTotal} ↺
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Horizontal Cuisine & Quick Filter Pills Bar + Sort */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div className="cuisine-filter-bar" style={{ flex: 1 }}>
            {[
              ["All", "🍽️ All Cuisines"],
              ["Favorites", "❤️ Favorites"],
              ["Biryani", "🍚 Biryani"],
              ["North Indian", "🥘 North Indian"],
              ["Thalis", "🍛 Thalis"],
              ["Pizza", "🍕 Pizza"],
              ["Burgers", "🍔 Burgers"],
              ["South Indian", "🥞 South Indian"],
              ["Chinese", "🍜 Chinese"],
              ["Pure Veg", "🌱 Pure Veg"],
              ["Fast", "⚡ Under 30 Mins"],
              ["Budget", "💰 Under ₹350"],
            ].map(([key, label]) => (
              <button
                type="button"
                key={key}
                className={`cuisine-pill ${selectedCuisineFilter === key ? "active" : ""}`}
                onClick={() => setSelectedCuisineFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            id="sort-kitchens"
            name="sortKitchens"
            aria-label="Sort kitchens"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            style={{ padding: "8px 12px", borderRadius: 999, border: "1px solid #cbd5e1", background: "#fff", fontSize: 13, fontWeight: 600 }}
          >
            <option value="recommended">Sort: Recommended</option>
            <option value="rating">Sort: Top Rated ★</option>
            <option value="time">Sort: Fastest Delivery</option>
            <option value="cost">Sort: Cost Low → High</option>
          </select>
        </div>

        {(() => {
          const hour = new Date().getHours();
          const currentDaypart = hour >= 11 && hour < 16 ? "LUNCH" : hour >= 18 && hour <= 23 ? "DINNER" : "OFFPEAK";
          const q = (search || selectedCuisineFilter || "").trim().toLowerCase();
          const visibleAds = brandAds.filter((a) => {
            if (a.daypart && a.daypart !== "ALL" && a.daypart !== currentDaypart) return false;
            if (a.placement === "SEARCH_SPONSORED") {
              if (!q || q === "all") return false;
              const kws = Array.isArray(a.targetKeywords) ? a.targetKeywords : [];
              return kws.length === 0 || kws.some((k) => q.includes(k) || k.includes(q));
            }
            return ["HERO_BANNER", "DEAL_OF_THE_DAY", "FEED_SPONSORED"].includes(a.placement);
          });
          if (!visibleAds.length) return null;
          return (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10, margin: "10px 0 14px" }}>
              {visibleAds.map((ad) => (
                <div
                  key={ad._id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 14px",
                    borderRadius: 14,
                    background: ad.placement === "DEAL_OF_THE_DAY"
                      ? "linear-gradient(135deg, #fef2f2, #fee2e2)"
                      : ad.placement === "HERO_BANNER"
                        ? "linear-gradient(135deg, #fff7ed, #ffedd5)"
                        : "#f8fafc",
                    border: "1px solid #fed7aa",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {ad.imageUrl && (
                      <img src={ad.imageUrl} alt={ad.brandName} style={{ width: 46, height: 46, borderRadius: 10, objectFit: "cover" }} />
                    )}
                    <div>
                      <span style={{ fontSize: 10, fontWeight: 800, color: "#9a3412", textTransform: "uppercase" }}>
                        {ad.placement === "DEAL_OF_THE_DAY" ? "⚡ Deal of the Day" : ad.placement === "SEARCH_SPONSORED" ? "🔍 Brand on Search" : "Sponsored"} · {ad.brandName}
                      </span>
                      <div style={{ fontSize: 14, fontWeight: 800 }}>{ad.title}</div>
                      {ad.description && <div className="muted" style={{ fontSize: 12 }}>{ad.description}</div>}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="partner-action"
                    style={{ whiteSpace: "nowrap", padding: "7px 12px", fontSize: 12 }}
                    onClick={() => handleBrandAdClick(ad)}
                  >
                    {ad.ctaText || "Explore"}
                  </button>
                </div>
              ))}
            </div>
          );
        })()}

        <section className="grid">
          {filteredRestaurants
            .map((restaurant) => (
            <article className="card" key={restaurant._id}>
              {restaurant.image && (
                <img src={restaurant.image} alt="" className="card-image" />
              )}

        
              <div className="card-body">
                <div className="card-title">
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <button
                      type="button"
                      className={`fav-btn ${favorites.has(restaurant._id) ? "active" : ""}`}
                      title={favorites.has(restaurant._id) ? "Favorited" : "Add to favorites"}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(restaurant._id);
                      }}
                    >
                      ♥
                    </button>
                    <h2>{restaurant.name}</h2>
                  </div>
                  <button
                    type="button"
                    className="rating-badge"
                    title="View reviews"
                    onClick={() => openRestaurantReviews(restaurant)}
                  >
                    <span>{restaurant.rating} ★</span>
                    {restaurant.reviewCount ? <small>({restaurant.reviewCount})</small> : null}
                  </button>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11, margin: "4px 0" }}>
                  <span style={{ fontWeight: 800, color: restaurant.isOpen === false ? "#dc2626" : "#15803d" }}>
                    {restaurant.isOpen === false ? "🔴 Closed" : "🟢 Open"}
                  </span>
                  <span className="muted">· {restaurant.deliveryTime || 30} mins · ₹{restaurant.costForTwo || 350} for two</span>
                  {restaurant.isPureVeg && <span style={{ color: "#15803d", fontWeight: 700 }}>· 🌱 Pure Veg</span>}
                  {restaurant.offerText && <span className="coupon-badge" style={{ padding: "1px 6px", fontSize: 10 }}>{restaurant.offerText}</span>}
                </div>
                <p>{restaurant.cuisines?.join(" • ")}</p>
                <div style={{ marginTop: 4, marginBottom: 8 }}>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', color: '#ea580c', fontSize: 12, fontWeight: 700, cursor: 'pointer', padding: 0 }}
                    onClick={() => {
                      setActiveMenuRestaurant(restaurant);
                      setMenuSearch("");
                      setMenuVegOnly(false);
                    }}
                  >
                    View Full Menu ({restaurant.menu?.length || 0} items) →
                  </button>
                </div>
                <div className="menu">
                  {restaurant.menu?.slice(0, 3).map((dish) => (
                    <button
                      className="dish"
                      key={dish._id}
                      disabled={dish.isAvailable === false || restaurant.isOpen === false}
                      style={dish.isAvailable === false ? { opacity: 0.5, cursor: "not-allowed" } : undefined}
                      onClick={() => addItem(restaurant, dish)}
                    >
                      <span>
                        <small style={{ marginRight: 4 }}>{dish.isVeg !== false ? "🟢" : "🔴"}</small>
                        {dish.name}
                        {dish.isBestseller && <small style={{ color: "#ea580c", marginLeft: 4 }}>★</small>}
                        <small>₹{dish.price}{dish.isAvailable === false ? " · Out of stock" : ""}</small>
                      </span>
                      <b>{dish.isAvailable === false ? "—" : "+"}</b>
                    </button>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </section>
      </main>

      <Suspense fallback={null}>
      <CartDrawer
        cartOpen={cartOpen}
        setCartOpen={setCartOpen}
        cart={cart}
        requestClearCart={requestClearCart}
        updateCartItemQty={updateCartItemQty}
        appliedCoupon={appliedCoupon}
        removeCoupon={removeCoupon}
        couponInput={couponInput}
        setCouponInput={setCouponInput}
        applyCoupon={applyCoupon}
        couponError={couponError}
        cookingInstructions={cookingInstructions}
        setCookingInstructions={setCookingInstructions}
        deliveryPreference={deliveryPreference}
        setDeliveryPreference={setDeliveryPreference}
        noCutlery={noCutlery}
        setNoCutlery={setNoCutlery}
        scheduledFor={scheduledFor}
        setScheduledFor={setScheduledFor}
        activeOffers={activeOffers}
        cartAds={brandAds.filter((a) => a.placement === "CART_UPSELL")}
        onAdClick={handleBrandAdClick}
        selectedAddress={selectedAddress}
        setSelectedAddress={setSelectedAddress}
        destinationCoords={destinationCoords}
        setDestinationCoords={setDestinationCoords}
        locatingCustomer={locatingCustomer}
        detectCustomerLocation={() => {
          if (!navigator.geolocation) {
            setNotice("Geolocation is not supported by your browser");
            return;
          }
          setLocatingCustomer(true);
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
              setDestinationCoords({
                latitude: Math.round(coords.latitude * 1e6) / 1e6,
                longitude: Math.round(coords.longitude * 1e6) / 1e6,
              });
              setLocatingCustomer(false);
              setNotice("📍 Exact GPS delivery pin attached for live rider ETA!");
            },
            (err) => {
              setLocatingCustomer(false);
              setNotice(err.message || "Could not get your GPS location");
            },
            { enableHighAccuracy: true, timeout: 10000 }
          );
        }}
        user={user}
        newAddressInput={newAddressInput}
        setNewAddressInput={setNewAddressInput}
        saveNewAddress={saveNewAddress}
        riderTip={riderTip}
        setRiderTip={setRiderTip}
        paymentMethod={paymentMethod}
        setPaymentMethod={setPaymentMethod}
        walletData={walletData}
        useWalletBalance={useWalletBalance}
        setUseWalletBalance={setUseWalletBalance}
        walletDeduction={walletDeduction}
        subtotal={subtotal}
        discount={discount}
        deliveryFee={deliveryFee}
        finalTotal={finalTotal}
        checkout={checkout}
        openAuthModal={() => {
          setCartOpen(false);
          setAuthMode("login");
          setAuthOpen(true);
        }}
      />

      <AuthModal
        authOpen={authOpen}
        setAuthOpen={setAuthOpen}
        authCategory={authCategory}
        setAuthCategory={setAuthCategory}
        authRole={authRole}
        setAuthRole={setAuthRole}
        authMode={authMode}
        setAuthMode={setAuthMode}
        authAdminType={authAdminType}
        setAuthAdminType={setAuthAdminType}
        rootAdminRegistered={rootAdminRegistered}
        login={login}
        api={api}
        setNotice={setNotice}
        liveStreamStatus={liveStreamStatus}
        reconnectLiveStream={reconnectLiveStream}
      />

      <AdminDashboard
        adminOpen={adminOpen}
        setAdminOpen={setAdminOpen}
        adminStreamStatus={adminStreamStatus === "live" ? "live" : liveStreamStatus}
        reconnectLiveStream={reconnectLiveStream}
        adminActiveTab={adminActiveTab}
        setAdminActiveTab={setAdminActiveTab}
        adminOrders={adminOrders}
        adminUsersList={adminUsersList}
        setAdminUsersList={setAdminUsersList}
        user={user}
        adminAdminsList={adminAdminsList}
        setAdminAdminsList={setAdminAdminsList}
        partnerApplications={partnerApplications}
        pendingKitchenOwners={pendingKitchenOwners}
        pendingKitchens={pendingKitchens}
        setAdminCouponsList={setAdminCouponsList}
        setAdminAnalytics={setAdminAnalytics}
        adminReviews={adminReviews}
        setAdminReviews={setAdminReviews}
        adminStreamError={adminStreamError}
        adminUserFilter={adminUserFilter}
        setAdminUserFilter={setAdminUserFilter}
        approveUser={approveUser}
        toggleUserStatus={toggleUserStatus}
        approveAdmin={approveAdmin}
        revokeAdmin={revokeAdmin}
        createAdmin={createAdmin}
        newAdminName={newAdminName}
        setNewAdminName={setNewAdminName}
        newAdminEmail={newAdminEmail}
        setNewAdminEmail={setNewAdminEmail}
        newAdminPhone={newAdminPhone}
        setNewAdminPhone={setNewAdminPhone}
        newAdminPassword={newAdminPassword}
        setNewAdminPassword={setNewAdminPassword}
        createRestaurant={createRestaurant}
        newKitchenName={newKitchenName}
        setNewKitchenName={setNewKitchenName}
        newKitchenCuisines={newKitchenCuisines}
        setNewKitchenCuisines={setNewKitchenCuisines}
        newKitchenTime={newKitchenTime}
        setNewKitchenTime={setNewKitchenTime}
        newKitchenCost={newKitchenCost}
        setNewKitchenCost={setNewKitchenCost}
        newKitchenLocation={newKitchenLocation}
        setNewKitchenLocation={setNewKitchenLocation}
        newKitchenImage={newKitchenImage}
        setNewKitchenImage={setNewKitchenImage}
        createDish={createDish}
        dishTargetRestaurantId={dishTargetRestaurantId}
        setDishTargetRestaurantId={setDishTargetRestaurantId}
        restaurants={restaurants}
        newDishName={newDishName}
        setNewDishName={setNewDishName}
        newDishPrice={newDishPrice}
        setNewDishPrice={setNewDishPrice}
        newDishCategory={newDishCategory}
        setNewDishCategory={setNewDishCategory}
        newDishIsVeg={newDishIsVeg}
        setNewDishIsVeg={setNewDishIsVeg}
        newDishIsBestseller={newDishIsBestseller}
        setNewDishIsBestseller={setNewDishIsBestseller}
        newDishDesc={newDishDesc}
        setNewDishDesc={setNewDishDesc}
        createCoupon={createCoupon}
        newCouponCode={newCouponCode}
        setNewCouponCode={setNewCouponCode}
        newCouponDiscount={newCouponDiscount}
        setNewCouponDiscount={setNewCouponDiscount}
        newCouponFreeDel={newCouponFreeDel}
        setNewCouponFreeDel={setNewCouponFreeDel}
        newCouponMaxDisc={newCouponMaxDisc}
        setNewCouponMaxDisc={setNewCouponMaxDisc}
        newCouponMinOrder={newCouponMinOrder}
        setNewCouponMinOrder={setNewCouponMinOrder}
        newCouponDesc={newCouponDesc}
        setNewCouponDesc={setNewCouponDesc}
        adminCouponsList={adminCouponsList}
        adminAnalytics={adminAnalytics}
        partnerApplicationsError={partnerApplicationsError}
        approvePartner={approvePartner}
        approveKitchenOwner={approveKitchenOwner}
        approveSubmittedKitchen={approveSubmittedKitchen}
        rejectSubmittedKitchen={rejectSubmittedKitchen}
        deleteCoupon={deleteCoupon}
        deleteRestaurant={deleteRestaurant}
        sendOrderToPartnerQueue={sendOrderToPartnerQueue}
        cancelAdminOrder={cancelAdminOrder}
        deleteAdminOrder={deleteAdminOrder}
        deleteAdminUser={deleteAdminUser}
        bulkDeleteAdminRecords={bulkDeleteAdminRecords}
        LiveDeliveryMap={LiveDeliveryMap}
        api={api}
        openRootMasterSuite={() => {
          setAdminOpen(false);
          setRootMasterOpen(true);
        }}
      />

      <CustomerOrdersModal
        customerOrdersOpen={customerOrdersOpen}
        setCustomerOrdersOpen={setCustomerOrdersOpen}
        customerOrdersError={customerOrdersError}
        customerOrders={customerOrders}
        cancelCustomerOrder={cancelCustomerOrder}
        reorderItems={reorderItems}
        setInvoiceOrder={setInvoiceOrder}
        setChatOrderCode={setChatOrderCode}
        reviewedOrders={reviewedOrders}
        setReviewModalOrder={setReviewModalOrder}
        setFoodRating={setFoodRating}
        setDeliveryRating={setDeliveryRating}
        setReviewComment={setReviewComment}
        LiveDeliveryMap={LiveDeliveryMap}
        liveStreamStatus={liveStreamStatus}
        reconnectLiveStream={reconnectLiveStream}
      />

      <DeliveryDashboard
        deliveryOpen={deliveryOpen}
        setDeliveryOpen={setDeliveryOpen}
        user={user}
        toggleRiderAvailability={toggleRiderAvailability}
        partnerOrdersError={partnerOrdersError}
        locationError={locationError}
        partnerOrders={partnerOrders}
        updateDeliveryStatus={updateDeliveryStatus}
        updateDeliveryMilestone={updateDeliveryMilestone}
        startLocationSharing={startLocationSharing}
        stopLocationSharing={stopLocationSharing}
        sharingOrderId={sharingOrderId}
        setChatOrderCode={setChatOrderCode}
        riderDeliveryOtp={riderDeliveryOtp}
        setRiderDeliveryOtp={setRiderDeliveryOtp}
        claimDeliveryOrder={claimDeliveryOrder}
        deliveryReviews={deliveryReviews}
        LiveDeliveryMap={LiveDeliveryMap}
        liveStreamStatus={liveStreamStatus}
        reconnectLiveStream={reconnectLiveStream}
      />

      {/* Standalone Order Tracker Modal by Code */}
      <OrderTrackerModal
        trackerOpen={trackerOpen}
        setTrackerOpen={setTrackerOpen}
        lookupTrackOrder={lookupTrackOrder}
        trackerCodeInput={trackerCodeInput}
        setTrackerCodeInput={setTrackerCodeInput}
        trackerConnecting={trackerConnecting}
        trackerError={trackerError}
        trackedOrder={trackedOrder}
        reviewedOrders={reviewedOrders}
        setReviewModalOrder={setReviewModalOrder}
        setFoodRating={setFoodRating}
        setDeliveryRating={setDeliveryRating}
        setReviewComment={setReviewComment}
        LiveDeliveryMap={LiveDeliveryMap}
        setNotice={setNotice}
        user={user}
        api={api}
        liveStreamStatus={liveStreamStatus}
        reconnectLiveStream={reconnectLiveStream}
        liveRefreshTick={liveRefreshTick}
        trackerAds={brandAds.filter((a) => a.placement === "TRACKER_JOURNEY")}
        onAdClick={handleBrandAdClick}
      />

      {/* Full Categorized Restaurant Menu Modal */}
      <MenuModal
        activeMenuRestaurant={activeMenuRestaurant}
        setActiveMenuRestaurant={setActiveMenuRestaurant}
        menuSearch={menuSearch}
        setMenuSearch={setMenuSearch}
        menuVegOnly={menuVegOnly}
        setMenuVegOnly={setMenuVegOnly}
        menuBestsellerOnly={menuBestsellerOnly}
        setMenuBestsellerOnly={setMenuBestsellerOnly}
        addItem={addItem}
        setNotice={setNotice}
        playOrderChime={playOrderChime}
      />
      {/* Kitchen Owner Portal Modal */}
      <KitchenPortal
        kitchenOpen={kitchenOpen}
        setKitchenOpen={setKitchenOpen}
        user={user}
        myKitchen={myKitchen}
        setMyKitchen={setMyKitchen}
        toggleKitchenDuty={toggleKitchenDuty}
        kitchenTab={kitchenTab}
        setKitchenTab={setKitchenTab}
        kitchenOrders={kitchenOrders}
        approveKitchenOrder={approveKitchenOrder}
        setChatOrderCode={setChatOrderCode}
        LiveDeliveryMap={LiveDeliveryMap}
        toggleDishStock={toggleDishStock}
        deleteKitchenDish={deleteKitchenDish}
        kitchenReviews={kitchenReviews}
        setKitchenReviews={setKitchenReviews}
        api={api}
        setNotice={setNotice}
        liveStreamStatus={liveStreamStatus}
        reconnectLiveStream={reconnectLiveStream}
      />

      {/* Invoice / Tax Receipt Modal */}
      <InvoiceModal
        invoiceOrder={invoiceOrder}
        setInvoiceOrder={setInvoiceOrder}
        user={user}
      />

      <ReviewModal
        reviewModalOrder={reviewModalOrder}
        setReviewModalOrder={setReviewModalOrder}
        submitOrderReview={submitOrderReview}
        foodRating={foodRating}
        setFoodRating={setFoodRating}
        deliveryRating={deliveryRating}
        setDeliveryRating={setDeliveryRating}
        reviewComment={reviewComment}
        setReviewComment={setReviewComment}
      />

      {/* Restaurant Reviews Viewer Modal */}
      <RestaurantReviewsModal
        viewingRestaurantReviews={viewingRestaurantReviews}
        setViewingRestaurantReviews={setViewingRestaurantReviews}
        reviewsLoading={reviewsLoading}
        restaurantReviewsList={restaurantReviewsList}
      />

      <RootAdminDashboard
        rootOpen={rootMasterOpen}
        setRootOpen={setRootMasterOpen}
        user={user}
        api={api}
        setNotice={setNotice}
        setConfirmDeleteModal={setConfirmDeleteModal}
        logout={logout}
        notificationsList={notificationsList}
        unreadNotificationCount={unreadNotificationCount}
        toggleNotificationsPanel={toggleNotificationsPanel}
        liveStreamStatus={liveStreamStatus}
        reconnectLiveStream={reconnectLiveStream}
        liveRefreshTick={liveRefreshTick}
        trackerAds={brandAds.filter((a) => a.placement === "TRACKER_JOURNEY")}
        onAdClick={handleBrandAdClick}
      />

      <SupportModal
        supportOpen={supportOpen}
        setSupportOpen={setSupportOpen}
        user={user}
        api={api}
        setNotice={setNotice}
        liveStreamStatus={liveStreamStatus}
        reconnectLiveStream={reconnectLiveStream}
      />

      <BrandAdModal
        open={brandAdModalOpen}
        setOpen={setBrandAdModalOpen}
        api={api}
        setNotice={setNotice}
        user={user}
      />

      {/* Swiggy/Zomato/Zepto-style Profile & Address Manager Modal */}
      <ProfileModal
        profileOpen={profileOpen}
        setProfileOpen={setProfileOpen}
        user={user}
        setUser={setUser}
        walletData={walletData}
        hasActiveTransaction={hasActiveTransaction}
        profileActiveTab={profileActiveTab}
        setProfileActiveTab={setProfileActiveTab}
        profileNameInput={profileNameInput}
        setProfileNameInput={setProfileNameInput}
        profilePhoneInput={profilePhoneInput}
        setProfilePhoneInput={setProfilePhoneInput}
        profileAvatarInput={profileAvatarInput}
        setProfileAvatarInput={setProfileAvatarInput}
        profileBioInput={profileBioInput}
        setProfileBioInput={setProfileBioInput}
        profileDietaryInput={profileDietaryInput}
        setProfileDietaryInput={setProfileDietaryInput}
        profileDobInput={profileDobInput}
        setProfileDobInput={setProfileDobInput}
        profileGenderInput={profileGenderInput}
        setProfileGenderInput={setProfileGenderInput}
        updateProfile={updateProfile}
        selectedAddress={selectedAddress}
        setSelectedAddress={setSelectedAddress}
        destinationCoords={destinationCoords}
        setDestinationCoords={setDestinationCoords}
        locatingCustomer={locatingCustomer}
        detectCustomerLocation={() => {
          if (!navigator.geolocation) {
            setNotice("Geolocation is not supported by your browser");
            return;
          }
          setLocatingCustomer(true);
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => {
              setDestinationCoords({
                latitude: Math.round(coords.latitude * 1e6) / 1e6,
                longitude: Math.round(coords.longitude * 1e6) / 1e6,
              });
              setLocatingCustomer(false);
              setNotice("📍 Exact GPS delivery pin attached for live rider ETA!");
            },
            (err) => {
              setLocatingCustomer(false);
              setNotice(err.message || "Could not get your GPS location");
            },
            { enableHighAccuracy: true, timeout: 10000 }
          );
        }}
        setNotice={setNotice}
        editingAddrId={editingAddrId}
        setEditingAddrId={setEditingAddrId}
        editAddrLabel={editAddrLabel}
        setEditAddrLabel={setEditAddrLabel}
        editAddrText={editAddrText}
        setEditAddrText={setEditAddrText}
        saveEditedAddress={saveEditedAddress}
        deleteProfileAddress={deleteProfileAddress}
        profileAddrLabel={profileAddrLabel}
        setProfileAddrLabel={setProfileAddrLabel}
        profileAddrText={profileAddrText}
        setProfileAddrText={setProfileAddrText}
        addProfileAddress={addProfileAddress}
        api={api}
        requestPushSubscription={requestPushSubscription}
      />
      {/* Chat Modal */}
        {chatOrderCode && (
          <div className="modal-backdrop" onMouseDown={() => setChatOrderCode(null)}>
            <div className="modal" onMouseDown={e => e.stopPropagation()}>
              <button className="close" onClick={() => setChatOrderCode(null)}>×</button>
              <h3>Live Chat – Order {chatOrderCode}</h3>
              <div className="chat-messages" style={{maxHeight: '300px', overflowY: 'auto', marginBottom: '12px'}}>
                {chatMessages.map((msg, idx) => (
                  <div key={idx} className={`chat-bubble ${msg.sender === 'me' ? 'outgoing' : 'incoming'}`}>
                    <strong>{msg.sender}:</strong> {msg.message}
                  </div>
                ))}
              </div>
              <div style={{display: 'flex', gap: 8}}>
                <input
                  type="text"
                  placeholder="Type a message…"
                  value={chatInput}
                  onChange={e => setChatInput(e.target.value)}
                  onKeyDown={e => {if (e.key === 'Enter') sendChatMessage();}}
                />
                <button type="button" onClick={sendChatMessage}>Send</button>
              </div>
            </div>
          </div>
        )}

      </Suspense>

      {/* Swiggy/Zomato style Floating Cart Pill for Mobile */}
        {cart.length > 0 && !cartOpen && (
          <div className="mobile-floating-cart-pill" onClick={() => setCartOpen(true)}>
            <div className="mobile-floating-cart-info">
              <span className="cart-pill-qty">{cart.reduce((sum, item) => sum + item.qty, 0)} {cart.reduce((sum, item) => sum + item.qty, 0) === 1 ? "ITEM" : "ITEMS"}</span>
              <span className="cart-pill-divider">·</span>
              <span className="cart-pill-total">₹{finalTotal}</span>
            </div>
            <div className="mobile-floating-cart-btn">
              <span>View Cart</span>
              <span className="cart-pill-arrow">🛒 →</span>
            </div>
          </div>
        )}

        {/* Mobile Bottom Navigation Bar (Visible on <= 768px screens) */}
        <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
          <button
            type="button"
            className={`mobile-nav-item ${!trackerOpen && !cartOpen && !profileOpen && !customerOrdersOpen && !deliveryOpen && !kitchenOpen && !adminOpen ? "active" : ""}`}
            onClick={() => {
              setTrackerOpen(false);
              setCartOpen(false);
              setProfileOpen(false);
              setAccountOpen(false);
              setCustomerOrdersOpen(false);
              setDeliveryOpen(false);
              setKitchenOpen(false);
              setAdminOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <span className="mobile-nav-icon">🏠</span>
            <span className="mobile-nav-label">Explore</span>
          </button>

          <button
            type="button"
            className={`mobile-nav-item ${globalVegOnly ? "active veg-active" : ""}`}
            onClick={() => setGlobalVegOnly(!globalVegOnly)}
          >
            <span className="mobile-nav-icon">🌱</span>
            <span className="mobile-nav-label">{globalVegOnly ? "Pure Veg" : "Veg Mode"}</span>
          </button>

          <button
            type="button"
            className={`mobile-nav-item ${trackerOpen ? "active" : ""}`}
            onClick={() => {
              setTrackerOpen(true);
              setCartOpen(false);
              setProfileOpen(false);
            }}
          >
            <span className="mobile-nav-icon">🛵</span>
            <span className="mobile-nav-label">Track</span>
          </button>

          <button
            type="button"
            className={`mobile-nav-item ${cartOpen ? "active" : ""}`}
            onClick={() => {
              setCartOpen(true);
              setTrackerOpen(false);
              setProfileOpen(false);
            }}
          >
            <span className="mobile-nav-icon-wrapper">
              <span className="mobile-nav-icon">🛒</span>
              {cart.reduce((sum, item) => sum + item.qty, 0) > 0 && (
                <span className="mobile-nav-badge">
                  {cart.reduce((sum, item) => sum + item.qty, 0)}
                </span>
              )}
            </span>
            <span className="mobile-nav-label">Cart</span>
          </button>

          <button
            type="button"
            className={`mobile-nav-item ${(profileOpen || accountOpen) ? "active" : ""}`}
            onClick={() => {
              if (!user) {
                setAuthOpen(true);
              } else {
                setProfileNameInput(user.name || "");
                setProfilePhoneInput(user.phone || "");
                setProfileAvatarInput(user.avatar || "");
                setProfileBioInput(user.bio || "");
                setProfileDietaryInput(user.dietaryPreference || "all");
                setProfileDobInput(user.dateOfBirth || "");
                setProfileGenderInput(user.gender || "prefer_not_to_say");
                setProfileActiveTab("overview");
                setProfileOpen(true);
              }
            }}
          >
            <span className="mobile-nav-icon">
              {user?.avatar ? (
                <img src={user.avatar} alt="" className="mobile-nav-avatar" />
              ) : (
                "👤"
              )}
            </span>
            <span className="mobile-nav-label">{user ? (user.name ? user.name.split(" ")[0] : "Profile") : "Sign In"}</span>
          </button>
        </nav>

        {confirmDeleteModal && (
          <div
            className="modal-backdrop confirm-delete-backdrop"
            onMouseDown={() => !confirmBusy && setConfirmDeleteModal(null)}
          >
            <div
              className="modal confirm-delete-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-delete-title"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="confirm-delete-header">
                <span className="confirm-delete-icon" aria-hidden="true">🗑️</span>
                <div>
                  <h3 id="confirm-delete-title">{confirmDeleteModal.title}</h3>
                  <p className="muted" style={{ margin: "6px 0 0", fontSize: 14 }}>
                    {confirmDeleteModal.message}
                  </p>
                </div>
              </div>
              <div className="confirm-delete-actions">
                <button
                  type="button"
                  className="ghost-btn"
                  disabled={confirmBusy}
                  onClick={() => setConfirmDeleteModal(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="danger-confirm-btn"
                  disabled={confirmBusy}
                  onClick={async () => {
                    setConfirmBusy(true);
                    try {
                      await confirmDeleteModal.onConfirm();
                      setConfirmDeleteModal(null);
                    } catch (err) {
                      setNotice(err.message || "Action failed");
                    } finally {
                      setConfirmBusy(false);
                    }
                  }}
                >
                  {confirmBusy ? "Deleting..." : (confirmDeleteModal.confirmLabel || "Delete")}
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode><App /></React.StrictMode>
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/service-worker.js").catch(() => {});
  });
}
