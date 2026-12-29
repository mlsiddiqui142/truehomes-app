import React, { useEffect, useState } from "react";

const ELEVEN_STAGES = [
  "Order Placed",
  "Order Confirmed",
  "Kitchen Accepted Order",
  "Food Preparation Started",
  "Food Ready",
  "Delivery Partner Assigned",
  "Delivery Partner Reached Kitchen",
  "Order Picked Up",
  "Out for Delivery",
  "Delivery Partner Nearing Destination",
  "Order Delivered",
];

function getStageIndex(order) {
  if (!order) return 0;
  if (order.status === "DELIVERED") return 10;
  const ms = order.deliveryLocation?.milestone || order.deliveryStage;
  if (order.status === "OUT_FOR_DELIVERY") {
    if (ms === "AT_DOORSTEP" || ms === "NEAR_DESTINATION") return 9;
    return 8;
  }
  if (order.status === "PREPARING") {
    if (ms === "PICKED_UP") return 7;
    if (ms === "REACHED_KITCHEN") return 6;
    return order.assignedPartnerId ? 5 : 3;
  }
  if (order.status === "CONFIRMED") return 1;
  return 0;
}

export default function OrderTrackerModal({
  trackerOpen,
  setTrackerOpen,
  lookupTrackOrder,
  trackerCodeInput,
  setTrackerCodeInput,
  trackerConnecting,
  trackerError,
  trackedOrder,
  reviewedOrders,
  setReviewModalOrder,
  setFoodRating,
  setDeliveryRating,
  setReviewComment,
  LiveDeliveryMap,
  setNotice,
  user,
  api,
  liveStreamStatus = "offline",
  reconnectLiveStream,
  liveRefreshTick = 0,
  trackerAds = [],
  onAdClick,
}) {
  const [autoOrder, setAutoOrder] = useState(null);
  const [autoLoading, setAutoLoading] = useState(false);

  useEffect(() => {
    if (!trackerOpen || !user || !api) return;
    let active = true;
    setAutoLoading(true);
    const loadAuto = () => {
      api("/api/orders/my/active-tracking")
        .then((ord) => { if (active) setAutoOrder(ord); })
        .catch(() => {})
        .finally(() => { if (active) setAutoLoading(false); });
    };
    loadAuto();
    const timer = setInterval(loadAuto, 6000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [trackerOpen, user?.id, liveRefreshTick]);

  if (!trackerOpen) return null;

  const displayOrder = trackedOrder || autoOrder;
  const activeStage = getStageIndex(displayOrder);

  return (
    <div className="modal-backdrop" onMouseDown={() => setTrackerOpen(false)}>
      <section className="modal" style={{ maxWidth: 540 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="admin-dashboard-heading" style={{ marginBottom: 8 }}>
          <div>
            <h2>Live Order Tracker</h2>
            <p className="muted">
              {user
                ? "Automatically tracking your latest order in real time"
                : "Sign in for automatic tracking or enter your order code"}
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              className={`live-status-pill ${liveStreamStatus}`}
              onClick={reconnectLiveStream}
              title="Click to refresh & reconnect live updates"
            >
              <span className="live-dot" aria-hidden="true" />
              <span>{liveStreamStatus === "live" ? "Live updates" : liveStreamStatus === "connecting" ? "Connecting…" : liveStreamStatus === "reconnecting" ? "Reconnecting…" : "Offline"}</span>
            </button>
            <button type="button" className="close" onClick={() => setTrackerOpen(false)}>×</button>
          </div>
        </div>

        {!user && (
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
        )}

        {trackerError && <p className="admin-stream-error">{trackerError}</p>}
        {autoLoading && !displayOrder && <p className="muted" style={{ padding: "14px 0" }}>Loading your live order…</p>}
        {!autoLoading && !displayOrder && user && (
          <p className="muted" style={{ padding: "14px 0" }}>You have no orders yet. Place an order to track it live automatically!</p>
        )}

        {displayOrder && (
          <div style={{ marginTop: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <strong>{displayOrder.orderCode}</strong>
                <button
                  type="button"
                  className="ghost-btn"
                  style={{ padding: "2px 8px", fontSize: 11 }}
                  onClick={() => {
                    navigator.clipboard?.writeText(displayOrder.orderCode).catch(() => {});
                    setNotice?.(`Copied ${displayOrder.orderCode}`);
                  }}
                >
                  📋 Copy
                </button>
              </div>
              <span className={`order-status ${String(displayOrder.status).toLowerCase()}`}>
                {displayOrder.status}
              </span>
            </div>

            {displayOrder.status === "PREPARING" && displayOrder.prepDeadline && (
              <div style={{ marginTop: 8, padding: "6px 10px", borderRadius: 10, background: "#fff7ed", border: "1px solid #fed7aa", fontSize: 12, fontWeight: 700, color: "#9a3412" }}>
                🍳 Kitchen Prep Countdown:{" "}
                {Math.max(1, Math.ceil((new Date(displayOrder.prepDeadline).getTime() - Date.now()) / 60000))} mins remaining
              </div>
            )}

            {displayOrder.status !== "CANCELLED" && (
              <div className="timeline-11-stages" style={{ margin: "12px 0", display: "grid", gap: 6, maxHeight: 200, overflowY: "auto", padding: "10px 12px", background: "#f8fafc", borderRadius: 12, border: "1px solid #e2e8f0" }}>
                {ELEVEN_STAGES.map((stage, idx) => {
                  const done = activeStage >= idx;
                  const current = activeStage === idx;
                  return (
                    <div key={stage} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: done ? "#0f172a" : "#94a3b8", fontWeight: current ? 800 : done ? 600 : 400 }}>
                      <span style={{
                        width: 18,
                        height: 18,
                        borderRadius: "50%",
                        background: current ? "#ea580c" : done ? "#16a34a" : "#e2e8f0",
                        color: done ? "#fff" : "#64748b",
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 10,
                        flexShrink: 0
                      }}>
                        {done ? "✓" : idx + 1}
                      </span>
                      <span>{stage}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <div style={{ background: "#f8fafc", padding: 12, borderRadius: 12, fontSize: 13, border: "1px solid #f1f5f9" }}>
              <p style={{ margin: "4px 0" }}><b>Kitchen:</b> {displayOrder.restaurantName}</p>
              <p style={{ margin: "4px 0" }}><b>Rider:</b> {displayOrder.assignedPartnerName || "Assigning rider…"}</p>
              <p style={{ margin: "4px 0" }}><b>Items:</b> {(displayOrder.items || []).map((i) => `${i.name} ×${i.qty}`).join(", ")}</p>
              <p style={{ margin: "4px 0" }}><b>Amount:</b> ₹{displayOrder.grandTotal} ({displayOrder.paymentStatus})</p>
              {displayOrder.sealVerified && (
                <p style={{ margin: "4px 0", fontSize: 12, color: "#047857", fontWeight: 700 }}>
                  🔒 Tamper-Proof Kitchen Seal Applied {displayOrder.sealIntact ? "· ✅ Seal Intact Handover" : ""}
                </p>
              )}
              {displayOrder.cookingInstructions && (
                <p style={{ margin: "4px 0", color: "#854d0e" }}>
                  <b>Instructions:</b> {displayOrder.cookingInstructions}
                </p>
              )}
              {displayOrder.deliveryOtp && displayOrder.status !== "DELIVERED" && displayOrder.status !== "CANCELLED" && (
                <p style={{ margin: "4px 0", color: "#047857" }}>
                  <b>Delivery Verification OTP:</b> <span className="coupon-badge" style={{ background: "#d1fae5", color: "#065f46", borderColor: "#a7f3d0" }}>{displayOrder.deliveryOtp}</span>
                </p>
              )}

              {displayOrder.status === "DELIVERED" && (
                <div style={{ marginTop: 10, padding: "10px", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10 }}>
                  <p style={{ margin: "0 0 8px", color: "#15803d", fontWeight: 700 }}>
                    🎉 Order has been delivered! How was your experience?
                  </p>
                  {!reviewedOrders.has(displayOrder.orderCode) ? (
                    <button
                      type="button"
                      className="partner-action"
                      style={{ padding: "8px 18px", fontSize: 13 }}
                      onClick={() => {
                        setReviewModalOrder(displayOrder);
                        setFoodRating(5);
                        setDeliveryRating(5);
                        setReviewComment("");
                      }}
                    >
                      ⭐ Rate Food &amp; Delivery Rider
                    </button>
                  ) : (
                    <span style={{ fontSize: 12, color: "#16a34a", fontWeight: 600 }}>
                      ✓ Thank you! You have reviewed this order.
                    </span>
                  )}
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#166534" }}>💚 Tip your rider:</span>
                    {[10, 20, 30, 50].map((amt) => (
                      <button
                        key={amt}
                        type="button"
                        className="tip-pill"
                        style={{ padding: "3px 9px", fontSize: 11 }}
                        onClick={async () => {
                          try {
                            const res = await api(`/api/orders/${displayOrder.orderCode}/tip`, {
                              method: "POST",
                              body: JSON.stringify({ amount: amt }),
                            });
                            setAutoOrder(res.order);
                            setNotice?.(res.message || `Tipped ₹${amt}!`);
                          } catch (err) {
                            setNotice?.(err.message || "Could not send tip");
                          }
                        }}
                      >
                        +₹{amt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {displayOrder.status === "CANCELLED" && (
                <p style={{ margin: "4px 0", color: "#dc2626" }}>
                  <b>Status:</b> Cancelled ({displayOrder.cancellationReason || "No reason specified"})
                </p>
              )}
            </div>

            {displayOrder.deliveryLocation && (
              <div style={{ marginTop: 12 }}>
                <p style={{ fontSize: 12, fontWeight: 700, margin: "6px 0", color: "#ea580c" }}>
                  🛵 Rider is on the way (Live GPS)
                </p>
                <LiveDeliveryMap order={displayOrder} />
              </div>
            )}

            {trackerAds.length > 0 && (
              <div style={{ marginTop: 12, padding: "10px 12px", borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <div>
                  <span style={{ fontSize: 10, fontWeight: 800, color: "#9a3412", textTransform: "uppercase" }}>
                    Sponsored While You Wait · {trackerAds[0].brandName}
                  </span>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{trackerAds[0].title}</div>
                </div>
                <button
                  type="button"
                  className="partner-action"
                  style={{ padding: "5px 10px", fontSize: 11, whiteSpace: "nowrap" }}
                  onClick={() => onAdClick?.(trackerAds[0])}
                >
                  {trackerAds[0].ctaText || "Explore"}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
