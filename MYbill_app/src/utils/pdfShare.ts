import { Alert, Linking } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export async function printPdfHtml(options: {
  html: string;
  width?: number;
  height?: number;
  onBeforePrint?: () => Promise<void>;
}): Promise<void> {
  if (options.onBeforePrint) {
    await options.onBeforePrint();
  }
  await Print.printAsync({
    html: options.html,
    width: options.width ?? 595,
    height: options.height ?? 842,
  });
}

export async function sharePdfFile(options: {
  html: string;
  width?: number;
  height?: number;
  dialogTitle: string;
  fallbackWhatsAppUrl?: string;
  onBeforeShare?: () => Promise<void>;
  onErrorDismiss?: () => void;
}): Promise<void> {
  const width = options.width ?? 595;
  const height = options.height ?? 842;
  try {
    const { uri } = await Print.printToFileAsync({
      html: options.html,
      width,
      height,
    });
    if (!(await Sharing.isAvailableAsync())) {
      throw new Error('Sharing is not available on this device');
    }
    if (options.onBeforeShare) {
      await options.onBeforeShare();
    }
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: options.dialogTitle,
    });
  } catch (err) {
    options.onErrorDismiss?.();
    const msg = err instanceof Error ? err.message : 'Unable to export PDF';
    Alert.alert('PDF Share Error', msg, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Save / Print PDF',
        onPress: () => {
          void Print.printAsync({ html: options.html, width, height }).catch(() => undefined);
        },
      },
      ...(options.fallbackWhatsAppUrl
        ? [
            {
              text: 'Share Text on WhatsApp',
              onPress: () => {
                void Linking.openURL(options.fallbackWhatsAppUrl!).catch(() => {
                  Alert.alert('WhatsApp Unavailable', 'Could not open WhatsApp on this device.');
                });
              },
            },
          ]
        : []),
    ]);
  }
}
