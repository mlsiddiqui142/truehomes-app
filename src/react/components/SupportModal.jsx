import React, { useEffect, useState } from "react";

const CATEGORIES = [
  "Late Delivery",
  "Food Quality Issues",
  "Missing Items",
  "Incorrect Order",
  "Payment Problems",
  "Refund Delays",
  "Restaurant Unavailability",
  "Delivery Partner Communication",
  "Application Errors",
  "Order Tracking Problems",
];

export default function SupportModal({ supportOpen, setSupportOpen, user, api, setNotice }) {
  const [tickets, setTickets] = useState([]);
  const [category, setCategory] = useState("Late Delivery");
  const [subject, setSubject] = useState("");
  const [orderCode, setOrderCode] = useState("");
  const [description, setDescription] = useState("");
  const [requestType, setRequestType] = useState("complaint");
  const [screenshotData, setScreenshotData] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!supportOpen || !user) return;
    api("/api/support/tickets/my").then(setTickets).catch(() => {});
  }, [supportOpen, user?.id]);

  if (!supportOpen || !user) return null;

  async function submitTicket(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await api("/api/support/tickets", {
        method: "POST",
        body: JSON.stringify({
          category,
          subject,
          orderCode,
          description,
          requestType,
          screenshotData: screenshotData || undefined,
        }),
      });
      setTickets((prev) => [created, ...prev]);
      setSubject("");
      setOrderCode("");
      setDescription("");
      setScreenshotData("");
      setNotice(`Support ticket ${created.ticketCode} submitted!`);
    } catch (err) {
      setNotice(err.message || "Failed to submit ticket");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => setSupportOpen(false)}>
      <section className="admin-modal" style={{ maxWidth: 620 }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="admin-dashboard-heading">
          <div>
            <h2>🎧 Customer Support Center</h2>
            <p className="muted">Raise a complaint, request a refund, or contact support</p>
          </div>
          <button type="button" className="close" onClick={() => setSupportOpen(false)}>×</button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 14 }}>
          <a href="tel:+911800123456" className="ghost-btn" style={{ textDecoration: "none", fontSize: 12, padding: "6px 12px" }}>
            📞 Call TrueHomes Support
          </a>
          <span className="muted" style={{ fontSize: 12, alignSelf: "center" }}>Average response: under 10 mins</span>
        </div>

        <form className="admin-form-card" onSubmit={submitTicket} style={{ marginBottom: 16 }}>
          <div className="admin-form-grid">
            <div>
              <label>Issue Category *</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label>Request Type</label>
              <select value={requestType} onChange={(e) => setRequestType(e.target.value)}>
                <option value="complaint">Complaint</option>
                <option value="refund">Refund Request</option>
                <option value="cancellation">Cancellation Request</option>
                <option value="general">General Help</option>
              </select>
            </div>
            <div>
              <label>Order Code (optional)</label>
              <input value={orderCode} onChange={(e) => setOrderCode(e.target.value)} placeholder="e.g. TH-1A2B3C" />
            </div>
            <div>
              <label>Subject *</label>
              <input required minLength={3} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Brief summary of the issue" />
            </div>
          </div>
          <label style={{ marginTop: 8, display: "block" }}>Description *</label>
          <textarea
            required
            minLength={5}
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what happened so we can resolve it quickly…"
            style={{ width: "100%", padding: 10, borderRadius: 10, border: "1px solid #cbd5e1", marginTop: 4 }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
            <label className="ghost-btn" style={{ padding: "5px 12px", fontSize: 12, cursor: "pointer" }}>
              📎 Attach Screenshot (optional)
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => setScreenshotData(String(reader.result || ""));
                  reader.readAsDataURL(file);
                }}
              />
            </label>
            {screenshotData && (
              <>
                <span className="muted" style={{ fontSize: 11 }}>Screenshot attached ✓</span>
                <button type="button" className="ghost-btn" style={{ padding: "3px 8px", fontSize: 11 }} onClick={() => setScreenshotData("")}>Remove</button>
              </>
            )}
          </div>
          <button type="submit" className="partner-action" disabled={submitting} style={{ marginTop: 10 }}>
            {submitting ? "Submitting…" : "Submit Support Ticket"}
          </button>
        </form>

        <h3 style={{ fontSize: 14, margin: "0 0 8px" }}>My Support Tickets ({tickets.length})</h3>
        {tickets.length === 0 ? (
          <p className="muted" style={{ fontSize: 13 }}>No support tickets submitted yet.</p>
        ) : (
          <div className="admin-order-list" style={{ maxHeight: 240, overflowY: "auto" }}>
            {tickets.map((t) => (
              <article key={t._id} className="admin-order">
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                  <strong>{t.ticketCode} · {t.subject}</strong>
                  <span className="coupon-badge">{t.status}</span>
                </div>
                <p className="muted" style={{ fontSize: 12, margin: "4px 0" }}>{t.category} {t.orderCode ? `· Order ${t.orderCode}` : ""}</p>
                <p style={{ fontSize: 13, margin: "4px 0" }}>{t.description}</p>
                {t.screenshotUrl && (
                  <a href={t.screenshotUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: "#ea580c", fontWeight: 700 }}>
                    🖼️ View Attached Screenshot
                  </a>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
