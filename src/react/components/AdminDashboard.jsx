import React, { useState } from "react";
import { getCuisineImageUrl } from "../utils/cuisineImages";

export default function AdminDashboard({
  adminOpen,
  setAdminOpen,
  adminStreamStatus,
  adminActiveTab,
  setAdminActiveTab,
  adminOrders,
  adminUsersList,
  setAdminUsersList,
  user,
  adminAdminsList,
  setAdminAdminsList,
  partnerApplications,
  pendingKitchenOwners,
  pendingKitchens,
  setAdminCouponsList,
  setAdminAnalytics,
  adminReviews,
  setAdminReviews,
  adminStreamError,
  adminUserFilter,
  setAdminUserFilter,
  approveUser,
  toggleUserStatus,
  approveAdmin,
  revokeAdmin,
  createAdmin,
  newAdminName,
  setNewAdminName,
  newAdminEmail,
  setNewAdminEmail,
  newAdminPhone,
  setNewAdminPhone,
  newAdminPassword,
  setNewAdminPassword,
  createRestaurant,
  newKitchenName,
  setNewKitchenName,
  newKitchenCuisines,
  setNewKitchenCuisines,
  newKitchenTime,
  setNewKitchenTime,
  newKitchenCost,
  setNewKitchenCost,
  newKitchenLocation,
  setNewKitchenLocation,
  newKitchenImage,
  setNewKitchenImage,
  createDish,
  dishTargetRestaurantId,
  setDishTargetRestaurantId,
  restaurants,
  newDishName,
  setNewDishName,
  newDishPrice,
  setNewDishPrice,
  newDishCategory,
  setNewDishCategory,
  newDishIsVeg,
  setNewDishIsVeg,
  newDishIsBestseller,
  setNewDishIsBestseller,
  newDishDesc,
  setNewDishDesc,
  createCoupon,
  newCouponCode,
  setNewCouponCode,
  newCouponDiscount,
  setNewCouponDiscount,
  newCouponFreeDel,
  setNewCouponFreeDel,
  newCouponMaxDisc,
  setNewCouponMaxDisc,
  newCouponMinOrder,
  setNewCouponMinOrder,
  newCouponDesc,
  setNewCouponDesc,
  adminCouponsList,
  adminAnalytics,
  partnerApplicationsError,
  approvePartner,
  approveKitchenOwner,
  approveSubmittedKitchen,
  rejectSubmittedKitchen,
  deleteCoupon,
  deleteRestaurant,
  sendOrderToPartnerQueue,
  cancelAdminOrder,
  deleteAdminOrder,
  deleteAdminUser,
  bulkDeleteAdminRecords,
  LiveDeliveryMap,
  api,
  openRootMasterSuite,
  reconnectLiveStream,
}) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [adminAdsList, setAdminAdsList] = useState([]);
  const [adBrandName, setAdBrandName] = useState("");
  const [adTitle, setAdTitle] = useState("");
  const [adDesc, setAdDesc] = useState("");
  const [adPlacement, setAdPlacement] = useState("FEED_SPONSORED");
  const [adDaypart, setAdDaypart] = useState("ALL");
  const [adKeywords, setAdKeywords] = useState("");
  const [adCta, setAdCta] = useState("Explore Offer");
  const [adPromo, setAdPromo] = useState("");
  const [adUrl, setAdUrl] = useState("");
  const [adImage, setAdImage] = useState("");
  const [adBudget, setAdBudget] = useState(5000);
  const [newUserRole, setNewUserRole] = useState("delivery_partner");
  const [newUserName, setNewUserName] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserPhone, setNewUserPhone] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");
  const [newUserMsg, setNewUserMsg] = useState("");
  if (!adminOpen) return null;

  const toggleSelectId = (id) => {
    const sid = String(id);
    setSelectedIds((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]));
  };

  const toggleSelectAll = (ids) => {
    const clean = ids.map(String);
    const allChecked = clean.length > 0 && clean.every((id) => selectedIds.includes(id));
    setSelectedIds(allChecked ? [] : clean);
  };

  const renderBulkBar = (entity, ids) => {
    if (!user?.isRootAdmin || !bulkDeleteAdminRecords || ids.length === 0) return null;
    const clean = ids.map(String);
    const allChecked = clean.length > 0 && clean.every((id) => selectedIds.includes(id));
    const selectedInTab = clean.filter((id) => selectedIds.includes(id));
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "6px 12px", marginBottom: 10 }}>
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
          <input type="checkbox" checked={allChecked} onChange={() => toggleSelectAll(clean)} style={{ width: "auto" }} />
          Select All ({clean.length})
        </label>
        {selectedInTab.length > 0 && (
          <button
            type="button"
            className="danger-confirm-btn"
            style={{ padding: "4px 12px", fontSize: 11 }}
            onClick={() => bulkDeleteAdminRecords(entity, selectedInTab, () => setSelectedIds([]))}
          >
            🗑️ Delete Selected ({selectedInTab.length})
          </button>
        )}
      </div>
    );
  };

  const totalPendingApps = partnerApplications.length + pendingKitchenOwners.length + pendingKitchens.length;

  return (
    <div className="modal-backdrop" onMouseDown={() => setAdminOpen(false)}>
      <section className="admin-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="admin-dashboard-heading">
          <div>
            <h2>Admin Control Center</h2>
            <p className="muted">
              Live orders, delivery partner applications, and kitchen management
            </p>
          </div>
          <div className="admin-dashboard-actions">
            {user?.isRootAdmin && openRootMasterSuite && (
              <button
                type="button"
                className="partner-action"
                style={{ background: "#9d174d", padding: "6px 12px", fontSize: 12 }}
                onClick={openRootMasterSuite}
              >
                👑 Root Master Analytics
              </button>
            )}
            <button
              type="button"
              className={`live-status-pill ${adminStreamStatus}`}
              onClick={reconnectLiveStream}
              title="Click to refresh & reconnect live updates"
            >
              <span className="live-dot" aria-hidden="true" />
              <span>
                {adminStreamStatus === "live"
                  ? "Live updates"
                  : adminStreamStatus === "connecting"
                    ? "Connecting…"
                    : adminStreamStatus === "reconnecting"
                      ? "Reconnecting…"
                      : adminStreamStatus === "error"
                        ? "Connection error"
                        : "Offline"}
              </span>
            </button>
            <button type="button" className="close" onClick={() => setAdminOpen(false)}>×</button>
          </div>
        </div>

        {/* Admin Tabs */}
        <div className="admin-tab-row">
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "orders" ? "active" : ""}`}
            onClick={() => setAdminActiveTab("orders")}
          >
            Live Orders ({adminOrders.length})
          </button>
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "users" ? "active" : ""}`}
            onClick={() => {
              setAdminActiveTab("users");
              api("/api/admin/users").then(setAdminUsersList).catch(() => {});
            }}
          >
            👥 Users Directory ({adminUsersList.length})
          </button>
          {user?.isRootAdmin && (
            <button
              type="button"
              className={`admin-nav-tab ${adminActiveTab === "root-console" ? "active" : ""}`}
              style={{
                background: adminActiveTab === "root-console" ? "#9d174d" : "#fdf2f8",
                color: adminActiveTab === "root-console" ? "#ffffff" : "#9d174d",
                borderColor: "#f472b6"
              }}
              onClick={() => {
                setAdminActiveTab("root-console");
                api("/api/admin/admins").then((d) => setAdminAdminsList(d.admins || [])).catch(() => {});
              }}
            >
              👑 Root Admin Console
            </button>
          )}
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "applications" ? "active" : ""}`}
            onClick={() => setAdminActiveTab("applications")}
          >
            Applications ({totalPendingApps})
          </button>
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "add-kitchen" ? "active" : ""}`}
            onClick={() => setAdminActiveTab("add-kitchen")}
          >
            + Add Kitchen
          </button>
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "add-dish" ? "active" : ""}`}
            onClick={() => setAdminActiveTab("add-dish")}
          >
            + Add Dish to Menu
          </button>
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "coupons" ? "active" : ""}`}
            onClick={() => {
              setAdminActiveTab("coupons");
              api("/api/coupons/active").then(setAdminCouponsList).catch(() => {});
            }}
          >
            Manage Coupons
          </button>
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "analytics" ? "active" : ""}`}
            onClick={() => {
              setAdminActiveTab("analytics");
              api("/api/admin/analytics").then(setAdminAnalytics).catch(() => {});
            }}
          >
            📊 Analytics
          </button>
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "reviews" ? "active" : ""}`}
            onClick={() => {
              setAdminActiveTab("reviews");
              api("/api/admin/reviews").then(setAdminReviews).catch(() => {});
            }}
          >
            ⭐ Reviews ({adminReviews.length})
          </button>
          <button
            type="button"
            className={`admin-nav-tab ${adminActiveTab === "brand-ads" ? "active" : ""}`}
            onClick={() => {
              setAdminActiveTab("brand-ads");
              api("/api/admin/ads").then(setAdminAdsList).catch(() => {});
            }}
          >
            📢 Brand Ads ({adminAdsList.length})
          </button>
        </div>

        {adminStreamError && (
          <p className="admin-stream-error" role="alert">{adminStreamError}</p>
        )}

        {/* TAB: Users & Partners Directory */}
        {adminActiveTab === "users" && (
          <div className="admin-form-card" style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>👥 Users &amp; Partners Directory</h3>
                <p className="muted" style={{ margin: "2px 0 0", fontSize: 12 }}>
                  View complete registered profiles of customers, delivery partners, and kitchen owners
                </p>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {["all", "customer", "delivery_partner", "kitchen_owner"].map((f) => (
                  <button
                    type="button"
                    key={f}
                    style={{
                      padding: "6px 12px",
                      borderRadius: 8,
                      fontSize: 11,
                      fontWeight: 700,
                      border: "1px solid #cbd5e1",
                      background: adminUserFilter === f ? "#ea580c" : "#f8fafc",
                      color: adminUserFilter === f ? "#fff" : "#475569",
                      cursor: "pointer"
                    }}
                    onClick={() => setAdminUserFilter(f)}
                  >
                    {f === "all" ? "All Users" : f === "customer" ? "Customers" : f === "delivery_partner" ? "Delivery Partners" : "Kitchen Owners"}
                  </button>
                ))}
              </div>
            </div>

            <form
              style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: 12, marginBottom: 14 }}
              onSubmit={async (e) => {
                e.preventDefault();
                setNewUserMsg("");
                try {
                  const res = await api("/api/admin/users", {
                    method: "POST",
                    body: JSON.stringify({
                      role: newUserRole,
                      name: newUserName,
                      email: newUserEmail,
                      phone: newUserPhone,
                      password: newUserPassword,
                    }),
                  });
                  if (res?.user) {
                    setAdminUsersList((prev) => [res.user, ...prev]);
                  }
                  setNewUserMsg(res.message || "User created!");
                  setNewUserName("");
                  setNewUserEmail("");
                  setNewUserPhone("");
                  setNewUserPassword("");
                } catch (err) {
                  setNewUserMsg(err.message || "Failed to add user");
                }
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                <strong style={{ fontSize: 13 }}>➕ Add New Customer, Delivery Partner, or Kitchen Owner</strong>
                {newUserMsg && <span style={{ fontSize: 12, fontWeight: 700, color: /fail|error|already|valid|must/i.test(newUserMsg) ? "#dc2626" : "#15803d" }}>{newUserMsg}</span>}
              </div>
              <div className="admin-form-grid">
                <div>
                  <label>Account Role *</label>
                  <select value={newUserRole} onChange={(e) => setNewUserRole(e.target.value)}>
                    <option value="delivery_partner">🛵 Delivery Partner</option>
                    <option value="customer">👤 Customer</option>
                    <option value="kitchen_owner">🍳 Kitchen Owner</option>
                  </select>
                </div>
                <div>
                  <label>Full Name *</label>
                  <input required placeholder="e.g. Rohit Kumar" value={newUserName} onChange={(e) => setNewUserName(e.target.value)} />
                </div>
                <div>
                  <label>Email Address *</label>
                  <input required type="email" placeholder="e.g. rohit@truehomes.app" value={newUserEmail} onChange={(e) => setNewUserEmail(e.target.value)} />
                </div>
                <div>
                  <label>Mobile Number *</label>
                  <input required placeholder="+91 9876543210" value={newUserPhone} onChange={(e) => setNewUserPhone(e.target.value)} />
                </div>
                <div>
                  <label>Initial Password *</label>
                  <input required type="password" minLength={8} placeholder="Min 8 characters" value={newUserPassword} onChange={(e) => setNewUserPassword(e.target.value)} />
                </div>
              </div>
              <button type="submit" className="partner-action" style={{ marginTop: 8, padding: "7px 16px", fontSize: 12 }}>
                + Create &amp; Approve Account
              </button>
            </form>

            {adminUsersList.length === 0 ? (
              <p className="muted">No users found.</p>
            ) : (
              <>
                {renderBulkBar(
                  "users",
                  adminUsersList
                    .filter((u) => (adminUserFilter === "all" || u.role === adminUserFilter) && !u.isRootAdmin)
                    .map((u) => u._id)
                )}
                {adminUsersList
                  .filter((u) => adminUserFilter === "all" || u.role === adminUserFilter)
                  .map((u) => (
                    <div key={u._id} className="admin-user-card">
                      <div className="admin-user-header">
                        <div className="admin-user-info">
                          {user?.isRootAdmin && !u.isRootAdmin && (
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(String(u._id))}
                              onChange={() => toggleSelectId(u._id)}
                              style={{ width: "auto", cursor: "pointer" }}
                            />
                          )}
                          {u.avatar ? (
                          <img src={u.avatar} alt="" className="admin-user-avatar" />
                        ) : (
                          <span className="admin-user-avatar">{u.name?.charAt(0).toUpperCase() || "U"}</span>
                        )}
                        <div>
                          <strong style={{ fontSize: 14, color: "#0f172a" }}>{u.name}</strong>
                          <div style={{ fontSize: 12, color: "#64748b" }}>{u.email} {u.phone && `· ${u.phone}`}</div>
                        </div>
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span className={`admin-user-badge ${u.role === "customer" ? "badge-customer" : u.role === "delivery_partner" ? "badge-partner" : "badge-kitchen"}`}>
                          {u.role === "customer" ? "👤 Customer" : u.role === "delivery_partner" ? "🛵 Delivery Rider" : "🍳 Kitchen Owner"}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 700, color: u.isApproved ? "#059669" : "#c2410c" }}>
                          {u.isApproved ? "✅ Approved" : "⏳ Pending Approval"}
                        </span>
                        {!u.isApproved && (
                          <button
                            type="button"
                            style={{ padding: "4px 10px", background: "#059669", color: "#fff", border: 0, borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                            onClick={() => approveUser(u._id)}
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          style={{ padding: "4px 10px", background: "#f1f5f9", color: "#334155", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                          onClick={() => toggleUserStatus(u._id)}
                        >
                          {u.isAvailable !== false ? "Active" : "Disabled"}
                        </button>
                        {user?.isRootAdmin && deleteAdminUser && !u.isRootAdmin && (
                          <button
                            type="button"
                            style={{ padding: "4px 10px", background: "#fef2f2", color: "#991b1b", border: "1px solid #fca5a5", borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                            onClick={() => deleteAdminUser(u)}
                          >
                            🗑️ Delete User
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="admin-user-details">
                      <div><b>Wallet Balance:</b> ₹{u.walletBalance || 0}</div>
                      <div><b>Dietary:</b> {u.dietaryPreference || "All"}</div>
                      <div><b>Gender:</b> {u.gender || "N/A"}</div>
                      <div><b>DOB:</b> {u.dateOfBirth || "N/A"}</div>
                      {u.bio && <div style={{ gridColumn: "1 / -1" }}><b>Bio:</b> “{u.bio}”</div>}
                      <div style={{ gridColumn: "1 / -1" }}>
                        <b>Addresses ({(u.addresses || []).length}):</b>{" "}
                        {(u.addresses || []).length === 0
                          ? "None saved"
                          : u.addresses.map((a) => `${a.label}: ${a.address}`).join(" | ")}
                      </div>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}

        {/* TAB: Root Admin Console */}
        {adminActiveTab === "root-console" && user?.isRootAdmin && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 14 }}>
            <div style={{ background: "#fdf2f8", border: "1px solid #f472b6", borderRadius: 12, padding: "14px 18px", color: "#831843" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 800, marginBottom: 4 }}>
                <span>👑</span>
                <span>Root Administrator Master Console</span>
              </div>
              <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5 }}>
                You hold <b>exclusive Root Admin authority</b>. Only you can authorize, create, and revoke administrator accounts. Normal administrators cannot add other admins or access this console.
              </p>
            </div>

            <div className="admin-form-card">
              <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 800 }}>System Administrators ({adminAdminsList.length})</h3>
              {renderBulkBar("admins", adminAdminsList.filter((a) => !a.isRootAdmin).map((a) => a._id))}
              {adminAdminsList.map((adm) => (
                <div key={adm._id} className="admin-user-card" style={{ borderLeft: adm.isRootAdmin ? "4px solid #db2777" : "4px solid #ea580c" }}>
                  <div className="admin-user-header">
                    <div className="admin-user-info">
                      {user?.isRootAdmin && !adm.isRootAdmin && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(String(adm._id))}
                          onChange={() => toggleSelectId(adm._id)}
                          style={{ width: "auto", cursor: "pointer" }}
                        />
                      )}
                      <span className="admin-user-avatar" style={{ background: adm.isRootAdmin ? "#be185d" : "#ea580c" }}>
                        {adm.isRootAdmin ? "👑" : "🛡️"}
                      </span>
                      <div>
                        <strong style={{ fontSize: 14 }}>{adm.name}</strong>
                        <div style={{ fontSize: 12, color: "#64748b" }}>{adm.email} {adm.phone && `· ${adm.phone}`}</div>
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className={`admin-user-badge ${adm.isRootAdmin ? "badge-root" : "badge-admin"}`}>
                        {adm.isRootAdmin ? "👑 ROOT ADMIN (System Owner)" : "🛡️ Admin"}
                      </span>
                      <span style={{ fontSize: 11, fontWeight: 700, color: adm.isApproved ? "#059669" : "#c2410c" }}>
                        {adm.isApproved ? "✅ Approved" : "⏳ Pending Root Approval"}
                      </span>
                      {!adm.isApproved && (
                        <button
                          type="button"
                          style={{ padding: "4px 10px", background: "#059669", color: "#fff", border: 0, borderRadius: 6, fontSize: 11, fontWeight: 800, cursor: "pointer" }}
                          onClick={() => approveAdmin(adm._id)}
                        >
                          Approve Admin
                        </button>
                      )}
                      {!adm.isRootAdmin && (
                        <>
                          <button
                            type="button"
                            style={{ padding: "4px 10px", background: "#fee2e2", color: "#991b1b", border: "1px solid #fca5a5", borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                            onClick={() => revokeAdmin(adm._id)}
                          >
                            Revoke Admin
                          </button>
                          <button
                            type="button"
                            style={{ padding: "4px 10px", background: "#dc2626", color: "#fff", border: 0, borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                            onClick={() => deleteAdminUser(adm)}
                          >
                            🗑️ Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <form className="admin-form-card" onSubmit={createAdmin}>
              <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 800 }}>Directly Assign / Authorize New Administrator</h3>
              <div className="admin-form-grid">
                <div>
                  <label>Full Name *</label>
                  <input required placeholder="e.g. Ananya Sen" value={newAdminName} onChange={(e) => setNewAdminName(e.target.value)} />
                </div>
                <div>
                  <label>Email Address *</label>
                  <input required type="email" placeholder="e.g. ananya.admin@truehomes.local" value={newAdminEmail} onChange={(e) => setNewAdminEmail(e.target.value)} />
                </div>
                <div>
                  <label>Phone Number *</label>
                  <input required placeholder="e.g. +91 9876543210" value={newAdminPhone} onChange={(e) => setNewAdminPhone(e.target.value)} />
                </div>
                <div>
                  <label>Initial Password *</label>
                  <input required type="password" placeholder="Min 8 characters" value={newAdminPassword} onChange={(e) => setNewAdminPassword(e.target.value)} />
                </div>
              </div>
              <button type="submit" className="checkout" style={{ width: "auto", padding: "10px 24px", marginTop: 12 }}>
                Authorise New Administrator
              </button>
            </form>
          </div>
        )}

        {/* TAB: Add Kitchen Form */}
        {adminActiveTab === "add-kitchen" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <form className="admin-form-card" onSubmit={createRestaurant}>
              <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 800 }}>Add New Restaurant / Cloud Kitchen</h3>
              <div className="admin-form-grid">
                <div>
                  <label>Kitchen Name *</label>
                  <input required placeholder="e.g. Royal Biryani Darbar" value={newKitchenName} onChange={(e) => setNewKitchenName(e.target.value)} />
                </div>
                <div>
                  <label>Cuisines (comma separated) *</label>
                  <input required placeholder="e.g. Biryani, Mughlai, Kebabs" value={newKitchenCuisines} onChange={(e) => setNewKitchenCuisines(e.target.value)} />
                </div>
                <div>
                  <label>Delivery Time (mins)</label>
                  <input type="number" min="10" max="90" value={newKitchenTime} onChange={(e) => setNewKitchenTime(e.target.value)} />
                </div>
                <div>
                  <label>Cost for Two (₹)</label>
                  <input type="number" min="50" max="5000" value={newKitchenCost} onChange={(e) => setNewKitchenCost(e.target.value)} />
                </div>
                <div>
                  <label>Location</label>
                  <input placeholder="e.g. Indirapuram, Ghaziabad" value={newKitchenLocation} onChange={(e) => setNewKitchenLocation(e.target.value)} />
                </div>
                <div>
                  <label>Cover Image URL (optional — auto-fetched from cuisine)</label>
                  <input placeholder="Leave blank to auto-fetch for cuisine" value={newKitchenImage} onChange={(e) => setNewKitchenImage(e.target.value)} />
                  {(newKitchenCuisines || newKitchenName || newKitchenImage) && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
                      <img
                        src={/^https:\/\//i.test(newKitchenImage.trim()) ? newKitchenImage.trim() : getCuisineImageUrl(newKitchenCuisines, newKitchenName)}
                        alt="Cuisine preview"
                        style={{ width: 52, height: 38, objectFit: "cover", borderRadius: 8, border: "1px solid #cbd5e1" }}
                      />
                      <span className="muted" style={{ fontSize: 11 }}>
                        {/^https:\/\//i.test(newKitchenImage.trim()) ? "Custom cover image" : "✨ Auto-matched cuisine photo"}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <button type="submit" className="partner-action" style={{ padding: "8px 20px" }}>
                Save &amp; Publish Kitchen
              </button>
            </form>

            <div className="admin-form-card">
              <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 800 }}>Live Restaurants ({restaurants.length})</h3>
              {renderBulkBar("restaurants", restaurants.map((r) => r._id))}
              <div style={{ display: "grid", gap: 8, maxHeight: 260, overflowY: "auto" }}>
                {restaurants.map((r) => (
                  <div
                    key={r._id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      padding: "8px 12px",
                      border: "1px solid #e2e8f0",
                      borderRadius: 10,
                      background: "#f8fafc"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {user?.isRootAdmin && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(String(r._id))}
                          onChange={() => toggleSelectId(r._id)}
                          style={{ width: "auto", cursor: "pointer" }}
                        />
                      )}
                      <div>
                        <strong>{r.name}</strong>
                        <div className="muted" style={{ fontSize: 12 }}>{(r.cuisines || []).join(", ")} · {r.location}</div>
                      </div>
                    </div>
                    {user?.isRootAdmin && (
                      <button
                        type="button"
                        className="ghost-btn"
                        style={{ color: "#dc2626", borderColor: "#fecaca", padding: "4px 10px", fontSize: 12 }}
                        onClick={() => deleteRestaurant(r._id, r.name)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB: Add Dish Form */}
        {adminActiveTab === "add-dish" && (
          <form className="admin-form-card" onSubmit={createDish}>
            <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 800 }}>Add Dish to Kitchen Menu</h3>
            <div className="admin-form-grid">
              <div>
                <label>Target Kitchen *</label>
                <select value={dishTargetRestaurantId || (restaurants[0]?._id || "")} onChange={(e) => setDishTargetRestaurantId(e.target.value)}>
                  {restaurants.map((r) => (
                    <option key={r._id} value={r._id}>{r.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label>Dish Name *</label>
                <input required placeholder="e.g. Butter Chicken Gravy" value={newDishName} onChange={(e) => setNewDishName(e.target.value)} />
              </div>
              <div>
                <label>Price (₹) *</label>
                <input type="number" min="1" required value={newDishPrice} onChange={(e) => setNewDishPrice(e.target.value)} />
              </div>
              <div>
                <label>Category</label>
                <input placeholder="e.g. Mains, Starters, Breads" value={newDishCategory} onChange={(e) => setNewDishCategory(e.target.value)} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 16, margin: "8px 0 12px" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", textTransform: "none", fontSize: 12 }}>
                <input type="checkbox" checked={newDishIsVeg} onChange={(e) => setNewDishIsVeg(e.target.checked)} />
                🌱 Pure Vegetarian
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", textTransform: "none", fontSize: 12 }}>
                <input type="checkbox" checked={newDishIsBestseller} onChange={(e) => setNewDishIsBestseller(e.target.checked)} />
                ★ Bestseller Dish
              </label>
            </div>
            <div style={{ marginBottom: 12 }}>
              <label>Description (optional)</label>
              <input placeholder="Short description of ingredients or preparation…" value={newDishDesc} onChange={(e) => setNewDishDesc(e.target.value)} />
            </div>
            <button type="submit" className="partner-action" style={{ padding: "8px 20px" }}>
              Add Dish to Menu
            </button>
          </form>
        )}

        {/* TAB: Manage Coupons */}
        {adminActiveTab === "coupons" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <form className="admin-form-card" onSubmit={createCoupon}>
              <h3 style={{ margin: "0 0 12px", fontSize: 15, fontWeight: 800 }}>Create Promotional Coupon</h3>
              <div className="admin-form-grid">
                <div>
                  <label>Coupon Code *</label>
                  <input required placeholder="e.g. FESTIVE40" value={newCouponCode} onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())} />
                </div>
                <div>
                  <label>Discount % *</label>
                  <input type="number" min="0" max="100" value={newCouponDiscount} onChange={(e) => setNewCouponDiscount(Number(e.target.value))} disabled={newCouponFreeDel} />
                </div>
                <div>
                  <label>Max Discount (₹)</label>
                  <input type="number" min="0" value={newCouponMaxDisc} onChange={(e) => setNewCouponMaxDisc(Number(e.target.value))} disabled={newCouponFreeDel} />
                </div>
                <div>
                  <label>Min Order Value (₹)</label>
                  <input type="number" min="0" value={newCouponMinOrder} onChange={(e) => setNewCouponMinOrder(Number(e.target.value))} />
                </div>
              </div>
              <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 12 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", textTransform: "none", fontSize: 13, fontWeight: 600 }}>
                  <input type="checkbox" checked={newCouponFreeDel} onChange={(e) => setNewCouponFreeDel(e.target.checked)} style={{ width: "auto" }} />
                  Is Free Delivery Coupon
                </label>
              </div>
              <div style={{ marginBottom: 12 }}>
                <label>Description / Terms</label>
                <input placeholder="e.g. 40% OFF up to ₹150 on orders above ₹199" value={newCouponDesc} onChange={(e) => setNewCouponDesc(e.target.value)} />
              </div>
              <button type="submit" className="partner-action" style={{ padding: "8px 20px" }}>
                Create Coupon
              </button>
            </form>

            <div className="admin-form-card" style={{ padding: 12 }}>
              <h3 style={{ margin: "0 0 12px", fontSize: 14, fontWeight: 800 }}>Active Coupons ({adminCouponsList.length})</h3>
              {adminCouponsList.length === 0 ? (
                <p className="muted">No active coupons found.</p>
              ) : (
                <table className="admin-coupon-table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Benefit</th>
                      <th>Min Order</th>
                      <th>Description</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminCouponsList.map((c, idx) => (
                      <tr key={c.code || idx}>
                        <td><span className="coupon-badge">{c.code}</span></td>
                        <td>
                          {c.isFreeDelivery
                            ? "Free Delivery"
                            : `${c.discountPercent}% OFF (max ₹${c.maxDiscount || 500})`}
                        </td>
                        <td>₹{c.minOrderValue || 0}</td>
                        <td className="muted">{c.description || "—"}</td>
                        <td>
                          {c._id && user?.isRootAdmin && (
                            <button
                              type="button"
                              className="ghost-btn"
                              style={{ color: "#dc2626", borderColor: "#fecaca", padding: "4px 10px", fontSize: 12 }}
                              onClick={() => deleteCoupon(c._id, c.code)}
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* TAB: Analytics */}
        {adminActiveTab === "analytics" && (
          <div className="admin-analytics-view">
            {!adminAnalytics ? (
              <p className="muted" style={{ padding: 20 }}>Loading business metrics…</p>
            ) : (
              <>
                <div className="analytics-metrics-grid">
                  <div className="metric-box">
                    <span className="metric-title">Total Orders</span>
                    <span className="metric-val">{adminAnalytics.totalOrders}</span>
                    <span className="metric-sub">{adminAnalytics.deliveredOrders} delivered</span>
                  </div>
                  <div className="metric-box highlight">
                    <span className="metric-title">Gross Revenue</span>
                    <span className="metric-val">₹{adminAnalytics.totalRevenue.toLocaleString()}</span>
                    <span className="metric-sub">Net delivered order value</span>
                  </div>
                  <div className="metric-box">
                    <span className="metric-title">Rider Tips</span>
                    <span className="metric-val">₹{adminAnalytics.totalTips.toLocaleString()}</span>
                    <span className="metric-sub">100% passed to riders</span>
                  </div>
                  <div className="metric-box">
                    <span className="metric-title">Active Kitchens</span>
                    <span className="metric-val">{adminAnalytics.activeKitchens}</span>
                    <span className="metric-sub">Onboarded partners</span>
                  </div>
                </div>

                <div className="admin-form-card" style={{ marginTop: 14 }}>
                  <h3 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 800 }}>Top Selling Items</h3>
                  {(!adminAnalytics.topItems || adminAnalytics.topItems.length === 0) ? (
                    <p className="muted">No sales recorded yet.</p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {adminAnalytics.topItems.map((item, idx) => (
                        <div key={item._id || idx} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f1f5f9", paddingBottom: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: "#1e293b" }}>#{idx + 1} {item._id}</span>
                          <span style={{ fontSize: 12, color: "#64748b" }}><b>{item.count}</b> orders (₹{item.volume.toLocaleString()})</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB: Reviews */}
        {adminActiveTab === "reviews" && (
          <div className="admin-form-card" style={{ marginTop: 14 }}>
            <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 800 }}>
              Customer Reviews &amp; Ratings ({adminReviews.length})
            </h3>
            {adminReviews.length === 0 ? (
              <p className="muted">No customer reviews submitted yet.</p>
            ) : (
              <div style={{ display: "grid", gap: 10, maxHeight: 420, overflowY: "auto" }}>
                {adminReviews.map((rev) => (
                  <div key={rev._id} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12, padding: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <div>
                        <strong>Order #{rev.orderCode}</strong>
                        <span style={{ fontSize: 12, color: "#64748b", marginLeft: 8 }}>by {rev.reviewerName}</span>
                      </div>
                      <span style={{ fontSize: 12, color: "#94a3b8" }}>{new Date(rev.createdAt).toLocaleDateString()}</span>
                    </div>
                    <div style={{ display: "flex", gap: 16, margin: "6px 0", fontSize: 13 }}>
                      <span>🍲 Food Rating: <b>{"★".repeat(rev.foodRating || 5)}</b> ({rev.foodRating}/5)</span>
                      {rev.deliveryRating && (
                        <span>🛵 Delivery Rating: <b>{"★".repeat(rev.deliveryRating)}</b> ({rev.deliveryRating}/5)</span>
                      )}
                    </div>
                    {rev.comment && (
                      <p style={{ margin: "6px 0 0", fontSize: 13, color: "#334155", fontStyle: "italic" }}>"{rev.comment}"</p>
                    )}
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 6, display: "flex", gap: 12 }}>
                      {rev.restaurantId?.name && <span>Kitchen: <b>{rev.restaurantId.name}</b></span>}
                      {rev.deliveryPartnerName && <span>Rider: <b>{rev.deliveryPartnerName}</b></span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB: Brand Ads */}
        {adminActiveTab === "brand-ads" && (
          <div style={{ display: "grid", gap: 16 }}>
            <form
              className="admin-form-card"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  const created = await api("/api/admin/ads", {
                    method: "POST",
                    body: JSON.stringify({
                      brandName: adBrandName,
                      title: adTitle,
                      description: adDesc,
                      placement: adPlacement,
                      daypart: adDaypart,
                      targetKeywords: adKeywords,
                      ctaText: adCta,
                      promoCode: adPromo,
                      targetUrl: adUrl,
                      imageUrl: adImage,
                      budgetInr: Number(adBudget) || 5000,
                      status: "ACTIVE",
                    }),
                  });
                  setAdminAdsList((prev) => [created, ...prev]);
                  setAdBrandName("");
                  setAdTitle("");
                  setAdDesc("");
                  setAdPromo("");
                  setAdUrl("");
                  setAdImage("");
                } catch (_) {}
              }}
            >
              <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 800 }}>📢 Publish New Brand Advertisement</h3>
              <div className="admin-form-grid">
                <div>
                  <label>Brand Name *</label>
                  <input required placeholder="e.g. Coca-Cola" value={adBrandName} onChange={(e) => setAdBrandName(e.target.value)} />
                </div>
                <div>
                  <label>Ad Headline *</label>
                  <input required placeholder="e.g. Free Drink on Combos" value={adTitle} onChange={(e) => setAdTitle(e.target.value)} />
                </div>
                <div>
                  <label>Placement</label>
                  <select value={adPlacement} onChange={(e) => setAdPlacement(e.target.value)}>
                    <option value="HERO_BANNER">🏆 Hero Banner</option>
                    <option value="DEAL_OF_THE_DAY">⚡ Deal of the Day</option>
                    <option value="SEARCH_SPONSORED">🔍 Brand on Search</option>
                    <option value="FEED_SPONSORED">🍽️ In-Feed Native Card</option>
                    <option value="CART_UPSELL">🛒 Cart Upsell</option>
                    <option value="TRACKER_JOURNEY">🛵 Order Tracker Journey</option>
                  </select>
                </div>
                <div>
                  <label>Dayparting</label>
                  <select value={adDaypart} onChange={(e) => setAdDaypart(e.target.value)}>
                    <option value="ALL">All Day</option>
                    <option value="LUNCH">Lunch Peak</option>
                    <option value="DINNER">Dinner Peak</option>
                  </select>
                </div>
                <div>
                  <label>Keywords (Optional)</label>
                  <input placeholder="biryani, pizza, cold drink" value={adKeywords} onChange={(e) => setAdKeywords(e.target.value)} />
                </div>
                <div>
                  <label>Budget (₹)</label>
                  <input type="number" min="0" value={adBudget} onChange={(e) => setAdBudget(Number(e.target.value))} />
                </div>
                <div>
                  <label>CTA Label</label>
                  <input value={adCta} onChange={(e) => setAdCta(e.target.value)} />
                </div>
                <div>
                  <label>Promo Code (Optional)</label>
                  <input value={adPromo} onChange={(e) => setAdPromo(e.target.value.toUpperCase())} />
                </div>
                <div>
                  <label>Target URL (Optional)</label>
                  <input type="url" placeholder="https://..." value={adUrl} onChange={(e) => setAdUrl(e.target.value)} />
                </div>
                <div>
                  <label>Image URL (Optional)</label>
                  <input type="url" placeholder="https://..." value={adImage} onChange={(e) => setAdImage(e.target.value)} />
                </div>
              </div>
              <div style={{ marginBottom: 10 }}>
                <label>Description</label>
                <input placeholder="Short campaign copy…" value={adDesc} onChange={(e) => setAdDesc(e.target.value)} />
              </div>
              <button type="submit" className="partner-action">Publish Brand Ad</button>
            </form>

            <div className="admin-form-card">
              <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 800 }}>All Brand Campaigns ({adminAdsList.length})</h3>
              {adminAdsList.length === 0 ? (
                <p className="muted">No brand campaigns submitted yet.</p>
              ) : (
                <div className="admin-order-list">
                  {adminAdsList.map((ad) => {
                    const ctr = ad.impressions > 0 ? ((ad.clicks / ad.impressions) * 100).toFixed(1) : "0.0";
                    return (
                      <article key={ad._id} className="admin-order">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong>{ad.brandName} — {ad.title}</strong>
                          <span className="coupon-badge">{ad.placement} · {ad.status}</span>
                        </div>
                        <p className="muted" style={{ fontSize: 12, margin: "4px 0" }}>
                          Budget: ₹{ad.budgetInr || 0} · Views: {ad.impressions || 0} · Clicks: {ad.clicks || 0} · CTR: {ctr}%
                          {ad.advertiserEmail ? ` · Contact: ${ad.advertiserEmail}` : ""}
                        </p>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                          {ad.status !== "ACTIVE" && (
                            <button
                              type="button"
                              className="partner-action"
                              style={{ padding: "4px 10px", fontSize: 11, background: "#059669" }}
                              onClick={async () => {
                                const upd = await api(`/api/admin/ads/${ad._id}`, { method: "PATCH", body: JSON.stringify({ status: "ACTIVE" }) });
                                setAdminAdsList((prev) => prev.map((x) => (x._id === ad._id ? upd : x)));
                              }}
                            >
                              Approve / Activate
                            </button>
                          )}
                          {ad.status === "ACTIVE" && (
                            <button
                              type="button"
                              className="ghost-btn"
                              style={{ padding: "4px 10px", fontSize: 11 }}
                              onClick={async () => {
                                const upd = await api(`/api/admin/ads/${ad._id}`, { method: "PATCH", body: JSON.stringify({ status: "PAUSED" }) });
                                setAdminAdsList((prev) => prev.map((x) => (x._id === ad._id ? upd : x)));
                              }}
                            >
                              Pause
                            </button>
                          )}
                          {ad.status === "PENDING" && (
                            <button
                              type="button"
                              className="ghost-btn"
                              style={{ padding: "4px 10px", fontSize: 11, color: "#b45309" }}
                              onClick={async () => {
                                const upd = await api(`/api/admin/ads/${ad._id}`, { method: "PATCH", body: JSON.stringify({ status: "REJECTED" }) });
                                setAdminAdsList((prev) => prev.map((x) => (x._id === ad._id ? upd : x)));
                              }}
                            >
                              Reject
                            </button>
                          )}
                          {user?.isRootAdmin && (
                            <button
                              type="button"
                              className="ghost-btn"
                              style={{ padding: "4px 10px", fontSize: 11, color: "#dc2626", borderColor: "#fecaca" }}
                              onClick={async () => {
                                await api(`/api/admin/ads/${ad._id}`, { method: "DELETE" });
                                setAdminAdsList((prev) => prev.filter((x) => x._id !== ad._id));
                              }}
                            >
                              🗑️ Delete
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB: Applications (Riders, Kitchen Owners, Self-Onboarded Kitchens) */}
        {adminActiveTab === "applications" && (
          <section className="partner-approval-section">
            <h3>Delivery partner applications</h3>
            {partnerApplicationsError && <p className="admin-stream-error" role="alert">{partnerApplicationsError}</p>}
            {partnerApplications.length === 0 ? (
              <p className="muted">No pending delivery partner applications.</p>
            ) : (
              <div className="partner-application-list">
                {partnerApplications.map((partner) => (
                  <article className="partner-application" key={partner._id}>
                    <div><strong>{partner.name}</strong><span>{partner.email} · {partner.phone || "No phone"}</span></div>
                    <button type="button" onClick={() => approvePartner(partner._id)}>Approve</button>
                  </article>
                ))}
              </div>
            )}

            <h3 style={{ marginTop: 22 }}>Kitchen owner applications</h3>
            {pendingKitchenOwners.length === 0 ? (
              <p className="muted">No pending kitchen owner applications.</p>
            ) : (
              <div className="partner-application-list">
                {pendingKitchenOwners.map((owner) => (
                  <article className="partner-application" key={owner._id}>
                    <div><strong>{owner.name}</strong><span>{owner.email} · {owner.phone || "No phone"}</span></div>
                    <button type="button" onClick={() => approveKitchenOwner(owner._id)}>Approve Kitchen Owner</button>
                  </article>
                ))}
              </div>
            )}

            <h3 style={{ marginTop: 22 }}>Self-Onboarded Kitchens Awaiting Approval</h3>
            {pendingKitchens.length === 0 ? (
              <p className="muted">No pending kitchen submissions.</p>
            ) : (
              <div className="partner-application-list">
                {pendingKitchens.map((k) => (
                  <article className="partner-application" key={k._id}>
                    <div>
                      <strong>{k.name}</strong>
                      <span>{(k.cuisines || []).join(", ")} · {k.location} {k.ownerId?.name ? `· Owner: ${k.ownerId.name}` : ""}</span>
                    </div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button type="button" onClick={() => approveSubmittedKitchen(k._id)}>Approve &amp; Publish</button>
                      <button
                        type="button"
                        className="ghost-btn"
                        style={{ color: "#dc2626", borderColor: "#fecaca" }}
                        onClick={() => rejectSubmittedKitchen(k._id, k.name)}
                      >
                        Reject
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB: Live Orders */}
        {adminActiveTab === "orders" && (
          adminOrders.length === 0 ? (
            <p className="muted">
              {adminStreamStatus === "live" ? "No orders found." : "Loading orders…"}
            </p>
          ) : (
            <div>
              {renderBulkBar("orders", adminOrders.map((o) => o._id))}
              <div className="admin-order-list">
                {adminOrders.map((order) => (
                  <article className="admin-order" key={order._id}>
                    <div>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                        {user?.isRootAdmin && (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(String(order._id))}
                            onChange={() => toggleSelectId(order._id)}
                            style={{ width: "auto" }}
                          />
                        )}
                        <strong>{order.orderCode}</strong>
                      </label>
                      <span className={`order-status ${String(order.status).toLowerCase()}`}>
                        {order.status} · {order.paymentStatus}
                      </span>
                    </div>
                  <p><b>Customer:</b> {order.customerName || "Not provided"}</p>
                  <p><b>Phone:</b> {order.customerPhone || "Not provided"}</p>
                  <p><b>Address:</b> {order.deliveryAddress || "Not provided"}</p>
                  <p><b>Restaurant:</b> {order.restaurantName}</p>
                  <p><b>Items:</b> {(order.items || []).map((item) => `${item.name} ×${item.qty}`).join(", ") || "Not provided"}</p>
                  <p><b>Total:</b> ₹{order.grandTotal}</p>
                  <p><b>Placed:</b> {order.createdAt ? new Date(order.createdAt).toLocaleString() : "Not provided"}</p>
                  {order.assignedPartnerId && <p><b>Delivery partner:</b> {order.assignedPartnerName || "Assigned"}</p>}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                    {order.status === "CONFIRMED" && (
                      <button type="button" className="partner-action" onClick={() => sendOrderToPartnerQueue(order)}>
                        Send to partner claim queue
                      </button>
                    )}
                    {user?.isRootAdmin && !["DELIVERED", "CANCELLED"].includes(order.status) && cancelAdminOrder && (
                      <button
                        type="button"
                        className="ghost-btn"
                        style={{ color: "#dc2626", borderColor: "#fecaca", fontSize: 12, padding: "6px 12px" }}
                        onClick={() => cancelAdminOrder(order)}
                      >
                        ✕ Cancel Order
                      </button>
                    )}
                    {user?.isRootAdmin && deleteAdminOrder && (
                      <button
                        type="button"
                        className="ghost-btn"
                        style={{ color: "#991b1b", borderColor: "#fca5a5", background: "#fef2f2", fontSize: 12, padding: "6px 12px" }}
                        onClick={() => deleteAdminOrder(order)}
                      >
                        🗑️ Delete Order
                      </button>
                    )}
                  </div>
                  {order.status === "PREPARING" && !order.assignedPartnerId && (
                    <p className="muted">Available in the delivery partner claim queue.</p>
                  )}
                  {order.assignedPartnerId && <LiveDeliveryMap order={order} />}
                </article>
              ))}
              </div>
            </div>
          )
        )}
      </section>
    </div>
  );
}
