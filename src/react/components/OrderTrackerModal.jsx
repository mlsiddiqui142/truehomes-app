import React from "react";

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
}) {
  if (!trackerOpen) return null;

  return (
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
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <strong>{trackedOrder.orderCode}</strong>
                <button
                  type="button"
                  className="ghost-btn"
                  style={{ padding: "2px 8px", fontSize: 11 }}
                  onClick={() => {
                    navigator.clipboard?.writeText(trackedOrder.orderCode).catch(() => {});
                    setNotice?.(`Copied ${trackedOrder.orderCode}`);
                  }}
                >
                  📋 Copy
                </button>
              </div>
              <span className={`order-status ${String(trackedOrder.status).toLowerCase()}`}>
                {trackedOrder.status}
              </span>
            </div>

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
              {trackedOrder.cookingInstructions && (
                <p style={{ margin: "4px 0", color: "#854d0e" }}>
                  <b>Instructions:</b> {trackedOrder.cookingInstructions}
                </p>
              )}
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
                      ⭐ Rate Food &amp; Delivery Rider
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
  );
}
