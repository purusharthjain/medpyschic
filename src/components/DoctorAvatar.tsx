import { useState } from 'react';
import type { AvatarId } from '../shared/types';
import { getAvatarMeta } from '../utils/avatars';

interface DoctorAvatarProps {
  avatarId: AvatarId;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
};

function PixelMedicFallback({ accentColor }: { accentColor: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className="w-full h-full pixelated"
      aria-hidden="true"
      shapeRendering="crispEdges"
    >
      <rect width="16" height="16" fill="#172c36" />
      <rect x="4" y="3" width="8" height="2" fill={accentColor} />
      <rect x="5" y="5" width="6" height="5" fill="#f3c6a5" />
      <rect x="6" y="7" width="1" height="1" fill="#132026" />
      <rect x="9" y="7" width="1" height="1" fill="#132026" />
      <rect x="3" y="10" width="10" height="6" fill="#eef6f4" />
      <rect x="7" y="11" width="2" height="5" fill={accentColor} />
      <rect x="7" y="12" width="2" height="1" fill="#ffffff" />
      <rect x="7.5" y="11.5" width="1" height="2" fill="#ffffff" />
    </svg>
  );
}

export function DoctorAvatar({ avatarId, size = 'md', className = '' }: DoctorAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = getAvatarMeta(avatarId);

  return (
    <div
      className={`${SIZE_MAP[size]} shrink-0 overflow-hidden border-2 border-[#3c6c82] bg-[#152832] ${className}`}
      title={meta.title}
    >
      {meta.imageUrl && !imgFailed ? (
        <img
          src={meta.imageUrl}
          alt={meta.title}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover pixelated"
        />
      ) : (
        <PixelMedicFallback accentColor={meta.accentColor} />
      )}
    </div>
  );
}
