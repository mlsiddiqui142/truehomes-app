import React, { useState } from "react";

export default function AuthModal({
  authOpen,
  setAuthOpen,
  authCategory,
  setAuthCategory,
  authRole,
  setAuthRole,
  authMode,
  setAuthMode,
  authAdminType,
  setAuthAdminType,
  rootAdminRegistered,
  login,
  api,
  setNotice,
}) {
  const [emailVal, setEmailVal] = useState("");
  const [phoneVal, setPhoneVal] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [otpVerified, setOtpVerified] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);

  if (!authOpen) return null;

  async function sendRegistrationOtp() {
    if (!api || !emailVal) {
      setNotice?.("Enter your email address first to receive OTP");
      return;
    }
    setOtpBusy(true);
    try {
      const res = await api("/api/auth/otp/send", {
        method: "POST",
        body: JSON.stringify({ email: emailVal, phone: phoneVal, purpose: "register" }),
      });
      setOtpSent(true);
      setOtpVerified(false);
      if (res.devOtpPreview?.emailOtp) {
        setEmailOtp(res.devOtpPreview.emailOtp);
        setPhoneOtp(res.devOtpPreview.phoneOtp || "");
        setNotice?.(`OTP sent! (Preview: Email ${res.devOtpPreview.emailOtp})`);
      } else {
        setNotice?.(res.message || "OTP sent to your email and mobile");
      }
    } catch (err) {
      setNotice?.(err.message || "Failed to send OTP");
    } finally {
      setOtpBusy(false);
    }
  }

  async function verifyRegistrationOtp() {
    if (!api || !emailVal || !emailOtp) return;
    setOtpBusy(true);
    try {
      const res = await api("/api/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({ email: emailVal, emailOtp, phoneOtp, purpose: "register" }),
      });
      setOtpVerified(Boolean(res.verified));
      setNotice?.(res.message || "OTP verified!");
    } catch (err) {
      setNotice?.(err.message || "Invalid OTP");
    } finally {
      setOtpBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => setAuthOpen(false)}>
      <form className="modal" onSubmit={login} onMouseDown={(event) => event.stopPropagation()}>
        <button type="button" className="close" onClick={() => setAuthOpen(false)}>×</button>

        {/* TWO PRIMARY SECTIONS: Non-Admin vs Admin Portal */}
        <div className="auth-main-category-toggle">
          <button
            type="button"
            className={`auth-category-btn ${authCategory === "non_admin" ? "active" : ""}`}
            onClick={() => {
              setAuthCategory("non_admin");
              setAuthRole("customer");
              setAuthMode("login");
            }}
          >
            👥 Non-Admin Access
          </button>
          <button
            type="button"
            className={`auth-category-btn ${authCategory === "admin" ? "active" : ""}`}
            onClick={() => {
              setAuthCategory("admin");
              setAuthRole("admin");
              setAuthMode(authAdminType === "root" && !rootAdminRegistered ? "register" : "login");
            }}
          >
            🛡️ Admin Portal
          </button>
        </div>

        {/* SECTION 1: NON-ADMIN (Customer, Delivery Partner, Kitchen Owner) */}
        {authCategory === "non_admin" && (
          <>
            <h2>
              {authMode === "login"
                ? `Sign in as ${authRole === "customer" ? "Customer" : authRole === "delivery_partner" ? "Delivery Partner" : "Kitchen Owner"}`
                : authRole === "delivery_partner"
                  ? "Apply as Delivery Partner"
                  : authRole === "kitchen_owner"
                    ? "Register Kitchen Owner"
                    : "Create Customer Account"}
            </h2>
            <div className="auth-role-tabs">
              {[
                ["customer", "👤 Customer"],
                ["delivery_partner", "🛵 Delivery Partner"],
                ["kitchen_owner", "🍳 Kitchen Owner"],
              ].map(([role, label]) => (
                <button
                  type="button"
                  key={role}
                  className={authRole === role ? "active" : ""}
                  onClick={() => {
                    setAuthRole(role);
                    setAuthMode("login");
                  }}
                >{label}</button>
              ))}
            </div>
            <div className="auth-tabs">
              <button type="button" className={authMode === "login" ? "active" : ""} onClick={() => setAuthMode("login")}>Sign in</button>
              <button type="button" className={authMode === "register" ? "active" : ""} onClick={() => setAuthMode("register")}>
                {authRole === "delivery_partner" ? "Apply" : "Register"}
              </button>
            </div>
          </>
        )}

        {/* SECTION 2: ADMIN (Root Admin & Normal Admin) */}
        {authCategory === "admin" && (
          <>
            <h2>
              {authAdminType === "root"
                ? (authMode === "register" ? "👑 Register Root Admin" : "👑 Root Admin Sign In")
                : (authMode === "login" ? "🛡️ Normal Admin Sign In" : "🛡️ Register Normal Admin")}
            </h2>
            <div className="auth-admin-subtabs">
              <button
                type="button"
                className={authAdminType === "root" ? "active" : ""}
                onClick={() => {
                  setAuthAdminType("root");
                  setAuthMode(rootAdminRegistered ? "login" : "register");
                }}
              >
                👑 Root Admin
              </button>
              <button
                type="button"
                className={authAdminType === "normal" ? "active" : ""}
                onClick={() => setAuthAdminType("normal")}
              >
                🛡️ Normal Admin
              </button>
            </div>
            {authAdminType === "root" ? (
              <>
                <div className="auth-admin-banner">
                  ⚡ <b>Root Admin Authority:</b> Single root administrator with master permissions to approve and manage all normal administrators.
                  {!rootAdminRegistered && (
                    <div style={{ marginTop: 4, color: "#b91c1c", fontWeight: 700 }}>
                      No Root Admin registered yet — register first using the Root Admin Hash Password.
                    </div>
                  )}
                </div>
                {!rootAdminRegistered && (
                  <div className="auth-tabs" style={{ marginBottom: 12 }}>
                    <button type="button" className={authMode === "login" ? "active" : ""} onClick={() => setAuthMode("login")}>Sign in</button>
                    <button type="button" className={authMode === "register" ? "active" : ""} onClick={() => setAuthMode("register")}>Register Root Admin</button>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="auth-admin-banner">
                  🛡️ <b>Normal Admin:</b> Manages orders, restaurants, customers, and delivery partners. Requires Root Admin approval.
                </div>
                <div className="auth-tabs" style={{ marginBottom: 12 }}>
                  <button type="button" className={authMode === "login" ? "active" : ""} onClick={() => setAuthMode("login")}>Admin Sign in</button>
                  <button type="button" className={authMode === "register" ? "active" : ""} onClick={() => setAuthMode("register")}>Register Admin</button>
                </div>
              </>
            )}
          </>
        )}

        {authMode === "register" && (
          <>
            <label>Name<input name="name" minLength="2" maxLength="60" required /></label>
            <label>Phone<input name="phone" minLength="10" maxLength="15" value={phoneVal} onChange={(e) => setPhoneVal(e.target.value)} required /></label>
            {authRole === "customer" && authCategory === "non_admin" && (
              <label>Referral Code (Optional)<input name="referralCode" placeholder="e.g. THA1B2" maxLength="12" /></label>
            )}
            {authRole === "delivery_partner" && authCategory === "non_admin" && (
              <p className="muted">Partner access starts after admin approval. GPS is shared only after you start it for an active delivery.</p>
            )}
            {authRole === "kitchen_owner" && authCategory === "non_admin" && (
              <p className="muted">Kitchen owner access starts after Normal Admin or Root Admin approval. Manage dish stocks, open/close status, and live incoming orders.</p>
            )}
            {authCategory === "admin" && authAdminType === "normal" && (
              <p className="muted" style={{ color: "#c2410c", fontWeight: 700 }}>
                ⚠️ New Administrator accounts require verification and approval by the Root Admin before access is granted.
              </p>
            )}
          </>
        )}

        <label>Email<input name="email" type="email" value={emailVal} onChange={(e) => { setEmailVal(e.target.value); setOtpVerified(false); }} required /></label>
        <label>Password<input name="password" type="password" minLength="8" required /></label>
        {authMode === "register" && !(authCategory === "admin" && authAdminType === "root") && api && (
          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px", marginBottom: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: otpVerified ? "#16a34a" : "#334155" }}>
                {otpVerified ? "✅ Email & Mobile OTP Verified" : "🔐 Verify Email & Mobile OTP"}
              </span>
              <button
                type="button"
                className="ghost-btn"
                disabled={otpBusy}
                onClick={sendRegistrationOtp}
                style={{ padding: "4px 10px", fontSize: 11 }}
              >
                {otpSent ? "Resend OTP" : "Send OTP"}
              </button>
            </div>
            {otpSent && !otpVerified && (
              <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap" }}>
                <input
                  placeholder="Email OTP"
                  value={emailOtp}
                  onChange={(e) => setEmailOtp(e.target.value)}
                  style={{ flex: 1, minWidth: 90, padding: "6px 8px", fontSize: 12 }}
                />
                <input
                  placeholder="Mobile OTP"
                  value={phoneOtp}
                  onChange={(e) => setPhoneOtp(e.target.value)}
                  style={{ flex: 1, minWidth: 90, padding: "6px 8px", fontSize: 12 }}
                />
                <button
                  type="button"
                  className="partner-action"
                  disabled={otpBusy}
                  onClick={verifyRegistrationOtp}
                  style={{ padding: "6px 10px", fontSize: 12 }}
                >
                  Verify
                </button>
              </div>
            )}
          </div>
        )}
        {authCategory === "admin" && authAdminType === "root" && (
          <label>
            Root Admin Hash Password *
            <input
              name="rootHashPassword"
              type="password"
              placeholder="Enter Root Admin hash key"
              required
            />
          </label>
        )}
        <button className="checkout" type="submit">
          {authMode === "login"
            ? "Sign in"
            : authCategory === "admin"
              ? (authAdminType === "root" ? "Register Root Admin" : "Submit Admin Application")
              : "Create account"}
        </button>
      </form>
    </div>
  );
}
