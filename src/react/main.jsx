import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import AuthModal from "./components/AuthModal";
import AdminDashboard from "./components/AdminDashboard";
import DeliveryDashboard from "./components/DeliveryDashboard";
import KitchenPortal from "./components/KitchenPortal";
import ProfileModal from "./components/ProfileModal";

// Web Audio synthesizer chime for status updates & notifications
function playOrderChime() {
  try {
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

  // Base destination coords (Indirapuram, Ghaziabad hub reference: 28.6327° N, 77.3653° E)
  const destLat = 28.6327;
  const destLon = 77.3653;
  const distanceKm = calculateHaversineDistance(latitude, longitude, destLat, destLon);
  const estMins = Math.max(3, Math.round(distanceKm * 3.5)); // estimated bike transit time

  const offset = 0.006;
  const bounds = [
    longitude - offset,
    latitude - offset,
    longitude + offset,
    latitude + offset,
  ].join("%2C");
  const mapUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${bounds}&layer=mapnik&marker=${latitude}%2C${longitude}`;
  const mapLink = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=15/${latitude}/${longitude}`;
  const updatedAt = location.updatedAt
    ? new Date(location.updatedAt).toLocaleTimeString()
    : "recently";

  return (
    <div className="delivery-location">
      <div className="rider-eta-banner">
        <span>🛵 Rider is <b>{distanceKm.toFixed(1)} km</b> away</span>
        <span>Estimated arrival: <b>~{estMins} mins</b></span>
      </div>
      <iframe title={`Delivery partner location for ${order.orderCode}`} src={mapUrl} loading="lazy" />
      <p>Last GPS update: {updatedAt} · <a href={mapLink} target="_blank" rel="noreferrer">Open map</a></p>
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
  const [notice, setNotice] = useState("");
  const [sortBy, setSortBy] = useState("recommended");
  const [cookingInstructions, setCookingInstructions] = useState("");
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
    if (!adminOpen || user?.role !== "admin") {
      setAdminStreamStatus("offline");
      return;
    }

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
              } else if (event.type === "order" && event.order?._id) {
                setAdminOrders((current) => {
                  const existingIndex = current.findIndex(
                    (order) => String(order._id) === String(event.order._id),
                  );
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

  async function applyCoupon() {
    if (!couponInput.trim()) return;
    setCouponError("");
    try {
      const result = await api("/api/coupons/validate", {
        method: "POST",
        body: JSON.stringify({
          code: couponInput.trim().toUpperCase(),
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
    setCart((current) => {
      const existing = current.find((item) => item._id === dish._id);
      if (existing) {
        return current.map((item) =>
          item._id === dish._id ? { ...item, qty: item.qty + 1 } : item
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
    if (!cart.length || isCheckingOutRef.current) return;
    isCheckingOutRef.current = true;
    try {
      const restaurantId = cart[0].restaurantId;
      const order = await api("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          restaurantId,
          items: cart.map((item) => ({ menuItemId: item._id, qty: item.qty })),
          couponCode: appliedCoupon?.code || undefined,
          tip: riderTip,
          paymentMethod,
          walletAmountToUse: useWalletBalance && walletDeduction > 0 ? walletDeduction : undefined,
          customerName: user?.name || "React Customer",
          customerPhone: user?.phone || "9876543210",
          deliveryAddress: selectedAddress,
          cookingInstructions: cookingInstructions.trim() || undefined,
        }),
      });
      setCookingInstructions("");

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
    setAccountOpen(false);
    setAdminOpen(false);
    setDeliveryOpen(false);
    setCustomerOrdersOpen(false);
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
          if (Date.now() - lastLocationSentAt.current < 10000) return;
          lastLocationSentAt.current = Date.now();
          try {
            const updated = await api(`/api/delivery/orders/${order._id}/location`, {
              method: "PATCH",
              body: JSON.stringify({
                latitude: coords.latitude,
                longitude: coords.longitude,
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

  async function cancelCustomerOrder(order) {
    if (!window.confirm(`Are you sure you want to cancel order ${order.orderCode}?`)) return;
    try {
      const res = await api(`/api/orders/${order.orderCode}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Customer cancelled from orders modal" })
      });
      setCustomerOrders((current) =>
        current.map((item) => String(item._id) === String(order._id) ? res.order : item)
      );
      setNotice(`Order ${order.orderCode} has been cancelled.`);
    } catch (err) {
      setNotice(err.message || "Failed to cancel order");
    }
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
      if (status === "DELIVERED" && sharingOrderId === String(order._id)) {
        await stopLocationSharing(false);
      }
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
        <input
          className="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search biryani, thali, pizza..."
        />
        <div className="actions">
          <button
            type="button"
            className={`veg-mode-toggle desktop-only ${globalVegOnly ? "active" : ""}`}
            onClick={() => setGlobalVegOnly(!globalVegOnly)}
            title="Toggle Pure Vegetarian Kitchens & Items"
          >
            <span className="veg-icon">🌱</span>
            <span>{globalVegOnly ? "Veg Only ON" : "Veg Only"}</span>
          </button>
          <button type="button" className="desktop-only" onClick={() => setTrackerOpen(true)}>
            Track Order
          </button>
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

        <section className="grid">
          {restaurants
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
            })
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
                      onClick={() => addItem(restaurant, dish)}
                    >
                      <span>{dish.name}<small>₹{dish.price}</small></span>
                      <b>+</b>
                    </button>
                  ))}
                </div>
              </div>
            </article>
          ))}
        </section>
      </main>

      {cartOpen && (
        <aside className="drawer">
          <button className="close" onClick={() => setCartOpen(false)}>×</button>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Your cart</h2>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={requestClearCart}
                style={{ background: "none", border: "none", color: "#ef4444", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
              >
                Clear Cart
              </button>
            )}

        
          </div>
          {cart.length === 0 ? (
            <p className="muted" style={{ padding: "40px 0", textAlign: "center" }}>Your cart is empty.</p>
          ) : (
            cart.map((item) => (
              <div className="cart-row" key={item._id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <span style={{ display: "block", fontWeight: 700 }}>{item.name}</span>
                  <small style={{ color: "#64748b" }}>₹{item.price} each</small>
                </div>
                <div className="cart-row-controls">
                  <button
                    type="button"
                    className="cart-qty-btn"
                    onClick={() => updateCartItemQty(item._id, -1)}
                  >
                    -
                  </button>
                  <span className="cart-qty-count">{item.qty}</span>
                  <button
                    type="button"
                    className="cart-qty-btn"
                    onClick={() => updateCartItemQty(item._id, 1)}
                  >
                    +
                  </button>
                  <b style={{ minWidth: 50, textAlign: "right" }}>₹{item.price * item.qty}</b>
                </div>
              </div>
            ))
          )}

        

          {/* Promo code input & applied pill */}
          {appliedCoupon ? (
            <div className="applied-coupon-pill">
              <span>🎟️ <b>{appliedCoupon.code}</b> applied ({appliedCoupon.description})</span>
              <button type="button" onClick={removeCoupon}>×</button>
            </div>
          ) : (
            <div className="coupon-input-box">
              <input
                type="text"
                placeholder="PROMO CODE (e.g. TRUE50)"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
              />
              <button type="button" onClick={applyCoupon}>Apply</button>
            </div>
          )}

        
          {couponError && <p className="admin-stream-error" style={{ margin: "4px 0" }}>{couponError}</p>}

          {/* Cooking / Delivery Instructions */}
          <div className="cart-section-title">Cooking &amp; Delivery Instructions (Optional)</div>
          <input
            type="text"
            maxLength={200}
            placeholder="e.g. Less spicy, leave at door, no cutlery…"
            value={cookingInstructions}
            onChange={(e) => setCookingInstructions(e.target.value)}
            style={{ width: "100%", padding: "9px 12px", borderRadius: 10, border: "1px solid #cbd5e1", marginBottom: 12, fontSize: 13 }}
          />

          {/* Delivery Address Selector */}
          <div className="cart-section-title">Delivery Address</div>
          <div className="address-selector-box">
            <select
              className="address-select-dropdown"
              value={selectedAddress}
              onChange={(e) => setSelectedAddress(e.target.value)}
            >
              <option value="Indirapuram, Ghaziabad">Indirapuram, Ghaziabad (Default)</option>
              {(user?.addresses || []).map((addr, idx) => (
                <option key={idx} value={addr.address}>
                  {addr.label}: {addr.address}
                </option>
              ))}
            </select>
            {user && (
              <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                <input
                  type="text"
                  placeholder="+ Add new address…"
                  value={newAddressInput}
                  onChange={(e) => setNewAddressInput(e.target.value)}
                  style={{ flex: 1, padding: "4px 8px", fontSize: 11, border: "1px solid #cbd5e1", borderRadius: 8 }}
                />
                <button
                  type="button"
                  onClick={saveNewAddress}
                  style={{ background: "#475569", color: "#fff", border: "none", borderRadius: 8, padding: "4px 8px", fontSize: 11, cursor: "pointer" }}
                >
                  Save
                </button>
              </div>
            )}

        
          </div>

          {/* Rider Tip Selector */}
          <div className="cart-section-title">Rider Tip (100% goes to rider)</div>
          <div className="tip-selector-row">
            {[0, 20, 30, 50].map((amount) => (
              <button
                type="button"
                key={amount}
                className={`tip-pill ${riderTip === amount ? "active" : ""}`}
                onClick={() => setRiderTip(amount)}
              >
                {amount === 0 ? "None" : `₹${amount}`}
              </button>
            ))}
          </div>

          {/* Payment Method Selector */}
          <div className="cart-section-title">Payment Method</div>
          <div className="payment-selector-row">
            <button
              type="button"
              className={`payment-option-btn ${paymentMethod === "COD" ? "active" : ""}`}
              onClick={() => setPaymentMethod("COD")}
            >
              💵 Cash on Delivery
            </button>
            <button
              type="button"
              className={`payment-option-btn ${paymentMethod === "RAZORPAY" ? "active" : ""}`}
              onClick={() => setPaymentMethod("RAZORPAY")}
            >
              💳 UPI / Online (Razorpay)
            </button>
          </div>

          {/* Wallet Split-Pay Checkbox */}
          {user && (user.walletBalance || walletData.balance || 0) > 0 && (
            <div className="wallet-checkout-box" style={{ margin: "10px 0", padding: "10px 12px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 12 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: "#166534" }}>
                <input
                  type="checkbox"
                  checked={useWalletBalance}
                  onChange={(e) => setUseWalletBalance(e.target.checked)}
                />
                <span>Use Wallet Balance (Available: ₹{user.walletBalance || walletData.balance})</span>
              </label>
              {useWalletBalance && (
                <div style={{ fontSize: 11, color: "#15803d", marginTop: 4 }}>
                  ₹{walletDeduction} will be deducted from your wallet.
                </div>
              )}

        
            </div>
          )}

        
          <div style={{ fontSize: 11, color: "#047857", background: "#ecfdf5", padding: "6px 10px", borderRadius: 8, margin: "8px 0" }}>
            🎉 <b>5% Cashback</b> (approx ₹{Math.max(1, Math.round(subtotal * 0.05))}) will be credited to your wallet upon delivery!
          </div>

          <div className="cart-summary" style={{ fontSize: 13, borderTop: "1px solid #e2e8f0", paddingTop: 8, marginTop: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0" }}>
              <span>Item Total</span><span>₹{subtotal}</span>
            </div>
            {discount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", color: "#059669", fontWeight: 700 }}>
                <span>Discount</span><span>-₹{discount}</span>
              </div>
            )}

        
            <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0" }}>
              <span>Delivery Fee</span><span>{deliveryFee === 0 ? "FREE" : `₹${deliveryFee}`}</span>
            </div>
            {riderTip > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", color: "#ea580c" }}>
                <span>Rider Tip</span><span>₹{riderTip}</span>
              </div>
            )}

        
            {useWalletBalance && walletDeduction > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", color: "#16a34a", fontWeight: 700 }}>
                <span>Wallet Balance Applied</span><span>-₹{walletDeduction}</span>
              </div>
            )}

        
          </div>

          <div className="total"><span>To Pay</span><b>₹{finalTotal}</b></div>
          <button className="checkout" onClick={checkout}>
            {paymentMethod === "RAZORPAY" ? `Pay ₹${finalTotal} with Razorpay` : `Place COD Order (₹${finalTotal})`}
          </button>
        </aside>
      )}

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
      />

      <AdminDashboard
        adminOpen={adminOpen}
        setAdminOpen={setAdminOpen}
        adminStreamStatus={adminStreamStatus}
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
        LiveDeliveryMap={LiveDeliveryMap}
        api={api}
      />

      {customerOrdersOpen && (
        <div className="modal-backdrop" onMouseDown={() => setCustomerOrdersOpen(false)}>
          <section className="admin-modal tracking-modal" onMouseDown={(event) => event.stopPropagation()}>
            <div className="admin-dashboard-heading">
              <div>
                <h2>My orders</h2>
                <p className="muted">Live order and delivery partner updates</p>
              </div>
              <button type="button" className="close" onClick={() => setCustomerOrdersOpen(false)}>×</button>
            </div>
            {customerOrdersError && <p className="admin-stream-error" role="alert">{customerOrdersError}</p>}
            {customerOrders.length === 0 ? <p className="muted">No orders found.</p> : (
              <div className="admin-order-list">
                {customerOrders.map((order) => (
                  <article className="admin-order" key={order._id}>
                    <div>
                      <strong>{order.orderCode}</strong>
                      <span className={`order-status ${String(order.status).toLowerCase()}`}>{order.status}</span>
                    </div>
                    <p><b>Restaurant:</b> {order.restaurantName}</p>
                    <p><b>Address:</b> {order.deliveryAddress}</p>
                    <p><b>Delivery partner:</b> {order.assignedPartnerName || "Waiting for a partner"}</p>
                    {order.deliveryOtp && order.status !== "DELIVERED" && order.status !== "CANCELLED" && (
                      <p style={{ margin: "4px 0", fontSize: 13, color: "#047857" }}>
                        <b>Delivery OTP:</b> <span className="coupon-badge" style={{ background: "#d1fae5", color: "#065f46", borderColor: "#a7f3d0" }}>{order.deliveryOtp}</span> (Share with delivery partner upon arrival)
                      </p>
                    )}

        
                    {order.status === "CANCELLED" && (
                      <p style={{ margin: "4px 0", fontSize: 13, color: "#dc2626" }}>
                        <b>Cancelled:</b> {order.cancellationReason || "Order was cancelled"} {order.paymentStatus === "REFUNDED" ? "(Refund Initiated)" : ""}
                      </p>
                    )}

        
                    <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                      {["CONFIRMED", "PREPARING"].includes(order.status) && (
                        <button
                          type="button"
                          className="partner-action secondary"
                          style={{ color: "#dc2626", borderColor: "#fca5a5" }}
                          onClick={() => cancelCustomerOrder(order)}
                        >
                          ✕ Cancel Order
                        </button>
                      )}

        
                      <button
                        type="button"
                        className="partner-action secondary"
                        onClick={() => reorderItems(order)}
                      >
                        ↻ Reorder Items
                      </button>
                      <button
                        type="button"
                        className="partner-action secondary"
                        onClick={() => setInvoiceOrder(order)}
                      >
                        📄 Receipt / Invoice
                      </button>
                      {["PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].includes(order.status) && (
                        <button
                          type="button"
                          className="partner-action secondary chat-btn"
                          onClick={() => setChatOrderCode(order.orderCode)}
                        >
                          💬 Live Chat
                        </button>
                      )}

        
                      {order.status === "DELIVERED" && !reviewedOrders.has(order.orderCode) && (
                        <button
                          type="button"
                          className="partner-action"
                          onClick={() => {
                            setReviewModalOrder(order);
                            setFoodRating(5);
                            setDeliveryRating(5);
                            setReviewComment("");
                          }}
                        >
                          Rate & Review
                        </button>
                      )}

        
                    </div>
                    {order.status === "DELIVERED" && reviewedOrders.has(order.orderCode) && (
                      <p className="muted" style={{ marginTop: 4 }}>✓ You reviewed this order</p>
                    )}

        
                    {order.assignedPartnerId && <LiveDeliveryMap order={order} />}
                  </article>
                ))}
              </div>
            )}

        
          </section>
        </div>
      )}

      <DeliveryDashboard
        deliveryOpen={deliveryOpen}
        setDeliveryOpen={setDeliveryOpen}
        user={user}
        toggleRiderAvailability={toggleRiderAvailability}
        partnerOrdersError={partnerOrdersError}
        locationError={locationError}
        partnerOrders={partnerOrders}
        updateDeliveryStatus={updateDeliveryStatus}
        startLocationSharing={startLocationSharing}
        stopLocationSharing={stopLocationSharing}
        sharingOrderId={sharingOrderId}
        setChatOrderCode={setChatOrderCode}
        riderDeliveryOtp={riderDeliveryOtp}
        setRiderDeliveryOtp={setRiderDeliveryOtp}
        claimDeliveryOrder={claimDeliveryOrder}
        deliveryReviews={deliveryReviews}
        LiveDeliveryMap={LiveDeliveryMap}
      />

      {/* Standalone Order Tracker Modal by Code */}
      {trackerOpen && (
        <div className="modal-backdrop" onMouseDown={() => setTrackerOpen(false)}>
          <section className="modal" style={{ maxWidth: 500 }} onMouseDown={(e) => e.stopPropagation()}>
            <button type="button" className="close" onClick={() => setTrackerOpen(false)}>×</button>
            <h2>Live Order Tracker</h2>
            <p className="muted">Track live preparation, rider assignment, and GPS progress</p>

            <form onSubmit={lookupTrackOrder} style={{ display: "flex", gap: 8, margin: "14px 0" }}>
              <input
                type="text"
                placeholder="Enter order code (e.g. TH-ABC123)"
                value={trackerCodeInput}
                onChange={(e) => setTrackerCodeInput(e.target.value)}
                style={{ flex: 1, textTransform: "uppercase", padding: "8px 12px", border: "1px solid #cbd5e1", borderRadius: 10, fontSize: 13 }}
                required
              />
              <button type="submit" className="partner-action" disabled={trackerConnecting}>
                {trackerConnecting ? "Tracking…" : "Track"}
              </button>
            </form>

            {trackerError && <p className="admin-stream-error">{trackerError}</p>}

            {trackedOrder && (
              <div style={{ marginTop: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong>{trackedOrder.orderCode}</strong>
                  <span className={`order-status ${String(trackedOrder.status).toLowerCase()}`}>
                    {trackedOrder.status}
                  </span>
                </div>

                {/* Progress Stepper */}
                <div className="stepper-container">
                  {["CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"].map((st, idx) => {
                    const statuses = ["CONFIRMED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
                    const currentIdx = statuses.indexOf(trackedOrder.status);
                    const isCompleted = currentIdx >= idx;
                    const isActive = currentIdx === idx;
                    return (
                      <div key={st} className={`step-node ${isCompleted ? "completed" : ""} ${isActive ? "active" : ""}`}>
                        <div className="step-circle">{idx + 1}</div>
                        <span>{st.replace(/_/g, " ")}</span>
                      </div>
                    );
                  })}
                </div>

                <div style={{ background: "#f8fafc", padding: 12, borderRadius: 12, fontSize: 13, border: "1px solid #f1f5f9" }}>
                  <p style={{ margin: "4px 0" }}><b>Kitchen:</b> {trackedOrder.restaurantName}</p>
                  <p style={{ margin: "4px 0" }}><b>Rider:</b> {trackedOrder.assignedPartnerName || "Assigning rider…"}</p>
                  <p style={{ margin: "4px 0" }}><b>Items:</b> {(trackedOrder.items || []).map((i) => `${i.name} ×${i.qty}`).join(", ")}</p>
                  <p style={{ margin: "4px 0" }}><b>Amount:</b> ₹{trackedOrder.grandTotal} ({trackedOrder.paymentStatus})</p>
                  {trackedOrder.deliveryOtp && trackedOrder.status !== "DELIVERED" && trackedOrder.status !== "CANCELLED" && (
                    <p style={{ margin: "4px 0", color: "#047857" }}>
                      <b>Delivery Verification OTP:</b> <span className="coupon-badge" style={{ background: "#d1fae5", color: "#065f46", borderColor: "#a7f3d0" }}>{trackedOrder.deliveryOtp}</span>
                    </p>
                  )}

                  {trackedOrder.status === "DELIVERED" && (
                    <div style={{ marginTop: 10, padding: "10px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10 }}>
                      <p style={{ margin: "0 0 8px", color: "#15803d", fontWeight: 700 }}>
                        🎉 Order has been delivered! How was your experience?
                      </p>
                      {!reviewedOrders.has(trackedOrder.orderCode) ? (
                        <button
                          type="button"
                          className="partner-action"
                          style={{ padding: "8px 18px", fontSize: 13 }}
                          onClick={() => {
                            setReviewModalOrder(trackedOrder);
                            setFoodRating(5);
                            setDeliveryRating(5);
                            setReviewComment("");
                          }}
                        >
                          ⭐ Rate Food & Delivery Rider
                        </button>
                      ) : (
                        <span style={{ fontSize: 12, color: "#16a34a", fontWeight: 600 }}>
                          ✓ Thank you! You have reviewed this order.
                        </span>
                      )}
                    </div>
                  )}

                  {trackedOrder.status === "CANCELLED" && (
                    <p style={{ margin: "4px 0", color: "#dc2626" }}>
                      <b>Status:</b> Cancelled ({trackedOrder.cancellationReason || "No reason specified"})
                    </p>
                  )}
                </div>

                {trackedOrder.deliveryLocation && (
                  <div style={{ marginTop: 12 }}>
                    <p style={{ fontSize: 12, fontWeight: 700, margin: "6px 0", color: "#ea580c" }}>
                      🛵 Rider is on the way (Live GPS)
                    </p>
                    <LiveDeliveryMap order={trackedOrder} />
                  </div>
                )}

        
              </div>
            )}

        
          </section>
        </div>
      )}

      {/* Full Categorized Restaurant Menu Modal */}
      {activeMenuRestaurant && (
        <div className="modal-backdrop" onMouseDown={() => setActiveMenuRestaurant(null)}>
          <section
            className="modal menu-modal-container"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="menu-header-bar">
              <div>
                <h2>{activeMenuRestaurant.name}</h2>
                <p className="muted">
                  {activeMenuRestaurant.cuisines?.join(" • ")} · {activeMenuRestaurant.deliveryTime} mins · ₹{activeMenuRestaurant.costForTwo} for two
                </p>
              </div>
              <button type="button" className="close" onClick={() => setActiveMenuRestaurant(null)}>×</button>
            </div>

            <div className="menu-controls-row">
              <input
                className="menu-search-input"
                placeholder="Search dish in menu…"
                value={menuSearch}
                onChange={(e) => setMenuSearch(e.target.value)}
              />
              <button
                type="button"
                className={`veg-filter-pill ${menuVegOnly ? "active" : ""}`}
                onClick={() => setMenuVegOnly((v) => !v)}
              >
                🌱 Veg Only
              </button>
              <button
                type="button"
                className={`veg-filter-pill ${menuBestsellerOnly ? "active" : ""}`}
                onClick={() => setMenuBestsellerOnly((b) => !b)}
              >
                ★ Bestsellers
              </button>
            </div>

            <div className="menu-categories-scroll">
              {(() => {
                const filteredDishes = (activeMenuRestaurant.menu || []).filter((d) => {
                  if (menuVegOnly && !d.isVeg) return false;
                  if (menuBestsellerOnly && !d.isBestseller) return false;
                  if (menuSearch && !d.name.toLowerCase().includes(menuSearch.toLowerCase())) return false;
                  return true;
                });

                if (filteredDishes.length === 0) {
                  return <p className="muted" style={{ padding: "30px 0", textAlign: "center" }}>No items match your filter.</p>;
                }

                // Group by category
                const groups = {};
                for (const dish of filteredDishes) {
                  const cat = dish.category || "Main Menu";
                  if (!groups[cat]) groups[cat] = [];
                  groups[cat].push(dish);
                }

                return Object.entries(groups).map(([cat, dishes]) => (
                  <div className="menu-category-section" key={cat}>
                    <h3 className="menu-category-title">{cat} ({dishes.length})</h3>
                    <div className="menu-items-list">
                      {dishes.map((dish) => (
                        <div className="menu-full-item" key={dish._id}>
                          <div className="menu-full-item-info">
                            <div className="menu-full-item-name">
                              <span className={dish.isVeg ? "badge-veg" : "badge-nonveg"}>
                                {dish.isVeg ? "🟢" : "🔴"}
                              </span>
                              <span>{dish.name}</span>
                              {dish.isBestseller && <span className="badge-bestseller">★ BESTSELLER</span>}
                            </div>
                            <div className="menu-full-item-price">₹{dish.price}</div>
                            {dish.description && <p className="menu-full-item-desc">{dish.description}</p>}
                          </div>
                          <button
                            type="button"
                            className="partner-action"
                            style={{ padding: "6px 14px", fontSize: 13, alignSelf: "center" }}
                            onClick={() => {
                              addItem(activeMenuRestaurant, dish);
                              setNotice(`Added ${dish.name} to cart`);
                              playOrderChime();
                            }}
                          >
                            + ADD
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                ));
              })()}
            </div>
          </section>
        </div>
      )}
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
      />

      {/* Invoice / Tax Receipt Modal */}
      {invoiceOrder && (
        <div className="modal-backdrop" onMouseDown={() => setInvoiceOrder(null)}>
          <section
            className="invoice-modal"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="no-print" style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="close" onClick={() => setInvoiceOrder(null)}>×</button>
            </div>
            <div className="invoice-header">
              <div className="invoice-brand">True<span>Homes</span></div>
              <p style={{ fontSize: 13, fontWeight: 700, margin: "2px 0", color: "#1e293b" }}>Tax Invoice / Order Receipt</p>
              <div className="invoice-meta">
                <span>Order: <b>{invoiceOrder.orderCode}</b></span> · <span>Date: {new Date(invoiceOrder.createdAt || Date.now()).toLocaleDateString()}</span>
              </div>
            </div>

            <div style={{ fontSize: 11, color: "#64748b", margin: "8px 0" }}>
              <div><b>Kitchen:</b> {invoiceOrder.restaurantName}</div>
              <div><b>Delivered to:</b> {invoiceOrder.customerName || user?.name} · {invoiceOrder.deliveryAddress}</div>
              <div><b>Payment:</b> {invoiceOrder.paymentMethod} ({invoiceOrder.paymentStatus})</div>
            </div>

            <table className="invoice-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th style={{ textAlign: "center" }}>Qty</th>
                  <th style={{ textAlign: "right" }}>Price</th>
                </tr>
              </thead>
              <tbody>
                {(invoiceOrder.items || []).map((it, idx) => (
                  <tr key={idx}>
                    <td>{it.name}</td>
                    <td style={{ textAlign: "center" }}>{it.qty}</td>
                    <td style={{ textAlign: "right" }}>₹{(it.unitPrice || 0) * (it.qty || 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div style={{ marginTop: 12 }}>
              <div className="invoice-breakdown-row">
                <span>Items Subtotal</span>
                <span>₹{invoiceOrder.itemTotal || invoiceOrder.grandTotal}</span>
              </div>
              {invoiceOrder.discount > 0 && (
                <div className="invoice-breakdown-row" style={{ color: "#059669" }}>
                  <span>Discount</span>
                  <span>-₹{invoiceOrder.discount}</span>
                </div>
              )}

        
              <div className="invoice-breakdown-row">
                <span>Delivery Fee</span>
                <span>₹{invoiceOrder.deliveryFee || 0}</span>
              </div>
              <div className="invoice-breakdown-row">
                <span>GST (5% Taxes)</span>
                <span>₹{invoiceOrder.tax || Math.round((invoiceOrder.itemTotal || 0) * 0.05)}</span>
              </div>
              {invoiceOrder.tip > 0 && (
                <div className="invoice-breakdown-row" style={{ color: "#ea580c" }}>
                  <span>Rider Tip</span>
                  <span>₹{invoiceOrder.tip}</span>
                </div>
              )}

        
              <div className="invoice-total-row">
                <span>Total Paid</span>
                <span>₹{invoiceOrder.grandTotal}</span>
              </div>
            </div>

            <div className="no-print" style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button
                type="button"
                className="partner-action"
                style={{ flex: 1 }}
                onClick={() => window.print()}
              >
                🖨️ Print / Save Receipt
              </button>
              <button
                type="button"
                className="partner-action secondary"
                onClick={() => setInvoiceOrder(null)}
              >
                Close
              </button>
            </div>
          </section>
        </div>
      )}

      {reviewModalOrder && (
        <div className="modal-backdrop" onMouseDown={() => setReviewModalOrder(null)}>
          <form
            className="modal review-modal"
            onSubmit={submitOrderReview}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button type="button" className="close" onClick={() => setReviewModalOrder(null)}>×</button>
            <h2>Rate your order</h2>
            <p className="muted">{reviewModalOrder.restaurantName} · Order {reviewModalOrder.orderCode}</p>

            <label>Food Rating (1–5 ★)</label>
            <div className="star-rating-row">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  className={`star-btn ${foodRating >= star ? "active" : ""}`}
                  onClick={() => setFoodRating(star)}
                >
                  ★
                </button>
              ))}
            </div>

            <label>Delivery Experience (1–5 ★)</label>
            <div className="star-rating-row">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  className={`star-btn ${deliveryRating >= star ? "active" : ""}`}
                  onClick={() => setDeliveryRating(star)}
                >
                  ★
                </button>
              ))}
            </div>

            <label>Comments (optional)</label>
            <textarea
              maxLength="300"
              placeholder="What did you love? Any feedback on food quality or delivery?"
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
            />
            <span className="review-char-count">{reviewComment.length}/300</span>

            <button className="checkout" type="submit" style={{ marginTop: 12 }}>
              Submit Review
            </button>
          </form>
        </div>
      )}

      {/* Restaurant Reviews Viewer Modal */}
      {viewingRestaurantReviews && (
        <div className="modal-backdrop" onMouseDown={() => setViewingRestaurantReviews(null)}>
          <section
            className="modal reviews-list-modal"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button type="button" className="close" onClick={() => setViewingRestaurantReviews(null)}>×</button>
            <h2>{viewingRestaurantReviews.name} Reviews</h2>
            <p className="muted">
              {viewingRestaurantReviews.rating} ★ · {viewingRestaurantReviews.reviewCount || 0} customer reviews
            </p>

            {reviewsLoading ? (
              <p className="muted" style={{ padding: "20px 0" }}>Loading customer reviews…</p>
            ) : restaurantReviewsList.length === 0 ? (
              <p className="muted" style={{ padding: "20px 0" }}>No customer reviews yet. Be the first to order and review!</p>
            ) : (
              <div className="reviews-container">
                {restaurantReviewsList.map((rev, idx) => (
                  <div className="review-item" key={rev._id || idx}>
                    <div className="review-item-header">
                      <span>{rev.reviewerName || "Verified Customer"}</span>
                      <span className="review-stars">
                        {"★".repeat(rev.foodRating || 5)}{"☆".repeat(Math.max(0, 5 - (rev.foodRating || 5)))}
                      </span>
                    </div>
                    {rev.comment && <p className="review-text">"{rev.comment}"</p>}
                    <span className="review-date">
                      {rev.createdAt ? new Date(rev.createdAt).toLocaleDateString() : ""}
                      {rev.deliveryRating ? ` · Delivery: ${rev.deliveryRating}★` : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}

        
          </section>
        </div>
      )}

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
