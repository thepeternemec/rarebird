import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(<svg viewBox="0 0 64 64" width={180} height={180}>
  <rect width="64" height="64" rx="15" fill="#ffbcca" />
  <path d="M6.5 28H2.11V11.41H6.19V13.77Q7.23 12.09 8.07 11.56Q8.91 11.03 9.97 11.03Q11.47 11.03 12.86 11.86L11.5 15.69Q10.39 14.97 9.44 14.97Q8.52 14.97 7.88 15.48Q7.23 15.98 6.87 17.31Q6.5 18.64 6.5 22.88Z" fill="#161616" transform="translate(12 -20.5) scale(2.7)" />
</svg>, size);
}
