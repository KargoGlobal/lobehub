import { toast } from '@lobehub/ui/base-ui';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useFileStore } from '@/store/file';

import { fileUrl } from './store/actions';

/** Uploads one picture and hands back a link that does not expire. */
export const useImageUpload = (onDone: (url: string) => void) => {
  const { t } = useTranslation('storyteller');
  const uploadWithProgress = useFileStore((s) => s.uploadWithProgress);
  const [uploading, setUploading] = useState(false);

  const upload = useCallback(
    async (file?: File | null) => {
      if (!file?.type.startsWith('image/')) return;
      setUploading(true);
      try {
        const result = await uploadWithProgress({
          file,
          onStatusUpdate: () => {},
          skipCheckFileType: true,
        });
        if (!result?.id) throw new Error('No file id');
        onDone(fileUrl(result.id));
      } catch (error) {
        console.error('[storyteller] upload failed:', error);
        toast.error(t('error.upload'));
      } finally {
        setUploading(false);
      }
    },
    [onDone, t, uploadWithProgress],
  );

  return { upload, uploading };
};
