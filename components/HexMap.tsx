import React, { useMemo, useEffect, forwardRef, useImperativeHandle, memo } from 'react';
import { View, StyleSheet, useWindowDimensions, Animated as RNAnimated } from 'react-native';
import { 
  Canvas, 
  Path, 
  Group, 
  Skia, 
  Oval,
  Text as SkiaText,
  useFont,
  Fill
} from '@shopify/react-native-skia';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  useDerivedValue,
  interpolate,
  SharedValue
} from 'react-native-reanimated';
import { useTheme } from '@/contexts/ThemeContext';
import { axialToPixel, pixelToAxial, getMapBounds } from '@/lib/mapUtils';
import { MapGestureContext } from './InteractiveMapFrame';

// ─── Types and Constants ──────────────────────────────────────────────────────
export type Hex = {
  q: number;
  r: number;
  id: string;
  label: string;
  rx?: number;
  ry?: number;
};

interface Props {
  hexes: Hex[]; 
  onHexPress: (h: Hex) => void; 
  structures?: any[]; 
  isBuildMode?: boolean; 
  scale?: number; 
  level?: number;
  mapRotation: SharedValue<number>;
  structuralScale?: SharedValue<number>;
  onLayoutCalculated?: (layout: { width: number, height: number, offsetX: number, offsetY: number, SIZE: number, visualOriginX: number, visualOriginY: number }) => void;
  mapRotationJS?: number;
}

const BUILDING_COLORS: Record<string, string> = {
  white:    '#F0EDE8',
  black:    '#1C1C1E',
  brown:    '#6D4C41',
  brickred: '#8B2500',
};

// ─── Shared Helper Functions ─────────────────────────────────────────────────
const getShapeVertices = (shapeType: string, w: number, l: number, thickness: number) => {
    const t = thickness / 2;
    const L = -w / 2; 
    const R = w / 2; 
    const T = -l / 2; 
    const B = l / 2;
    
    if (shapeType === 'Square') {
        return [ {x: L, y: T}, {x: R, y: T}, {x: R, y: B}, {x: L, y: B} ];
    }
    if (shapeType === 'L Shape') {
        return [
            {x: L-t, y: T}, {x: L+t, y: T}, {x: L+t, y: B-t}, 
            {x: R+t, y: B-t}, {x: R+t, y: B+t}, {x: L-t, y: B+t}
        ];
    }
    if (shapeType === 'U Shape') {
        return [
            {x: L-t, y: T}, {x: L+t, y: T}, {x: L+t, y: B-t}, {x: R-t, y: B-t},
            {x: R-t, y: T}, {x: R+t, y: T}, {x: R+t, y: B+t}, {x: L-t, y: B+t}
        ];
    }
    return Array.from({length: 8}).map((_, i) => ({
        x: (w/2) * Math.cos(i * Math.PI / 4),
        y: (l/2) * Math.sin(i * Math.PI / 4)
    }));
};

const getShapePath = (vertices: {x: number, y: number}[]) => {
    const path = Skia.Path.Make();
    if (vertices.length === 0) return path;
    path.moveTo(vertices[0].x, vertices[0].y);
    for (let i = 1; i < vertices.length; i++) {
        path.lineTo(vertices[i].x, vertices[i].y);
    }
    path.close();
    return path;
};

const getShapeNode = (shapeType: string, w: number, l: number, color: string, thickness: number, drawBorder: boolean = false) => {
    const borderColor = "#CFD8DC";
    if (shapeType === 'Circle') {
       return (
          <Group>
              {drawBorder && <Oval x={-w/2 - 1} y={-l/2 - 1} width={w+2} height={l+2} color={borderColor} />}
              <Oval x={-w/2} y={-l/2} width={w} height={l} color={color} />
          </Group>
       );
    }
    const verts = getShapeVertices(shapeType, w, l, thickness);
    const polyPath = getShapePath(verts);
    return (
       <Group>
          {drawBorder && <Path path={polyPath} color={borderColor} style="stroke" strokeWidth={2} strokeJoin="miter" />}
          <Path path={polyPath} color={color} style="fill" />
       </Group>
    );
};
// ─── WallFace Component ──────────────────────────────────────────────────────
// One isometric wall face. Uses a plain-number opacity useDerivedValue
// (NO Skia calls inside the worklet) — guaranteed to work in all Skia versions.
// Face is visible when the normal points towards the bottom of the screen (+Y) after rotation.
const WallFace = memo(({ v1, v2, nx, ny, visualH, color, edgeColor, strokeWidth, rotationShared, hasWindows, floors }: any) => {
    const faceOpacity = useDerivedValue(() => {
        const rot = rotationShared.value;
        const ny_rotated = nx * Math.sin(rot) + ny * Math.cos(rot);
        return ny_rotated > 0 ? 1 : 0;
    }, [rotationShared, nx, ny]);

    // Calculate parallelogram path string directly to avoid Skia C++ object allocations in worklets
    const facePathStr = useDerivedValue(() => {
        const rot = rotationShared.value;
        const dx = -visualH * Math.sin(rot);
        const dy = -visualH * Math.cos(rot);
        return `M ${v1.x} ${v1.y} L ${v2.x} ${v2.y} L ${v2.x + dx} ${v2.y + dy} L ${v1.x + dx} ${v1.y + dy} Z`;
    }, [rotationShared, v1, v2, visualH]);

    const windowsPathStr = useDerivedValue(() => {
        if (!hasWindows || !floors) return '';
        const rot = rotationShared.value;
        const dx = -visualH * Math.sin(rot);
        const dy = -visualH * Math.cos(rot);
        const edgeX = v2.x - v1.x;
        const edgeY = v2.y - v1.y;

        let path = '';
        for (let i = 0; i < floors; i++) {
            const h1 = (i + 0.3) / floors;
            const h2 = (i + 0.7) / floors;
            const tx1 = 0.35;
            const tx2 = 0.65;
            
            const x1 = v1.x + tx1 * edgeX;
            const y1 = v1.y + tx1 * edgeY;
            const x2 = v1.x + tx2 * edgeX;
            const y2 = v1.y + tx2 * edgeY;

            const w1x = x1 + h1 * dx;
            const w1y = y1 + h1 * dy;
            const w2x = x2 + h1 * dx;
            const w2y = y2 + h1 * dy;
            const w3x = x2 + h2 * dx;
            const w3y = y2 + h2 * dy;
            const w4x = x1 + h2 * dx;
            const w4y = y1 + h2 * dy;

            path += `M ${w1x} ${w1y} L ${w2x} ${w2y} L ${w3x} ${w3y} L ${w4x} ${w4y} Z `;
        }
        return path;
    }, [rotationShared, v1, v2, visualH, floors, hasWindows]);

    return (
        <Group opacity={faceOpacity}>
            <Path path={facePathStr} color={color} />
            <Path path={facePathStr} color={edgeColor} style="stroke" strokeWidth={strokeWidth} strokeJoin="round" />
            {hasWindows && <Path path={windowsPathStr} color="#263238" opacity={0.4} />}
        </Group>
    );
});

// ─── BuildingMesh Component ────────────────────────────────────────────────────────
// Renders isometric building walls + roof. Wall paths are calculated securely in the UI thread.
// Each WallFace drives its own opacity and shape via lightweight worklets — zero flicker.
const BuildingMesh = memo(({
    struct, SIZE, dynamicStrokeWidth, 
    rotationShared, tilt, structName, mapRotationJS
}: any) => {
    const { shapeType, boxDim, thickness, floors, visualH, wallColor } = useMemo(() => {
        const boxDim    = SIZE * 0.72;
        const thickness = boxDim * 0.35;
        const floors    = Math.max(1, struct.floors || 1);
        const visualH   = (SIZE * 0.28 * floors) / tilt;
        const wallColor = BUILDING_COLORS[struct.color] || BUILDING_COLORS.white;
        return { boxDim, thickness, floors, visualH, wallColor, shapeType: struct.shape || 'Square' };
    }, [struct, SIZE, tilt]);

    // Determine base vertices and normals once
    const wallData = useMemo(() => {
        const verts = getShapeVertices(shapeType, boxDim, boxDim, thickness);
        const faces: { v1: any; v2: any; nx: number; ny: number; key: number }[] = [];
        for (let i = 0; i < verts.length; i++) {
            const v1 = verts[i];
            const v2 = verts[(i + 1) % verts.length];
            const dx = v2.x - v1.x;
            const dy = v2.y - v1.y;
            const len = Math.hypot(dx, dy);
            if (len < 0.0001) continue;
            // Outward normal for CLOCKWISE polygon (screen Y-down): (dy/len, -dx/len)
            const nx = dy / len;
            const ny = -dx / len;
            faces.push({ v1, v2, nx, ny, key: i });
        }
        
        // Depth-sort faces so the furthest faces draw first (Fixes hollow inside-out look for U/L shapes)
        faces.sort((a, b) => {
            const rot = mapRotationJS;
            // Center of the wall
            const cxA = (a.v1.x + a.v2.x) / 2;
            const cyA = (a.v1.y + a.v2.y) / 2;
            const cxB = (b.v1.x + b.v2.x) / 2;
            const cyB = (b.v1.y + b.v2.y) / 2;
            
            const ay_rotated = cxA * Math.sin(rot) + cyA * Math.cos(rot);
            const by_rotated = cxB * Math.sin(rot) + cyB * Math.cos(rot);
            return ay_rotated - by_rotated;
        });

        return faces;
    }, [shapeType, boxDim, thickness, mapRotationJS]);

    const roofPath = useMemo(() =>
        getShapePath(getShapeVertices(shapeType, boxDim, boxDim, thickness)),
    [shapeType, boxDim, thickness]);
    const roofBorderPath = useMemo(() => {
        const verts = getShapeVertices(shapeType, boxDim, boxDim, thickness);
        const p = Skia.Path.Make();
        if (verts.length === 0) return p;
        p.moveTo(verts[0].x, verts[0].y);
        for (let i = 1; i < verts.length; i++) p.lineTo(verts[i].x, verts[i].y);
        p.close();
        return p;
    }, [shapeType, boxDim, thickness]);

    // Translate the roof straight upwards on the screen, counteracting the global rotation
    const roofTransform = useDerivedValue(() => {
        const rot = rotationShared.value;
        const dx = -visualH * Math.sin(rot);
        const dy = -visualH * Math.cos(rot);
        return [{ translateX: dx }, { translateY: dy }];
    }, [rotationShared, visualH]);

    return (
        <Group>
            {/* Each face computes its own isometric parallelogram dynamically */}
            {wallData.map(face => (
                <WallFace
                    key={face.key}
                    v1={face.v1}
                    v2={face.v2}
                    nx={face.nx}
                    ny={face.ny}
                    visualH={visualH}
                    color={wallColor}
                    edgeColor="#78909C"
                    strokeWidth={dynamicStrokeWidth}
                    rotationShared={rotationShared}
                    hasWindows={face.key === 0}
                    floors={floors}
                />
            ))}
            {/* Roof: constant path, transformed dynamically */}
            <Group transform={roofTransform}>
                <Path path={roofPath} color={wallColor} />
                <Path path={roofBorderPath} color="#CFD8DC" style="stroke" strokeWidth={dynamicStrokeWidth} strokeJoin="round" />
                {/* Name label omitted for brevity in this snippet */}
            </Group>
        </Group>
    );
});

// ─── HexItem Component ───────────────────────────────────────────────────────
// Pure ground-hex + optional BuildingMesh. No mapRotationJS dependency.
const HexItem = memo(({ 
    hex, struct, isOccupied, hexPath, dynamicStrokeWidth, rotationShared, 
    is3D, tilt, nameFont, labelOpacity, SIZE, theme, isBuildMode, mapRotationJS
}: any) => {
    let fillColor   = isOccupied ? theme.mapOccupied : theme.mapEmpty;
    let strokeColor = theme.mapStroke;
    let fillOpacity = 1;
    if (is3D) {
        if (isBuildMode) {
            if (isOccupied) { fillColor = theme.error; fillOpacity = 0.5; }
            else { fillColor = theme.primary; fillOpacity = 0.3; strokeColor = theme.primary; }
        } else {
            fillColor = theme.mapEmpty;
            strokeColor = theme.mapStroke;
        }
    }

    return (
        <Group transform={[{ translateX: hex.rx }, { translateY: hex.ry }]}>
            <Path path={hexPath} color={fillColor} opacity={fillOpacity} />
            {strokeColor && strokeColor !== 'transparent' && (
                <Path path={hexPath} color={strokeColor} style="stroke" strokeWidth={dynamicStrokeWidth} />
            )}
            {is3D && struct && (
                <BuildingMesh 
                    struct={struct} 
                    SIZE={SIZE}
                    dynamicStrokeWidth={dynamicStrokeWidth}
                    rotationShared={rotationShared}
                    tilt={tilt}
                    structName={struct.name}
                    mapRotationJS={mapRotationJS}
                />
            )}
        </Group>
    );
});

// ─── Main HexMap Component ───────────────────────────────────────────────────
const HexMapComponent = forwardRef(function HexMap({ 
  hexes, onHexPress, structures = [], isBuildMode = false, 
  scale = 1, level = 0, mapRotation, layout,
  structuralScale, mapRotationJS = 0
}: Props, ref: any) {
  const { theme } = useTheme();
  const { width: screenW, height: screenH } = useWindowDimensions();



  const { is3D, tilt, baseScale, SIZE, offsetX, offsetY } = layout;
  const nameFont = useFont(require('@/assets/fonts/Roboto.ttf'), 7);

  const gestures = React.useContext(MapGestureContext);
  const _fallbackScale = useSharedValue(1);
  const _fallbackTx = useSharedValue(0);
  const _fallbackTy = useSharedValue(0);
  const scaleShared = gestures?.scale ?? _fallbackScale;
  const txShared    = gestures?.tx    ?? _fallbackTx;
  const tyShared    = gestures?.ty    ?? _fallbackTy;
  const rotationShared = gestures?.rotation ?? mapRotation;

  const structuralScaleShared = structuralScale ?? _fallbackScale;

  useImperativeHandle(ref, () => ({
    resolveTap: (clickX: number, clickY: number) => {
      if (!hexes || hexes.length === 0) return;
      const s = scaleShared.value * baseScale * structuralScaleShared.value;
      const rot = rotationShared.value;

      // Unpack translations and scale to arrive at the orthographic visual coordinate plane
      const vx = (clickX - txShared.value) / s - offsetX;
      const vy = (clickY - tyShared.value) / s - offsetY * tilt;

      // 1. Structure Hit Test (3D Volume Projection)
      // We check buildings from front to back (closest to camera = largest rotated Y)
      if (is3D) {
          const occupied = hexes.filter(h => structureMap.has(`${h.q},${h.r}`));
          // Calculate screen coordinates for all buildings and sort front-to-back (painter's inverse)
          const buildings = occupied.map(h => {
              const struct = structureMap.get(`${h.q},${h.r}`);
              const floors = struct?.floors || 1;
              const px = h.rx! * Math.cos(rot) - h.ry! * Math.sin(rot);
              const py = (h.rx! * Math.sin(rot) + h.ry! * Math.cos(rot)) * tilt;
              return { h, px, py, floors };
          }).sort((a, b) => b.py - a.py); // Largest py is closest to the camera (down on screen)

          for (const b of buildings) {
              const heightOnScreen = SIZE * 0.28 * b.floors;
              const hitRadius = SIZE * 0.6; // generous horizontal forgiving boundary

              const left = b.px - hitRadius;
              const right = b.px + hitRadius;
              const bottom = b.py + SIZE * 0.4; // Slightly below center base
              const top = b.py - heightOnScreen - hitRadius; // Roof peak

              if (vx >= left && vx <= right && vy >= top && vy <= bottom) {
                  onHexPress(b.h);
                  return; // Stop propagating, we hit a structure!
              }
          }
      }

      // 2. Ground Hex Hit Test (2D Grid Fallback)
      // Reverse the remaining inverse transforms
      let clickY_un = vy / tilt;
      let clickX_un = vx;
      const trueX = clickX_un * Math.cos(-rot) - clickY_un * Math.sin(-rot);
      const trueY = clickX_un * Math.sin(-rot) + clickY_un * Math.cos(-rot);
      
      const axial = pixelToAxial(trueX, trueY, SIZE);
      const match = hexes.find(h => h.q === axial.q && h.r === axial.r);
      if (match) onHexPress(match);
    }
  }), [scaleShared, txShared, tyShared, baseScale, offsetX, offsetY, tilt, rotationShared, SIZE, hexes, onHexPress, structuralScaleShared, is3D, structureMap]);

  const mappedHexes = useMemo(() => {
    return hexes.map(h => {
        const pos = axialToPixel(h.q, h.r, SIZE);
        return { ...h, rx: pos.x, ry: pos.y };
    });
  }, [hexes, SIZE]);

  // Stable grid — never re-sorted, so React keys remain stable during rotation
  const gridHexes = mappedHexes;

  // structureMap must be declared BEFORE sortedOccupiedHexes which reads from it
  const structureMap = useMemo(() => {
    const map = new Map<string, any>();
    structures.forEach(s => map.set(`${s.q},${s.r}`, s));
    return map;
  }, [structures]);

  // Only occupied hexes need z-sorting for 3D building depth ordering.
  // Using mapRotationJS to properly Z-sort buildings dynamically during rotation!
  const sortedOccupiedHexes = useMemo(() => {
     if (!is3D) return [];
     const occupied = mappedHexes.filter(h => structureMap.has(`${h.q},${h.r}`));
     if (occupied.length === 0) return [];
     return [...occupied].sort((a, b) => {
         const rot = mapRotationJS;
         const ay = a.rx * Math.sin(rot) + a.ry * Math.cos(rot);
         const by = b.rx * Math.sin(rot) + b.ry * Math.cos(rot);
         return ay - by;
     });
  }, [mappedHexes, is3D, structureMap, mapRotationJS]);

  const hexPath = useMemo(() => {
    const path = Skia.Path.Make();
    const sides = 6;
    for (let i = 0; i < sides; i++) {
        const angle = (2 * Math.PI * i) / sides - Math.PI / 6;
        const x = SIZE * Math.cos(angle);
        const y = SIZE * Math.sin(angle);
        if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
    }
    path.close();
    return path;
  }, [SIZE]);

  const animatedTransform = useDerivedValue(() => {
    const s = scaleShared.value * baseScale * structuralScaleShared.value;
    return [
      { translateX: txShared.value },
      { translateY: tyShared.value },
      { scale: s },
      { scaleY: tilt },
      { translateX: offsetX },
      { translateY: offsetY },
      // Single rotation on the parent Group — replaces 217 per-hex worklets
      { rotate: rotationShared.value },
    ];
  });

  const labelOpacity = useDerivedValue(() => interpolate(scaleShared.value, [0.3, 0.8, 1.5], [0, 0, 1]));
  const dynamicStrokeWidth = useDerivedValue(() => 1 / (scaleShared.value * baseScale));



  return (
    <View style={{ width: screenW, height: screenH }}>
        <Canvas style={StyleSheet.absoluteFill}>
          <Fill color={isBuildMode ? '#011627' : '#0B2038'} />
          <Group transform={animatedTransform}>
            {/* Layer 1: Stable hex ground grid — never re-sorted */}
            {gridHexes.map((hex) => (
              <HexItem 
                key={hex.id}
                hex={hex}
                struct={null}
                isOccupied={false}
                hexPath={hexPath}
                dynamicStrokeWidth={dynamicStrokeWidth}
                rotationShared={rotationShared}
                is3D={is3D}
                tilt={tilt}
                nameFont={nameFont}
                labelOpacity={labelOpacity}
                SIZE={SIZE}
                theme={theme}
                isBuildMode={isBuildMode}
                mapRotationJS={mapRotationJS}
              />
            ))}
            {/* Layer 2: Buildings — z-sorted for depth, driven entirely by rotationShared */}
            {sortedOccupiedHexes.map((hex) => (
              <HexItem 
                key={`bld-${hex.id}`}
                hex={hex}
                struct={structureMap.get(`${hex.q},${hex.r}`)}
                isOccupied={true}
                hexPath={hexPath}
                dynamicStrokeWidth={dynamicStrokeWidth}
                rotationShared={rotationShared}
                is3D={is3D}
                tilt={tilt}
                nameFont={nameFont}
                labelOpacity={labelOpacity}
                SIZE={SIZE}
                theme={theme}
                isBuildMode={isBuildMode}
                mapRotationJS={mapRotationJS}
              />
            ))}
          </Group>
        </Canvas>
        
        {level < 3 && gridHexes.map((hex: any) => (
          <HexLabelOverlay 
            key={`label-${hex.id}`}
            hex={hex} 
            label={hex.label.toUpperCase()}
            baseScale={baseScale} tilt={tilt} offsetX={offsetX} offsetY={offsetY}
            structuralScaleShared={structuralScaleShared} scaleShared={scaleShared}
            txShared={txShared} tyShared={tyShared} rotationShared={rotationShared}
            SIZE={SIZE} theme={theme}
          />
        ))}
    </View>
  );
});

const HexLabelOverlay = memo(({ hex, label, baseScale, tilt, offsetX, offsetY, structuralScaleShared, scaleShared, txShared, tyShared, rotationShared, SIZE, theme }: any) => {
    const _fallbackSc = useSharedValue(1);
    const structSc = structuralScaleShared ?? _fallbackSc;
    const dynamicStyle = useAnimatedStyle(() => {
        const s = scaleShared.value * baseScale * structSc.value;
        const rot = rotationShared.value;
        const rx = hex.rx * Math.cos(rot) - hex.ry * Math.sin(rot);
        const ry = hex.rx * Math.sin(rot) + hex.ry * Math.cos(rot);
        const x = txShared.value + s * (rx + offsetX);
        const y = tyShared.value + s * tilt * (ry + offsetY);
        return {
           position: 'absolute', left: 0, top: 0, width: 200, height: 100,
           justifyContent: 'center', alignItems: 'center',
           opacity: s < 0.25 ? 0 : (s < 0.5 ? (s - 0.25)/0.25 : 1),
           transform: [{ translateX: x - 100 }, { translateY: y - 50 }]
        };
    }, [baseScale, tilt, offsetX, offsetY, hex.rx, hex.ry, structSc, rotationShared]);

    const fontStyle = useAnimatedStyle(() => ({
       fontSize: Math.max(5, Math.min(10, (scaleShared.value * baseScale * structSc.value) * 8)),
       color: theme.text, opacity: 0.8
    }));

    return (
        <Animated.View style={dynamicStyle} pointerEvents="none">
            <Animated.Text style={[styles.hexLabel, fontStyle]}>{label}</Animated.Text>
        </Animated.View>
    );
});

export const HexMap = HexMapComponent;

const styles = StyleSheet.create({
  hexLabel: { fontWeight: '900', letterSpacing: 1.5, textTransform: 'uppercase', textAlign: 'center' }
});
