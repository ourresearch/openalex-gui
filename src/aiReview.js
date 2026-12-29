// AI reviews (oxjob #2481): a review written by an AI shows on the paper it reviews, and says so
// wherever a reader meets it. A review is AI-written when one of its authors is stated to be a
// software agent (#2437).
import { SOFTWARE_AGENT, authorTypeSlug } from "@/authorType";

export const AI_REVIEW_LABEL = "AI review, read with caution";

const REVIEW_TYPES = ["peer-review", "book-review"];

export function hasAiAuthor(work) {
    return (work?.authorships || []).some((a) => authorTypeSlug(a?.author?.type) === SOFTWARE_AGENT);
}

// For a work on its own (its page, a search result). A row in a paper's list of reviews is a
// review by its link, whatever its type: there hasAiAuthor alone decides.
export function isAiReview(work) {
    const type = String(work?.type || "").split("/").pop();
    return REVIEW_TYPES.includes(type) && hasAiAuthor(work);
}
