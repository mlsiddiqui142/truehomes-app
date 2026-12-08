import React from "react";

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
}) {
  if (!authOpen) return null;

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
            <label>Phone<input name="phone" minLength="10" maxLength="15" required /></label>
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

        <label>Email<input name="email" type="email" required /></label>
        <label>Password<input name="password" type="password" minLength="8" required /></label>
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
