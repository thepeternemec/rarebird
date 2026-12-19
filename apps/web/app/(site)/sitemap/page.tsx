import { ArrowUpRight, ChartNoAxesCombined, Code2, FileCode2, Globe, Scale, Bot, Layers } from "lucide-react";
import { PublicPage } from "@/components/site/public-page";
import { VENUE_LINKS } from "@/lib/navigation";
import { pageMetadata, SITE_DIRECTORY } from "@/lib/seo";
import "./site-map.css";

export const metadata = pageMetadata("/sitemap", "Site map | Rarebird",
  "Find Rarebird’s market feeds, prediction venues, API and MCP documentation, pricing, service status and support.");

const icons = { Markets: ChartNoAxesCombined, Rarebird: Globe, "AI agents": Bot, Developers: Code2, Legal: Scale };
const [markets, ...resources] = SITE_DIRECTORY;
const sections = [
  { ...markets, Icon: icons[markets.title] },
  { title: "Prediction venues", Icon: Layers, pages: [
    ...VENUE_LINKS.map(({ href, label }) => [href, label] as const),
    ["/app#signals", "Compare venues"], ["/#prediction-engine", "How it works"],
  ] as const },
  ...resources.map(group => ({ ...group, Icon: icons[group.title] })),
];

export default function SiteMapPage() {
  return <PublicPage active="/sitemap" strip={false}>
    <div className="rb-directory">
      <header>
        <h1>Site map</h1>
        <a href="/sitemap.xml"><FileCode2 size={16} aria-hidden="true" /> XML sitemap</a>
      </header>
      <div className="rb-directory-groups">
        {sections.map(({ title, pages, Icon }) =>
          <nav key={title} aria-label={title}>
            <h2><Icon size={20} aria-hidden="true" />{title}</h2>
            <ul>{pages.map(([href, label]) => <li key={href}>
              <a href={href}>{label}<ArrowUpRight size={15} aria-hidden="true" /></a>
            </li>)}</ul>
          </nav>
        )}
      </div>
    </div>
  </PublicPage>;
}
