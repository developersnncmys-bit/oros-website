"use client";

import { useEffect, useState, useCallback } from "react";
import { useUser } from "@/store/authStore";
import { getProductReviews, submitReview } from "@/api/review.api";

function timeAgo(iso) {
  const secs = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (secs < 60) return "just now";
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function StarRating({ value, onChange, readonly = false, size = 22 }) {
  const [hovered, setHovered] = useState(0);
  const display = readonly ? value : hovered || value;

  return (
    <div className="flex gap-0.5" role={readonly ? undefined : "radiogroup"}>
      {[1, 2, 3, 4, 5].map((star) => (
        <button
          key={star}
          type="button"
          disabled={readonly}
          onClick={() => !readonly && onChange?.(star)}
          onMouseEnter={() => !readonly && setHovered(star)}
          onMouseLeave={() => !readonly && setHovered(0)}
          aria-label={readonly ? undefined : `${star} star${star !== 1 ? "s" : ""}`}
          className={readonly ? "cursor-default" : "cursor-pointer transition-transform hover:scale-110"}
        >
          <svg
            width={size}
            height={size}
            viewBox="0 0 256 256"
            fill={display >= star ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth={display >= star ? 0 : 16}
            className={display >= star ? "text-gold" : "text-ink-5"}
          >
            <polygon points="128,20 161,90 238,100 183,153 197,230 128,194 59,230 73,153 18,100 95,90" />
          </svg>
        </button>
      ))}
    </div>
  );
}

function avgRating(reviews) {
  if (!reviews.length) return 0;
  return reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
}

export default function ReviewSection({ productId }) {
  const { isSignedIn } = useUser();
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // form state
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getProductReviews(productId);
      const list = res?.data ?? res;
      setReviews(Array.isArray(list) ? list : []);
    } catch (e) {
      setError(e.message || "Could not load reviews");
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => { load(); }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError("");
    if (rating === 0) { setSubmitError("Please select a star rating."); return; }
    setSubmitting(true);
    try {
      const res = await submitReview({ productId, rating, comment });
      const newReview = res?.data ?? res;
      setReviews((prev) => [newReview, ...prev]);
      setSubmitted(true);
      setRating(0);
      setComment("");
    } catch (e) {
      setSubmitError(e.message || "Could not submit review");
    } finally {
      setSubmitting(false);
    }
  };

  const avg = avgRating(reviews);

  return (
    <section className="mt-9 scroll-mt-28 border-t border-line pt-7">
      {/* heading */}
      <div className="mb-6 flex flex-wrap items-baseline gap-3">
        <h2 className="font-display text-lg font-extrabold tracking-tight text-ink">
          Customer Reviews
        </h2>
        {reviews.length > 0 && (
          <div className="flex items-center gap-2">
            <StarRating value={Math.round(avg)} readonly size={16} />
            <span className="text-sm font-semibold text-ink-3">
              {avg.toFixed(1)} · {reviews.length} review{reviews.length !== 1 ? "s" : ""}
            </span>
          </div>
        )}
      </div>

      {/* write a review */}
      {!submitted ? (
        isSignedIn ? (
          <form
            onSubmit={handleSubmit}
            className="mb-8 rounded-2xl border border-line bg-canvas p-5"
          >
            <p className="mb-3 text-sm font-bold text-ink">Write a review</p>

            <div className="mb-4">
              <StarRating value={rating} onChange={setRating} size={28} />
            </div>

            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share your experience (optional)"
              rows={3}
              maxLength={1000}
              className="w-full resize-none rounded-xl border border-line bg-shell px-4 py-3 text-sm text-ink placeholder:text-ink-4 focus:outline-none focus:ring-2 focus:ring-flame/40"
            />

            {submitError && (
              <p className="mt-2 text-xs font-semibold text-flame">{submitError}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-flame px-5 py-2.5 text-sm font-extrabold uppercase tracking-wide text-white transition hover:bg-flame/90 disabled:opacity-60"
            >
              {submitting ? "Submitting…" : "Submit Review"}
            </button>
          </form>
        ) : (
          <div className="mb-8 rounded-2xl border border-line bg-canvas px-5 py-4 text-sm font-semibold text-ink-2">
            <a href="/account" className="text-flame hover:underline">Sign in</a>{" "}
            to leave a review.
          </div>
        )
      ) : (
        <div className="mb-8 rounded-2xl border border-leaf bg-leaf/10 px-5 py-4 text-sm font-semibold text-ink">
          Thanks for your review!
        </div>
      )}

      {/* reviews list */}
      {loading ? (
        <p className="text-sm text-ink-3">Loading reviews…</p>
      ) : error ? (
        <p className="text-sm font-semibold text-flame">{error}</p>
      ) : reviews.length === 0 ? (
        <p className="text-sm text-ink-3">No reviews yet. Be the first to review this product.</p>
      ) : (
        <ul className="space-y-4">
          {reviews.map((r) => (
            <li key={r._id} className="rounded-2xl border border-line bg-canvas p-5">
              <div className="mb-2 flex flex-wrap items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-flame/10 font-display text-sm font-extrabold text-flame">
                  {(r.userName || "?").charAt(0).toUpperCase()}
                </span>
                <span className="font-semibold text-ink">{r.userName}</span>
                <StarRating value={r.rating} readonly size={14} />
                <span className="ml-auto text-xs text-ink-4">{timeAgo(r.createdAt)}</span>
              </div>
              {r.comment && (
                <p className="text-sm leading-relaxed text-ink-2">{r.comment}</p>
              )}
              {r.adminReply?.text && (
                <div className="mt-3 rounded-xl border border-flame/20 bg-flame/5 px-4 py-3">
                  <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-flame">
                    Response from OROS
                  </p>
                  <p className="text-sm leading-relaxed text-ink-2">{r.adminReply.text}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
