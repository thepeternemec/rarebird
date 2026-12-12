import { SEED_BEATS, type Beat } from "@rarebird/contracts";

const STOP = new Set("a an the is are was were be been being it on in at to for of or and with from by as has have had can could may might will would should do does did all any now new why how what when where which who market markets stock stocks crypto news price prices risk risks data flow near link target core best buy sell next last today yesterday tomorrow week weeks month months year years gas request research signal signals intelligence outlook context timing act action capital demand expectations performance change changes changed moving moved pressure reaction return returns".split(" "));
const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
const words = (s: string, term: string) => (" " + normalize(s) + " ").includes(" " + normalize(term) + " ");
export const assetView = (b: Beat) => ({ beat_id: b.beat_id, ticker: b.ticker, label: b.label, asset: b.asset ?? "equity" });

/** Resolve identities before retrieving evidence. Colliding symbols never silently choose a market. */
export function resolveResearchAssets(question: string, ids?: string[]) {
  if (ids?.length) {
    const found = [...new Set(ids)].map(id => SEED_BEATS.find(b => b.beat_id === id));
    if (found.some(b => !b)) return { assets: [] as Beat[], candidates: [], issue: "An asset ID is outside the supported catalog." };
    return { assets: found as Beat[], candidates: [], issue: null };
  }
  const q = normalize(question);
  const exact = SEED_BEATS.filter(b => [b.label, b.ticker, ...b.keywords].some(alias => normalize(alias) === q));
  if (exact.length === 1) return { assets: exact, candidates: [], issue: null };
  if (exact.length > 1) return { assets: [] as Beat[], candidates: exact.map(assetView), issue: "This name or ticker identifies more than one asset. Choose the stock or crypto asset." };
  const symbolMatches = SEED_BEATS.filter(b => {
    const ticker = b.ticker.replace(/\.[A-Z]$/, "");
    return words(question, ticker) && (question.includes("$" + ticker) || (!STOP.has(ticker.toLowerCase()) && ticker.length >= 2));
  });
  const questionWords = " " + q + " ";
  const nameMatches = SEED_BEATS.flatMap(asset => [asset.label, ...asset.keywords].flatMap(alias => {
    const name = normalize(alias).replace(/\b(?:inc|incorporated|corp|corporation|plc|ltd|limited|class a|class b|holdings)\b/g, "").trim();
    if (name.length < 4 || STOP.has(name)) return [];
    const matches: Array<{ asset: Beat; start: number; end: number }> = [];
    let position = questionWords.indexOf(" " + name + " ");
    while (position >= 0) {
      matches.push({ asset, start: position, end: position + name.length + 2 });
      position = questionWords.indexOf(" " + name + " ", position + 1);
    }
    return matches;
  }));
  // A tokenized instrument's full name must not also select its underlying company.
  // A separately mentioned underlying name still survives for explicit comparisons.
  const named = [...new Map(nameMatches.filter(match => !nameMatches.some(other =>
    other.asset.beat_id !== match.asset.beat_id && other.start <= match.start && other.end >= match.end
      && other.end - other.start > match.end - match.start)).map(match => [match.asset.beat_id, match.asset])).values()];
  // A full name can disambiguate a symbol shared with another catalog entry.
  const chosen = [...new Map([...named, ...symbolMatches.filter(b => !named.some(n => n.ticker === b.ticker))].map(b => [b.beat_id, b])).values()];
  const collision = chosen.some(b => chosen.some(other => other.beat_id !== b.beat_id && other.ticker.toLowerCase() === b.ticker.toLowerCase()));
  if (collision || chosen.length > 3) return { assets: [] as Beat[], candidates: chosen.slice(0, 12).map(assetView), issue: collision ? "A ticker is ambiguous. Choose the exact asset before research." : "Choose up to three assets for one evidence comparison." };
  if (!chosen.length) return { assets: [] as Beat[], candidates: [], issue: "Name a supported company or crypto asset, or provide its beat_id. Broad market questions need an explicit asset scope; catalog news coverage is not a whole-market price feed." };
  return { assets: chosen, candidates: [], issue: null };
}

/** Explicitly named assets override the current window; selected IDs resolve context or an actual collision. */
