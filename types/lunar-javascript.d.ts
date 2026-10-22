declare module 'lunar-javascript' {
  type SolarDate = { toYmd(): string };
  type LunarDate = { getSolar(): SolarDate };
  export const Lunar: { fromYmd(year: number, month: number, day: number): LunarDate };
}

