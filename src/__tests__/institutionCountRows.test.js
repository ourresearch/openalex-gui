// oxjob #3453: an institution page's count block, as the server renders it. The lineage row reads the
// page's works list count (the same search) and links to the default search; the institution's own
// count is the browser's to ask, so the server prints a placeholder, never the stored number.
import { describe, it, expect, vi } from "vitest";
import { createSSRApp, h, ref } from "vue";
import { renderToString } from "@vue/server-renderer";

// The real filters and url modules pull in the router and store; the rows need only these few.
vi.mock("@/filters", () => ({
  default: {
    capitalize: (s) => s.charAt(0).toUpperCase() + s.slice(1),
    pluralize: (s) => s,
    toPrecision: (n) => String(n),
    entityWorksLink: (id, key, opts) => `/works?filter=${key}:${id.split("/").pop().toLowerCase()}${opts?.allCorpora === false ? "" : "&include_xpac=true"}`,
  },
}));
vi.mock("@/url", () => ({ url: {} }));
vi.mock("@/api", () => ({ api: { get: () => { throw new Error("no API call in a server render"); } } }));
const { default: EntityMetrics } = await import("@/components/Entity/EntityMetrics.vue");

const CNRS = {
  id: "https://openalex.org/I1294671590",
  works_count: 1609671,
  works_count_with_children: 3088428,
  works_count_with_children_and_predecessors: 3101860,
  cited_by_count: 58740000,
  summary_stats: {},
};
const LIST = { filter: "authorships.institutions.lineage:I1294671590", count: 2860272, pending: false };

const render = async (data, type = "institutions", listCount = LIST) => {
  const app = createSSRApp({ render: () => h(EntityMetrics, { type, data }) });
  if (listCount) app.provide("entityWorksListCount", ref(listCount));
  app.component("router-link", {
    props: ["to"],
    render() { return h("a", { href: this.to }, this.$slots.default?.()); },
  });
  app.config.warnHandler = () => {};
  let err = null;
  app.config.errorHandler = (e) => { err = e; };
  const html = await renderToString(app);
  if (err) throw err;
  return html;
};
const text = (html) => html.replace(/<!--.*?-->/gs, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/ :/g, ":").trim();

describe("institution count rows in the server render (oxjob #3453)", () => {
  it("CNRS: its own count waits for the browser, the lineage row shows the default search's count", async () => {
    const html = await render(CNRS);
    expect(text(html)).toBe(
      "Works count: … Works count with child and predecessor institutions: 2860272 Citation count: 58740000",
    );
    expect(html).toContain('href="/works?filter=authorships.institutions.lineage:i1294671590"');
    expect(html).not.toContain("include_xpac");
    expect(html).not.toContain("1609671");
    expect(html).not.toContain("3088428");
  });

  it("with no predecessors, the lineage count carries the children label", async () => {
    const uni = { ...CNRS, works_count_with_children_and_predecessors: CNRS.works_count_with_children };
    expect(text(await render(uni))).toBe(
      "Works count: … Works count with child institutions: 2860272 Citation count: 58740000",
    );
  });

  it("an institution with nothing wider: one row, its count in the server render", async () => {
    const nifs = { id: "https://openalex.org/I4210108322", works_count: 11425, works_count_with_children: 11425, works_count_with_children_and_predecessors: 11425, cited_by_count: 5, summary_stats: {} };
    const html = await render(nifs, "institutions", { filter: "authorships.institutions.lineage:I4210108322", count: 11360, pending: false });
    expect(text(html)).toBe("Works count: 11360 Citation count: 5");
    expect(html).toContain('href="/works?filter=authorships.institutions.lineage:i4210108322"');
  });

  it("other entities' works counts keep their stored number and link", async () => {
    const html = await render({ id: "https://openalex.org/S1", works_count: 81500, cited_by_count: 10, summary_stats: {} }, "sources", null);
    expect(text(html)).toContain("Works count: 81500");
    expect(html).toContain("include_xpac=true");
  });
});
