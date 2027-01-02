import { test } from "node:test";
import assert from "node:assert/strict";
import { searchGoogleNews, isDegenerateTitle } from "./googlenews.js";
import { parseFeed, assertFeedXml } from "./rss.js";
test("Google RSS preserves the publisher, strips its suffix and uses a bounded search window", async () => {
  let requested = "";
  const fetcher: typeof fetch = async (input) => {
    requested = String(input);
    return new Response(
      `<rss><channel><item><title>Apple raises guidance - Example News</title><link>https://news.google.com/rss/articles/a</link><pubDate>Mon, 28 Dec 2026 11:00:00 GMT</pubDate><source url="https://example.test">Example News</source></item></channel></rss>`,
    );
  };
  const rows = await searchGoogleNews(["Apple"], { when: "2h", maxAttempts: 1 }, fetcher);
  assert.equal(rows[0]!.title, "Apple raises guidance");
  assert.equal(rows[0]!.source.title, "Example News");
  assert.equal(rows[0]!.body, "");
  assert.equal(rows[0]!.dateTime, "2026-12-28T11:00:00.000Z");
  assert.match(new URL(requested).searchParams.get("q")!, /^when:2h/);
});
for (const [title, expected] of [
  ["Apple raises guidance—Example News", "Apple raises guidance"],
  ["Apple raises guidance — Example News", "Apple raises guidance"],
  ["Apple raises guidance&#8212;Example News", "Apple raises guidance"],
  ["Apple raises guidance&#x2014;Example News", "Apple raises guidance"],
  ["Apple raises guidance&#8212;analysts react", "Apple raises guidance—analysts react"],
  ["Apple raises guidance—analysts react", "Apple raises guidance—analysts react"],
  ["Apple raises guidance—Other News", "Apple raises guidance—Other News"],
]) {
  test(`Google RSS strips only a matching publisher suffix: ${title}`, async () => {
    const fetcher: typeof fetch = async () =>
      new Response(
        `<rss><channel><item><title>${title}</title><link>https://news.google.com/rss/articles/a</link><pubDate>Mon, 28 Dec 2026 11:00:00 GMT</pubDate><source url="https://example.test">Example News</source></item></channel></rss>`,
      );

    const rows = await searchGoogleNews(["Apple"], { maxAttempts: 1 }, fetcher);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.title, expected);
    assert.deepEqual(rows[0]!.source, { title: "Example News", uri: "https://example.test" });
    assert.equal(rows[0]!.url, "https://news.google.com/rss/articles/a");
    assert.equal(rows[0]!.dateTime, "2026-12-28T11:00:00.000Z");
  });
}
test("publisher-only headlines and successful HTML responses cannot enter the feed", () => {
  assert.equal(isDegenerateTitle("| Example News", "Example News"), true);
  assert.throws(() => assertFeedXml("<html>Access denied</html>"));
  assert.doesNotThrow(() => assertFeedXml("<rss><channel/></rss>"));
});
test("RSS and Atom preserve publication timestamps and source URLs", () => {
  const rows = parseFeed(
    '<feed><entry><title>Apple raises its quarterly guidance</title><link href="https://example.test/story"/><updated>2026-12-28T11:00:00Z</updated></entry></feed>',
    "Example News",
  );
  assert.equal(rows[0]!.publisher, "Example News");
  assert.equal(rows[0]!.url, "https://example.test/story");
  assert.ok(rows[0]!.published_at);
});
