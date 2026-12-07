interface WatermarkLayerProps {
  registration: string;
}

export default function WatermarkLayer({ registration }: WatermarkLayerProps) {
  const label = `${registration || 'CLASS MEMBER'} · PAYVEXO`;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 grid grid-cols-2 content-center gap-x-16 gap-y-20 overflow-hidden"
      style={{ opacity: 0.08, color: '#CC5202', transform: 'rotate(-24deg) scale(1.15)' }}
    >
      {Array.from({ length: 8 }, (_, index) => (
        <span key={index} className="whitespace-nowrap text-center text-[15px] font-bold">{label}</span>
      ))}
    </div>
  );
}
