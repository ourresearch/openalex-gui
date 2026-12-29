// AI reviews (oxjob #2481): a review written by an AI shows on the paper it reviews, and says so
// wherever a reader meets it. A review is AI-written when one of its authors is stated to be a
// software agent (#2437), or when its own record says an AI did the checking and people signed it
// (SIGNED_AI_REVIEWS: nothing in the work's data says so, so these are listed here).
import { SOFTWARE_AGENT, authorTypeSlug } from "@/authorType";
import { bareId } from "@/utils/selectionExport";

export const AI_REVIEW_LABEL = "AI review, read with caution";

const REVIEW_TYPES = ["peer-review", "book-review"];

// Each one's own record or files state that an AI read, coded or verified the papers it reviews (read
// one by one, oxjob #4263). An audit run by plain scripts is not here. Adding an audit's review links
// (openalex.works.feed_review_pairs) means adding its id here in the same change.
export const SIGNED_AI_REVIEWS = new Set([
    "W7253954050", // DESeq2 audit index: 169 cohorts
    "W7253968055", // DESeq2 verification index: 21 cohorts
    "W7241972417", // R2 certificate (AI): Too Soon to Dismiss?
    "W7202384474", // R2 certificate (AI): Adversarial Stylometry
    "W7215107407", // R2 certificate (human + AI): Debunking
    "W7240539267", // equiangular lines, partial replay
    "W7247543707", // OEIS Open benchmark audit
    "W7253825957", // ultraflat Littlewood family, outside reading
    "W7225139826", // Open Horizon Research Foundry: results
    "W7225252590", // BARS, biomedical literature
    "W7247786750", // LLM reporting audit
    "W7254776747", // LLM benchmark audit
    "W7251292398", // PCL, limit-passage audit
    "W7241968958", // A0, cryptography papers
    "W7253425640", // health studies, coded by a language model
    "W7250347658", // SYMATR
    "W7247811515", // QuantCrew
    "W7250724199", // Hexagon follow-up
    "W7254219174", // blinded replications
    "W7254297594", // coffee audit
]);

function isSignedAiReview(work) {
    return !!work?.id && SIGNED_AI_REVIEWS.has(bareId(work.id));
}

export function hasAiAuthor(work) {
    return (work?.authorships || []).some((a) => authorTypeSlug(a?.author?.type) === SOFTWARE_AGENT);
}

// A row in a paper's list of reviews: it is a review by its link, whatever its type.
export function isByAi(work) {
    return hasAiAuthor(work) || isSignedAiReview(work);
}

// For a work on its own (its page, a search result), where an AI author alone doesn't make it a review.
export function isAiReview(work) {
    const type = String(work?.type || "").split("/").pop();
    return isSignedAiReview(work) || (REVIEW_TYPES.includes(type) && hasAiAuthor(work));
}
