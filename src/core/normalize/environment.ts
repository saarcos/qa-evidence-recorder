export interface BrandVersion {
  brand: string;
  version: string;
}

const FIRST_WINDOWS_11_PLATFORM = 13;

const isPlaceholder = ({ brand }: BrandVersion) => /not.*brand/i.test(brand);

export function browserLabel(brands: readonly BrandVersion[]): string {
  const real = brands.filter((brand) => !isPlaceholder(brand));
  const chosen = real.find(({ brand }) => brand !== "Chromium") ?? real[0];
  return chosen ? `${chosen.brand} ${chosen.version}` : "Unknown browser";
}

export function operatingSystemLabel(platform: string, platformVersion: string): string {
  if (platform !== "Windows") return `${platform} ${platformVersion}`.trim();
  const major = Number.parseInt(platformVersion, 10);
  if (major >= FIRST_WINDOWS_11_PLATFORM) return "Windows 11";
  return major > 0 ? "Windows 10" : "Windows";
}
