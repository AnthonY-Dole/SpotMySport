import { forwardRef, useCallback, useImperativeHandle, useRef } from 'react';
import type { ComponentType, RefAttributes } from 'react';
import { StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import WebViewBase from 'react-native-webview';
import type { WebViewMessageEvent, WebViewProps } from 'react-native-webview';

import { MAP_HTML } from '@/features/map/map-html.generated';
import { parseMapMessage, serializeRnMessage } from '@/features/map/bridge';
import type { MapToRnMessage, RnToMapMessage } from '@/features/map/bridge';

// react-native-webview 14 defaults its generic ref param to undefined, so
// WebViewProps & undefined collapses to never under TypeScript 6.
const WebView = WebViewBase as unknown as ComponentType<
  WebViewProps & RefAttributes<{ postMessage(message: string): void }>
>;

export type MapHandle = {
  send(message: RnToMapMessage): void;
};

type MapWebViewProps = {
  onMessage: (message: MapToRnMessage) => void;
  style?: StyleProp<ViewStyle>;
};

export const MapWebView = forwardRef<MapHandle, MapWebViewProps>(function MapWebView(
  { onMessage, style },
  ref,
) {
  const webViewRef = useRef<{ postMessage(message: string): void }>(null);

  useImperativeHandle(
    ref,
    () => ({
      send(message: RnToMapMessage) {
        webViewRef.current?.postMessage(serializeRnMessage(message));
      },
    }),
    [],
  );

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      const parsed = parseMapMessage(event.nativeEvent.data);
      if (parsed) {
        onMessage(parsed);
      }
    },
    [onMessage],
  );

  return (
    <WebView
      ref={webViewRef}
      testID="map-webview"
      source={{ html: MAP_HTML }}
      originWhitelist={['*']}
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
      onMessage={handleMessage}
      style={[styles.webview, style]}
    />
  );
});

const styles = StyleSheet.create({
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
