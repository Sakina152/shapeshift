// The glossary's own rules: search, look-up and comparisons. No page code, so the page,
// its site actions and the action bridge (which has no page) share one set of rules.
// Every operation refuses bad input by returning {ok: false, reason, field}.
import { CATEGORIES, COMPARISONS, CONCEPTS } from "./concepts-data.js";

/** Words that say nothing about which concept is meant. */
const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "between", "by", "can", "difference", "do",
  "does", "for", "from", "how", "i", "in", "is", "it", "me", "mean", "means", "of", "on",
  "or", "the", "this", "to", "vs", "versus", "what", "whats", "when", "which", "who",
  "why", "with", "explain", "tell", "about",
]);

export class Glossary {
  /** The most matches find() returns. */
  static FIND_LIMIT = 6;

  /** The longest query accepted, in characters. */
  static MAX_QUERY = 200;

  /** Every concept id, in page order. */
  static ids() {
    return CONCEPTS.map((c) => c.id);
  }

  /** Every category id. */
  static categoryIds() {
    return CATEGORIES.map((c) => c.id);
  }

  /** The categories with their labels, copied. */
  static categories() {
    return CATEGORIES.map((c) => ({ ...c }));
  }

  /** Every concept, copied, so callers cannot change the data. */
  static all() {
    return CONCEPTS.map(Glossary.copy);
  }

  /** Every curated comparison, copied. */
  static comparisons() {
    return COMPARISONS.map((c) => ({ ids: [...c.ids], title: c.title, difference: c.difference }));
  }

  static copy(concept) {
    return { ...concept, related: [...concept.related] };
  }

  /** Split text into lower-case search words, without stop words. */
  static words(text) {
    return String(text)
      .toLowerCase()
      .replace(/[’']/g, "")
      .split(/[^a-z0-9._]+/)
      .map((w) => w.replace(/^\.+|\.+$/g, ""))
      .filter((w) => w && !STOP_WORDS.has(w));
  }

  /** A rough word stem, so "pays" finds "pay" and "agents" finds "agent". */
  static stem(word) {
    return word.length > 4 ? word.replace(/(ies|es|s|ing|ed)$/, "") : word.replace(/s$/, "");
  }

  /**
   * Score one concept against the query words. The term and id weigh most, then the
   * plain explanation, then the analogy and example.
   */
  static score(concept, words, phrase) {
    const term = concept.term.toLowerCase();
    const id = concept.id.replace(/-/g, " ");
    let score = 0;
    if (phrase && (term === phrase || id === phrase)) {
      score += 50;
    } else if (phrase && phrase.length > 2 && (term.includes(phrase) || id.includes(phrase))) {
      score += 20;
    }
    const plain = concept.plain.toLowerCase();
    const rest = `${concept.analogy} ${concept.example}`.toLowerCase();
    const termStems = new Set([...Glossary.words(term), ...id.split(" ")].map(Glossary.stem));
    // A query that names the whole concept, such as "MCP" or "site action" inside a
    // longer question, ranks it above concepts that share only one word.
    const queryStems = new Set(words.map(Glossary.stem));
    if (id.split(" ").every((part) => queryStems.has(Glossary.stem(part)))) {
      score += 15;
    }
    // Words found only in the analogy or example break ties; alone they are not a match,
    // so "recipe" does not pull up every card whose analogy mentions a recipe.
    let extra = 0;
    for (const word of words) {
      const stem = Glossary.stem(word);
      const short = word.length < 3;
      if (termStems.has(stem)) {
        score += 10;
      } else if (!short && (term.includes(word) || id.includes(word))) {
        score += 4;
      } else if (!short && plain.includes(stem)) {
        score += 3;
      } else if (!short && rest.includes(stem)) {
        extra += 1;
      }
    }
    return score > 0 ? score + extra : 0;
  }

  /**
   * Search the glossary. The page's search box and the find_concepts action both use it.
   *
   * :param query: Free text, such as "who pays for the model".
   * :param category: An optional category id to keep only that shelf.
   * :return: {ok: true, matches: [concepts, best first]} or a refusal.
   */
  static search(query, category) {
    if (category !== undefined && category !== null && category !== "" && !Glossary.categoryIds().includes(category)) {
      return { ok: false, reason: `Unknown category "${category}". Use one of: ${Glossary.categoryIds().join(", ")}.`, field: "category" };
    }
    const text = typeof query === "string" ? query.trim() : "";
    if (text.length > Glossary.MAX_QUERY) {
      return { ok: false, reason: `The search is too long. Keep it under ${Glossary.MAX_QUERY} characters.`, field: "query" };
    }
    const pool = CONCEPTS.filter((c) => !category || c.category === category);
    if (!text) {
      return { ok: true, matches: pool.map(Glossary.copy) };
    }
    const words = Glossary.words(text);
    const phrase = words.join(" ");
    const scored = pool
      .map((c, index) => ({ c, index, score: Glossary.score(c, words, phrase) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index);
    return { ok: true, matches: scored.map((s) => Glossary.copy(s.c)) };
  }

  /**
   * Find up to FIND_LIMIT concepts for a question, with just id, term and plain.
   */
  static find(query, category) {
    if (typeof query !== "string" || !query.trim()) {
      return { ok: false, reason: "Say what to look for, such as \"consent\" or \"who pays for the model\".", field: "query" };
    }
    const result = Glossary.search(query, category);
    if (!result.ok) {
      return result;
    }
    const matches = result.matches.slice(0, Glossary.FIND_LIMIT).map((c) => ({ id: c.id, term: c.term, plain: c.plain }));
    return {
      ok: true,
      query: query.trim(),
      category: category || "all",
      count: matches.length,
      matches,
      note: matches.length
        ? "Call get_concept with an id for the analogy, example and related ideas."
        : "No card matches: the Concepts Desk glossary does not cover this. It covers the open agentic web and the web and AI basics it rests on.",
    };
  }

  /** Look up one concept by id, with its full entry and its related terms by name. */
  static get(id) {
    const concept = CONCEPTS.find((c) => c.id === id);
    if (!concept) {
      return { ok: false, reason: `No concept has the id "${id}".`, field: "id" };
    }
    const related = concept.related.map((rid) => {
      const r = CONCEPTS.find((c) => c.id === rid);
      return { id: rid, term: r ? r.term : rid };
    });
    const category = CATEGORIES.find((c) => c.id === concept.category);
    return { ok: true, concept: { ...Glossary.copy(concept), categoryLabel: category ? category.label : concept.category, related } };
  }

  /** The curated comparison for two ids, in either order, or null. */
  static comparison(a, b) {
    const found = COMPARISONS.find((c) => (c.ids[0] === a && c.ids[1] === b) || (c.ids[0] === b && c.ids[1] === a));
    return found ? { ids: [...found.ids], title: found.title, difference: found.difference } : null;
  }

  /** Both entries and the curated comparison, if one exists. */
  static difference(a, b) {
    if (a === b) {
      return { ok: false, reason: "Pick two different concepts to compare.", field: "b" };
    }
    const first = Glossary.get(a);
    if (!first.ok) {
      return { ...first, field: "a" };
    }
    const second = Glossary.get(b);
    if (!second.ok) {
      return { ...second, field: "b" };
    }
    const comparison = Glossary.comparison(a, b);
    return {
      ok: true,
      a: first.concept,
      b: second.concept,
      comparison,
      note: comparison
        ? "This pair has a curated comparison."
        : "No comparison is curated for this pair. Compare the two plain explanations above.",
    };
  }
}
