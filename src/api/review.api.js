import api from "@/lib/axios";

/** GET /reviews/product/:productId — public, no auth needed */
export const getProductReviews = (productId) =>
  api.get(`/reviews/product/${productId}`);

/** POST /reviews — authenticated customer submits a review */
export const submitReview = (payload) => api.post("/reviews", payload);
