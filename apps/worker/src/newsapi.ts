import { z } from "zod";

const articleSchema = z.object({
  uri: z.string(),
  url: z.string().url().optional(),
  lang: z.string().optional(),
  title: z.string(),
  body: z.string().optional().default(""),
  date: z.string().optional(),
  dateTime: z.string().optional(),
  source: z.object({ uri: z.string().optional(), title: z.string().optional() }),
});
const responseSchema = z.object({ articles: z.object({ results: z.array(articleSchema) }) });
export type ProviderArticle = z.infer<typeof articleSchema>;

/** One NewsAPI.ai request for a batch of catalog keywords. */
export async function fetchNewsApiArticles(apiKey: string, keywords: string[], dateStart: string, dateEnd: string): Promise<ProviderArticle[]> {
  const response = await fetch("https://eventregistry.org/api/v1/article/getArticles", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({
      apiKey, keyword: keywords, keywordLoc: "title", keywordOper: "or", categoryUri: ["news/Business"],
      lang: ["eng"], dateStart, dateEnd, articlesCount: 100, articlesPage: 1, resultType: "articles",
      articlesSortBy: "date", includeArticleConcepts: false, includeArticleBody: true, articleBodyLen: 320,
      isDuplicateFilter: "skipDuplicates",
    }),
  });
  if (!response.ok) throw new Error(`newsapi.ai getArticles failed: HTTP ${response.status}`);
  return responseSchema.parse(await response.json()).articles.results;
}
