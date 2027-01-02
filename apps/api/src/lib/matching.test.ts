import assert from "node:assert/strict";
import { test } from "node:test";
import { isCompanyNews, matchStocks, makeReport, screenPriorReports } from "./matching.js";

const tickers = (title: string) => matchStocks(title).map((stock) => stock.ticker);

test("people, other businesses and ordinary words are not the listed issuers", () => {
  const cases = [
    [
      "WAT",
      "Warming Arabian Sea waters threaten food supply for small fish, says INCOIS",
      "Waters Corporation reports quarterly results",
    ],
    [
      "DAVE",
      "Star Wars: Dave Filoni plans bigger future for New Republic era",
      "Dave Inc. raises guidance",
    ],
    [
      "WMB",
      "Wonder Woman Writer Stephanie Williams Steps Back From Social Media After Relentless Fan Harassment",
      "Williams Companies announces a pipeline expansion",
    ],
    [
      "CMI",
      "PM backs Cummins amid explosive Sandpaper allegations",
      "Cummins recalls diesel engines",
    ],
    ["SR", "C Spire Wins 2026 Precisely AI-Ready Data Award", "Spire Inc. declares dividend"],
    [
      "ON",
      "Vacuum Regeneration Systems Market Forecast Points Higher by 2035 on Semiconductor Capacity Expansion",
      "ON Semiconductor wins supply agreement",
    ],
  ] as const;
  const now = Date.parse("2027-01-01T13:52:00Z");
  for (const [ticker, title, issuer] of cases) {
    assert.deepEqual(tickers(title), [], ticker);
    assert.deepEqual(tickers(issuer), [ticker], issuer);
    assert.deepEqual(tickers(title + " and Microsoft reports results"), ["MSFT"], ticker);
    assert.deepEqual(tickers(title + " ($" + ticker + ")"), [ticker], ticker);
    const report = makeReport(
      issuer,
      "https://example.test/1",
      "Wire",
      new Date(now).toISOString(),
      now,
    )!;
    assert.deepEqual(screenPriorReports([{ ...report, title }]), [], ticker);
    assert.deepEqual(screenPriorReports([report]), [report], ticker);
  }
  assert.deepEqual(tickers("C Spire announces a new contract with Spire Inc."), ["SR"]);
  assert.deepEqual(tickers("C Spire announces network upgrades"), []);
  assert.deepEqual(tickers("Dave Filoni and Stephanie Williams discuss Amazon earnings"), ["AMZN"]);
  assert.deepEqual(tickers("Analysts focus on semiconductor earnings at Nvidia"), ["NVDA"]);
  assert.deepEqual(tickers("onsemi announces new chip factory"), ["ON"]);
  assert.deepEqual(tickers("Cummins, Inc. reports earnings"), ["CMI"]);
  assert.deepEqual(tickers("Waters shares rise on guidance"), ["WAT"]);
  assert.deepEqual(tickers("Williams-Sonoma raises guidance"), ["WSM"]);
});

test("Dow futures do not stand in for Dow Inc", () => {
  assert.deepEqual(tickers("Dow futures fall after Tesla cuts guidance"), ["TSLA"]);
  assert.deepEqual(tickers("Dow futures slip ahead of jobs data"), []);
  assert.deepEqual(tickers("Dow Inc raises its dividend as Dow futures fall"), ["DOW"]);
  assert.deepEqual(tickers("$DOW outpaces Dow futures"), ["DOW"]);
  assert.deepEqual(tickers("DOW FUTURES climb overnight"), []);
});

test("paired market indexes do not stand in for Dow Inc", () => {
  assert.deepEqual(tickers("Dow and S&P 500 see their first ‘death crosses’ since April 2025"), []);
  assert.deepEqual(tickers("S&P 500, Dow fall as Tesla issues recall"), ["TSLA"]);
  assert.deepEqual(tickers("Dow Inc cuts guidance as Dow and S&P 500 slide"), ["DOW"]);
  assert.deepEqual(tickers("$DOW outpaces Dow and S&P 500"), ["DOW"]);
});

test("a wrestling headline does not identify Rollins Inc", () => {
  assert.deepEqual(
    tickers(
      "Seth Rollins vs. Jacob Fatu, Intercontinental Title Match Added To January 11 WWE RAW",
    ),
    [],
  );
  assert.deepEqual(tickers("Rollins announces a quarterly dividend"), ["ROL"]);
  assert.deepEqual(tickers("Seth Rollins appears in a video for NYSE:ROL"), ["ROL"]);
});

test("a family relationship does not put Carter's stock on the wire", () => {
  const title = "Aaron Carter's son seeks $20 million from a dentist";
  assert.deepEqual(tickers(title), []);
  assert.deepEqual(tickers("Carter's reports quarterly earnings"), ["CRI"]);
  assert.deepEqual(tickers(title + " in a video on Netflix"), ["NFLX"]);
  assert.deepEqual(tickers(title + " in a report about NYSE:CRI"), ["CRI"]);
  const now = Date.parse("2026-12-30T21:40:00Z");
  const original = makeReport(
    "Carter's reports quarterly earnings",
    "https://example.test/issuer",
    "Test",
    new Date(now).toISOString(),
    now,
  )!;
  assert.deepEqual(screenPriorReports([{ ...original, title }]), []);
  assert.deepEqual(screenPriorReports([original]), [original]);
});

test("a block transaction is not an alias for Block Inc", () => {
  assert.deepEqual(
    tickers(
      "Ascend Wellness Holdings Repurchases 5.6% of Shares in Block Transaction Under New Buyback Program",
    ),
    [],
  );
  assert.deepEqual(tickers("Block shares rise after a block transaction"), ["XYZ"]);
  assert.deepEqual(tickers("H&R Block transaction boosts earnings"), ["HRB"]);
  assert.deepEqual(tickers("Shares repurchased in a block transaction (XYZ)"), ["XYZ"]);
});

test("Nasdaq exchange, IPO and index references do not identify Nasdaq Inc", () => {
  for (const title of [
    "DocGo sets reverse split to address Nasdaq bid-price compliance",
    "Compower regains Nasdaq minimum bid price compliance",
    "LeonaBio reports inducement grant under Nasdaq listing rule 5635",
    "A.D.A.M. Innovations files for Nasdaq IPO",
    "S&P 500, Nasdaq end lower as AI worries stir caution",
    "US Stock Market Today: Dow and Nasdaq fall after the auction",
    "Nasdaq, Dow climb on earnings",
    "The fund is crushing the Nasdaq",
    "Form 25-NSE filed by Nasdaq Stock Market LLC",
  ])
    assert.deepEqual(tickers(title), [], title);
  assert.deepEqual(tickers("Chip demand update (NASDAQ: NVDA)"), ["NVDA"]);
  assert.deepEqual(tickers("Amazon shares calmer than Nasdaq-100"), ["AMZN"]);
  assert.deepEqual(tickers("Nasdaq, Inc. raises dividend"), ["NDAQ"]);
  assert.deepEqual(tickers("Nasdaq reports record revenue"), ["NDAQ"]);
  assert.deepEqual(tickers("Nasdaq-100 outpaces $NDAQ"), ["NDAQ"]);
});

test("analyst targets and Amazon geography do not create stock matches", () => {
  assert.deepEqual(
    tickers("USA Rare Earth stock rallies despite steep Wall Street target cuts"),
    [],
  );
  assert.deepEqual(tickers("Tesla shares rise despite price target cut"), ["TSLA"]);
  assert.deepEqual(tickers("Brazil Amazon lakes are drying amid El Niño-fueled drought"), []);
  assert.deepEqual(tickers("Target cuts guidance after quarterly earnings"), ["TGT"]);
  assert.deepEqual(tickers("Amazon Prime Air drone delivery expands"), ["AMZN"]);
});

test("Visa needs card or issuer context when a ticker is absent", () => {
  for (const title of [
    "Australia visa changes introduce new student visa rules",
    "Qatar sponsor approval for visa transfer to new sponsor",
    "Korea plans student visa overhaul",
    "Tech CEO admits to H-1B visa fraud",
    "Hong Kong rolls out new visa for non-locals",
    "Government announces new training programme visa category",
  ])
    assert.deepEqual(tickers(title), [], title);
  assert.deepEqual(tickers("Microsoft plans hiring after visa restrictions"), ["MSFT"]);
  assert.deepEqual(tickers("Visa Inc. signs contract for new payment service"), ["V"]);
  assert.deepEqual(tickers("Visa reports quarterly earnings"), ["V"]);
  assert.deepEqual(tickers("Visa and Mastercard settle interchange lawsuit").sort(), ["MA", "V"]);
  assert.deepEqual(tickers("Changes at Visa (NYSE: V)"), ["V"]);
  assert.deepEqual(tickers("New deal for $V in Australia"), ["V"]);
});

test("Reliance namesakes and ordinary nouns do not identify the U.S. metals issuer", () => {
  assert.deepEqual(tickers("Reliance to consider buyback of shares on 20 January"), []);
  assert.deepEqual(tickers("Reliance Industries announces acquisition"), []);
  assert.deepEqual(tickers("Microsoft cuts reliance on energy imports"), ["MSFT"]);
  assert.deepEqual(tickers("Reliance, Inc. raises dividend"), ["RS"]);
  assert.deepEqual(tickers("Reliance Steel & Aluminum reports earnings"), ["RS"]);
  assert.deepEqual(tickers("Reliance (RS) considers buyback"), ["RS"]);
});

test("broad searches skip shopping ads, recaps and stock predictions", () => {
  for (const title of [
    "Give your plans a boost with Microsoft Office for just $109.97",
    "Microsoft 365 tops the annual outage ranking",
    "Intel stock price prediction as supply constraints split the market",
    "Meta Platforms stock price predictions after ruling",
  ])
    assert.equal(isCompanyNews(title), false, title);
  assert.equal(isCompanyNews("Microsoft confirms widespread outage"), true);
  assert.equal(isCompanyNews("Microsoft acquires software partner for just $500 million"), true);
  assert.equal(isCompanyNews("Intel cuts its revenue forecast"), true);
});

test("financial words elsewhere do not turn ordinary nouns into issuers", () => {
  for (const [title, expected] of [
    ["Guidance For Employers And Statement For Workers", []],
    ["Microsoft exec says the old API can do it all", ["MSFT"]],
    ["API reports an oil inventory build", []],
    ["Intel (INTC) eyes startup acquisition to close tech gap", ["INTC"]],
    ["Airbus caps its buyback tranche below target", []],
    ["Novo Nordisk lost its crown and launched a new pill", ["NVO"]],
    ["Israeli strike said to target a bus in northern Lebanon", []],
    ["Party suggests snap presidential election", []],
    ["Cooper Health gets court blessing for data breach settlement", []],
    ["The Supreme Court rules out DANA investigation", []],
    ["Artist wins Bilbao Carnival poster contest", []],
    ["Marvel box office earnings beat expectations", []],
    ["Companies post earnings ahead of the holiday", []],
    ["A Microsoft takeover target near build cost", ["MSFT"]],
    ["Crown princess takes a city break", []],
    ["Burshane LPG appoints a new registrar", []],
    ["Microsoft COO announces hiring plans", ["MSFT"]],
    ["Coca-Cola HBC unit accepts bond buyback", []],
    ["Coca-Cola Europacific Partners: Invesco falls below 5% of votes", ["IVZ"]],
    ["Alphabet Class C (NASDAQ:GOOG) fell on the Nasdaq index", ["GOOG"]],
  ] as const)
    assert.deepEqual(tickers(title), expected, title);
});

test("qualified company names, local issuer context and explicit symbols survive", () => {
  for (const [title, symbol] of [
    ["APi Group launches a service", "APG"],
    ["Apple unveils a new iPhone", "AAPL"],
    ["Post Holdings reports earnings", "POST"],
    ["Employers Holdings, Inc. reports earnings", "EIG"],
    ["Northern Trust announces leadership changes", "NTRS"],
    ["CooperCompanies raises guidance", "COO"],
    ["The Cooper Companies announces a recall", "COO"],
    ["Crown Holdings board announces dividend", "CCK"],
    ["Crown Castle reports earnings", "CCI"],
    ["Dana Incorporated wins a contract", "DAN"],
    ["Carnival Cruise Line launches a ship", "CCL"],
    ["Snap shares fall after earnings", "SNAP"],
    ["Snap Inc. appoints a director", "SNAP"],
    ["Box, Inc. acquires a startup", "BOX"],
    ["Gap cuts guidance as sales fall", "GAP"],
    ["Gap Inc. announces store openings", "GAP"],
    ["Dorian LPG appoints a new CFO", "LPG"],
    ["LPG announces dividend", "LPG"],
    ["Investors see a tech gap at $GAP", "GAP"],
    ["Coca-Cola Consolidated reports earnings", "COKE"],
    ["Coca-Cola announces a dividend", "KO"],
    ["Google and Alphabet announce new investment", "GOOGL"],
  ] as const)
    assert.deepEqual(tickers(title), [symbol], title);
  assert.deepEqual(tickers("Alphabet ($GOOG, $GOOGL) issues shares"), ["GOOG", "GOOGL"]);
  assert.deepEqual(tickers("Microsoft and APi Group announce new API").sort(), ["APG", "MSFT"]);
});

test("intel about politics or sports is not the semiconductor issuer", () => {
  for (const title of [
    "Spanish club signs Moroccan Intel Ilias Akhomach on loan from Villarreal",
    "U.S. Intel Fails to Back Claim",
    "U.S. intel fails to support a $100 million claim",
    "Prime minister rejects reports he shared intel on Cuba",
    "Defense chief says military intel reports were inaccurate",
  ])
    assert.deepEqual(tickers(title), [], title);
  assert.deepEqual(tickers("Amazon, Intel filings list billions in severance").sort(), [
    "AMZN",
    "INTC",
  ]);
  assert.deepEqual(tickers("Intel is trapped at $57 with China orders piling up"), ["INTC"]);
  assert.deepEqual(tickers("Intel reports quarterly earnings"), ["INTC"]);
  assert.deepEqual(tickers("Intel cuts its revenue forecast"), ["INTC"]);
  assert.deepEqual(tickers("Intel to acquire a chip startup"), ["INTC"]);
  assert.deepEqual(tickers("Intel Corporation announces a new initiative"), ["INTC"]);
  assert.deepEqual(tickers("Microsoft shares intel on Cuba"), ["MSFT"]);
  assert.deepEqual(tickers("Military intel report lists $INTC"), ["INTC"]);
});

test("a parenthetical job or department description is not a ticker", () => {
  assert.deepEqual(tickers("Microsoft expands support (IT and HR teams)"), ["MSFT"]);
  assert.deepEqual(tickers("Apple Inc opens an office (HR staff will relocate)"), ["AAPL"]);
  assert.deepEqual(tickers("Intel announces management changes (COO to retire)"), ["INTC"]);
  assert.deepEqual(tickers("Equipment update (HP laptops included)"), []);
  assert.deepEqual(tickers("Microsoft expands support (IT US team)"), ["MSFT"]);
  assert.deepEqual(tickers("Budget update (IT US Equity team)"), []);
});

test("explicit symbols still identify companies inside parentheses", () => {
  assert.deepEqual(tickers("Quarterly results (IT)"), ["IT"]);
  assert.deepEqual(tickers("Quarterly results (HR +2%)"), ["HR"]);
  assert.deepEqual(tickers("Quarterly results (NYSE: COO shares rise)"), ["COO"]);
  assert.deepEqual(tickers("Quarterly results ($HP shares rise)"), ["HP"]);
});

test("market qualifiers preserve parenthesized tickers in new and saved reports", () => {
  const now = Date.parse("2026-12-30T14:37:10Z");
  for (const [title, ticker] of [
    ["Quarterly results (IT US Equity)", "IT"],
    ["Dividend declared (HR NYSE)", "HR"],
    ["Quarterly results (IT USD 222.00)", "IT"],
  ] as const) {
    assert.deepEqual(tickers(title), [ticker], title);
    const report = makeReport(
      title,
      "https://example.test/1",
      "Test Wire",
      "2026-12-30T14:37:00Z",
      now,
    );
    assert.ok(report, title);
    assert.deepEqual(screenPriorReports([report]), [report], title);
  }
});

test("HP can mean a brand or an unrelated NYSE ticker", () => {
  assert.deepEqual(tickers("HP appoints Del Priore as head of corporate VC arm"), []);
  assert.deepEqual(tickers("HP Inc. appoints new head of corporate VC arm"), ["HPQ"]);
  assert.deepEqual(tickers("Hewlett Packard Enterprise (HPE) appoints CEO"), ["HPE"]);
  assert.deepEqual(tickers("Helmerich & Payne announces quarterly results"), ["HP"]);
  assert.deepEqual(tickers("NYSE:HP appoints a new director"), ["HP"]);
});

test("explicit comparisons keep both companies when a name is also an uppercase ticker", () => {
  assert.deepEqual(tickers("Nvidia vs. AMD: which stock is worth more?").sort(), ["AMD", "NVDA"]);
  assert.deepEqual(tickers("AMD versus Nvidia: earnings comparison").sort(), ["AMD", "NVDA"]);
  assert.deepEqual(tickers("THOR Industries or RLI: one dividend stock").sort(), ["RLI", "THO"]);
  assert.deepEqual(tickers("Microsoft is testing a product in Q1 or Q2"), ["MSFT"]);
  assert.deepEqual(tickers("Nvidia launches RTX graphics cards"), ["NVDA"]);
  assert.deepEqual(tickers("Weigh the case for changing auditors or RLI"), []);
  assert.equal(
    isCompanyNews("AMD Ryzen back close to Black Friday price in latest Amazon deal"),
    false,
  );
  assert.equal(isCompanyNews("Amazon deal to acquire a payments firm wins approval"), true);
});

test("unrelated names in a breach or a filing do not lead the wire", () => {
  assert.deepEqual(tickers("Online booking app Vagaro says breach exposes credentials"), []);
  assert.deepEqual(tickers("Eaton Vance Short Duration Fund posts NAV return"), []);
  assert.deepEqual(tickers("Noble Yeats wins Grand National"), []);
  assert.deepEqual(tickers("Booking Holdings announces quarterly earnings"), ["BKNG"]);
  assert.deepEqual(tickers("Booking.com confirms a breach"), ["BKNG"]);
  assert.deepEqual(tickers("Eaton announces a new investment"), ["ETN"]);
});

test("personal names containing Ford do not match Ford Motor", () => {
  assert.deepEqual(tickers("Harrison Ford signs Netflix deal"), ["NFLX"]);
  assert.deepEqual(tickers("HARRISON FORD signs film deal"), []);
  assert.deepEqual(tickers("Ford Motor recalls trucks"), ["F"]);
  assert.deepEqual(tickers("Harrison Ford appears in a new ad for Ford Motor"), ["F"]);
  assert.deepEqual(tickers("Harrison Ford appears in a video for $F"), ["F"]);
});
