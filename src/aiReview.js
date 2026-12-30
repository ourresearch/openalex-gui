// AI reviews (oxjob #2481): a review written by an AI shows on the paper it reviews, and says so
// wherever a reader meets it. A review is AI-written when one of its authors is stated to be a
// software agent (#2437), or when its own record says an AI did the checking and people signed it.
// Nothing in the work's data says so in that second case, so those are listed by id: the ones read by
// hand below (SIGNED_AI_REVIEWS), the rest in aiReviewIds.json, which a job writes after each reading of
// the new AI reviews. A new one shows on the paper it reviews only once its label is live.
import { SOFTWARE_AGENT, authorTypeSlug } from "@/authorType";
import { bareId } from "@/utils/selectionExport";
import readByModel from "@/aiReviewIds.json";

export const AI_REVIEW_LABEL = "AI review, read with caution";

const REVIEW_TYPES = ["peer-review", "book-review"];

// Each one's own record or files state that an AI read, coded or verified the papers it reviews (read
// one by one, oxjobs #4263 and #2481). An audit run by plain scripts is not here. No need to add new ones: they come
// in through aiReviewIds.json.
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
    // found by the daily reading of every AI review (openalex.works.review_screen), each statement read by hand: an AI
    // did the reading, checking or analysis. A review that an AI only assisted is not here.
    "W7253834512", // PREreview: Delay-Aware Credit Assignment for Policy Gradient Methods
    "W7254006996", // PREreview: When Protection Hurts: A Cytokine Storm Theory of Supply
    "W7254845837", // PREreview: Reinforcement Learning for Inventory Control under
    "W7254538257", // PREreview: Decision-Focused Corrections to Statistical
    "W7253843761", // PREreview: Initial Inventory Decisions Without Demand History: An
    "W7252842884", // PREreview: Coupling-Aware Sales and Operations Planning with Forced
    "W7253823640", // PREreview: Differentiable Agent-Based Modeling for Multi-Echelon
    "W7254499879", // PREreview: Are Gradient Boosting Models Suitable for Intermittent
    "W7253837022", // PREreview: LLM-based Multi-Agent Coordination for Supply Chain
    "W7254257365", // PREreview: Safety stock calculation with heteroscedastic,
    "W7253904738", // PREreview: Optimal Production Scheduling for Multi-Product Mineral
    "W7240071258", // tropical cyclones, sample-size bias
    "W7240098678", // impulse-response causality test
    "W7240532024", // random 3-SAT upper bounds, audit
    "W7250723560", // 1983 IRAS source
    "W6912101316", // Collatz conjecture, GPT-4 Turbo
    "W6912123168", // Birch and Swinnerton-Dyer, GPT-4 Turbo
    "W6968715978", // twin prime conjecture, GPT-4 Turbo
    "W6893379389", // ZettaLith, o3 Pro
    "W7155176568", // Battle of Transformers
    "W7223773936", // referee report, Memory Poisoning
    "W7250734779", // dinosaur genera forecast
    "W7225059392", // omega decomposition
    "W7250713035", // EFMH
    "W7223473193", // AI autoformalisation probes
    "W7254669014", // anti-DAGLA autoimmunity
    "W7237011565", // reproducibility certificate (human + AI): Kaicher
    "W7252839222", // an author's audit of eight of their own works
    "W7251443070", // self-audit of AI-assisted mathematical releases
    "W7223735499", // Riemann hypothesis, audit of the "Three Gates" operator, done together with two AI systems
    "W7219785836", // Rohonc codex, verdicts coded by an AI
    "W7254853284", // SREGym, bounds on its mitigation results
]);

const READ_BY_MODEL = new Set(readByModel);

function isSignedAiReview(work) {
    if (!work?.id) return false;
    const id = bareId(work.id);
    return SIGNED_AI_REVIEWS.has(id) || READ_BY_MODEL.has(id);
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
