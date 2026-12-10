/** expo-router giả cho test màn: router ghi lại lệnh, tham số đặt bằng setParams */
import { useEffect } from "react";
import { Text } from "react-native";

export const router = { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => true), dismissAll: jest.fn(), dismissTo: jest.fn() };
let params: Record<string, string> = {};
export const setParams = (p: Record<string, string>) => {
  params = p;
};
export const useRouter = () => router;
export const useLocalSearchParams = () => params;
export const Redirect = ({ href }: { href: string }) => <Text testID="redirect">{href}</Text>;
export const Stack = () => null;
export const Tabs = () => null;
export const useFocusEffect = (cb: () => void | (() => void)) => {
  useEffect(() => cb(), [cb]);
};
