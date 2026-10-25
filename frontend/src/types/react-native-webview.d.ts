import { Component } from 'react';
import type { WebViewProps } from 'react-native-webview';

declare module 'react-native-webview' {
  export class WebView<P = Record<string, unknown>> extends Component<WebViewProps & P> {
    goBack: () => void;
    goForward: () => void;
    reload: () => void;
    stopLoading(): void;
    injectJavaScript: (script: string) => void;
    requestFocus: () => void;
    postMessage: (message: string) => void;
    clearFormData?: () => void;
    clearCache: (includeDiskFiles: boolean) => void;
    clearHistory?: () => void;
  }
}
