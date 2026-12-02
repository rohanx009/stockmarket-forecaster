import { useEffect, useMemo, useRef } from 'react'
import { ColorType, CrosshairMode, createChart } from 'lightweight-charts'
import type { IndicatorRecord, MarketRecord } from '@/types'

interface PriceCandlestickChartProps {
  market: MarketRecord[]
  indicators: IndicatorRecord[]
  mode: 'candles' | 'line'
}

export function PriceCandlestickChart({ market, indicators, mode }: PriceCandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartData = useMemo(() => {
    const indicatorByDate = new Map(indicators.map((record) => [record.date, record]))
    return market.map((record) => ({
      ...record,
      sma20: indicatorByDate.get(record.date)?.sma_20 ?? null,
      ema12: indicatorByDate.get(record.date)?.ema_12 ?? null,
      bbUpper: indicatorByDate.get(record.date)?.bb_upper ?? null,
      bbLower: indicatorByDate.get(record.date)?.bb_lower ?? null,
    }))
  }, [indicators, market])

  useEffect(() => {
    const container = containerRef.current
    if (!container || !chartData.length) return

    const chart = createChart(container, {
      width: container.clientWidth,
      height: 360,
      layout: {
        background: { type: ColorType.Solid, color: '#0f131b' },
        textColor: '#66758a',
        fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.04)' },
      },
      rightPriceScale: { borderColor: 'rgba(255, 255, 255, 0.08)' },
      timeScale: { borderColor: 'rgba(255, 255, 255, 0.08)', timeVisible: false },
      crosshair: { mode: CrosshairMode.Normal },
    })

    if (mode === 'candles') {
      const candles = chart.addCandlestickSeries({
        upColor: '#10b981',
        downColor: '#f43f5e',
        borderUpColor: '#10b981',
        borderDownColor: '#f43f5e',
        wickUpColor: '#10b981',
        wickDownColor: '#f43f5e',
      })
      candles.setData(chartData.map(({ date, open, high, low, close }) => ({ time: date, open, high, low, close })))
    } else {
      const closeLine = chart.addLineSeries({ color: '#38bdf8', lineWidth: 2, priceLineVisible: false })
      closeLine.setData(chartData.map(({ date, close }) => ({ time: date, value: close })))
    }

    const sma = chart.addLineSeries({ color: '#60a5fa', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    sma.setData(chartData.flatMap(({ date, sma20 }) => sma20 === null ? [] : [{ time: date, value: sma20 }]))
    const ema = chart.addLineSeries({ color: '#a78bfa', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    ema.setData(chartData.flatMap(({ date, ema12 }) => ema12 === null ? [] : [{ time: date, value: ema12 }]))
    const upperBand = chart.addLineSeries({ color: 'rgba(167, 139, 250, 0.4)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    upperBand.setData(chartData.flatMap(({ date, bbUpper }) => bbUpper === null ? [] : [{ time: date, value: bbUpper }]))
    const lowerBand = chart.addLineSeries({ color: 'rgba(167, 139, 250, 0.4)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    lowerBand.setData(chartData.flatMap(({ date, bbLower }) => bbLower === null ? [] : [{ time: date, value: bbLower }]))
    chart.timeScale().fitContent()

    const observer = new ResizeObserver(() => chart.applyOptions({ width: container.clientWidth }))
    observer.observe(container)
    return () => {
      observer.disconnect()
      chart.remove()
    }
  }, [chartData, mode])

  return <div ref={containerRef} className="lightweight-chart" aria-label={mode === 'candles' ? 'Candlestick price chart' : 'Line price chart'} />
}
