import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';

export const chartInstances = new Map<string, echarts.ECharts>();
if (import.meta.env.DEV) (window as any).__charts = chartInstances;

interface Props {
  id: string;
  option: echarts.EChartsOption;
  onClick?: (params: any) => void;
  dark?: boolean;
}

export function EChart({ id, option, onClick, dark }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current, dark ? 'dark' : undefined, { renderer: 'canvas' });
    chartRef.current = chart;
    chartInstances.set(id, chart);
    chart.on('click', (p) => clickRef.current?.(p));
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      chart.dispose();
      chartInstances.delete(id);
      chartRef.current = null;
    };
  }, [id, dark]);

  useEffect(() => {
    chartRef.current?.setOption(option, true);
  }, [option, dark]);

  return <div ref={ref} className="echart" />;
}
