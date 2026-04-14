import { Platform, type StyleProp, type OpaqueColorValue } from 'react-native';
import { SymbolView, type SymbolWeight } from 'expo-symbols';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

// Define the mapping structure: SF Symbol (iOS) -> Material Icon (Android/Web)
const MAPPING = {
  'house.fill': 'home',
  'paperplane.fill': 'send',
  'explore.fill': 'explore',
  'map.fill': 'map',
  'paintbrush.fill': 'brush',
  'governance.fill': 'gavel',
  'person.fill': 'person',
  'capitol': 'account-balance',
  'chevron.left.forwardslash.chevron.right': 'code',
  'chevron.left': 'chevron-left',
  'chevron.right': 'chevron-right',
  'layers.fill': 'layers',
  'square.stack.3d.up.fill': 'stacked-bar-chart',
  'legislature': 'edit-note',
  'executive': 'bolt',
  'judiciary': 'balance',
  'brand.logo': 'pillar',
} as const;

// Special iOS-only overrides if they differ from the key name
const IOS_OVERRIDES: Partial<Record<keyof typeof MAPPING, string>> = {
  'capitol': 'building.columns',
};

export type IconSymbolName = keyof typeof MAPPING;

/**
 * An icon component that uses native SF Symbols on iOS, and Material Icons on Android and web.
 */
export function IconSymbol({
  name,
  size = 24,
  color,
  style,
  weight = 'regular',
}: {
  name: IconSymbolName;
  size?: number;
  color: string | OpaqueColorValue;
  style?: StyleProp<any>;
  weight?: SymbolWeight;
}) {
  if (Platform.OS === 'ios') {
    return (
      <SymbolView
        weight={weight}
        tintColor={color}
        resizeMode="scaleAspectFit"
        name={(IOS_OVERRIDES[name] || name) as any}
        style={[
          {
            width: size,
            height: size,
          },
          style,
        ]}
      />
    );
  }

  if (name === 'brand.logo') {
      return <MaterialCommunityIcons color={color} size={size} name="pillar" style={style as any} />;
  }

  return <MaterialIcons color={color} size={size} name={MAPPING[name] as any} style={style as any} />;
}
