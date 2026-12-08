// Deterministic fixes applied on top of the batch AI verdicts, before import.
// The AI was inconsistent on a few ingredients (mustard flour got all four verdicts),
// so these decisions live in code instead of being re-made per product.

// Set to true if certified gluten-free oats are safe for you; the AI flags about half of them.
export const GF_OATS_ARE_SAFE = false;

const norm = (s = '') =>
  s.toLowerCase().replace(/[*†.]+/g, ' ').replace(/^\s*(organic|natural)\s+/, '').replace(/\s+/g, ' ').trim();

// Ingredients the AI sometimes flags that contain no gluten.
const SAFE_FLAGS = [
  /^(ground |yellow |brown |dry )?mustard( seeds?)?( flour| bran| powder)?$/,
  /^(gram|chickpea|garbanzo( bean)?|besan) flour$/,
  /^soy(bean)? flour$/,
  /^soybeans?$/,
  /^baker'?s yeast( extract)?$/,
];
const GF_OATS = /^(certified )?gluten[- ]free (rolled |whole grain |old fashioned )?oat(s| flour| fiber)?$/;

// Yeast extract of unstated source (not baker's). Also matches "autolyzed yeast".
const YEAST_EXTRACT = /(?<!baker'?s\s)(yeast extracts?|autoly[sz]ed yeast)/i;
const YEAST_FLAG = /^(autoly[sz]ed )?yeast extracts?( powder)?$|^autoly[sz]ed yeast$/;
export const YEAST_REASON =
  "Contains yeast extract. Its source isn't stated, and some yeast extract comes from brewer's yeast, which carries barley.";

const isSafe = (f) => SAFE_FLAGS.some((re) => re.test(f)) || (GF_OATS_ARE_SAFE && GF_OATS.test(f));

/**
 * @param {{verdict:string, flagged:string[], reason:string}} ai  one line of ai-results.jsonl
 * @param {string} ingredientsText  the raw ingredient list it was run on
 * @returns the same shape, plus `override` (a short code) when something changed
 */
export function applyOverrides(ai, ingredientsText = '') {
  if (!ai) return ai;
  const flagged = (ai.flagged ?? []).map(norm).filter(Boolean);

  // 1. Every flagged ingredient is actually gluten-free → gluten_free.
  if ((ai.verdict === 'gluten' || ai.verdict === 'possible_contamination') && flagged.length && flagged.every(isSafe)) {
    return {
      ...ai,
      verdict: 'gluten_free',
      flagged: [],
      reason: `The flagged ingredients (${ai.flagged.join(', ')}) are gluten-free; no wheat, barley, rye or malt is listed.`,
      override: 'safe_flags',
    };
  }

  // 2. Drop safe items from a mixed flag list so the app doesn't show them as the cause.
  const kept = (ai.flagged ?? []).filter((f) => !isSafe(norm(f)));

  // 3. Yeast extract is always possible_contamination (never gluten_free), with one consistent reason.
  if (YEAST_EXTRACT.test(ingredientsText)) {
    if (ai.verdict === 'gluten_free') {
      return { ...ai, verdict: 'possible_contamination', flagged: ['yeast extract'], reason: YEAST_REASON, override: 'yeast_extract' };
    }
    if (ai.verdict === 'possible_contamination' && kept.length && kept.every((f) => YEAST_FLAG.test(norm(f)))) {
      return { ...ai, flagged: kept, reason: YEAST_REASON, override: 'yeast_reason' };
    }
  }

  if (kept.length !== (ai.flagged ?? []).length) return { ...ai, flagged: kept, override: 'dropped_safe_flags' };
  return ai;
}
