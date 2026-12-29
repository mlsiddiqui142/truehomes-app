import React from "react";

export default function CartDrawer({
  cartOpen,
  setCartOpen,
  cart,
  requestClearCart,
  updateCartItemQty,
  appliedCoupon,
  removeCoupon,
  couponInput,
  setCouponInput,
  applyCoupon,
  couponError,
  cookingInstructions,
  setCookingInstructions,
  deliveryPreference,
  setDeliveryPreference,
  noCutlery,
  setNoCutlery,
  scheduledFor,
  setScheduledFor,
  activeOffers = [],
  cartAds = [],
  onAdClick,
  selectedAddress,
  setSelectedAddress,
  destinationCoords,
  setDestinationCoords,
  locatingCustomer,
  detectCustomerLocation,
  user,
  newAddressInput,
  setNewAddressInput,
  saveNewAddress,
  riderTip,
  setRiderTip,
  paymentMethod,
  setPaymentMethod,
  walletData,
  useWalletBalance,
  setUseWalletBalance,
  walletDeduction,
  subtotal,
  discount,
  deliveryFee,
  finalTotal,
  checkout,
  openAuthModal,
}) {
  if (!cartOpen) return null;

  return (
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
              <small style={{ color: "#64748b" }}>
                ₹{item.price} each{item.customization ? ` · ${item.customization}` : ""}
              </small>
            </div>
            <div className="cart-row-controls">
              <button type="button" className="cart-qty-btn" onClick={() => updateCartItemQty(item._id, -1)}>-</button>
              <span className="cart-qty-count">{item.qty}</span>
              <button type="button" className="cart-qty-btn" onClick={() => updateCartItemQty(item._id, 1)}>+</button>
              <b style={{ minWidth: 50, textAlign: "right" }}>₹{item.price * item.qty}</b>
            </div>
          </div>
        ))
      )}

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

      {!appliedCoupon && activeOffers.length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "6px 0 10px" }}>
          {activeOffers.slice(0, 4).map((c) => (
            <button
              key={c._id || c.code}
              type="button"
              className="coupon-badge"
              style={{ cursor: "pointer", fontSize: 11 }}
              onClick={() => {
                setCouponInput(c.code);
                applyCoupon(c.code);
              }}
              title={c.description || `Apply ${c.code}`}
            >
              🏷️ {c.code} · {c.isFreeDelivery ? "Free Del" : `${c.discountPercent}% OFF`}
            </button>
          ))}
        </div>
      )}

      <div className="cart-section-title">Delivery Preference &amp; Cutlery</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        {[
          ["HAND_TO_ME", "🤝 Hand to me"],
          ["LEAVE_AT_DOOR", "🚪 Leave at door"],
          ["CALL_ON_ARRIVAL", "📞 Call on arrival"],
        ].map(([prefKey, prefLabel]) => (
          <button
            key={prefKey}
            type="button"
            className={`tip-pill ${deliveryPreference === prefKey ? "active" : ""}`}
            style={{ fontSize: 11, padding: "5px 10px" }}
            onClick={() => setDeliveryPreference(prefKey)}
          >
            {prefLabel}
          </button>
        ))}
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 600, color: "#15803d", marginBottom: 12, cursor: "pointer" }}>
        <input type="checkbox" checked={Boolean(noCutlery)} onChange={(e) => setNoCutlery(e.target.checked)} />
        <span>🌱 Don&apos;t send cutlery, tissues &amp; straws (Save Plastic)</span>
      </label>

      <div className="cart-section-title">Delivery Timing</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {[
          ["", "⚡ Deliver Now"],
          ["In 1 Hour", "🕒 In 1 Hr"],
          ["Today 1:00 PM - 1:30 PM", "☀️ Lunch (1 PM)"],
          ["Today 8:00 PM - 8:30 PM", "🌙 Dinner (8 PM)"],
          ["Tomorrow 1:00 PM - 1:30 PM", "📅 Tomorrow 1 PM"],
        ].map(([slotVal, slotLabel]) => (
          <button
            key={slotVal || "now"}
            type="button"
            className={`tip-pill ${(scheduledFor || "") === slotVal ? "active" : ""}`}
            style={{ fontSize: 11, padding: "5px 10px" }}
            onClick={() => setScheduledFor(slotVal)}
          >
            {slotLabel}
          </button>
        ))}
      </div>

      <div className="cart-section-title">Cooking &amp; Delivery Instructions (Optional)</div>
      <input
        type="text"
        maxLength={200}
        placeholder="e.g. Less spicy, leave at door, no cutlery…"
        value={cookingInstructions}
        onChange={(e) => setCookingInstructions(e.target.value)}
        style={{ width: "100%", padding: "9px 12px", borderRadius: 10, border: "1px solid #cbd5e1", marginBottom: 12, fontSize: 13 }}
      />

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
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="ghost-btn"
              disabled={locatingCustomer}
              onClick={detectCustomerLocation}
              style={{ fontSize: 11, padding: "5px 10px" }}
            >
              {locatingCustomer ? "Detecting GPS…" : "📍 Use My Current Location"}
            </button>
            {destinationCoords && (
              <span style={{ fontSize: 11, color: "#15803d", fontWeight: 700 }}>
                ✅ Exact GPS pin attached ({destinationCoords.latitude.toFixed(4)}, {destinationCoords.longitude.toFixed(4)})
                <button
                  type="button"
                  onClick={() => setDestinationCoords(null)}
                  style={{ marginLeft: 6, background: "none", border: 0, color: "#dc2626", cursor: "pointer", fontWeight: 800 }}
                  title="Clear GPS pin"
                >
                  ×
                </button>
              </span>
            )}
          </div>
        )}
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
        🎉 <b>5% Cashback</b> (approx ₹{Math.max(1, Math.round(subtotal * 0.05))}) · 🛡️ <b>Zero Hidden Platform Fees</b>
      </div>

      <div className="cart-summary" style={{ fontSize: 13, borderTop: "1px solid #e2e8f0", paddingTop: 8, marginTop: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0" }}>
          <span>Item Total</span><span>₹{subtotal}</span>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", margin: "4px 0", color: "#059669" }}>
          <span>Platform &amp; Packaging Fee</span><span>₹0 (FREE)</span>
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
      {cartAds.length > 0 && (
        <div style={{ margin: "8px 0 10px", padding: "8px 10px", borderRadius: 10, background: "#fff7ed", border: "1px solid #fed7aa", fontSize: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 10, fontWeight: 800, color: "#9a3412", textTransform: "uppercase" }}>Sponsored · {cartAds[0].brandName}</span>
            <button
              type="button"
              className="ghost-btn"
              style={{ padding: "2px 8px", fontSize: 11 }}
              onClick={() => onAdClick?.(cartAds[0])}
            >
              {cartAds[0].ctaText || "Explore"}
            </button>
          </div>
          <div style={{ fontWeight: 700, marginTop: 2 }}>{cartAds[0].title}</div>
        </div>
      )}
      {!user ? (
        <button type="button" className="checkout" onClick={openAuthModal}>
          🔒 Sign in / Sign up to Order
        </button>
      ) : (
        <button className="checkout" onClick={checkout}>
          {paymentMethod === "RAZORPAY" ? `Pay ₹${finalTotal} with Razorpay` : `Place COD Order (₹${finalTotal})`}
        </button>
      )}
    </aside>
  );
}
