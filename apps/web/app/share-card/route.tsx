import OpenGraphImage from "../(site)/opengraph-image";
/** One build-time image for public-page share metadata; no database or provider reads. */
export const dynamic = "force-static";
export function GET() { return OpenGraphImage(); }
