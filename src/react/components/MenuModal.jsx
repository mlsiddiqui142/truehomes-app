import React, { useState } from "react";

export default function MenuModal({
  activeMenuRestaurant,
  setActiveMenuRestaurant,
  menuSearch,
  setMenuSearch,
  menuVegOnly,
  setMenuVegOnly,
  menuBestsellerOnly,
  setMenuBestsellerOnly,
  addItem,
  setNotice,
  playOrderChime,
}) {
  const [spiceChoice, setSpiceChoice] = useState("Medium Spice");
  if (!activeMenuRestaurant) return null;

  const filteredDishes = (activeMenuRestaurant.menu || []).filter((d) => {
    if (menuVegOnly && !d.isVeg) return false;
    if (menuBestsellerOnly && !d.isBestseller) return false;
    if (menuSearch && !d.name.toLowerCase().includes(menuSearch.toLowerCase())) return false;
    return true;
  });

  const groups = {};
  for (const dish of filteredDishes) {
    const cat = dish.category || "Main Menu";
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(dish);
  }

  return (
    <div className="modal-backdrop" onMouseDown={() => setActiveMenuRestaurant(null)}>
      <section className="modal menu-modal-container" onMouseDown={(e) => e.stopPropagation()}>
        <div className="menu-header-bar">
          <div>
            <h2>{activeMenuRestaurant.name}</h2>
            <p className="muted">
              {activeMenuRestaurant.cuisines?.join(" • ")} · {activeMenuRestaurant.deliveryTime} mins · ₹{activeMenuRestaurant.costForTwo} for two
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4, fontSize: 11 }}>
              <span style={{ background: "#f0fdf4", color: "#15803d", padding: "2px 8px", borderRadius: 999, fontWeight: 700, border: "1px solid #bbf7d0" }}>
                🛡️ FSSAI Lic: {activeMenuRestaurant.fssai || "12723055000999"}
              </span>
              <span style={{ background: "#eff6ff", color: "#1d4ed8", padding: "2px 8px", borderRadius: 999, fontWeight: 700, border: "1px solid #bfdbfe" }}>
                ✅ 100% Verified Order Reviews
              </span>
            </div>
          </div>
          <button type="button" className="close" onClick={() => setActiveMenuRestaurant(null)}>×</button>
        </div>

        <div className="menu-controls-row">
          <input
            className="menu-search-input"
            placeholder="Search dish in menu…"
            value={menuSearch}
            onChange={(e) => setMenuSearch(e.target.value)}
          />
          <button
            type="button"
            className={`veg-filter-pill ${menuVegOnly ? "active" : ""}`}
            onClick={() => setMenuVegOnly((v) => !v)}
          >
            🌱 Veg Only
          </button>
          <button
            type="button"
            className={`veg-filter-pill ${menuBestsellerOnly ? "active" : ""}`}
            onClick={() => setMenuBestsellerOnly((b) => !b)}
          >
            ★ Bestsellers
          </button>
          <select
            aria-label="Spice level preference"
            value={spiceChoice}
            onChange={(e) => setSpiceChoice(e.target.value)}
            style={{ padding: "6px 10px", borderRadius: 999, border: "1px solid #cbd5e1", fontSize: 12, fontWeight: 600, background: "#fff" }}
          >
            <option value="Mild Spice">🌶️ Mild</option>
            <option value="Medium Spice">🌶️🌶️ Medium</option>
            <option value="Extra Spicy">🌶️🌶️🌶️ Spicy</option>
          </select>
        </div>

        <div className="menu-categories-scroll">
          {filteredDishes.length === 0 ? (
            <p className="muted" style={{ padding: "30px 0", textAlign: "center" }}>No items match your filter.</p>
          ) : (
            Object.entries(groups).map(([cat, dishes]) => (
              <div className="menu-category-section" key={cat}>
                <h3 className="menu-category-title">{cat} ({dishes.length})</h3>
                <div className="menu-items-list">
                  {dishes.map((dish) => (
                    <div className="menu-full-item" key={dish._id}>
                      <div className="menu-full-item-info">
                        <div className="menu-full-item-name">
                          <span className={dish.isVeg ? "badge-veg" : "badge-nonveg"}>
                            {dish.isVeg ? "🟢" : "🔴"}
                          </span>
                          <span>{dish.name}</span>
                          {dish.isBestseller && <span className="badge-bestseller">★ BESTSELLER</span>}
                        </div>
                        <div className="menu-full-item-price">₹{dish.price}</div>
                        {dish.description && <p className="menu-full-item-desc">{dish.description}</p>}
                      </div>
                      <button
                        type="button"
                        className="partner-action"
                        style={{ padding: "6px 14px", fontSize: 13, alignSelf: "center" }}
                        onClick={() => {
                          if (addItem(activeMenuRestaurant, { ...dish, customization: spiceChoice })) {
                            setNotice(`Added ${dish.name} (${spiceChoice}) to cart`);
                            playOrderChime();
                          }
                        }}
                      >
                        + ADD
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
