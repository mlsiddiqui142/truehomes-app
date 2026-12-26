import React, { useState } from "react";

export default function DeliveryDashboard({
  deliveryOpen,
  setDeliveryOpen,
  user,
  toggleRiderAvailability,
  partnerOrdersError,
  locationError,
  partnerOrders,
  updateDeliveryStatus,
  updateDeliveryMilestone,
  startLocationSharing,
  stopLocationSharing,
  sharingOrderId,
  setChatOrderCode,
  riderDeliveryOtp,
  setRiderDeliveryOtp,
  claimDeliveryOrder,
  deliveryReviews,
  LiveDeliveryMap,
  liveStreamStatus = "offline",
  reconnectLiveStream,
}) {
  const [riderFilter, setRiderFilter] = useState("ALL");
  if (!deliveryOpen || user?.role !== "delivery_partner") return null;

  const filteredPartnerOrders = partnerOrders.filter((order) => {
    const assignedToMe = String(order.assignedPartnerId || "") === String(user.id);
    if (riderFilter === "OPEN") return !order.assignedPartnerId && order.status === "PREPARING";
    if (riderFilter === "MINE") return assignedToMe && order.status !== "DELIVERED" && order.status !== "CANCELLED";
    if (riderFilter === "DELIVERED") return assignedToMe && order.status === "DELIVERED";
    return true;
  });

  return (
    <div className="modal-backdrop" onMouseDown={() => setDeliveryOpen(false)}>
      <section className="admin-modal delivery-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="admin-dashboard-heading">
          <div>
            <h2>Delivery partner</h2>
            <p className="muted">Claim an order to see its customer details.</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`live-status-pill ${liveStreamStatus}`}
              onClick={reconnectLiveStream}
              title="Click to refresh & reconnect live updates"
            >
              <span className="live-dot" aria-hidden="true" />
              <span>{liveStreamStatus === "live" ? "Live updates" : liveStreamStatus === "connecting" ? "Connecting…" : liveStreamStatus === "reconnecting" ? "Reconnecting…" : "Offline"}</span>
            </button>
            <button
              type="button"
              className={`duty-status-pill ${user?.isAvailable !== false ? "online" : "offline"}`}
              onClick={toggleRiderAvailability}
              title="Click to toggle active duty availability"
            >
              <span>{user?.isAvailable !== false ? "🟢 Online" : "🔴 Offline"}</span>
            </button>
            <button type="button" className="close" onClick={() => setDeliveryOpen(false)}>×</button>
          </div>
        </div>
        {partnerOrdersError && <p className="admin-stream-error" role="alert">{partnerOrdersError}</p>}
        {locationError && <p className="admin-stream-error" role="alert">{locationError}</p>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: 10, marginBottom: 14 }}>
          <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "10px 12px" }}>
            <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>Active Trips</div>
            <strong style={{ fontSize: 18, color: "#1d4ed8" }}>
              {partnerOrders.filter((o) => String(o.assignedPartnerId || "") === String(user.id) && o.status !== "DELIVERED" && o.status !== "CANCELLED").length}
            </strong>
          </div>
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "10px 12px" }}>
            <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>Completed Trips</div>
            <strong style={{ fontSize: 18, color: "#15803d" }}>
              {partnerOrders.filter((o) => String(o.assignedPartnerId || "") === String(user.id) && o.status === "DELIVERED").length}
            </strong>
          </div>
          <div style={{ background: "#fefce8", border: "1px solid #fde047", borderRadius: 10, padding: "10px 12px" }}>
            <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>Tips Earned</div>
            <strong style={{ fontSize: 18, color: "#a16207" }}>
              ₹{partnerOrders.filter((o) => String(o.assignedPartnerId || "") === String(user.id) && o.status === "DELIVERED").reduce((s, o) => s + (o.tip || 0), 0)}
            </strong>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {[
            ["ALL", "All"],
            ["OPEN", "Available to Claim"],
            ["MINE", "My Active"],
            ["DELIVERED", "Completed"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`cuisine-pill ${riderFilter === key ? "active" : ""}`}
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={() => setRiderFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {filteredPartnerOrders.length === 0 ? <p className="muted">No orders match this filter.</p> : (
          <div className="admin-order-list">
            {filteredPartnerOrders.map((order) => {
              const assignedToMe = String(order.assignedPartnerId || "") === String(user.id);
              return (
                <article className="admin-order" key={order._id}>
                  <div>
                    <strong>{order.orderCode}</strong>
                    <span className={`order-status ${String(order.status).toLowerCase()}`}>{order.status}</span>
                  </div>
                  <p><b>Restaurant:</b> {order.restaurantName}</p>
                  <p><b>Items:</b> {(order.items || []).map((item) => `${item.name} ×${item.qty}`).join(", ")}</p>
                  {assignedToMe ? (
                    <>
                      <p><b>Customer:</b> {order.customerName}</p>
                      <p>
                        <b>Phone:</b>{" "}
                        <a href={`tel:${order.customerPhone}`} style={{ color: "#0f172a", fontWeight: 700, textDecoration: "underline" }}>
                          📞 {order.customerPhone}
                        </a>
                      </p>
                      <p>
                        <b>Address:</b> {order.deliveryAddress}{" "}
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(order.deliveryAddress || "")}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontSize: 12, fontWeight: 700, color: "#ea580c", marginLeft: 6 }}
                        >
                          🗺️ Directions
                        </a>
                      </p>
                      {order.deliveryPreference && order.deliveryPreference !== "HAND_TO_ME" && (
                        <p style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: "5px 10px", fontSize: 12, color: "#1e40af", fontWeight: 700 }}>
                          {order.deliveryPreference === "LEAVE_AT_DOOR" ? "🚪 Leave at Door" : "📞 Call on Arrival"}
                        </p>
                      )}
                      {order.cookingInstructions && (
                        <p style={{ background: "#fefce8", border: "1px solid #fde047", borderRadius: 8, padding: "6px 10px", fontSize: 12, color: "#854d0e" }}>
                          📝 <b>Customer Note:</b> {order.cookingInstructions}
                        </p>
                      )}
                      {order.status === "PREPARING" && (
                        <div className="partner-actions" style={{ marginTop: 8 }}>
                          <button type="button" className="partner-action secondary" onClick={() => updateDeliveryMilestone?.(order, "REACHED_KITCHEN")}>
                            📍 Reached Kitchen
                          </button>
                          <button type="button" className="partner-action secondary" onClick={() => updateDeliveryMilestone?.(order, "PICKED_UP")}>
                            🛍️ Picked Up
                          </button>
                          <button type="button" className="partner-action" onClick={() => updateDeliveryStatus(order, "OUT_FOR_DELIVERY")}>
                            Start delivery
                          </button>
                        </div>
                      )}

                      {order.status === "OUT_FOR_DELIVERY" && (
                        <>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "8px 0" }}>
                            {[
                              ["ON_THE_WAY", "🛵 On the Way"],
                              ["NEAR_DESTINATION", "⚡ Near Destination"],
                              ["AT_DOORSTEP", "🏠 At Doorstep"],
                            ].map(([msKey, msLabel]) => (
                              <button
                                key={msKey}
                                type="button"
                                className={`cuisine-pill ${(order.deliveryStage === msKey || order.deliveryLocation?.milestone === msKey) ? "active" : ""}`}
                                style={{ padding: "4px 10px", fontSize: 11 }}
                                onClick={() => updateDeliveryMilestone?.(order, msKey)}
                              >
                                {msLabel}
                              </button>
                            ))}
                          </div>
                          <div className="partner-actions">
                            <button
                              type="button"
                              className="partner-action"
                              onClick={() => startLocationSharing(order)}
                              disabled={sharingOrderId === String(order._id)}
                            >
                              {sharingOrderId === String(order._id) ? "GPS sharing on" : "Start GPS sharing"}
                            </button>
                            {sharingOrderId === String(order._id) && (
                              <button type="button" className="partner-action secondary" onClick={stopLocationSharing}>Stop sharing</button>
                            )}

                            <button
                              type="button"
                              className="partner-action secondary chat-btn"
                              onClick={() => setChatOrderCode(order.orderCode)}
                            >
                              💬 Chat Customer
                            </button>
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <input
                                placeholder="4-digit OTP"
                                maxLength={4}
                                value={riderDeliveryOtp[order._id] || ""}
                                onChange={(e) => setRiderDeliveryOtp({ ...riderDeliveryOtp, [order._id]: e.target.value })}
                                style={{ width: 85, padding: "6px 8px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12, textAlign: "center" }}
                              />
                              <button
                                type="button"
                                className="partner-action secondary"
                                onClick={() => updateDeliveryStatus(order, "DELIVERED")}
                              >
                                Verify &amp; Deliver
                              </button>
                            </div>
                          </div>
                          <LiveDeliveryMap order={order} />
                        </>
                      )}

                      {order.status === "DELIVERED" && <p className="muted">Delivery complete.</p>}
                    </>
                  ) : (
                    <button type="button" className="partner-action" onClick={() => claimDeliveryOrder(order)}>Claim order</button>
                  )}
                </article>
              );
            })}
          </div>
        )}

        {/* Rider's Received Customer Ratings & Reviews */}
        <div style={{ marginTop: 20, borderTop: "2px solid #e2e8f0", paddingTop: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
              ⭐ Customer Delivery Reviews ({deliveryReviews.length})
            </h3>
            {deliveryReviews.length > 0 && (
              <span style={{ fontSize: 13, color: "#15803d", fontWeight: 700 }}>
                Avg: {(deliveryReviews.reduce((sum, r) => sum + (r.deliveryRating || 5), 0) / deliveryReviews.length).toFixed(1)} ★
              </span>
            )}
          </div>
          {deliveryReviews.length === 0 ? (
            <p className="muted" style={{ fontSize: 12 }}>No customer delivery feedback received yet.</p>
          ) : (
            <div style={{ display: "grid", gap: 8, maxHeight: 180, overflowY: "auto" }}>
              {deliveryReviews.map((rev) => (
                <div key={rev._id} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: 10, fontSize: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <strong>Order #{rev.orderCode}</strong>
                    <span style={{ color: "#eab308", fontWeight: 800 }}>{"★".repeat(rev.deliveryRating || 5)} ({rev.deliveryRating || 5}/5)</span>
                  </div>
                  {rev.comment && <p style={{ margin: "4px 0 0", color: "#334155", fontStyle: "italic" }}>"{rev.comment}"</p>}
                  <small style={{ color: "#94a3b8" }}>By {rev.reviewerName} · {new Date(rev.createdAt).toLocaleDateString()}</small>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
