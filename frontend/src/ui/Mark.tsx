// The three angled bars. Colours come from the brand variables so deployments can recolour it.
export default function Mark({ size = 28, className }: { size?: number; className?: string }) {
  const bars = [
    { x: 5, y: 3, h: 27, cx: 8.5, cy: 16.5, fill: 'var(--op-mint-pale)' },
    { x: 14, y: 8, h: 21, cx: 17.5, cy: 18.5, fill: 'var(--op-mint)' },
    { x: 23, y: 14, h: 14, cx: 26.5, cy: 21, fill: 'var(--op-mark-deep, #3e7562)' },
  ];
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 34 34" aria-hidden="true" focusable="false">
      {bars.map((bar) => (
        <rect key={bar.x} x={bar.x} y={bar.y} width="7" height={bar.h} rx="3.5" fill={bar.fill} transform={`rotate(32 ${bar.cx} ${bar.cy})`} />
      ))}
    </svg>
  );
}
