import Svg, { Circle, Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";

/** A glass bead in a category's colour. Only decoration: the name is always written next to it. */
export const Bead = ({ color, size = 30 }: { color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 40 40" importantForAccessibility="no-hide-descendants">
    <Defs>
      <RadialGradient id="glass" cx="34%" cy="28%" r="80%">
        <Stop offset="0" stopColor="#fff" stopOpacity={0.75} />
        <Stop offset="0.4" stopColor="#fff" stopOpacity={0.05} />
        <Stop offset="1" stopColor="#000" stopOpacity={0.3} />
      </RadialGradient>
    </Defs>
    <Circle cx={20} cy={20} r={19} fill={color} />
    <Circle cx={20} cy={20} r={19} fill="url(#glass)" />
    <Ellipse cx={14} cy={11} rx={6} ry={3.2} fill="#fff" opacity={0.45} transform="rotate(-30 14 11)" />
  </Svg>
);
