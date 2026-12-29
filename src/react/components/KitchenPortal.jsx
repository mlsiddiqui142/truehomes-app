import React, { useState } from "react";
import { getCuisineImageUrl } from "../utils/cuisineImages";

export default function KitchenPortal({
  kitchenOpen,
  setKitchenOpen,
  user,
  myKitchen,
  setMyKitchen,
  toggleKitchenDuty,
  kitchenTab,
  setKitchenTab,
  kitchenOrders,
  approveKitchenOrder,
  setChatOrderCode,
  LiveDeliveryMap,
  toggleDishStock,
  deleteKitchenDish,
  kitchenReviews,
  setKitchenReviews,
  api,
  setNotice,
  liveStreamStatus = "offline",
  reconnectLiveStream,
}) {
  const [onboardName, setOnboardName] = useState("");
  const [onboardCuisines, setOnboardCuisines] = useState("");
  const [onboardLocation, setOnboardLocation] = useState("Indirapuram, Ghaziabad");
  const [onboardTime, setOnboardTime] = useState(30);
  const [onboardCost, setOnboardCost] = useState(350);
  const [onboardImage, setOnboardImage] = useState("");
  const [onboardDishName, setOnboardDishName] = useState("");
  const [onboardDishPrice, setOnboardDishPrice] = useState(199);

  const [newDishName, setNewDishName] = useState("");
  const [newDishPrice, setNewDishPrice] = useState(180);
  const [newDishCategory, setNewDishCategory] = useState("Mains");
  const [newDishIsVeg, setNewDishIsVeg] = useState(true);

  const [editingDishId, setEditingDishId] = useState(null);
  const [editDishName, setEditDishName] = useState("");
  const [editDishPrice, setEditDishPrice] = useState(0);
  const [editDishCategory, setEditDishCategory] = useState("Mains");

  const [settingsLocation, setSettingsLocation] = useState("");
  const [settingsTime, setSettingsTime] = useState("");
  const [settingsCost, setSettingsCost] = useState("");
  const [settingsOffer, setSettingsOffer] = useState("");
  const [kitchenOrderFilter, setKitchenOrderFilter] = useState("ALL");

  async function saveKitchenSettings(e) {
    e.preventDefault();
    try {
      const res = await api("/api/kitchen/my/settings", {
        method: "PATCH",
        body: JSON.stringify({
          location: settingsLocation || myKitchen?.location,
          deliveryTime: settingsTime ? Number(settingsTime) : myKitchen?.deliveryTime,
          costForTwo: settingsCost ? Number(settingsCost) : myKitchen?.costForTwo,
          offerText: settingsOffer !== "" ? settingsOffer : myKitchen?.offerText,
        }),
      });
      setMyKitchen(res.restaurant);
      setNotice(res.message || "Kitchen settings updated!");
    } catch (err) {
      setNotice(err.message || "Failed to update settings");
    }
  }

  async function saveDishEdit(dishId) {
    try {
      const res = await api(`/api/kitchen/my/menu/${dishId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editDishName,
          price: Number(editDishPrice),
          category: editDishCategory,
        }),
      });
      setMyKitchen((prev) => (prev ? { ...prev, menu: res.menu } : prev));
      setEditingDishId(null);
      setNotice(res.message || "Dish updated!");
    } catch (err) {
      setNotice(err.message || "Failed to update dish");
    }
  }

  if (!kitchenOpen || (user?.role !== "kitchen_owner" && user?.role !== "admin")) return null;

  async function submitSelfOnboarding(e) {
    e.preventDefault();
    try {
      const res = await api("/api/kitchen/my", {
        method: "POST",
        body: JSON.stringify({
          name: onboardName,
          cuisines: onboardCuisines,
          location: onboardLocation,
          deliveryTime: Number(onboardTime),
          costForTwo: Number(onboardCost),
          image: onboardImage || undefined,
          firstDishName: onboardDishName || undefined,
          firstDishPrice: onboardDishName ? Number(onboardDishPrice) : undefined,
        }),
      });
      setMyKitchen(res.restaurant);
      setNotice(res.message || "Kitchen submitted for Admin approval!");
    } catch (err) {
      setNotice(err.message || "Failed to submit kitchen");
    }
  }

  async function addMyDish(e) {
    e.preventDefault();
    try {
      const dish = await api("/api/kitchen/my/menu", {
        method: "POST",
        body: JSON.stringify({
          name: newDishName,
          price: Number(newDishPrice),
          category: newDishCategory,
          isVeg: newDishIsVeg,
        }),
      });
      setMyKitchen((prev) => prev ? { ...prev, menu: [...(prev.menu || []), dish] } : prev);
      setNewDishName("");
      setNotice(`Added "${dish.name}" to your menu!`);
    } catch (err) {
      setNotice(err.message || "Failed to add dish");
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => setKitchenOpen(false)}>
      <section className="admin-modal" style={{ maxWidth: 640 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="admin-dashboard-heading">
          <div>
            <h2>🍳 Kitchen Partner Portal</h2>
            <p className="muted">
              {myKitchen ? `${myKitchen.name} · ${myKitchen.location || "Indirapuram, Ghaziabad"}` : "Register your own kitchen or manage assigned kitchen"}
            </p>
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
            {myKitchen && (
              <button
                type="button"
                className={`duty-status-pill ${myKitchen.isOpen !== false ? "online" : "offline"}`}
                onClick={toggleKitchenDuty}
                title="Toggle Kitchen Open/Closed"
              >
                <span>{myKitchen.isOpen !== false ? "🟢 Kitchen Open" : "🔴 Closed"}</span>
              </button>
            )}
            <button type="button" className="close" onClick={() => setKitchenOpen(false)}>×</button>
          </div>
        </div>

        {/* Kitchen Self-Onboarding Form when Kitchen Owner does not have a kitchen yet */}
        {!myKitchen ? (
          <form className="admin-form-card" onSubmit={submitSelfOnboarding}>
            <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 800 }}>🏪 Register Your Cloud Kitchen</h3>
            <p className="muted" style={{ fontSize: 12, margin: "0 0 14px" }}>
              Submit your restaurant details below. Once approved by a Normal Admin or Root Admin, your kitchen will go live for customers.
            </p>
            <div className="admin-form-grid">
              <div>
                <label>Kitchen Name *</label>
                <input required placeholder="e.g. Maa Ki Rasoi" value={onboardName} onChange={(e) => setOnboardName(e.target.value)} />
              </div>
              <div>
                <label>Cuisines (comma separated) *</label>
                <input required placeholder="e.g. North Indian, Thali, Biryani" value={onboardCuisines} onChange={(e) => setOnboardCuisines(e.target.value)} />
              </div>
              <div>
                <label>Location / Area *</label>
                <input required value={onboardLocation} onChange={(e) => setOnboardLocation(e.target.value)} />
              </div>
              <div>
                <label>Avg Delivery Time (mins)</label>
                <input type="number" min="10" max="90" value={onboardTime} onChange={(e) => setOnboardTime(e.target.value)} />
              </div>
              <div>
                <label>Cost for Two (₹)</label>
                <input type="number" min="50" max="5000" value={onboardCost} onChange={(e) => setOnboardCost(e.target.value)} />
              </div>
              <div>
                <label>Cover Image URL (optional — auto-fetched from cuisine)</label>
                <input placeholder="Leave blank to auto-fetch for cuisine" value={onboardImage} onChange={(e) => setOnboardImage(e.target.value)} />
                {(onboardCuisines || onboardName || onboardImage) && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                    <img
                      src={/^https:\/\//i.test(onboardImage.trim()) ? onboardImage.trim() : getCuisineImageUrl(onboardCuisines, onboardName)}
                      alt="Cuisine preview"
                      style={{ width: 52, height: 38, objectFit: "cover", borderRadius: 8, border: "1px solid #cbd5e1" }}
                    />
                    <span className="muted" style={{ fontSize: 11 }}>
                      {/^https:\/\//i.test(onboardImage.trim()) ? "Custom cover image" : "✨ Auto-matched cuisine photo"}
                    </span>
                  </div>
                )}
              </div>
              <div>
                <label>First Signature Dish (optional)</label>
                <input placeholder="e.g. Special Ghar Wali Thali" value={onboardDishName} onChange={(e) => setOnboardDishName(e.target.value)} />
              </div>
              <div>
                <label>Signature Dish Price (₹)</label>
                <input type="number" min="10" max="5000" value={onboardDishPrice} onChange={(e) => setOnboardDishPrice(e.target.value)} />
              </div>
            </div>
            <button type="submit" className="checkout" style={{ marginTop: 14 }}>
              Submit Kitchen for Admin Approval
            </button>
          </form>
        ) : (
          <>
            {myKitchen.approvalStatus === "pending" && (
              <div className="auth-admin-banner" style={{ marginBottom: 14 }}>
                ⏳ <b>Pending Admin Approval:</b> Your kitchen <b>{myKitchen.name}</b> has been submitted and is awaiting Normal Admin or Root Admin approval before appearing to customers.
              </div>
            )}

            {/* Portal Tab Navigation */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: 10, marginBottom: 14 }}>
              <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 10, padding: "10px 12px" }}>
                <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>Active Orders</div>
                <strong style={{ fontSize: 18, color: "#c2410c" }}>
                  {kitchenOrders.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status)).length}
                </strong>
              </div>
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "10px 12px" }}>
                <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>Kitchen Revenue</div>
                <strong style={{ fontSize: 18, color: "#15803d" }}>
                  ₹{kitchenOrders.filter((o) => o.status !== "CANCELLED").reduce((s, o) => s + (o.grandTotal || 0), 0)}
                </strong>
              </div>
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                <div className="muted" style={{ fontSize: 11, fontWeight: 700 }}>Dishes In Stock</div>
                <strong style={{ fontSize: 18, color: "#0f172a" }}>
                  {(myKitchen?.menu || []).filter((d) => d.isAvailable !== false).length}/{(myKitchen?.menu || []).length}
                </strong>
              </div>
            </div>
            <div className="admin-tab-row" style={{ marginBottom: 14 }}>
              <button
                type="button"
                className={`admin-nav-tab ${kitchenTab === "orders" ? "active" : ""}`}
                onClick={() => setKitchenTab("orders")}
              >
                Orders ({kitchenOrders.length})
              </button>
              <button
                type="button"
                className={`admin-nav-tab ${kitchenTab === "menu" ? "active" : ""}`}
                onClick={() => setKitchenTab("menu")}
              >
                Menu Items ({(myKitchen?.menu || []).length})
              </button>
              <button
                type="button"
                className={`admin-nav-tab ${kitchenTab === "reviews" ? "active" : ""}`}
                onClick={() => {
                  setKitchenTab("reviews");
                  api("/api/kitchen/my/reviews").then(setKitchenReviews).catch(() => {});
                }}
              >
                Customer Reviews ({kitchenReviews.length})
              </button>
              <button
                type="button"
                className={`admin-nav-tab ${kitchenTab === "settings" ? "active" : ""}`}
                onClick={() => {
                  setSettingsLocation(myKitchen?.location || "");
                  setSettingsTime(String(myKitchen?.deliveryTime || 30));
                  setSettingsCost(String(myKitchen?.costForTwo || 350));
                  setSettingsOffer(myKitchen?.offerText || "");
                  setKitchenTab("settings");
                }}
              >
                ⚙️ Settings
              </button>
            </div>

            {/* TAB 1: Live Kitchen Orders */}
            {kitchenTab === "orders" && (
              <div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
                  {[
                    ["ALL", "All"],
                    ["PENDING", "Needs Approval"],
                    ["ACTIVE", "In Progress"],
                    ["DELIVERED", "Delivered"],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`cuisine-pill ${kitchenOrderFilter === key ? "active" : ""}`}
                      style={{ padding: "5px 10px", fontSize: 12 }}
                      onClick={() => setKitchenOrderFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {(() => {
                  const filteredKitchenOrders = kitchenOrders.filter((ord) => {
                    if (kitchenOrderFilter === "PENDING") return ord.status === "CONFIRMED" || ord.status === "PLACED";
                    if (kitchenOrderFilter === "ACTIVE") return ["PREPARING", "OUT_FOR_DELIVERY"].includes(ord.status);
                    if (kitchenOrderFilter === "DELIVERED") return ord.status === "DELIVERED";
                    return true;
                  });
                  if (filteredKitchenOrders.length === 0) {
                    return <p className="muted" style={{ padding: "20px 0", textAlign: "center" }}>No orders match this filter.</p>;
                  }
                  return (
                  <div className="admin-order-list" style={{ maxHeight: 420, overflowY: "auto" }}>
                    {filteredKitchenOrders.map((ord) => (
                      <article className="admin-order" key={ord._id}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong>Order #{ord.orderCode}</strong>
                          <span className={`order-status ${String(ord.status).toLowerCase()}`}>{ord.status}</span>
                        </div>
                        <p style={{ margin: "4px 0" }}>
                          <b>Items:</b> {(ord.items || []).map((i) => `${i.name} ×${i.qty}`).join(", ")}
                        </p>
                        <p style={{ margin: "4px 0" }}>
                          <b>Amount:</b> ₹{ord.grandTotal} ({ord.paymentMethod})
                        </p>
                        <p style={{ margin: "4px 0", fontSize: 12, color: "#64748b" }}>
                          <b>Customer:</b> {ord.customerName || "Customer"} {ord.customerPhone && `· ${ord.customerPhone}`}
                        </p>
                        <p style={{ margin: "4px 0", fontSize: 12, color: "#64748b" }}>
                          <b>Address:</b> {ord.deliveryAddress || "Not provided"}
                        </p>
                        {ord.scheduledFor && (
                          <p style={{ margin: "4px 0", fontSize: 11, color: "#1d4ed8", fontWeight: 700 }}>
                            🕒 Scheduled: {ord.scheduledFor}
                          </p>
                        )}
                        {ord.noCutlery && (
                          <p style={{ margin: "4px 0", fontSize: 11, color: "#15803d", fontWeight: 700 }}>
                            🌱 No Cutlery Requested
                          </p>
                        )}
                        {ord.cookingInstructions && (
                          <p style={{ background: "#fefce8", border: "1px solid #fde047", borderRadius: 8, padding: "6px 10px", fontSize: 12, color: "#854d0e", margin: "6px 0" }}>
                            📝 <b>Instructions:</b> {ord.cookingInstructions}
                          </p>
                        )}
                        <p style={{ margin: "4px 0", fontSize: 12, color: "#64748b" }}>
                          <b>Delivery Partner:</b> {ord.assignedPartnerName || "Awaiting rider assignment"}
                        </p>

                        <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                          {["PLACED", "CONFIRMED"].includes(ord.status) && (
                            <button
                              type="button"
                              className="partner-action"
                              onClick={() => approveKitchenOrder(ord._id)}
                            >
                              ✅ Approve &amp; Notify Delivery Partner
                            </button>
                          )}
                          <button
                            type="button"
                            className="partner-action secondary chat-btn"
                            onClick={() => setChatOrderCode(ord.orderCode)}
                          >
                            💬 Chat Order
                          </button>
                        </div>

                        {ord.status === "OUT_FOR_DELIVERY" && ord.deliveryLocation && (
                          <div style={{ marginTop: 10, background: "#fff7ed", padding: 8, borderRadius: 8, border: "1px solid #fdba74" }}>
                            <p style={{ margin: "0 0 6px", fontSize: 12, fontWeight: 700, color: "#ea580c" }}>
                              🛵 Live Rider GPS Location (En Route to Customer):
                            </p>
                            <LiveDeliveryMap order={ord} />
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                  );
                })()}
              </div>
            )}

            {/* TAB 2: Menu Items Availability & Add Dish */}
            {kitchenTab === "menu" && (
              <div>
                <form className="admin-form-card" onSubmit={addMyDish} style={{ marginBottom: 14 }}>
                  <strong style={{ fontSize: 13, display: "block", marginBottom: 8 }}>+ Add Dish to Your Menu</strong>
                  <div className="admin-form-grid">
                    <input required placeholder="Dish name" value={newDishName} onChange={(e) => setNewDishName(e.target.value)} />
                    <input required type="number" min="10" max="5000" placeholder="Price ₹" value={newDishPrice} onChange={(e) => setNewDishPrice(e.target.value)} />
                    <input placeholder="Category (e.g. Mains)" value={newDishCategory} onChange={(e) => setNewDishCategory(e.target.value)} />
                    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                      <input type="checkbox" checked={newDishIsVeg} onChange={(e) => setNewDishIsVeg(e.target.checked)} />
                      Vegetarian
                    </label>
                  </div>
                  <button type="submit" className="partner-action" style={{ marginTop: 8 }}>+ Add Dish</button>
                </form>

                <p className="muted" style={{ fontSize: 12, marginBottom: 10 }}>Toggle item stock on or off in real-time:</p>
                <div style={{ display: "grid", gap: 8, maxHeight: 340, overflowY: "auto" }}>
                  {(myKitchen?.menu || []).map((dish) => (
                    <div
                      key={dish._id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        background: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: 10,
                        padding: "10px 14px"
                      }}
                    >
                      {editingDishId === dish._id ? (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", width: "100%", alignItems: "center" }}>
                          <input
                            value={editDishName}
                            onChange={(e) => setEditDishName(e.target.value)}
                            placeholder="Dish name"
                            style={{ flex: 2, minWidth: 120 }}
                          />
                          <input
                            type="number"
                            min="10"
                            max="5000"
                            value={editDishPrice}
                            onChange={(e) => setEditDishPrice(e.target.value)}
                            style={{ width: 80 }}
                          />
                          <input
                            value={editDishCategory}
                            onChange={(e) => setEditDishCategory(e.target.value)}
                            placeholder="Category"
                            style={{ flex: 1, minWidth: 90 }}
                          />
                          <button type="button" className="partner-action" onClick={() => saveDishEdit(dish._id)} style={{ padding: "6px 10px", fontSize: 12 }}>
                            Save
                          </button>
                          <button type="button" className="ghost-btn" onClick={() => setEditingDishId(null)} style={{ padding: "6px 10px", fontSize: 12 }}>
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <div>
                            <strong>{dish.name}</strong>
                            <span style={{ fontSize: 12, color: "#64748b", marginLeft: 8 }}>₹{dish.price} ({dish.category})</span>
                            <div style={{ fontSize: 11, color: dish.isAvailable !== false ? "#16a34a" : "#dc2626", fontWeight: 700 }}>
                              {dish.isAvailable !== false ? "● In Stock" : "○ Out of Stock"}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              className="ghost-btn"
                              onClick={() => {
                                setEditingDishId(dish._id);
                                setEditDishName(dish.name);
                                setEditDishPrice(dish.price);
                                setEditDishCategory(dish.category || "Mains");
                              }}
                              style={{ padding: "6px 10px", fontSize: 12 }}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className={`partner-action ${dish.isAvailable !== false ? "" : "secondary"}`}
                              onClick={() => toggleDishStock(dish._id)}
                              style={{ padding: "6px 12px", fontSize: 12 }}
                            >
                              {dish.isAvailable !== false ? "Mark Out of Stock" : "Mark In Stock"}
                            </button>
                            <button
                              type="button"
                              className="ghost-btn"
                              onClick={() => deleteKitchenDish(dish._id, dish.name)}
                              style={{ padding: "6px 10px", fontSize: 12, color: "#dc2626", borderColor: "#fecaca" }}
                            >
                              Delete
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 3: Kitchen Customer Reviews */}
            {kitchenTab === "reviews" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 15 }}>Customer Ratings &amp; Feedback ({kitchenReviews.length})</h3>
                  {kitchenReviews.length > 0 && (
                    <span style={{ color: "#eab308", fontWeight: 800 }}>
                      Avg: {(kitchenReviews.reduce((sum, r) => sum + r.foodRating, 0) / kitchenReviews.length).toFixed(1)} ★
                    </span>
                  )}
                </div>
                {kitchenReviews.length === 0 ? (
                  <p className="muted" style={{ padding: "20px 0", textAlign: "center" }}>No customer reviews received yet for your kitchen.</p>
                ) : (
                  <div style={{ display: "grid", gap: 10, maxHeight: 400, overflowY: "auto" }}>
                    {kitchenReviews.map((rev) => (
                      <div key={rev._id} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                          <strong>Order #{rev.orderCode}</strong>
                          <span style={{ color: "#eab308", fontWeight: 700 }}>{"★".repeat(rev.foodRating || 5)} ({rev.foodRating}/5)</span>
                        </div>
                        {rev.comment && <p style={{ margin: "4px 0", fontSize: 13, color: "#334155", fontStyle: "italic" }}>"{rev.comment}"</p>}
                        <small style={{ color: "#94a3b8" }}>By {rev.reviewerName} · {new Date(rev.createdAt).toLocaleDateString()}</small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {/* TAB 4: Kitchen Settings */}
            {kitchenTab === "settings" && (
              <form className="admin-form-card" onSubmit={saveKitchenSettings}>
                <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 800 }}>⚙️ Update Kitchen Details</h3>
                <div className="admin-form-grid">
                  <div>
                    <label>Location</label>
                    <input value={settingsLocation} onChange={(e) => setSettingsLocation(e.target.value)} placeholder="e.g. Indirapuram, Ghaziabad" />
                  </div>
                  <div>
                    <label>Avg Delivery Time (mins)</label>
                    <input type="number" min="10" max="90" value={settingsTime} onChange={(e) => setSettingsTime(e.target.value)} />
                  </div>
                  <div>
                    <label>Cost for Two (₹)</label>
                    <input type="number" min="50" max="5000" value={settingsCost} onChange={(e) => setSettingsCost(e.target.value)} />
                  </div>
                  <div>
                    <label>Promo Offer Banner Text</label>
                    <input value={settingsOffer} onChange={(e) => setSettingsOffer(e.target.value)} placeholder="e.g. FLAT ₹100 OFF" maxLength={40} />
                  </div>
                </div>
                <button type="submit" className="partner-action" style={{ marginTop: 10 }}>
                  Save Kitchen Settings
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </div>
  );
}
