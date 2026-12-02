/**
 * SVG overlay rendering the active Region-of-Interest (ROI) guide box
 * and up to 2 hand skeletons (42 landmarks total) with handedness coloring.
 */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import type { HandLandmark } from '../types/bisindo';

// Standard MediaPipe 21-point hand skeleton connections
const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],       // Thumb
  [0, 5], [5, 6], [6, 7], [7, 8],       // Index
  [0, 9], [9, 10], [10, 11], [11, 12],  // Middle
  [0, 13], [13, 14], [14, 15], [15, 16],// Ring
  [0, 17], [17, 18], [18, 19], [19, 20],// Pinky
  [5, 9], [9, 13], [13, 17],            // Palm arch
];

const FINGERTIP_INDICES = new Set([4, 8, 12, 16, 20]);

interface HandSkeletonOverlayProps {
  landmarks: HandLandmark[][];
  handedness: string[];
  width: number;
  height: number;
  showSkeleton: boolean;
  mirrored?: boolean;
}

export const HandSkeletonOverlay: React.FC<HandSkeletonOverlayProps> = ({
  landmarks,
  handedness,
  width,
  height,
  showSkeleton,
  mirrored = false,
}) => {
  if (width <= 0 || height <= 0) {
    return null;
  }

  const hasHands = landmarks.length > 0;

  // Centered ROI guide box (optimized for 0.5m - 1.5m distance)
  const roiX = width * 0.10;
  const roiY = height * 0.11;
  const roiW = width * 0.80;
  const roiH = height * 0.72;
  const roiStroke = hasHands ? '#22C55E' : '#F59E0B';

  const mapX = (normX: number): number => {
    const clamped = Math.max(0, Math.min(1, normX));
    return (mirrored ? 1 - clamped : clamped) * width;
  };
  const mapY = (normY: number): number => Math.max(0, Math.min(1, normY)) * height;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        {/* ROI Guide Frame */}
        <Rect
          x={roiX}
          y={roiY}
          width={roiW}
          height={roiH}
          rx={18}
          ry={18}
          stroke={roiStroke}
          strokeWidth={2}
          strokeDasharray={hasHands ? undefined : '10,6'}
          fill="transparent"
          opacity={0.85}
        />
        <SvgText
          x={roiX + 12}
          y={roiY - 8}
          fill={roiStroke}
          fontSize={11}
          fontWeight="700"
        >
          {hasHands
            ? `TERDETEKSI ${landmarks.length}/2 TANGAN`
            : 'POSISIKAN TANGAN DI DALAM KOTAK (0.5m - 1.5m)'}
        </SvgText>

        {/* Hand Landmarks & Connections */}
        {showSkeleton &&
          landmarks.slice(0, 2).map((hand, handIdx) => {
            if (!hand || hand.length < 21) return null;
            const side = (handedness[handIdx] ?? '').toLowerCase();
            const isRight = side === 'right' || (side !== 'left' && handIdx === 1);
            const boneColor = isRight ? '#A855F7' : '#00E5FF';

            return (
              <React.Fragment key={`hand-${handIdx}`}>
                {HAND_CONNECTIONS.map(([startIdx, endIdx], connIdx) => {
                  const p1 = hand[startIdx];
                  const p2 = hand[endIdx];
                  return (
                    <Line
                      key={`line-${handIdx}-${connIdx}`}
                      x1={mapX(p1.x)}
                      y1={mapY(p1.y)}
                      x2={mapX(p2.x)}
                      y2={mapY(p2.y)}
                      stroke={boneColor}
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      opacity={0.9}
                    />
                  );
                })}
                {hand.slice(0, 21).map((pt, ptIdx) => {
                  const isWrist = ptIdx === 0;
                  const isTip = FINGERTIP_INDICES.has(ptIdx);
                  const fill = isWrist ? '#FACC15' : isTip ? '#22C55E' : '#F8FAFC';
                  const radius = isWrist ? 5.5 : isTip ? 4.8 : 3.4;
                  return (
                    <Circle
                      key={`pt-${handIdx}-${ptIdx}`}
                      cx={mapX(pt.x)}
                      cy={mapY(pt.y)}
                      r={radius}
                      fill={fill}
                      stroke="#090D16"
                      strokeWidth={1.2}
                    />
                  );
                })}
              </React.Fragment>
            );
          })}
      </Svg>
    </View>
  );
};
