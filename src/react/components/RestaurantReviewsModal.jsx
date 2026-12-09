import React from "react";

export default function RestaurantReviewsModal({
  viewingRestaurantReviews,
  setViewingRestaurantReviews,
  reviewsLoading,
  restaurantReviewsList,
}) {
  if (!viewingRestaurantReviews) return null;

  return (
    <div className="modal-backdrop" onMouseDown={() => setViewingRestaurantReviews(null)}>
      <section
        className="modal reviews-list-modal"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button type="button" className="close" onClick={() => setViewingRestaurantReviews(null)}>×</button>
        <h2>{viewingRestaurantReviews.name} Reviews</h2>
        <p className="muted">
          {viewingRestaurantReviews.rating} ★ · {viewingRestaurantReviews.reviewCount || 0} customer reviews
        </p>

        {reviewsLoading ? (
          <p className="muted" style={{ padding: "20px 0" }}>Loading customer reviews…</p>
        ) : restaurantReviewsList.length === 0 ? (
          <p className="muted" style={{ padding: "20px 0" }}>No customer reviews yet. Be the first to order and review!</p>
        ) : (
          <div className="reviews-container">
            {restaurantReviewsList.map((rev, idx) => (
              <div className="review-item" key={rev._id || idx}>
                <div className="review-item-header">
                  <span>{rev.reviewerName || "Verified Customer"}</span>
                  <span className="review-stars">
                    {"★".repeat(rev.foodRating || 5)}{"☆".repeat(Math.max(0, 5 - (rev.foodRating || 5)))}
                  </span>
                </div>
                {rev.comment && <p className="review-text">"{rev.comment}"</p>}
                <span className="review-date">
                  {rev.createdAt ? new Date(rev.createdAt).toLocaleDateString() : ""}
                  {rev.deliveryRating ? ` · Delivery: ${rev.deliveryRating}★` : ""}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
