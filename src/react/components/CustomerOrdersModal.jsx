import React, { useState } from "react";

export default function CustomerOrdersModal({
  customerOrdersOpen,
  setCustomerOrdersOpen,
  customerOrdersError,
  customerOrders,
  cancelCustomerOrder,
  reorderItems,
  setInvoiceOrder,
  setChatOrderCode,
  reviewedOrders,
  setReviewModalOrder,
  setFoodRating,
  setDeliveryRating,
  setReviewComment,
  LiveDeliveryMap,
  liveStreamStatus = "offline",
  reconnectLiveStream,
}) {
  const [orderSearch, setOrderSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  if (!customerOrdersOpen) return null;

  const filteredOrders = customerOrders.filter((order) => {
    if (statusFilter === "ACTIVE" && ["DELIVERED", "CANCELLED"].includes(order.status)) return false;
    if (statusFilter === "DELIVERED" && order.status !== "DELIVERED") return false;
    if (statusFilter === "CANCELLED" && order.status !== "CANCELLED") return false;
    if (orderSearch.trim()) {
      const q = orderSearch.trim().toLowerCase();
      const hit =
        String(order.orderCode || "").toLowerCase().includes(q) ||
        String(order.restaurantName || "").toLowerCase().includes(q);
      if (!hit) return false;
    }
    return true;
  });

  return (
    <div className="modal-backdrop" onMouseDown={() => setCustomerOrdersOpen(false)}>
      <section className="admin-modal tracking-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="admin-dashboard-heading">
          <div>
            <h2>My orders</h2>
            <p className="muted">Live order and delivery partner updates</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              type="button"
              className={`live-status-pill ${liveStreamStatus}`}
              onClick={reconnectLiveStream}
              title="Click to refresh & reconnect live updates"
            >
              <span className="live-dot" aria-hidden="true" />
              <span>{liveStreamStatus === "live" ? "Live updates" : liveStreamStatus === "connecting" ? "Connecting…" : liveStreamStatus === "reconnecting" ? "Reconnecting…" : "Offline"}</span>
            </button>
            <button type="button" className="close" onClick={() => setCustomerOrdersOpen(false)}>×</button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12, alignItems: "center" }}>
          <input
            type="search"
            placeholder="Search by order code or kitchen…"
            value={orderSearch}
            onChange={(e) => setOrderSearch(e.target.value)}
            style={{ flex: 1, minWidth: 160, padding: "8px 12px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13 }}
          />
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              ["ALL", "All"],
              ["ACTIVE", "Active"],
              ["DELIVERED", "Delivered"],
              ["CANCELLED", "Cancelled"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`cuisine-pill ${statusFilter === key ? "active" : ""}`}
                style={{ padding: "5px 10px", fontSize: 12 }}
                onClick={() => setStatusFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {customerOrdersError && <p className="admin-stream-error" role="alert">{customerOrdersError}</p>}
        {filteredOrders.length === 0 ? (
          <p className="muted">No orders found matching your filter.</p>
        ) : (
          <div className="admin-order-list">
            {filteredOrders.map((order) => (
              <article className="admin-order" key={order._id}>
                <div>
                  <strong>{order.orderCode}</strong>
                  <span className={`order-status ${String(order.status).toLowerCase()}`}>{order.status}</span>
                </div>
                <p><b>Restaurant:</b> {order.restaurantName}</p>
                <p><b>Address:</b> {order.deliveryAddress}</p>
                <p><b>Delivery partner:</b> {order.assignedPartnerName || "Waiting for a partner"}</p>
                {order.cookingInstructions && (
                  <p style={{ fontSize: 12, color: "#854d0e", background: "#fefce8", padding: "4px 8px", borderRadius: 6 }}>
                    📝 <b>Note:</b> {order.cookingInstructions}
                  </p>
                )}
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
                      Rate &amp; Review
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
  );
}
