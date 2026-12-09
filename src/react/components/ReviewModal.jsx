import React from "react";

export default function ReviewModal({
  reviewModalOrder,
  setReviewModalOrder,
  submitOrderReview,
  foodRating,
  setFoodRating,
  deliveryRating,
  setDeliveryRating,
  reviewComment,
  setReviewComment,
}) {
  if (!reviewModalOrder) return null;

  return (
    <div className="modal-backdrop" onMouseDown={() => setReviewModalOrder(null)}>
      <form
        className="modal review-modal"
        onSubmit={submitOrderReview}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button type="button" className="close" onClick={() => setReviewModalOrder(null)}>×</button>
        <h2>Rate your order</h2>
        <p className="muted">{reviewModalOrder.restaurantName} · Order {reviewModalOrder.orderCode}</p>

        <label>Food Rating (1–5 ★)</label>
        <div className="star-rating-row">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              type="button"
              key={star}
              className={`star-btn ${foodRating >= star ? "active" : ""}`}
              onClick={() => setFoodRating(star)}
            >
              ★
            </button>
          ))}
        </div>

        <label>Delivery Experience (1–5 ★)</label>
        <div className="star-rating-row">
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              type="button"
              key={star}
              className={`star-btn ${deliveryRating >= star ? "active" : ""}`}
              onClick={() => setDeliveryRating(star)}
            >
              ★
            </button>
          ))}
        </div>

        <label>Comments (optional)</label>
        <textarea
          maxLength="300"
          placeholder="What did you love? Any feedback on food quality or delivery?"
          value={reviewComment}
          onChange={(e) => setReviewComment(e.target.value)}
        />
        <span className="review-char-count">{reviewComment.length}/300</span>

        <button className="checkout" type="submit" style={{ marginTop: 12 }}>
          Submit Review
        </button>
      </form>
    </div>
  );
}
