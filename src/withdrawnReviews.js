// The note a withdrawn AI review leaves on the paper it reviewed (oxjob #2481). The paper showed what the review said, so
// it also says that the review was withdrawn, and when. No title and no link: a title can be the accusation itself.
// withdrawnAiReviews.json is { "YYYY-MM-DD": ["W123", ...] }: per day, the works that lost an AI review that had shown,
// an id twice when it lost two. A job writes it after each links build; don't edit it by hand.
// shortcut: it ships with the work page (about 14 bytes a work); past ~20,000 works, load it on demand.
import byDay from "@/withdrawnAiReviews.json";
import { bareId } from "@/utils/selectionExport";

const DAYS_BY_WORK = new Map();
for (const day of Object.keys(byDay).sort()) {
    for (const id of byDay[day]) DAYS_BY_WORK.set(id, [...(DAYS_BY_WORK.get(id) || []), day]);
}

const longDate = (day) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

export function withdrawnReviewNote(work) {
    const days = work?.id ? DAYS_BY_WORK.get(bareId(work.id)) : null;
    if (!days) return null;
    const last = longDate(days.at(-1));
    return days.length === 1
        ? `An AI review of this work was withdrawn on ${last}.`
        : `${days.length} AI reviews of this work were withdrawn, the last on ${last}.`;
}
