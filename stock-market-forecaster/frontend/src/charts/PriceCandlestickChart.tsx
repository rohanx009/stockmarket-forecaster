import { useEffect, useMemo, useRef } from 'react'
import { ColorType, CrosshairMode, createChart } from 'lightweight-charts'
import type { IndicatorRecord, MarketRecord } from '@/types'

interface PriceCandlestickChartProps {
  market: MarketRecord[]
  indicators: IndicatorRecord[]
  mode: 'candles' | 'line'
  theme?: 'dark' | 'light'
}

export function PriceCandlestickChart({ market, indicators, mode, theme = 'dark' }: PriceCandlestickChartProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const chartData = useMemo(() => {
    const indicatorByDate = new Map(indicators.map((record) => [record.date, record]))
    return market
      .filter((record) =>
        Boolean(record.date) &&
        Number.isFinite(record.open) &&
        Number.isFinite(record.high) &&
        Number.isFinite(record.low) &&
        Number.isFinite(record.close),
      )
      .map((record) => ({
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

    const isLight = theme === 'light'
    const chart = createChart(container, {
      width: Math.max(container.clientWidth, 280),
      height: 360,
      layout: {
        background: { type: ColorType.Solid, color: isLight ? '#ffffff' : '#0f131b' },
        textColor: isLight ? '#475569' : '#8b9bb0',
        fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: isLight ? 'rgba(15, 23, 42, 0.06)' : 'rgba(255, 255, 255, 0.04)' },
      },
      rightPriceScale: { borderColor: isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.08)' },
      timeScale: { borderColor: isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.08)', timeVisible: false },
      crosshair: { mode: CrosshairMode.Normal },
    })

    if (mode === 'candles') {
      const candles = chart.addCandlestickSeries({
        upColor: isLight ? '#059669' : '#10b981',
        downColor: isLight ? '#e11d48' : '#f43f5e',
        borderUpColor: isLight ? '#059669' : '#10b981',
        borderDownColor: isLight ? '#e11d48' : '#f43f5e',
        wickUpColor: isLight ? '#059669' : '#10b981',
        wickDownColor: isLight ? '#e11d48' : '#f43f5e',
      })
      candles.setData(chartData.map(({ date, open, high, low, close }) => ({ time: date, open, high, low, close })))
    } else {
      const closeLine = chart.addLineSeries({ color: isLight ? '#0284c7' : '#38bdf8', lineWidth: 2, priceLineVisible: false })
      closeLine.setData(chartData.map(({ date, close }) => ({ time: date, value: close })))
    }

    const sma = chart.addLineSeries({ color: isLight ? '#2563eb' : '#60a5fa', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    sma.setData(chartData.flatMap(({ date, sma20 }) => sma20 === null ? [] : [{ time: date, value: sma20 }]))
    const ema = chart.addLineSeries({ color: isLight ? '#7c3aed' : '#a78bfa', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    ema.setData(chartData.flatMap(({ date, ema12 }) => ema12 === null ? [] : [{ time: date, value: ema12 }]))
    const upperBand = chart.addLineSeries({ color: isLight ? 'rgba(124, 58, 237, 0.45)' : 'rgba(167, 139, 250, 0.4)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    upperBand.setData(chartData.flatMap(({ date, bbUpper }) => bbUpper === null ? [] : [{ time: date, value: bbUpper }]))
    const lowerBand = chart.addLineSeries({ color: isLight ? 'rgba(124, 58, 237, 0.45)' : 'rgba(167, 139, 250, 0.4)', lineWidth: 1, priceLineVisible: false, lastValueVisible: false })
    lowerBand.setData(chartData.flatMap(({ date, bbLower }) => bbLower === null ? [] : [{ time: date, value: bbLower }]))
    chart.timeScale().fitContent()

    const observer = new ResizeObserver(() => {
      if (container.clientWidth > 0) {
        chart.applyOptions({ width: container.clientWidth })
      }
    })
    observer.observe(container)
    return () => {
      observer.disconnect()
      chart.remove()
    }
  }, [chartData, mode, theme])

  return <div ref={containerRef} className="lightweight-chart" aria-label={mode === 'candles' ? 'Candlestick price chart' : 'Line price chart'} />
}
