import { useRef, useEffect } from 'react'
import { Chart, BarController, BarElement, CategoryScale, LinearScale, Tooltip } from 'chart.js'
import type { KPIEntry } from '../../types'

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip)

const STATUS_COLORS = { green: '#22c55e', red: '#ef4444' }

interface Props {
  entries: KPIEntry[]
  categoryKey: string
}

export default function MiniBarChart({ entries, categoryKey }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const chartRef = useRef<Chart | null>(null)

  useEffect(() => {
    if (!canvasRef.current) return

    if (chartRef.current) {
      chartRef.current.destroy()
    }

    const labels = entries.map((e) => new Date(e.date).getDate().toString())
    const data = entries.map((e) => e.actual)
    const colors = entries.map((e) => STATUS_COLORS[e.status])

    chartRef.current = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          data,
          backgroundColor: colors,
          borderRadius: 2,
          barPercentage: 0.7,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (ctx) => `Day ${labels[ctx.dataIndex]}: ${ctx.raw}${categoryKey === 'S' ? '' : '%'}`,
            },
          },
        },
        scales: {
          y: { display: false, beginAtZero: categoryKey === 'S' },
          x: { display: false },
        },
      },
    })

    return () => {
      chartRef.current?.destroy()
    }
  }, [entries, categoryKey])

  return <canvas ref={canvasRef} />
}
