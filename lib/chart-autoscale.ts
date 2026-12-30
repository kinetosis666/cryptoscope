export const MAIN_CHART_PRICE_SCALE_ID = "right";

export type AutoScaleChart = {
  priceScale: (priceScaleId: string) => {
    setAutoScale: (on: boolean) => void;
  };
};

export function enableMainChartAutoScale(chart: AutoScaleChart): void {
  chart.priceScale(MAIN_CHART_PRICE_SCALE_ID).setAutoScale(true);
}
