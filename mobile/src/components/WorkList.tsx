/**
 * Danh sách bài (dùng ở Điểm số và Bài tập). Hiệu năng: chỉ vẽ `step` bài đầu, bấm "Xem thêm" mới vẽ tiếp —
 * con có cả trăm bài thì trang vẫn mở tức thì và không phải lướt dài.
 */
import { memo, useState } from "react";
import { View } from "react-native";
import { Button, Divider } from "@/ui";
import { WorkRow } from "@/components/WorkRow";
import type { WorkItem } from "@/lib/work";

export const WorkList = memo(function WorkList({ items, serverTime, onOpen, step = 8, testID }: { items: WorkItem[]; serverTime: string; onOpen: (w: WorkItem) => void; step?: number; testID?: string }) {
  const [limit, setLimit] = useState(step);
  const shown = items.length > limit ? items.slice(0, limit) : items;
  const rest = items.length - shown.length;
  return (
    <View testID={testID}>
      {shown.map((w, i) => (
        <View key={w.key}>
          {i > 0 ? <Divider /> : null}
          <WorkRow item={w} serverTime={serverTime} onPress={onOpen} />
        </View>
      ))}
      {rest > 0 ? <Button title={`Xem thêm ${Math.min(rest, step)} bài (còn ${rest})`} kind="ghost" small icon="chevronDown" onPress={() => setLimit((n) => n + step)} testID="work-more" /> : null}
    </View>
  );
});
