/** Biểu tượng vẽ SVG (không dùng emoji — máy Android cũ hiện khác nhau, PLAN mục 8.1). Nét theo bộ Lucide. */
import Svg, { Path, Circle, Rect, Line, Polyline } from "react-native-svg";
import { colors } from "./theme";

export type IconName =
  | "check"
  | "clock"
  | "doc"
  | "x"
  | "home"
  | "calendar"
  | "book"
  | "user"
  | "phone"
  | "qr"
  | "chevronRight"
  | "chevronLeft"
  | "eye"
  | "eyeOff"
  | "refresh"
  | "warning"
  | "hourglass"
  | "camera"
  | "monitor"
  | "info"
  | "wifiOff"
  | "download"
  | "wrench"
  | "plus"
  | "zalo"
  | "lock"
  | "circleCheck"
  | "minus"
  | "logout"
  | "textSize"
  | "bell"
  | "chat"
  | "megaphone"
  | "wallet"
  | "star"
  | "send"
  | "calendarOff"
  | "award"
  | "clipboard"
  | "calendarCheck"
  | "chevronDown"
  | "settings"
  | "help"
  | "shield"
  | "trash"
  | "key"
  | "users"
  | "activity"
  | "grid"
  | "bars";

const strokeProps = { fill: "none", strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

export function Icon({ name, size = 24, color = colors.text }: { name: IconName; size?: number; color?: string }) {
  const p = { ...strokeProps, stroke: color };
  const body = () => {
    switch (name) {
      case "check":
        return <Polyline points="4 12.5 9.5 18 20 6.5" {...p} />;
      case "bell":
        return (
          <>
            <Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" {...p} />
            <Path d="M10 21a2 2 0 0 0 4 0" {...p} />
          </>
        );
      case "chat":
        return <Path d="M4 5h16v11H9l-5 4z" {...p} />;
      case "megaphone":
        return (
          <>
            <Path d="M3 10v4h3l9 5V5L6 10z" {...p} />
            <Path d="M18 9.5a3.5 3.5 0 0 1 0 5" {...p} />
          </>
        );
      case "wallet":
        return (
          <>
            <Rect x={3} y={6} width={18} height={14} rx={2} {...p} />
            <Path d="M3 10h18M16 15h2" {...p} />
          </>
        );
      case "star":
        return <Path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.8l6.1-.7z" {...p} />;
      case "send":
        return (
          <>
            <Path d="M21 3 10.5 13.5" {...p} />
            <Path d="M21 3 14 21l-3.5-7.5L3 10z" {...p} />
          </>
        );
      case "calendarOff":
        return (
          <>
            <Rect x={3} y={5} width={18} height={16} rx={2} {...p} />
            <Line x1={3} y1={10} x2={21} y2={10} {...p} />
            <Line x1={9} y1={13} x2={15} y2={19} {...p} />
            <Line x1={15} y1={13} x2={9} y2={19} {...p} />
          </>
        );
      case "award":
        return (
          <>
            <Circle cx={12} cy={9} r={6} {...p} />
            <Path d="M8.5 14 7 21l5-2.5L17 21l-1.5-7" {...p} />
          </>
        );
      case "clipboard":
        return (
          <>
            <Rect x={5} y={4} width={14} height={17} rx={2} {...p} />
            <Path d="M9 4V3h6v1M9 11h6M9 15h4" {...p} />
          </>
        );
      case "calendarCheck":
        return (
          <>
            <Rect x={3} y={5} width={18} height={16} rx={2} {...p} />
            <Line x1={3} y1={10} x2={21} y2={10} {...p} />
            <Line x1={8} y1={3} x2={8} y2={7} {...p} />
            <Line x1={16} y1={3} x2={16} y2={7} {...p} />
            <Polyline points="8.5 15 11 17.5 15.5 13" {...p} />
          </>
        );
      case "chevronDown":
        return <Polyline points="5 9 12 16 19 9" {...p} />;
      case "settings":
        return (
          <>
            <Circle cx={12} cy={12} r={3} {...p} />
            <Path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" {...p} />
          </>
        );
      case "help":
        return (
          <>
            <Circle cx={12} cy={12} r={9.5} {...p} />
            <Path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7" {...p} />
            <Circle cx={12} cy={17} r={0.6} fill={color} stroke={color} />
          </>
        );
      case "shield":
        return <Path d="M12 3 4.5 6v5c0 4.5 3 8.5 7.5 10 4.5-1.5 7.5-5.5 7.5-10V6z" {...p} />;
      case "trash":
        return (
          <>
            <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" {...p} />
            <Line x1={10} y1={11} x2={10} y2={16} {...p} />
            <Line x1={14} y1={11} x2={14} y2={16} {...p} />
          </>
        );
      case "key":
        return (
          <>
            <Circle cx={8} cy={14} r={4.5} {...p} />
            <Path d="M11.5 11.5 20 3M16 7l2.5 2.5M13.5 9.5 16 12" {...p} />
          </>
        );
      case "users":
        return (
          <>
            <Circle cx={9} cy={8} r={3.5} {...p} />
            <Path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 13.5a6 6 0 0 1 3.5 5.5" {...p} />
          </>
        );
      case "activity":
        return <Polyline points="3 12 7 12 10 5 14 19 17 12 21 12" {...p} />;
      case "grid":
        return <Path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" {...p} />;
      case "bars":
        return <Path d="M5 20V10M12 20V4M19 20v-7" {...p} />;
      case "circleCheck":
        return (
          <>
            <Circle cx={12} cy={12} r={9.5} {...p} />
            <Polyline points="8 12.5 11 15.5 16.5 9.5" {...p} />
          </>
        );
      case "clock":
        return (
          <>
            <Circle cx={12} cy={12} r={9.5} {...p} />
            <Polyline points="12 7 12 12 15.5 14" {...p} />
          </>
        );
      case "doc":
        return (
          <>
            <Path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" {...p} />
            <Polyline points="14 3 14 8 19 8" {...p} />
            <Line x1={9} y1={13} x2={15} y2={13} {...p} />
            <Line x1={9} y1={17} x2={13} y2={17} {...p} />
          </>
        );
      case "x":
        return (
          <>
            <Line x1={6} y1={6} x2={18} y2={18} {...p} />
            <Line x1={18} y1={6} x2={6} y2={18} {...p} />
          </>
        );
      case "home":
        return (
          <>
            <Path d="M3 11.5 12 4l9 7.5" {...p} />
            <Path d="M5 10v10h5v-6h4v6h5V10" {...p} />
          </>
        );
      case "calendar":
        return (
          <>
            <Rect x={3} y={5} width={18} height={16} rx={2} {...p} />
            <Line x1={3} y1={10} x2={21} y2={10} {...p} />
            <Line x1={8} y1={3} x2={8} y2={7} {...p} />
            <Line x1={16} y1={3} x2={16} y2={7} {...p} />
          </>
        );
      case "book":
        return (
          <>
            <Path d="M4 4h6a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4z" {...p} />
            <Path d="M20 4h-6a3 3 0 0 0-3 3v13a2 2 0 0 1 2-2h7z" {...p} />
          </>
        );
      case "user":
        return (
          <>
            <Circle cx={12} cy={8} r={4} {...p} />
            <Path d="M4 21a8 8 0 0 1 16 0" {...p} />
          </>
        );
      case "phone":
        return <Path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z" {...p} />;
      case "qr":
        return (
          <>
            <Rect x={3} y={3} width={7} height={7} rx={1} {...p} />
            <Rect x={14} y={3} width={7} height={7} rx={1} {...p} />
            <Rect x={3} y={14} width={7} height={7} rx={1} {...p} />
            <Path d="M14 14h3v3M21 14v7h-7v-3" {...p} />
          </>
        );
      case "chevronRight":
        return <Polyline points="9 5 16 12 9 19" {...p} />;
      case "chevronLeft":
        return <Polyline points="15 5 8 12 15 19" {...p} />;
      case "eye":
        return (
          <>
            <Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" {...p} />
            <Circle cx={12} cy={12} r={3} {...p} />
          </>
        );
      case "eyeOff":
        return (
          <>
            <Path d="M3 3l18 18M10.5 5.3A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.8M6.6 6.6C3.8 8.6 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 4.3-1" {...p} />
          </>
        );
      case "refresh":
        return (
          <>
            <Path d="M20 12a8 8 0 1 1-2.3-5.7" {...p} />
            <Polyline points="20 3 20 8 15 8" {...p} />
          </>
        );
      case "warning":
        return (
          <>
            <Path d="M12 3 2.5 20h19z" {...p} />
            <Line x1={12} y1={9} x2={12} y2={14} {...p} />
            <Circle cx={12} cy={17} r={0.6} fill={color} stroke={color} />
          </>
        );
      case "hourglass":
        return (
          <>
            <Path d="M6 3h12M6 21h12M7 3v4l5 5 5-5V3M7 21v-4l5-5 5 5v4" {...p} />
          </>
        );
      case "camera":
        return (
          <>
            <Path d="M4 8h3l2-3h6l2 3h3v12H4z" {...p} />
            <Circle cx={12} cy={13} r={3.5} {...p} />
          </>
        );
      case "monitor":
        return (
          <>
            <Rect x={3} y={4} width={18} height={12} rx={2} {...p} />
            <Line x1={8} y1={20} x2={16} y2={20} {...p} />
            <Line x1={12} y1={16} x2={12} y2={20} {...p} />
          </>
        );
      case "info":
        return (
          <>
            <Circle cx={12} cy={12} r={9.5} {...p} />
            <Line x1={12} y1={11} x2={12} y2={17} {...p} />
            <Circle cx={12} cy={7.5} r={0.6} fill={color} stroke={color} />
          </>
        );
      case "wifiOff":
        return (
          <>
            <Path d="M2 8.5A16 16 0 0 1 8 5.5M12 20h.01M5 12.5a11 11 0 0 1 4-2.5M8.5 16a6 6 0 0 1 7 0M22 8.5a16 16 0 0 0-8-3.5M19 12.5a11 11 0 0 0-3-1.8M3 3l18 18" {...p} />
          </>
        );
      case "download":
        return (
          <>
            <Path d="M12 3v12M7 10l5 5 5-5M4 19h16" {...p} />
          </>
        );
      case "wrench":
        return <Path d="M14.5 6.5a4 4 0 0 0 5 5L21 10l-7-7-1.5 1.5zM13 11 4 20l1 1 9-9" {...p} />;
      case "plus":
        return (
          <>
            <Line x1={12} y1={5} x2={12} y2={19} {...p} />
            <Line x1={5} y1={12} x2={19} y2={12} {...p} />
          </>
        );
      case "minus":
        return <Line x1={5} y1={12} x2={19} y2={12} {...p} />;
      case "zalo":
        return (
          <>
            <Path d="M4 4h16v12H9l-5 4z" {...p} />
            <Line x1={8} y1={9} x2={16} y2={9} {...p} />
            <Line x1={8} y1={12} x2={13} y2={12} {...p} />
          </>
        );
      case "lock":
        return (
          <>
            <Rect x={5} y={10} width={14} height={11} rx={2} {...p} />
            <Path d="M8 10V7a4 4 0 0 1 8 0v3" {...p} />
          </>
        );
      case "logout":
        return (
          <>
            <Path d="M10 4H5v16h5M14 8l5 4-5 4M19 12H9" {...p} />
          </>
        );
      case "textSize":
        return (
          <>
            <Path d="M3 18 8 6l5 12M5 14h6M14 18l3-7 3 7M15 16h4" {...p} />
          </>
        );
    }
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {body()}
    </Svg>
  );
}
