import React, { useState } from "react";

export default function BrandAdModal({ open, setOpen, api, setNotice, user }) {
  const [brandName, setBrandName] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [placement, setPlacement] = useState("FEED_SPONSORED");
  const [daypart, setDaypart] = useState("ALL");
  const [targetKeywords, setTargetKeywords] = useState("");
  const [budgetInr, setBudgetInr] = useState(5000);
  const [ctaText, setCtaText] = useState("Explore Offer");
  const [targetUrl, setTargetUrl] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [advertiserName, setAdvertiserName] = useState(user?.name || "");
  const [advertiserEmail, setAdvertiserEmail] = useState(user?.email || "");
  const [advertiserPhone, setAdvertiserPhone] = useState(user?.phone || "");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  async function submitInquiry(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api("/api/ads/inquire", {
        method: "POST",
        body: JSON.stringify({
          brandName,
          title,
          description,
          placement,
          daypart,
          targetKeywords,
          budgetInr: Number(budgetInr) || 5000,
          ctaText,
          targetUrl,
          promoCode,
          imageUrl,
          advertiserName,
          advertiserEmail,
          advertiserPhone,
        }),
      });
      setNotice(res.message || "Brand campaign submitted for approval!");
      setBrandName("");
      setTitle("");
      setDescription("");
      setTargetUrl("");
      setPromoCode("");
      setImageUrl("");
      setOpen(false);
    } catch (err) {
      setNotice(err.message || "Failed to submit brand ad inquiry");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => setOpen(false)}>
      <section className="admin-modal" style={{ maxWidth: 620 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="admin-dashboard-heading">
          <div>
            <h2>📢 Advertise Your Brand on TrueHomes</h2>
            <p className="muted">Reach hungry local customers with sponsored banners, feed cards &amp; cart upsells</p>
          </div>
          <button type="button" className="close" onClick={() => setOpen(false)}>×</button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, marginBottom: 14 }}>
          <div style={{ background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 10, padding: "8px 10px", fontSize: 12 }}>
            <b>🏆 Hero Spotlight</b>
            <div className="muted" style={{ fontSize: 11 }}>Top-of-page brand banner</div>
          </div>
          <div style={{ background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 10, padding: "8px 10px", fontSize: 12 }}>
            <b>🍽️ Sponsored Feed</b>
            <div className="muted" style={{ fontSize: 11 }}>In-feed discovery card</div>
          </div>
          <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: "8px 10px", fontSize: 12 }}>
            <b>🛒 Cart Upsell</b>
            <div className="muted" style={{ fontSize: 11 }}>High-intent checkout slot</div>
          </div>
        </div>

        <form className="admin-form-card" onSubmit={submitInquiry}>
          <div className="admin-form-grid">
            <div>
              <label>Brand / Company Name *</label>
              <input required placeholder="e.g. Amul, Coca-Cola, Haldiram's" value={brandName} onChange={(e) => setBrandName(e.target.value)} />
            </div>
            <div>
              <label>Campaign Headline *</label>
              <input required placeholder="e.g. Chilled Desserts at ₹49" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <div>
              <label>Placement Slot</label>
              <select value={placement} onChange={(e) => setPlacement(e.target.value)}>
                <option value="HERO_BANNER">🏆 Hero Banner (Top of App)</option>
                <option value="DEAL_OF_THE_DAY">⚡ Deal of the Day Strip</option>
                <option value="SEARCH_SPONSORED">🔍 Brand on Search (Keyword Triggered)</option>
                <option value="FEED_SPONSORED">🍽️ In-Feed Native Card</option>
                <option value="CART_UPSELL">🛒 Cart Checkout Upsell</option>
                <option value="TRACKER_JOURNEY">🛵 Order Tracker Journey Card</option>
              </select>
            </div>
            <div>
              <label>Meal-Time Dayparting</label>
              <select value={daypart} onChange={(e) => setDaypart(e.target.value)}>
                <option value="ALL">🕒 All Day</option>
                <option value="LUNCH">☀️ Lunch Peak (12 PM – 3 PM)</option>
                <option value="DINNER">🌙 Dinner Peak (6:30 PM – 10:30 PM)</option>
              </select>
            </div>
            <div>
              <label>Target Search Keywords (Comma separated)</label>
              <input placeholder="e.g. biryani, dessert, coke" value={targetKeywords} onChange={(e) => setTargetKeywords(e.target.value)} />
            </div>
            <div>
              <label>Campaign Budget (₹)</label>
              <input type="number" min="500" step="500" value={budgetInr} onChange={(e) => setBudgetInr(e.target.value)} />
            </div>
            <div>
              <label>CTA Button Label</label>
              <input placeholder="e.g. Claim Offer" value={ctaText} onChange={(e) => setCtaText(e.target.value)} />
            </div>
            <div>
              <label>Promo Code (Optional)</label>
              <input placeholder="e.g. BRAND20" value={promoCode} onChange={(e) => setPromoCode(e.target.value.toUpperCase())} />
            </div>
            <div>
              <label>Destination URL (Optional)</label>
              <input type="url" placeholder="https://yourbrand.com/offer" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} />
            </div>
            <div>
              <label>Banner Image URL (Optional)</label>
              <input type="url" placeholder="https://..." value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
            </div>
            <div>
              <label>Your Name *</label>
              <input required placeholder="Contact person" value={advertiserName} onChange={(e) => setAdvertiserName(e.target.value)} />
            </div>
            <div>
              <label>Business Email *</label>
              <input required type="email" placeholder="marketing@brand.com" value={advertiserEmail} onChange={(e) => setAdvertiserEmail(e.target.value)} />
            </div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <label>Short Tagline / Offer Details</label>
            <input placeholder="Describe your offer or product…" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <button type="submit" className="checkout" disabled={busy}>
            {busy ? "Submitting Campaign…" : "Submit Brand Campaign for Approval"}
          </button>
        </form>
      </section>
    </div>
  );
}
