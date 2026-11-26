"use client";

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const COLORS = ["#2e8c68", "#d89a3c", "#6a87b5", "#b46c79", "#8b72b7"];

export function DatasetChart({ rows, chartType }: { rows: { name: string; value: number }[]; chartType: "bar" | "line" | "pie" }) {
  return <ResponsiveContainer width="100%" height="100%">
    {chartType === "pie" ? <PieChart><Tooltip /><Pie data={rows.slice(0, 40)} dataKey="value" nameKey="name" outerRadius={100} label>{rows.slice(0, 40).map((row, index) => <Cell key={`${row.name}-${index}`} fill={COLORS[index % COLORS.length]} />)}</Pie></PieChart>
      : chartType === "line" ? <LineChart data={rows}><CartesianGrid strokeDasharray="3 3" opacity={.25} /><XAxis dataKey="name" hide /><YAxis /><Tooltip /><Line type="monotone" dataKey="value" stroke={COLORS[0]} strokeWidth={2} dot={false} /></LineChart>
        : <BarChart data={rows}><CartesianGrid strokeDasharray="3 3" opacity={.25} /><XAxis dataKey="name" hide /><YAxis /><Tooltip /><Bar dataKey="value" fill={COLORS[0]} radius={[5, 5, 0, 0]} /></BarChart>}
  </ResponsiveContainer>;
}

export function FunctionChart({ points }: { points: { x: number; y: number }[] }) {
  return <ResponsiveContainer width="100%" height="100%">
    <LineChart data={points}><CartesianGrid strokeDasharray="3 3" opacity={.25} /><XAxis dataKey="x" /><YAxis /><Tooltip /><Line dataKey="y" stroke={COLORS[0]} strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart>
  </ResponsiveContainer>;
}
