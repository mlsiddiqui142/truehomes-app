import React, { useEffect, useState } from "react";

const SIDEBAR_ITEMS = [
  ["overview", "📊 Dashboard Overview"],
  ["analytics", "📈 Analytics & Reports"],
  ["admins", "🛡️ Admin Management"],
  ["customers", "👥 Customer Management"],
  ["kitchen_owners", "🍳 Kitchen Owner Management"],
  ["delivery_partners", "🛵 Delivery Partner Management"],
  ["restaurants", "🏪 Kitchen & Restaurant Mgmt"],
  ["menu", "🍽️ Menu Management"],
  ["orders", "📦 Order Management"],
  ["tracking", "📍 Live Order Tracking"],
  ["payments", "💳 Payment Management"],
  ["support", "🎧 Customer Support"],
  ["pain_points", "⚠️ Complaints & Pain Points"],
  ["notifications", "🔔 Notifications"],
  ["audit", "📜 Audit Logs"],
  ["settings", "⚙️ Settings"],
];

export default function RootAdminDashboard({
  rootOpen,
  setRootOpen,
  user,
  api,
  setNotice,
  setConfirmDeleteModal,
  logout,
  notificationsList,
  unreadNotificationCount,
  toggleNotificationsPanel,
  liveStreamStatus = "offline",
  reconnectLiveStream,
  liveRefreshTick = 0,
}) {
  const [section, setSection] = useState("overview");
  const [analytics, setAnalytics] = useState(null);
  const [records, setRecords] = useState({ items: [], total: 0, page: 1, totalPages: 1 });
  const [recordSearch, setRecordSearch] = useState("");
  const [recordPage, setRecordPage] = useState(1);
  const [templates, setTemplates] = useState([]);
  const [selectedTpl, setSelectedTpl] = useState("indian");
  const [tplKitchenName, setTplKitchenName] = useState("");
  const [tplLocation, setTplLocation] = useState("Indirapuram, Ghaziabad");
  const [supportTickets, setSupportTickets] = useState([]);
  const [ticketStatusFilter, setTicketStatusFilter] = useState("ALL");
  const [ticketCategoryFilter, setTicketCategoryFilter] = useState("ALL");
  const [ticketDaysFilter, setTicketDaysFilter] = useState("ALL");
  const [auditLogs, setAuditLogs] = useState([]);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [readiness, setReadiness] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);

  function toggleSelectId(id) {
    const sid = String(id);
    setSelectedIds((prev) => (prev.includes(sid) ? prev.filter((x) => x !== sid) : [...prev, sid]));
  }

  function toggleSelectAll(ids) {
    const cleanIds = ids.map(String);
    const allSelected = cleanIds.length > 0 && cleanIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : cleanIds);
  }

  function confirmBulkDelete(entity, ids, onDone) {
    if (!ids.length) return;
    setConfirmDeleteModal({
      title: `Permanently Delete ${ids.length} Selected Record(s)?`,
      message: `Are you sure you want to delete ${ids.length} selected ${entity.replace("_", " ")} record(s)? This action cannot be undone.`,
      confirmLabel: `Yes, Delete (${ids.length})`,
      onConfirm: async () => {
        const res = await api("/api/root/bulk-delete", {
          method: "POST",
          body: JSON.stringify({ entity, ids }),
        });
        setSelectedIds([]);
        setNotice(res.message || `Deleted ${res.deletedCount} records`);
        if (onDone) onDone(res.deletedIds || ids);
        api("/api/root/analytics").then(setAnalytics).catch(() => {});
      },
    });
  }

  const recordEntities = ["admins", "customers", "kitchen_owners", "delivery_partners", "restaurants", "orders", "payments"];

  useEffect(() => {
    if (!rootOpen || !user?.isRootAdmin) return;
    api("/api/root/analytics").then(setAnalytics).catch(() => {});
    api("/api/root/restaurant-templates").then(setTemplates).catch(() => {});
  }, [rootOpen, user?.isRootAdmin, liveRefreshTick]);

  useEffect(() => {
    if (!rootOpen || !user?.isRootAdmin) return;
    if (recordEntities.includes(section)) {
      api(`/api/root/records?entity=${section}&search=${encodeURIComponent(recordSearch)}&page=${recordPage}`)
        .then(setRecords)
        .catch(() => {});
    } else if (section === "support" || section === "pain_points") {
      const qs = new URLSearchParams();
      if (ticketStatusFilter !== "ALL") qs.set("status", ticketStatusFilter);
      if (ticketCategoryFilter !== "ALL") qs.set("category", ticketCategoryFilter);
      if (ticketDaysFilter !== "ALL") qs.set("days", ticketDaysFilter);
      api(`/api/admin/support/tickets?${qs.toString()}`).then(setSupportTickets).catch(() => {});
    } else if (section === "audit") {
      api("/api/admin/audit-logs").then(setAuditLogs).catch(() => {});
    } else if (section === "settings") {
      api("/api/root/system-readiness").then(setReadiness).catch(() => {});
    }
  }, [rootOpen, user?.isRootAdmin, section, recordSearch, recordPage, ticketStatusFilter, ticketCategoryFilter, ticketDaysFilter, liveRefreshTick]);

  if (!rootOpen || !user?.isRootAdmin) return null;

  function exportRecordsCsv() {
    const items = records.items || [];
    if (!items.length) {
      setNotice("No records to export");
      return;
    }
    const keys = Array.from(new Set(items.flatMap((it) => Object.keys(it)))).filter(
      (k) => !["passwordHash", "menu", "__v"].includes(k)
    );
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [keys.join(","), ...items.map((it) => keys.map((k) => esc(typeof it[k] === "object" ? JSON.stringify(it[k]) : it[k])).join(","))];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `truehomes-${section}-page${recordPage}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${items.length} ${section} records to CSV`);
  }

  function confirmRootDelete(label, endpoint, onDone) {
    setConfirmDeleteModal({
      title: `Permanently Delete ${label}?`,
      message: "Are you sure you want to delete this record? This action may permanently remove associated data and cannot be undone.",
      confirmLabel: "Yes, Delete",
      onConfirm: async () => {
        const res = await api(endpoint, { method: "DELETE" });
        setNotice(res.message || "Record permanently deleted");
        if (onDone) onDone();
        api("/api/root/analytics").then(setAnalytics).catch(() => {});
      },
    });
  }

  async function createKitchenFromTemplate(e) {
    e.preventDefault();
    try {
      const created = await api("/api/root/kitchens", {
        method: "POST",
        body: JSON.stringify({
          name: tplKitchenName,
          templateId: selectedTpl,
          location: tplLocation,
        }),
      });
      setNotice(`Kitchen "${created.name}" created from template!`);
      setTplKitchenName("");
      api(`/api/root/records?entity=restaurants&page=1`).then(setRecords).catch(() => {});
    } catch (err) {
      setNotice(err.message || "Failed to create kitchen");
    }
  }

  async function updateTicketStatus(id, status) {
    try {
      const updated = await api(`/api/admin/support/tickets/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setSupportTickets((prev) => prev.map((t) => (t._id === id ? updated : t)));
      setNotice(`Ticket ${updated.ticketCode} marked ${status}`);
    } catch (err) {
      setNotice(err.message || "Failed to update ticket");
    }
  }

  async function sendTicketReply(id) {
    const text = (replyDrafts[id] || "").trim();
    if (!text) return;
    try {
      const updated = await api(`/api/support/tickets/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ text }),
      });
      setSupportTickets((prev) => prev.map((t) => (t._id === id ? updated : t)));
      setReplyDrafts((d) => ({ ...d, [id]: "" }));
      setNotice("Reply sent to customer");
    } catch (err) {
      setNotice(err.message || "Failed to send reply");
    }
  }

  const ov = analytics?.overview || {};
  const ch = analytics?.charts || {};

  return (
    <div className="modal-backdrop" onMouseDown={() => setRootOpen(false)}>
      <section className="admin-modal root-admin-shell" onMouseDown={(e) => e.stopPropagation()}>
        <div className="admin-dashboard-heading" style={{ borderBottom: "1px solid #e2e8f0", paddingBottom: 10 }}>
          <div>
            <h2>👑 Root Admin Master Platform</h2>
            <p className="muted">Full system control, live analytics, templates, support &amp; audit logs</p>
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
            <button type="button" className="close" onClick={() => setRootOpen(false)}>×</button>
          </div>
        </div>

        <div className="root-admin-layout">
          <aside className="root-admin-sidebar">
            {SIDEBAR_ITEMS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`root-side-btn ${section === key ? "active" : ""}`}
                onClick={() => {
                  setSection(key);
                  setRecordPage(1);
                  setSelectedIds([]);
                }}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className="root-side-btn logout-side"
              onClick={() => {
                setRootOpen(false);
                logout();
              }}
            >
              🚪 Logout
            </button>
          </aside>

          <div className="root-admin-content">
            {/* Overview & Analytics */}
            {(section === "overview" || section === "analytics") && (
              <div>
                <div className="root-kpi-grid">
                  {[
                    ["Total Members", ov.totalUsers ?? "—"],
                    ["Admins", ov.totalAdmins ?? "—"],
                    ["Kitchen Owners", ov.totalKitchenOwners ?? "—"],
                    ["Customers", ov.totalCustomers ?? "—"],
                    ["Delivery Partners", ov.totalDeliveryPartners ?? "—"],
                    ["Active Users", ov.activeUsers ?? "—"],
                    ["Inactive Users", ov.inactiveUsers ?? "—"],
                    ["Registered Kitchens", ov.totalKitchens ?? "—"],
                    ["Total Orders", ov.totalOrders ?? "—"],
                    ["Completed Orders", ov.completedOrders ?? "—"],
                    ["Pending Orders", ov.pendingOrders ?? "—"],
                    ["Cancelled Orders", ov.cancelledOrders ?? "—"],
                    ["Total Revenue", `₹${ov.totalRevenue ?? 0}`],
                    ["Active Deliveries", ov.activeDeliveries ?? "—"],
                  ].map(([k, v]) => (
                    <div key={k} className="root-kpi-card">
                      <span>{k}</span>
                      <strong>{v}</strong>
                    </div>
                  ))}
                </div>

                {analytics && (
                  <div className="root-charts-grid">
                    {/* Chart 1: User Distribution */}
                    <div className="root-chart-card">
                      <h4>1. User Distribution</h4>
                      {(ch.userDistribution || []).map((item) => {
                        const pct = ov.totalUsers ? Math.round((item.value / ov.totalUsers) * 100) : 0;
                        return (
                          <div key={item.label} className="bar-metric-row">
                            <span>{item.label} ({item.value})</span>
                            <div className="bar-track"><div className="bar-fill" style={{ width: `${pct}%` }} /></div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Chart 2 & 3: Daily Order & Revenue Trends */}
                    <div className="root-chart-card">
                      <h4>2 &amp; 3. 7-Day Order &amp; Revenue Trends</h4>
                      <div className="mini-bar-chart">
                        {(ch.dailyTrends || []).map((d) => {
                          const maxOrders = Math.max(1, ...(ch.dailyTrends || []).map((x) => x.orders));
                          return (
                            <div key={d.date} className="mini-bar-col" title={`${d.date}: ${d.orders} orders · ₹${d.revenue}`}>
                              <div className="mini-bar-fill" style={{ height: `${Math.max(8, (d.orders / maxOrders) * 100)}%` }} />
                              <small>{d.date.slice(5)}</small>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Chart 4: Kitchen Performance */}
                    <div className="root-chart-card">
                      <h4>4. Top Kitchen Performance</h4>
                      {(ch.kitchenPerformance || []).length === 0 ? (
                        <p className="muted" style={{ fontSize: 12 }}>No orders recorded yet.</p>
                      ) : (
                        ch.kitchenPerformance.map((k) => {
                          const maxRev = Math.max(1, ...ch.kitchenPerformance.map((x) => x.revenue));
                          return (
                            <div key={k.name} className="bar-metric-row">
                              <span>{k.name} · {k.orders} orders · ₹{k.revenue}</span>
                              <div className="bar-track"><div className="bar-fill green" style={{ width: `${Math.round((k.revenue / maxRev) * 100)}%` }} /></div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Chart 5, 6, 7: Delivery, Customer Activity & Status Distribution */}
                    <div className="root-chart-card">
                      <h4>5–7. Delivery, Customer Activity &amp; Status</h4>
                      <p style={{ fontSize: 12, margin: "4px 0" }}>
                        <b>Customer Activity:</b> {ch.customerActivity?.ordered || 0} ordered · {ch.customerActivity?.neverOrdered || 0} never ordered
                      </p>
                      <p style={{ fontSize: 12, margin: "4px 0" }}>
                        <b>Deliveries:</b> {ch.deliveryPerformance?.completed || 0} completed · {ch.deliveryPerformance?.pending || 0} pending · {ch.deliveryPerformance?.cancelled || 0} cancelled
                      </p>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                        {(ch.orderStatusDistribution || []).map((s) => (
                          <span key={s.status} className="coupon-badge">{s.status}: {s.count}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Template-based Kitchen Creator */}
            {section === "restaurants" && (
              <form className="admin-form-card" style={{ marginBottom: 14 }} onSubmit={createKitchenFromTemplate}>
                <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>🏪 Choose a Restaurant Template &amp; Publish</h3>
                <div className="admin-form-grid">
                  <div>
                    <label>Restaurant Template</label>
                    <select value={selectedTpl} onChange={(e) => setSelectedTpl(e.target.value)}>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>{t.name} ({t.menu.length} starter dishes)</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label>Kitchen Name *</label>
                    <input required value={tplKitchenName} onChange={(e) => setTplKitchenName(e.target.value)} placeholder="e.g. Spice Route Kitchen" />
                  </div>
                  <div>
                    <label>Location</label>
                    <input value={tplLocation} onChange={(e) => setTplLocation(e.target.value)} />
                  </div>
                </div>
                <button type="submit" className="partner-action" style={{ marginTop: 8 }}>Create Kitchen from Template</button>
              </form>
            )}

            {/* Paginated Records Tables */}
            {recordEntities.includes(section) && (
              <div>
                <div style={{ display: "flex", gap: 8, marginBottom: 10, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    type="search"
                    placeholder={`Search ${section.replace("_", " ")}…`}
                    value={recordSearch}
                    onChange={(e) => {
                      setRecordSearch(e.target.value);
                      setRecordPage(1);
                    }}
                    style={{ flex: 1, minWidth: 180, padding: "8px 12px", borderRadius: 10, border: "1px solid #cbd5e1" }}
                  />
                  <span className="muted" style={{ fontSize: 12 }}>Total: {records.total}</span>
                  <button type="button" className="ghost-btn" style={{ padding: "6px 10px", fontSize: 12 }} onClick={exportRecordsCsv}>
                    📥 Export CSV
                  </button>
                </div>

                <div style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center", flexWrap: "wrap", background: "#f8fafc", padding: "6px 10px", borderRadius: 10, border: "1px solid #e2e8f0" }}>
                  {(() => {
                    const selectable = (records.items || []).filter((it) => !it.isRootAdmin).map((it) => String(it._id));
                    const allChecked = selectable.length > 0 && selectable.every((id) => selectedIds.includes(id));
                    return (
                      <>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                          <input type="checkbox" checked={allChecked} onChange={() => toggleSelectAll(selectable)} style={{ width: "auto" }} />
                          Select All ({selectable.length})
                        </label>
                        {selectedIds.length > 0 && (
                          <button
                            type="button"
                            className="danger-confirm-btn"
                            style={{ padding: "4px 10px", fontSize: 11 }}
                            onClick={() => confirmBulkDelete(section, selectedIds, (delIds) => {
                              setRecords((prev) => ({
                                ...prev,
                                items: (prev.items || []).filter((x) => !delIds.includes(String(x._id))),
                                total: Math.max(0, prev.total - delIds.length)
                              }));
                            })}
                          >
                            🗑️ Delete Selected ({selectedIds.length})
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>

                <div className="admin-order-list" style={{ maxHeight: 380, overflowY: "auto" }}>
                  {(records.items || []).map((item) => (
                    <article key={item._id} className="admin-order" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {!item.isRootAdmin && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.orderCode || item.name || item.email}`}
                            checked={selectedIds.includes(String(item._id))}
                            onChange={() => toggleSelectId(item._id)}
                            style={{ width: "auto", cursor: "pointer" }}
                          />
                        )}
                        <div>
                          <strong>{item.orderCode || item.name || item.email}</strong>
                          <div className="muted" style={{ fontSize: 12 }}>
                            {item.email && `${item.email} · ${item.role || ""}`}
                            {item.cuisines && `${item.cuisines.join(", ")} · ${item.location}`}
                            {item.grandTotal !== undefined && `₹${item.grandTotal} · ${item.status} (${item.paymentMethod})`}
                          </div>
                        </div>
                      </div>
                      {!item.isRootAdmin && (
                      <button
                        type="button"
                        className="ghost-btn"
                        style={{ color: "#dc2626", borderColor: "#fecaca", fontSize: 12, padding: "4px 10px" }}
                        onClick={() => {
                          const ep =
                            section === "restaurants"
                              ? `/api/admin/restaurants/${item._id}`
                              : section === "orders" || section === "payments"
                                ? `/api/admin/orders/${item._id}`
                                : `/api/admin/users/${item._id}`;
                          confirmRootDelete(item.orderCode || item.name || item.email, ep, () => {
                            api(`/api/root/records?entity=${section}&search=${encodeURIComponent(recordSearch)}&page=${recordPage}`).then(setRecords).catch(() => {});
                          });
                        }}
                      >
                        🗑️ Delete
                      </button>
                      )}
                    </article>
                  ))}
                </div>

                <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
                  <button type="button" className="ghost-btn" disabled={recordPage <= 1} onClick={() => setRecordPage((p) => p - 1)}>Prev</button>
                  <span className="muted" style={{ fontSize: 12, alignSelf: "center" }}>Page {recordPage} / {records.totalPages}</span>
                  <button type="button" className="ghost-btn" disabled={recordPage >= records.totalPages} onClick={() => setRecordPage((p) => p + 1)}>Next</button>
                </div>
              </div>
            )}

            {/* Support & Pain Points */}
            {(section === "support" || section === "pain_points") && (
              <div>
                {section === "pain_points" && (
                  <>
                    {ch.painPointSummary && (
                      <div className="root-kpi-grid" style={{ marginBottom: 14 }}>
                        {[
                          ["Top Pain Point", ch.painPointSummary.mostFrequentCategory || "None"],
                          ["Pending", ch.painPointSummary.pending ?? 0],
                          ["Resolved", ch.painPointSummary.resolved ?? 0],
                          ["Escalated", ch.painPointSummary.escalated ?? 0],
                          ["Avg Resolution", `${ch.painPointSummary.avgResolutionMinutes ?? 0} mins`],
                          ["Repeat Complainants", ch.painPointSummary.repeatComplaints ?? 0],
                          ["Kitchen Complaints", ch.painPointSummary.kitchenComplaints ?? 0],
                          ["Rider Complaints", ch.painPointSummary.deliveryComplaints ?? 0],
                        ].map(([k, v]) => (
                          <div key={k} className="root-kpi-card">
                            <span>{k}</span>
                            <strong style={{ fontSize: 15 }}>{v}</strong>
                          </div>
                        ))}
                      </div>
                    )}
                    {ch.painPoints && (
                      <div className="root-chart-card" style={{ marginBottom: 14 }}>
                        <h4>Customer Pain Points Breakdown</h4>
                        {ch.painPoints.length === 0 ? (
                          <p className="muted" style={{ fontSize: 12 }}>No complaints filed yet.</p>
                        ) : (
                          ch.painPoints.map((p) => {
                            const maxC = Math.max(1, ...ch.painPoints.map((x) => x.count));
                            return (
                              <div key={p.category} className="bar-metric-row">
                                <span>{p.category}: {p.count}</span>
                                <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.round((p.count / maxC) * 100)}%` }} /></div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                  <select value={ticketStatusFilter} onChange={(e) => setTicketStatusFilter(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}>
                    <option value="ALL">All Statuses</option>
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="ESCALATED">Escalated</option>
                    <option value="RESOLVED">Resolved</option>
                  </select>
                  <select value={ticketCategoryFilter} onChange={(e) => setTicketCategoryFilter(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}>
                    <option value="ALL">All Categories</option>
                    {[
                      "Late Delivery", "Food Quality Issues", "Missing Items", "Incorrect Order",
                      "Payment Problems", "Refund Delays", "Restaurant Unavailability",
                      "Delivery Partner Communication", "Application Errors", "Order Tracking Problems"
                    ].map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  <select value={ticketDaysFilter} onChange={(e) => setTicketDaysFilter(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}>
                    <option value="ALL">All Time</option>
                    <option value="7">Last 7 Days</option>
                    <option value="30">Last 30 Days</option>
                  </select>
                </div>
                {supportTickets.length > 0 && (
                  <div style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center", flexWrap: "wrap", background: "#f8fafc", padding: "6px 10px", borderRadius: 10, border: "1px solid #e2e8f0" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={supportTickets.length > 0 && supportTickets.every((t) => selectedIds.includes(String(t._id)))}
                        onChange={() => toggleSelectAll(supportTickets.map((t) => t._id))}
                        style={{ width: "auto" }}
                      />
                      Select All ({supportTickets.length})
                    </label>
                    {selectedIds.length > 0 && (
                      <button
                        type="button"
                        className="danger-confirm-btn"
                        style={{ padding: "4px 10px", fontSize: 11 }}
                        onClick={() => confirmBulkDelete("tickets", selectedIds, (delIds) => {
                          setSupportTickets((prev) => prev.filter((t) => !delIds.includes(String(t._id))));
                        })}
                      >
                        🗑️ Delete Selected ({selectedIds.length})
                      </button>
                    )}
                  </div>
                )}
                <div className="admin-order-list" style={{ maxHeight: 380, overflowY: "auto" }}>
                  {supportTickets.length === 0 ? (
                    <p className="muted">No support tickets found.</p>
                  ) : (
                    supportTickets.map((t) => (
                      <article key={t._id} className="admin-order">
                        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(String(t._id))}
                              onChange={() => toggleSelectId(t._id)}
                              style={{ width: "auto" }}
                            />
                            <strong>{t.ticketCode} · {t.subject}</strong>
                          </label>
                          <span className="coupon-badge">{t.category} · {t.status}</span>
                        </div>
                        <p style={{ fontSize: 12, margin: "4px 0" }}><b>Customer:</b> {t.customerName} ({t.customerEmail}) {t.orderCode ? `· Order ${t.orderCode}` : ""}</p>
                        <p style={{ fontSize: 13 }}>{t.description}</p>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                          {["IN_PROGRESS", "RESOLVED", "ESCALATED"].map((st) => (
                            <button key={st} type="button" className="ghost-btn" style={{ fontSize: 11, padding: "4px 8px" }} onClick={() => updateTicketStatus(t._id, st)}>
                              Mark {st}
                            </button>
                          ))}
                          {t.status !== "RESOLVED" && (
                            <button
                              type="button"
                              className="partner-action"
                              style={{ fontSize: 11, padding: "4px 10px", background: "#059669" }}
                              onClick={async () => {
                                try {
                                  const res = await api(`/api/admin/support/tickets/${t._id}/instant-refund`, {
                                    method: "POST",
                                    body: JSON.stringify({ amount: t.orderCode ? undefined : 100 }),
                                  });
                                  setSupportTickets((prev) => prev.map((x) => (x._id === t._id ? res.ticket : x)));
                                  setNotice(res.message || "Instant refund credited");
                                } catch (err) {
                                  setNotice(err.message || "Refund failed");
                                }
                              }}
                            >
                              ⚡ Instant Wallet Refund
                            </button>
                          )}
                          <button
                            type="button"
                            className="ghost-btn"
                            style={{ fontSize: 11, padding: "4px 8px", color: "#991b1b", borderColor: "#fca5a5" }}
                            onClick={() => confirmRootDelete(`Ticket ${t.ticketCode}`, `/api/admin/support/tickets/${t._id}`, () => {
                              setSupportTickets((prev) => prev.filter((x) => x._id !== t._id));
                            })}
                          >
                            🗑️ Delete Ticket
                          </button>
                        </div>
                        <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                          <input
                            placeholder="Reply to customer…"
                            value={replyDrafts[t._id] || ""}
                            onChange={(e) => setReplyDrafts((d) => ({ ...d, [t._id]: e.target.value }))}
                            style={{ flex: 1, padding: "6px 10px", borderRadius: 8, border: "1px solid #cbd5e1", fontSize: 12 }}
                          />
                          <button type="button" className="partner-action" style={{ padding: "6px 12px", fontSize: 12 }} onClick={() => sendTicketReply(t._id)}>
                            Reply
                          </button>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Notifications */}
            {section === "notifications" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <strong>Platform Notifications ({unreadNotificationCount} unread)</strong>
                  <button type="button" className="partner-action" onClick={toggleNotificationsPanel}>
                    Mark All Read (Reset to 0)
                  </button>
                </div>
                {notificationsList.length === 0 ? (
                  <p className="muted">No notifications recorded in this session.</p>
                ) : (
                  <div className="admin-order-list">
                    {notificationsList.map((n) => (
                      <article key={n.id} className="admin-order">
                        <strong>{n.title}</strong>
                        <p className="muted" style={{ fontSize: 12 }}>{n.message} · {n.time}</p>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Audit Logs */}
            {section === "audit" && (
              <div>
                {auditLogs.length > 0 && (
                  <div style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center", flexWrap: "wrap", background: "#f8fafc", padding: "6px 10px", borderRadius: 10, border: "1px solid #e2e8f0" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={auditLogs.length > 0 && auditLogs.every((l) => selectedIds.includes(String(l._id)))}
                        onChange={() => toggleSelectAll(auditLogs.map((l) => l._id))}
                        style={{ width: "auto" }}
                      />
                      Select All ({auditLogs.length})
                    </label>
                    {selectedIds.length > 0 && (
                      <button
                        type="button"
                        className="danger-confirm-btn"
                        style={{ padding: "4px 10px", fontSize: 11 }}
                        onClick={() => confirmBulkDelete("audit_logs", selectedIds, (delIds) => {
                          setAuditLogs((prev) => prev.filter((l) => !delIds.includes(String(l._id))));
                        })}
                      >
                        🗑️ Delete Selected ({selectedIds.length})
                      </button>
                    )}
                  </div>
                )}
                <div className="admin-order-list" style={{ maxHeight: 420, overflowY: "auto" }}>
                  {auditLogs.length === 0 ? (
                    <p className="muted">No audit entries recorded yet.</p>
                  ) : (
                    auditLogs.map((l) => (
                      <article key={l._id} className="admin-order">
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, gap: 8, alignItems: "center" }}>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(String(l._id))}
                              onChange={() => toggleSelectId(l._id)}
                              style={{ width: "auto" }}
                            />
                            <strong>{l.action}</strong>
                          </label>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <span className="muted">{new Date(l.createdAt).toLocaleString()}</span>
                          <button
                            type="button"
                            className="ghost-btn"
                            style={{ fontSize: 11, padding: "2px 8px", color: "#991b1b", borderColor: "#fca5a5" }}
                            onClick={() => confirmRootDelete("Audit Log Entry", `/api/admin/audit-logs/${l._id}`, () => {
                              setAuditLogs((prev) => prev.filter((x) => x._id !== l._id));
                            })}
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        Actor: {l.actorEmail || l.actorRole} · {l.details}
                      </div>
                    </article>
                  ))
                )}
                </div>
              </div>
            )}

            {/* Remaining info sections */}
            {["menu", "tracking"].includes(section) && (
              <div className="admin-form-card">
                <h3 style={{ margin: "0 0 8px" }}>{section.toUpperCase()}</h3>
                <p className="muted" style={{ fontSize: 13 }}>
                  Use the Kitchen &amp; Restaurant Management tab to add/manage menus and Live Order Tracking in the Orders tab.
                </p>
              </div>
            )}

            {section === "settings" && (
              <div className="admin-form-card">
                <h3 style={{ margin: "0 0 8px" }}>⚙️ Production Environment Readiness</h3>
                <p className="muted" style={{ fontSize: 13, marginBottom: 12 }}>
                  Live status of external production integrations configured via environment variables (see <code>.env.example</code>).
                </p>
                {readiness ? (
                  <div style={{ display: "grid", gap: 8 }}>
                    {[
                      ["MongoDB Database", readiness.database, "Connected", "Disconnected"],
                      ["Email OTP (SMTP_HOST / SMTP_USER / SMTP_PASS)", readiness.emailOtp, "Configured (Live SMTP)", "Fallback (devOtpPreview)"],
                      ["SMS OTP (TWILIO_ACCOUNT_SID / AUTH_TOKEN / PHONE)", readiness.smsOtp, "Configured (Twilio SMS)", "Fallback (devOtpPreview)"],
                      ["Razorpay Payments (RAZORPAY_KEY_ID / SECRET)", readiness.razorpay, "Configured (Live)", "Simulator Mode"],
                      ["Web Push (VAPID_PUBLIC_KEY / PRIVATE_KEY)", readiness.webPush, "Configured", "Demo Key"],
                      ["Root Admin Secret (ROOT_ADMIN_SECRET_HASH)", readiness.rootSecret, "Configured", "Not Set"],
                    ].map(([label, ok, yesText, noText]) => (
                      <div key={label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0", gap: 10, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{label}</span>
                        <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: ok ? "#dcfce7" : "#ffedd5", color: ok ? "#15803d" : "#c2410c" }}>
                          {ok ? `✅ ${yesText}` : `⚠️ ${noText}`}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="muted">Loading system readiness…</p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
