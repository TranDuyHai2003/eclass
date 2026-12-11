/** react-native-webview giả: ghi lại props lần dựng cuối để test gọi các hàm (đổi trang, lỗi, lọc liên kết) */
import { forwardRef, useImperativeHandle } from "react";
import { View } from "react-native";

export const last: { props: any } = { props: null };
export const reload = jest.fn();
export const goBack = jest.fn();
export const WebView = forwardRef(function WebView(props: any, ref) {
  last.props = props;
  useImperativeHandle(ref, () => ({ reload, goBack }));
  return <View testID={props.testID ?? "webview"} />;
});
export default WebView;
