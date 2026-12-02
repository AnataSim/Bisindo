/**
 * Crisp vector icons built with react-native-svg (zero external icon font dependency).
 */

import React from 'react';
import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';

interface IconProps {
  size?: number;
  color?: string;
}

export const CameraFlipIcon: React.FC<IconProps> = ({ size = 20, color = '#F8FAFC' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M4 7h3l2-2h6l2 2h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M9 13a3 3 0 0 1 5.1-2.1L15 12"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Path
      d="M15 14a3 3 0 0 1-5.1 2.1L9 15"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const SkeletonHandIcon: React.FC<IconProps> = ({ size = 20, color = '#F8FAFC' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Line x1="12" y1="19" x2="12" y2="11" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    <Line x1="12" y1="19" x2="7.5" y2="12.5" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    <Line x1="12" y1="19" x2="16.5" y2="12.5" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    <Line x1="7.5" y1="12.5" x2="6" y2="7" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    <Line x1="12" y1="11" x2="12" y2="4.5" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    <Line x1="16.5" y1="12.5" x2="18" y2="6.5" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
    <Circle cx="12" cy="19.5" r="2" fill={color} />
    <Circle cx="6" cy="6.5" r="1.6" fill={color} />
    <Circle cx="12" cy="4.2" r="1.6" fill={color} />
    <Circle cx="18" cy="6.2" r="1.6" fill={color} />
  </Svg>
);

export const SpeakerIcon: React.FC<IconProps & { muted?: boolean }> = ({
  size = 20,
  color = '#F8FAFC',
  muted = false,
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M11 5L6 9H3v6h3l5 4V5Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {muted ? (
      <>
        <Line x1="16" y1="9" x2="21" y2="15" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
        <Line x1="21" y1="9" x2="16" y2="15" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      </>
    ) : (
      <>
        <Path
          d="M15.5 8.5a5 5 0 0 1 0 7"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
        <Path
          d="M18.5 5.8a8.8 8.8 0 0 1 0 12.4"
          stroke={color}
          strokeWidth={1.8}
          strokeLinecap="round"
        />
      </>
    )}
  </Svg>
);

export const SpacebarIcon: React.FC<IconProps> = ({ size = 18, color = '#E2E8F0' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Polyline
      points="4 11 4 16 20 16 20 11"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const BackspaceIcon: React.FC<IconProps> = ({ size = 18, color = '#E2E8F0' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M21 6H9l-6 6 6 6h12a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 21 6Z"
      stroke={color}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <Line x1="12" y1="9.5" x2="17" y2="14.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    <Line x1="17" y1="9.5" x2="12" y2="14.5" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
  </Svg>
);

export const TrashIcon: React.FC<IconProps> = ({ size = 16, color = '#E2E8F0' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path d="M4 7h16" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    <Rect x="6" y="7" width="12" height="13" rx="2" stroke={color} strokeWidth={1.8} />
    <Path d="M9 7V5h6v2" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);
