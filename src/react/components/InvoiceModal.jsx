import React from "react";

export default function InvoiceModal({
  invoiceOrder,
  setInvoiceOrder,
  user,
}) {
  if (!invoiceOrder) return null;

  return (
    <div className="modal-backdrop" onMouseDown={() => setInvoiceOrder(null)}>
      <section className="invoice-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="no-print" style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="button" className="close" onClick={() => setInvoiceOrder(null)}>×</button>
        </div>
        <div className="invoice-header">
          <div className="invoice-brand">True<span>Homes</span></div>
          <p style={{ fontSize: 13, fontWeight: 700, margin: "2px 0", color: "#1e293b" }}>Tax Invoice / Order Receipt</p>
          <div className="invoice-meta">
            <span>Order: <b>{invoiceOrder.orderCode}</b></span> · <span>Date: {new Date(invoiceOrder.createdAt || Date.now()).toLocaleDateString()}</span>
          </div>
        </div>

        <div style={{ fontSize: 11, color: "#64748b", margin: "8px 0" }}>
          <div><b>Kitchen:</b> {invoiceOrder.restaurantName}</div>
          <div><b>Delivered to:</b> {invoiceOrder.customerName || user?.name} · {invoiceOrder.deliveryAddress}</div>
          <div><b>Payment:</b> {invoiceOrder.paymentMethod} ({invoiceOrder.paymentStatus})</div>
        </div>

        <table className="invoice-table">
          <thead>
            <tr>
              <th>Item</th>
              <th style={{ textAlign: "center" }}>Qty</th>
              <th style={{ textAlign: "right" }}>Price</th>
            </tr>
          </thead>
          <tbody>
            {(invoiceOrder.items || []).map((it, idx) => (
              <tr key={idx}>
                <td>{it.name}</td>
                <td style={{ textAlign: "center" }}>{it.qty}</td>
                <td style={{ textAlign: "right" }}>₹{(it.unitPrice || 0) * (it.qty || 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={{ marginTop: 12 }}>
          <div className="invoice-breakdown-row">
            <span>Items Subtotal</span>
            <span>₹{invoiceOrder.itemTotal || invoiceOrder.grandTotal}</span>
          </div>
          {invoiceOrder.discount > 0 && (
            <div className="invoice-breakdown-row" style={{ color: "#059669" }}>
              <span>Discount</span>
              <span>-₹{invoiceOrder.discount}</span>
            </div>
          )}
          <div className="invoice-breakdown-row">
            <span>Delivery Fee</span>
            <span>₹{invoiceOrder.deliveryFee || 0}</span>
          </div>
          <div className="invoice-breakdown-row">
            <span>GST (5% Taxes)</span>
            <span>₹{invoiceOrder.tax || Math.round((invoiceOrder.itemTotal || 0) * 0.05)}</span>
          </div>
          {invoiceOrder.tip > 0 && (
            <div className="invoice-breakdown-row" style={{ color: "#ea580c" }}>
              <span>Rider Tip</span>
              <span>₹{invoiceOrder.tip}</span>
            </div>
          )}
          <div className="invoice-total-row">
            <span>Total Paid</span>
            <span>₹{invoiceOrder.grandTotal}</span>
          </div>
        </div>

        <div className="no-print" style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <button
            type="button"
            className="partner-action"
            style={{ flex: 1 }}
            onClick={() => window.print()}
          >
            🖨️ Print / Save Receipt
          </button>
          <button
            type="button"
            className="partner-action secondary"
            onClick={() => setInvoiceOrder(null)}
          >
            Close
          </button>
        </div>
      </section>
    </div>
  );
}
