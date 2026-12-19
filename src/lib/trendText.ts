export type Translate = (key: string) => string;

export function trendText(t: Translate, trend: number | null): string {
  if (trend === null) return t('trendFirstRecord');
  if (trend > 0.02) return t('trendBigProgress');
  if (trend > 0.005) return t('trendSteadyUp');
  if (trend < -0.02) return t('trendDown');
  if (trend < -0.005) return t('trendSlightDown');
  return t('trendStable');
}