import React from "react";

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
                          if (addItem(activeMenuRestaurant, dish)) {
                            setNotice(`Added ${dish.name} to cart`);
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
