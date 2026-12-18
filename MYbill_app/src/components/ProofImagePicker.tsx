import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { Camera, Image as ImageIcon, Trash2, X } from 'lucide-react-native';
import { apiFetch } from '../api/client';
import { theme } from '../theme';

export interface CompressedMobilePhoto {
  uri: string;
  dataUrl: string;
  sizeKb: number;
}

export function needsMobilePaymentProof(mode?: string): boolean {
  return mode === 'BANK_TRANSFER' || mode === 'CHEQUE';
}

export async function uploadMobileProofPhoto(
  photo: CompressedMobilePhoto | null
): Promise<{ url: string; publicId: string }> {
  if (!photo) return { url: '', publicId: '' };
  const uploaded = await apiFetch<{ url: string; publicId: string }>(
    '/api/uploads/bill-image',
    {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl: photo.dataUrl }),
    }
  );
  return { url: uploaded.url, publicId: uploaded.publicId };
}

interface PickerProps {
  value: CompressedMobilePhoto | null;
  onChange: (next: CompressedMobilePhoto | null) => void;
  label?: string;
}

export function ProofImagePicker({
  value,
  onChange,
  label = 'Payment / Cheque Proof (Optional • Compressed)',
}: PickerProps) {
  const [compressing, setCompressing] = useState(false);

  async function pickPhoto(useCamera: boolean) {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Camera Permission', 'Allow camera access to capture photos.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Gallery Permission', 'Allow photo library access to pick photos.');
          return;
        }
      }

      const picked = useCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });

      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setCompressing(true);
      const actions =
        asset.width && asset.width > 1400 ? [{ resize: { width: 1400 } }] : [];
      const manipulated = await manipulateAsync(asset.uri, actions, {
        compress: 0.7,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (!manipulated.base64) {
        throw new Error('Unable to compress selected image.');
      }
      const sizeKb = Math.max(1, Math.round((manipulated.base64.length * 3) / 4 / 1024));
      onChange({
        uri: manipulated.uri,
        dataUrl: `data:image/jpeg;base64,${manipulated.base64}`,
        sizeKb,
      });
    } catch (err) {
      Alert.alert('Photo Error', err instanceof Error ? err.message : 'Unable to attach photo');
    } finally {
      setCompressing(false);
    }
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.btnRow}>
        <TouchableOpacity
          onPress={() => void pickPhoto(true)}
          disabled={compressing}
          style={styles.photoBtn}
        >
          <Camera size={14} color={theme.colors.primary} />
          <Text style={styles.photoBtnText}>Camera</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => void pickPhoto(false)}
          disabled={compressing}
          style={styles.photoBtn}
        >
          <ImageIcon size={14} color={theme.colors.primary} />
          <Text style={styles.photoBtnText}>Gallery</Text>
        </TouchableOpacity>
        {compressing && <ActivityIndicator size="small" color={theme.colors.primary} />}
      </View>

      {value && (
        <View style={styles.previewRow}>
          <Image source={{ uri: value.uri }} style={styles.thumb} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>Image Ready (Cloudinary)</Text>
            <Text style={styles.infoSub}>Compressed: ~{value.sizeKb} KB</Text>
          </View>
          <TouchableOpacity onPress={() => onChange(null)} style={{ padding: 6 }}>
            <Trash2 size={16} color={theme.colors.danger} />
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

export function ProofPhotoModal({
  photo,
  onClose,
}: {
  photo: { url: string; title: string } | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  if (!photo) return null;
  return (
    <Modal visible={Boolean(photo)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 16) }]}>
        <View style={styles.modalCard}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              {photo.title}
            </Text>
            <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
              <X size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <Image source={{ uri: photo.url }} style={styles.fullImg} resizeMode="contain" />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 10 },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginBottom: 6 },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.primarySoft,
  },
  photoBtnText: { fontSize: 12, fontWeight: '800', color: theme.colors.primary },
  previewRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10,
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  thumb: { width: 48, height: 48, borderRadius: 6, backgroundColor: '#e5e7eb' },
  infoTitle: { fontSize: 12, fontWeight: '800', color: theme.colors.text },
  infoSub: { fontSize: 11, fontWeight: '700', color: theme.colors.success },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
  },
  modalHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  modalTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: theme.colors.text },
  fullImg: { width: '100%', height: 340, borderRadius: 10, backgroundColor: '#f3f4f6' },
});
