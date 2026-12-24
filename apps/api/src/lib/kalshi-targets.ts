import { createHash } from "node:crypto";

// Reviewed outcome identities. Keep the two batches in lockstep. Each tuple
// holds Kalshi suffix, Gamma market ID, Kalshi label, optional Gamma label.
// No odds, status or timestamps are sourced from this list.
const events: Record<string, [string, string, string, string?][]> = {
  "KXPRESNOMD-28": [
    ["JOSS", "559661", "Jon Ossoff"],
    ["GN", "559652", "Gavin Newsom"],
    ["PB", "559654", "Pete Buttigieg"],
    ["KH", "559658", "Kamala Harris"],
    ["AELS", "559706", "Abdul El-Sayed"],
    ["JS", "559655", "Josh Shapiro"],
    ["JBP", "559663", "J.B. Pritzker"],
    ["RW", "559664", "Raphael Warnock"],
    ["AB", "559660", "Andy Beshear"],
    ["MK", "559668", "Mark Kelly"],
    ["WM", "559656", "Wes Moore"],
    ["RKHA", "559694", "Ro Khanna"],
    ["ESLO", "559699", "Elissa Slotkin"],
    ["REMA", "559669", "Rahm Emanuel"],
    ["JTAL", "559695", "James Talarico"],
    ["AOC", "559653", "Alexandria Ocasio-Cortez"],
  ],
  "KXPRESNOMR-28": [
    ["JDV", "561974", "J.D. Vance"],
    ["MR", "561975", "Marco Rubio"],
    ["RDS", "561979", "Ron DeSantis"],
    ["JMCE", "562016", "John McEntee"],
    ["TMAS", "562005", "Thomas Massie"],
    ["TCAR", "561996", "Tucker Carlson"],
    ["TC", "561989", "Ted Cruz"],
    ["JH", "561988", "Josh Hawley"],
    ["GY", "561977", "Glenn Youngkin"],
    ["BK", "561985", "Brian Kemp"],
    ["SHS", "561982", "Sarah Huckabee Sanders"],
    ["PHEG", "562008", "Pete Hegseth"],
    ["RPAU", "562000", "Rand Paul"],
    ["NH", "561980", "Nikki Haley"],
    ["ITRU", "561998", "Ivanka Trump"],
    ["MTG", "562004", "Marjorie Taylor Greene"],
  ],
  "KXNBA-27": [
    ["SAS", "2243324", "San Antonio", "San Antonio Spurs"],
    ["BOS", "2243297", "Boston", "Boston Celtics"],
    ["PHI", "2243308", "Philadelphia", "Philadelphia 76ers"],
    ["MIN", "2243318", "Minnesota", "Minnesota Timberwolves"],
    ["OKC", "2243320", "Oklahoma City", "Oklahoma City Thunder"],
    ["HOU", "2243314", "Houston", "Houston Rockets"],
    ["LAL", "2243316", "Los Angeles L", "Los Angeles Lakers"],
    ["NYK", "2243306", "New York", "New York Knicks"],
    ["DET", "2243302", "Detroit", "Detroit Pistons"],
    ["MIA", "2243304", "Miami", "Miami Heat"],
    ["DEN", "2243312", "Denver", "Denver Nuggets"],
    ["GSW", "2243313", "Golden State", "Golden State Warriors"],
    ["CLE", "2243301", "Cleveland", "Cleveland Cavaliers"],
    ["TOR", "2243309", "Toronto", "Toronto Raptors"],
    ["POR", "2243322", "Portland", "Portland Trail Blazers"],
    ["DAL", "2243311", "Dallas", "Dallas Mavericks"],
  ],
};

const targets = Object.entries(events).flatMap(([event, rows]) =>
  rows.map(([suffix, id, label, name = label]) => ({ event, ticker: event + "-" + suffix, id, label, name })));
const byTicker = new Map(targets.map(t => [t.ticker, t]));
const byId = new Map(targets.map(t => [t.id, t]));

export const targetTickers = targets.map(row => row.ticker);
export const targetIds = targets.map(row => row.id);
export const isTargetEvent = (event: string) => Object.hasOwn(events, event);
export function targetSeries(ticker: string, event: string) {
  const row = byTicker.get(ticker);
  if (!row || row.event !== event) return;
  const id = event.split("-")[0]!;
  return { id, path: event === "KXNBA-27" ? "pro-basketball-champion" :
    event === "KXPRESNOMD-28" ? "democratic-primary-winner" : "republican-primary-winner" };
}

type KalshiTerms = { ticker: string; event_ticker: string; title: string; yes_sub_title: string;
  close_time: string; rules_primary: string; rules_secondary: string };
type PolyTerms = { id: string; event_slug?: string | null; question: string; category: string | null;
  end_date: string | null; description: string | null; resolution_source: string | null };

const fingerprint = (text: string) => createHash("sha256")
  .update(text.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim().toLowerCase()).digest("hex");

// Rule changes require review even when the candidate, team and season still agree.
const terms = {
  "KXPRESNOMD-28": {
    party: "Democratic",
    secondary: "94a88346c7a67717e78595dc9410a881385847ce4c31b12de3f9ae9628fa74bb",
    poly: "de29cf324defd0fd486f56af321bace283244503c65e115cd41715cf12c7a7a3",
  },
  "KXPRESNOMR-28": {
    party: "Republican",
    secondary: "24a28995edb90051ec9fa2d4834dd2f97d58a7da0c1554f2eb56580e0038fde6",
    poly: "fca8d8fa007c1bd1458b5a6d3f7185273a683684a762be0b445677b8bdd0d583",
  },
  "KXNBA-27": {
    party: null,
    secondary: "78784c2324341391461ef1c19615ea7aaf78ed05a5da0d54814fc3a824067eae",
    poly: "d0615c58bb288c2d644fc4db241b4177643e70b3c92d3c6d22f8ca9a6bcf04b3",
  },
};
function rule(event: string) {
  return terms[event as keyof typeof terms];
}

export function targetForKalshi(m: KalshiTerms) {
  const row = byTicker.get(m.ticker);
  if (!row || row.event !== m.event_ticker || m.yes_sub_title !== row.label) return;
  const { party, secondary } = rule(row.event);
  if (fingerprint(m.rules_secondary.split(row.label).join("NAME")) !== secondary) return;
  const title = party ? "Will " + row.label + " be the nominee for the Presidency for the " + party + " party?"
    : "Will " + row.label + " win the 2027 Pro Basketball Finals?";
  const otherTitle = party === "Democratic" && m.title === "Will " + row.label + " be the Democratic Presidential nominee in 2028?";
  if (m.title !== title && !otherTitle) return;
  const action = party ? "wins and accepts the nomination for the Presidency for the " + party + " party in 2028"
    : "wins the 2027 Pro Basketball Finals";
  if (m.rules_primary !== "If " + row.label + " " + action + ", then the market resolves to Yes."
    || Date.parse(m.close_time) !== Date.parse(party ? "2028-11-07T15:00:00Z" : "2029-07-30T14:00:00Z")) return;
  return row.id;
}

export function targetForPolymarket(m: PolyTerms) {
  const row = byId.get(m.id);
  if (!row || !m.description || m.description.length > 2000 || m.category !== row.name || m.resolution_source) return;
  const { party, poly } = rule(row.event);
  const event = party ? party.toLowerCase() + "-presidential-nominee-2028" : "nba-2027-champion";
  const contest = party ? "2028 " + party + " presidential nomination" : "2027 NBA Finals";
  // Two later listings use midnight UTC on election day instead of the next day's Eastern cutoff.
  const end = !party ? "2027-07-01T03:59:00Z" : row.id === "559706" || row.id === "562016"
    ? "2028-11-07T00:00:00Z" : "2028-11-08T04:59:00Z";
  if (m.event_slug !== event || m.question !== "Will " + row.name + " win the " + contest + "?"
    || Date.parse(m.end_date ?? "") !== Date.parse(end)
    || fingerprint(m.description) !== poly) return;
  return row.id;
}

export function targetRuleNote(id: string) {
  const row = byId.get(id);
  if (!row) return;
  return row.event === "KXNBA-27"
    ? "Both ask who wins the 2027 NBA Finals. Polymarket has a June 30 cutoff and special rules for ties or cancellation. Kalshi lists a later close."
    : "Both require the candidate to win and accept the 2028 nomination. Kalshi can settle No on a campaign suspension or withdrawal, even if the candidate returns. Trading deadlines also differ.";
}
