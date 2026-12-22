import { BookOpen } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import FlightSky from "@/components/site/flight-sky";
import DocsSide from "./docs-side";
import DocsContents from "./docs-contents";
import { DocsBreadcrumb, DocsPagination } from "./docs-page-controls";
import { InsetPanel, PageHero, PageSection, SectionHeading } from "./public-page";

type DocsArticleProps = Pick<ComponentProps<typeof PageHero>, "eyebrow" | "title" | "description" | "actions" | "note"> & {
  children: ReactNode;
  overview?: boolean;
  className?: string;
};

export default function DocsArticle({ children, overview = false, className = "", ...hero }: DocsArticleProps) {
  return <>
    <div className="guide-sky">
      <FlightSky variant="cover" />
      <PageHero {...hero} id="docs-title" className="docs-cover"
        eyebrow={<><BookOpen size={17} aria-hidden="true" />{hero.eyebrow}</>} />
    </div>
    <div className={`rb-site-width docs-frame-width ${className}`}>
      <div className="docs-reading-frame" id="docs-reader" data-docs-reading-frame data-overview={overview || undefined}>
        <DocsSide />
        {!overview && <DocsContents />}
        <article className="docs-body" id="docs-content" tabIndex={-1} aria-labelledby="docs-title">
          {!overview && <DocsBreadcrumb />}
          {children}
          {!overview && <DocsPagination />}
        </article>
      </div>
    </div>
  </>;
}

/** Documentation uses the same section headings as the landing page. */
export function DocsSection({ id, title, eyebrow, description, children }: {
  id: string;
  title: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  return <PageSection className="docs-section" aria-labelledby={id}>
    <SectionHeading id={id} title={title} eyebrow={eyebrow} description={description} />
    {children}
  </PageSection>;
}

/** Keep wide reference tables contained, keyboard-scrollable and source-readable. */
export function DocsTable({ children, label }: { children: ReactNode; label: string }) {
  return <InsetPanel className="docs-table-frame">
    <div className="docs-table-scroll" role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  </InsetPanel>;
}
