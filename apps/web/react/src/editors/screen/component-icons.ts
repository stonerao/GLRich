import { Activity, BarChart3, Clock, FileText, Gauge, Globe, Image, LayoutGrid, LineChart, ListFilter, PieChart, ScatterChart, Timer, Video } from 'lucide-react';

export function screenComponentIcon(key = '') {
    if (key.startsWith('Line') || key === 'Area25D') return LineChart;
    if (key.startsWith('Pie') || key === 'RingGroup') return PieChart;
    if (key.startsWith('Scatter') || key === 'BubbleCommon') return ScatterChart;
    if (key === 'Radar') return Activity;
    if (key === 'Dial') return Gauge;
    if (key === 'Funnel') return ListFilter;
    if (key === 'TreeMap') return LayoutGrid;
    if (key.startsWith('Text')) return FileText;
    if (key.startsWith('Image')) return Image;
    if (key === 'Video' || key === 'FlvPlayer') return Video;
    if (key === 'Iframe') return Globe;
    if (key === 'CountDown') return Timer;
    if (key === 'Clock' || key === 'TimeCommon') return Clock;
    return BarChart3;
}
