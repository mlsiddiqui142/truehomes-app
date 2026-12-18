import React from "react";

export default function ProfileModal({
  profileOpen,
  setProfileOpen,
  user,
  setUser,
  walletData,
  hasActiveTransaction,
  profileActiveTab,
  setProfileActiveTab,
  profileNameInput,
  setProfileNameInput,
  profilePhoneInput,
  setProfilePhoneInput,
  profileAvatarInput,
  setProfileAvatarInput,
  profileBioInput,
  setProfileBioInput,
  profileDietaryInput,
  setProfileDietaryInput,
  profileDobInput,
  setProfileDobInput,
  profileGenderInput,
  setProfileGenderInput,
  updateProfile,
  selectedAddress,
  setSelectedAddress,
  setNotice,
  editingAddrId,
  setEditingAddrId,
  editAddrLabel,
  setEditAddrLabel,
  editAddrText,
  setEditAddrText,
  saveEditedAddress,
  deleteProfileAddress,
  profileAddrLabel,
  setProfileAddrLabel,
  profileAddrText,
  setProfileAddrText,
  addProfileAddress,
  api,
  requestPushSubscription,
}) {
  if (!profileOpen || !user) return null;

  return (
    <div className="modal-backdrop" onMouseDown={() => setProfileOpen(false)}>
      <section className="profile-modal enhanced-profile-modal" onMouseDown={(e) => e.stopPropagation()}>
        {/* Modal Header */}
        <div className="admin-dashboard-heading" style={{ borderBottom: "1px solid #e2e8f0", paddingBottom: 12, marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div className="profile-avatar-wrapper">
              {user.avatar ? (
                <img src={user.avatar} alt={user.name} className="profile-avatar-img" />
              ) : (
                <div className="profile-avatar-placeholder">
                  {user.name ? user.name.charAt(0).toUpperCase() : "U"}
                </div>
              )}
              <span className="profile-role-badge">
                {user.role === "admin" ? "🛡️ Admin" : user.role === "delivery_partner" ? "🛵 Delivery" : user.role === "kitchen_owner" ? "🍳 Kitchen" : "🌟 Foodie"}
              </span>
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: 20 }}>{user.name}</h2>
              <p className="muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
                {user.email} {user.phone && `· ${user.phone}`}
              </p>
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                <label className="ghost-btn" style={{ padding: "3px 10px", fontSize: 11, cursor: "pointer" }}>
                  📷 Upload Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    capture="user"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const img = new Image();
                      const reader = new FileReader();
                      reader.onload = () => {
                        img.onload = async () => {
                          const canvas = document.createElement("canvas");
                          canvas.width = 240;
                          canvas.height = 240;
                          const ctx = canvas.getContext("2d");
                          const size = Math.min(img.width, img.height);
                          ctx.drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, 240, 240);
                          const imageData = canvas.toDataURL("image/jpeg", 0.8);
                          try {
                            const res = await api("/api/user/avatar", {
                              method: "POST",
                              body: JSON.stringify({ imageData }),
                            });
                            setUser((prev) => ({ ...prev, avatar: res.avatar }));
                            setProfileAvatarInput(res.avatar);
                            setNotice(res.message || "Profile photo updated!");
                          } catch (err) {
                            setNotice(err.message || "Failed to upload photo");
                          }
                        };
                        img.src = reader.result;
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {user.avatar && (
                  <button
                    type="button"
                    className="ghost-btn"
                    style={{ padding: "3px 10px", fontSize: 11, color: "#dc2626", borderColor: "#fecaca" }}
                    onClick={async () => {
                      try {
                        await api("/api/user/avatar", { method: "DELETE" });
                        setUser((prev) => ({ ...prev, avatar: "" }));
                        setProfileAvatarInput("");
                        setNotice("Profile photo removed");
                      } catch (err) {
                        setNotice(err.message || "Failed to remove photo");
                      }
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
          <button type="button" className="close" onClick={() => setProfileOpen(false)}>×</button>
        </div>

        {/* Quick Stats Banner */}
        <div className="profile-quick-stats">
          <div className="stat-pill">
            <span className="stat-icon">💰</span>
            <div>
              <small>Wallet Balance</small>
              <strong>₹{user.walletBalance || walletData.balance || 0}</strong>
            </div>
          </div>
          <div className="stat-pill">
            <span className="stat-icon">📦</span>
            <div>
              <small>Saved Addresses</small>
              <strong>{(user.addresses || []).length} Places</strong>
            </div>
          </div>
          <div className="stat-pill">
            <span className="stat-icon">🥗</span>
            <div>
              <small>Dietary Mode</small>
              <strong style={{ textTransform: "capitalize" }}>{(user.dietaryPreference || "All").replace("_", " ")}</strong>
            </div>
          </div>
        </div>

        {hasActiveTransaction && (
          <div className="profile-active-order-lock" style={{ margin: "12px 0 6px" }}>
            🔒 <b>Profile &amp; Address Updates Locked:</b> You currently have an active order or delivery transaction running. Profile and address modifications are temporarily locked until delivery is completed.
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="profile-nav-tabs">
          <button
            type="button"
            className={`profile-tab-btn ${profileActiveTab === "overview" ? "active" : ""}`}
            onClick={() => setProfileActiveTab("overview")}
          >
            📋 Overview
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${profileActiveTab === "edit" ? "active" : ""}`}
            onClick={() => {
              setProfileNameInput(user.name || "");
              setProfilePhoneInput(user.phone || "");
              setProfileAvatarInput(user.avatar || "");
              setProfileBioInput(user.bio || "");
              setProfileDietaryInput(user.dietaryPreference || "all");
              setProfileDobInput(user.dateOfBirth || "");
              setProfileGenderInput(user.gender || "prefer_not_to_say");
              setProfileActiveTab("edit");
            }}
          >
            ✏️ Edit Profile
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${profileActiveTab === "addresses" ? "active" : ""}`}
            onClick={() => setProfileActiveTab("addresses")}
          >
            📍 Addresses ({(user.addresses || []).length})
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${profileActiveTab === "preferences" ? "active" : ""}`}
            onClick={() => setProfileActiveTab("preferences")}
          >
            ⚙️ Preferences
          </button>
        </div>

        {/* TAB 1: OVERVIEW */}
        {profileActiveTab === "overview" && (
          <div className="profile-tab-content">
            <div className="profile-details-grid">
              <div className="profile-detail-item">
                <span className="detail-label">Full Name</span>
                <span className="detail-value">{user.name}</span>
              </div>
              <div className="profile-detail-item">
                <span className="detail-label">Registered Email</span>
                <span className="detail-value">{user.email}</span>
              </div>
              <div className="profile-detail-item">
                <span className="detail-label">Phone Number</span>
                <span className="detail-value">{user.phone || "Not set (Click Edit to add)"}</span>
              </div>
              <div className="profile-detail-item">
                <span className="detail-label">Account Role</span>
                <span className="detail-value" style={{ textTransform: "capitalize" }}>
                  {String(user.role).replace("_", " ")}
                </span>
              </div>
              <div className="profile-detail-item">
                <span className="detail-label">Dietary Preference</span>
                <span className="detail-value" style={{ textTransform: "capitalize" }}>
                  {user.dietaryPreference === "veg_only" ? "🟢 Pure Veg" : user.dietaryPreference === "vegan" ? "🌱 Vegan" : user.dietaryPreference === "non_veg" ? "🍗 Non-Veg" : "🍽️ No Restriction (All)"}
                </span>
              </div>
              <div className="profile-detail-item">
                <span className="detail-label">Birthday</span>
                <span className="detail-value">{user.dateOfBirth || "Add birthday for special offers"}</span>
              </div>
              {user.bio && (
                <div className="profile-detail-item" style={{ gridColumn: "1 / -1" }}>
                  <span className="detail-label">Bio / Food Tagline</span>
                  <span className="detail-value">“{user.bio}”</span>
                </div>
              )}
            </div>

            <div style={{ marginTop: 16, display: "flex", gap: 10 }}>
              <button
                type="button"
                className="partner-action"
                onClick={() => setProfileActiveTab("edit")}
                style={{ flex: 1, padding: "10px 18px", fontSize: 13 }}
              >
                ✏️ Edit Personal Info &amp; Photo
              </button>
              <button
                type="button"
                className="pill"
                onClick={() => setProfileActiveTab("addresses")}
                style={{ padding: "10px 18px", fontSize: 13, border: "1px solid #cbd5e1" }}
              >
                📍 Manage Addresses
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: EDIT PROFILE FORM */}
        {profileActiveTab === "edit" && (
          <form className="profile-tab-content" onSubmit={updateProfile}>
            <div className="avatar-picker-section">
              <label style={{ fontSize: 13, fontWeight: 700, display: "block", marginBottom: 6 }}>
                Profile Photo / Avatar
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
                {profileAvatarInput ? (
                  <img src={profileAvatarInput} alt="Preview" className="avatar-preview-circle" />
                ) : (
                  <div className="avatar-preview-circle placeholder">
                    {profileNameInput ? profileNameInput.charAt(0).toUpperCase() : "U"}
                  </div>
                )}
                <input
                  type="url"
                  value={profileAvatarInput}
                  onChange={(e) => setProfileAvatarInput(e.target.value)}
                  placeholder="Paste image URL (https://...)"
                  style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 13 }}
                />
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 14 }}>
                <small style={{ color: "#64748b" }}>Presets:</small>
                {[
                  { icon: "👨‍🍳", url: "https://images.unsplash.com/photo-1577219491135-ce391730fb2c?w=150" },
                  { icon: "🍕", url: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=150" },
                  { icon: "🧑‍💼", url: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150" },
                  { icon: "🛵", url: "https://images.unsplash.com/photo-1526367790999-0150786686a2?w=150" }
                ].map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setProfileAvatarInput(p.url)}
                    style={{ background: "#f1f5f9", border: "1px solid #cbd5e1", borderRadius: "50%", width: 32, height: 32, cursor: "pointer", fontSize: 16 }}
                    title="Use preset"
                  >
                    {p.icon}
                  </button>
                ))}
                {profileAvatarInput && (
                  <button
                    type="button"
                    onClick={() => setProfileAvatarInput("")}
                    style={{ background: "none", border: "none", color: "#ef4444", fontSize: 11, cursor: "pointer" }}
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="admin-form-grid" style={{ marginBottom: 12 }}>
              <div>
                <label>Full Name *</label>
                <input
                  value={profileNameInput}
                  onChange={(e) => setProfileNameInput(e.target.value)}
                  placeholder="Your full name"
                  required
                />
              </div>
              <div>
                <label>Phone Number</label>
                <input
                  value={profilePhoneInput}
                  onChange={(e) => setProfilePhoneInput(e.target.value)}
                  placeholder="+91 9876543210"
                />
              </div>
              <div>
                <label>Date of Birth</label>
                <input
                  type="date"
                  value={profileDobInput}
                  onChange={(e) => setProfileDobInput(e.target.value)}
                />
              </div>
              <div>
                <label>Gender</label>
                <select
                  value={profileGenderInput}
                  onChange={(e) => setProfileGenderInput(e.target.value)}
                  style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13 }}
                >
                  <option value="prefer_not_to_say">Prefer not to say</option>
                  <option value="female">Female</option>
                  <option value="male">Male</option>
                  <option value="other">Other</option>
                </select>
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label>Bio / Food Motto</label>
              <input
                value={profileBioInput}
                onChange={(e) => setProfileBioInput(e.target.value)}
                placeholder="e.g. Biryani lover & chai enthusiast"
                maxLength={160}
                style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13 }}
              />
              <small style={{ color: "#94a3b8", display: "block", marginTop: 4 }}>
                {160 - profileBioInput.length} characters remaining
              </small>
            </div>

            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="submit"
                className="partner-action"
                style={{ flex: 1, padding: "10px 20px", opacity: hasActiveTransaction ? 0.6 : 1 }}
                disabled={hasActiveTransaction}
              >
                {hasActiveTransaction ? "🔒 Locked during active order" : "💾 Save Profile Changes"}
              </button>
              <button
                type="button"
                className="pill"
                onClick={() => setProfileActiveTab("overview")}
                style={{ padding: "10px 18px", border: "1px solid #cbd5e1" }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* TAB 3: SAVED ADDRESSES */}
        {profileActiveTab === "addresses" && (
          <div className="profile-tab-content">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 14 }}>Your Delivery Locations ({(user.addresses || []).length})</h3>
              <small style={{ color: "#64748b" }}>Zomato/Swiggy instant select</small>
            </div>

            {(!user.addresses || user.addresses.length === 0) ? (
              <p className="muted" style={{ fontSize: 13, textAlign: "center", padding: "16px 0" }}>
                No saved addresses found. Add your Home, Work, or Friends' place below!
              </p>
            ) : (
              <div style={{ maxHeight: 220, overflowY: "auto", marginBottom: 14, paddingRight: 4 }}>
                {user.addresses.map((a) => (
                  <div className="address-item-card" key={a._id || a.address}>
                    <div style={{ flex: 1 }}>
                      <span className="addr-label">
                        {a.label === "Home" ? "🏠 Home" : a.label === "Office" || a.label === "Work" ? "🏢 Work" : "📍 " + (a.label || "Other")}
                      </span>
                      <span style={{ fontSize: 13, color: "#1e293b", fontWeight: 500, display: "block", marginTop: 4 }}>
                        {a.address}
                      </span>
                      {selectedAddress === a.address && (
                        <span style={{ fontSize: 11, color: "#16a34a", fontWeight: 700 }}>✓ Selected for current delivery</span>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <button
                        type="button"
                        className="addr-action-btn select-btn"
                        onClick={() => {
                          setSelectedAddress(a.address);
                          setNotice(`Selected address: ${a.label} (${a.address})`);
                        }}
                        title="Select as current address"
                      >
                        Select
                      </button>
                      {a._id && (
                        <button
                          type="button"
                          className="addr-action-btn edit-btn"
                          disabled={hasActiveTransaction}
                          style={{ opacity: hasActiveTransaction ? 0.5 : 1 }}
                          onClick={() => {
                            setEditingAddrId(a._id);
                            setEditAddrLabel(a.label || "Home");
                            setEditAddrText(a.address);
                          }}
                          title={hasActiveTransaction ? "Locked during active order" : "Edit address"}
                        >
                          ✏️
                        </button>
                      )}
                      {a._id && (
                        <button
                          type="button"
                          className="addr-delete-btn"
                          disabled={hasActiveTransaction}
                          style={{ opacity: hasActiveTransaction ? 0.5 : 1 }}
                          onClick={() => deleteProfileAddress(a._id)}
                          title={hasActiveTransaction ? "Locked during active order" : "Delete address"}
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {editingAddrId && (
              <form onSubmit={saveEditedAddress} className="address-edit-box">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong style={{ fontSize: 13, color: "#ea580c" }}>Edit Saved Address</strong>
                  <button
                    type="button"
                    onClick={() => setEditingAddrId(null)}
                    style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: 12 }}
                  >
                    Cancel
                  </button>
                </div>
                <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                  <select
                    value={editAddrLabel}
                    onChange={(e) => setEditAddrLabel(e.target.value)}
                    style={{ width: 110, padding: 8, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}
                  >
                    <option value="Home">Home</option>
                    <option value="Office">Office</option>
                    <option value="Hostel">Hostel</option>
                    <option value="Other">Other</option>
                  </select>
                  <input
                    value={editAddrText}
                    onChange={(e) => setEditAddrText(e.target.value)}
                    placeholder="House/Flat No, Area, Landmark, City..."
                    style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}
                    required
                  />
                </div>
                <button type="submit" className="partner-action" style={{ padding: "6px 16px", fontSize: 12 }}>
                  ✓ Save Changes
                </button>
              </form>
            )}

            <form onSubmit={addProfileAddress} style={{ borderTop: "1px dashed #cbd5e1", paddingTop: 12, marginTop: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#475569", display: "block", marginBottom: 6 }}>
                + Add New Delivery Location
              </span>
              <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                <select
                  value={profileAddrLabel}
                  onChange={(e) => setProfileAddrLabel(e.target.value)}
                  style={{ width: 110, padding: 8, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}
                >
                  <option value="Home">Home</option>
                  <option value="Office">Office</option>
                  <option value="Hostel">Hostel</option>
                  <option value="Other">Other</option>
                </select>
                <input
                  value={profileAddrText}
                  onChange={(e) => setProfileAddrText(e.target.value)}
                  placeholder="House/Flat no, Floor, Street, Landmark..."
                  style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}
                  required
                />
              </div>
              <button
                type="submit"
                className="partner-action"
                style={{ padding: "6px 18px", fontSize: 12, opacity: hasActiveTransaction ? 0.6 : 1 }}
                disabled={hasActiveTransaction}
              >
                {hasActiveTransaction ? "🔒 Locked" : "+ Save Address"}
              </button>
            </form>
          </div>
        )}

        {/* TAB 4: PREFERENCES */}
        {profileActiveTab === "preferences" && (
          <div className="profile-tab-content">
            <div className="profile-section-card" style={{ marginBottom: 12 }}>
              <h3 style={{ margin: "0 0 8px", fontSize: 13 }}>Dietary &amp; Food Habits</h3>
              <p className="muted" style={{ fontSize: 12, margin: "0 0 10px" }}>
                Configure your dietary filters like in Swiggy or Zomato:
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {[
                  { id: "all", label: "🍽️ Anything Goes (All)", desc: "Show all delicious dishes" },
                  { id: "veg_only", label: "🟢 Pure Vegetarian", desc: "Show green dot items only" },
                  { id: "non_veg", label: "🍗 Non-Veg Lover", desc: "Chicken, Mutton, Fish" },
                  { id: "vegan", label: "🌱 100% Plant Vegan", desc: "No dairy or animal items" }
                ].map((opt) => (
                  <div
                    key={opt.id}
                    onClick={async () => {
                      setProfileDietaryInput(opt.id);
                      try {
                        const updated = await api("/api/user/profile", {
                          method: "PATCH",
                          body: JSON.stringify({ dietaryPreference: opt.id })
                        });
                        setUser((prev) => ({ ...prev, ...updated }));
                        setNotice(`Dietary preference set to ${opt.label}`);
                      } catch (_) {}
                    }}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      border: (user.dietaryPreference || "all") === opt.id ? "2px solid #ea580c" : "1px solid #e2e8f0",
                      background: (user.dietaryPreference || "all") === opt.id ? "#fff7ed" : "#ffffff",
                      cursor: "pointer"
                    }}
                  >
                    <strong style={{ fontSize: 12, display: "block" }}>{opt.label}</strong>
                    <small style={{ color: "#64748b", fontSize: 11 }}>{opt.desc}</small>
                  </div>
                ))}
              </div>
            </div>

            <div className="profile-section-card">
              <h3 style={{ margin: "0 0 8px", fontSize: 13 }}>App Notifications &amp; Push</h3>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <strong style={{ fontSize: 13 }}>Live Order Status &amp; Chimes</strong>
                  <p className="muted" style={{ fontSize: 11, margin: "2px 0 0" }}>
                    Receive instant sounds &amp; web push alerts on status change
                  </p>
                </div>
                <button
                  type="button"
                  className="pill"
                  onClick={requestPushSubscription}
                  style={{ padding: "6px 14px", fontSize: 12, border: "1px solid #cbd5e1" }}
                >
                  🔔 Check / Enable
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
