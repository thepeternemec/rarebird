import HomeNavigation from "./home-navigation";

/** One navigation component and one control vocabulary across public pages. */
export default function SiteNav({ active }: { active?: string }) {
  return <HomeNavigation active={active} contentId={active?.startsWith("/docs") ? "docs-content" : "main-content"} />;
}
