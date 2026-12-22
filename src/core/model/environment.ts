export interface Environment {
  browser: string;
  operatingSystem: string;
  viewport: { width: number; height: number };
  zoom: number;
  devicePixelRatio: number;
  language: string;
  timeZone: string;
}
