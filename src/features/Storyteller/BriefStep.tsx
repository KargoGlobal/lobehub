'use client';

import { Flexbox } from '@lobehub/ui';
import { Button, Segmented, Select, Text, TextArea } from '@lobehub/ui/base-ui';
import { ImagePlus } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useBrandKits } from '@/features/BrandKit';
import {
  STORY_ASPECT_RATIOS,
  STORY_LENGTHS,
  type StoryAspectRatio,
  type StoryBrand,
  type StoryLength,
} from '@/libs/storyteller/types';

import Field from './Field';
import ProjectList from './ProjectList';
import { useStoryStore } from './store';
import { styles } from './style';
import { useImageUpload } from './useImageUpload';

const HEX = /^#[\da-f]{6}$/i;
const NO_KIT = 'none';

const BriefStep = memo<{ onOpen: (id: string) => void }>(({ onOpen }) => {
  const { t } = useTranslation('storyteller');
  const actions = useStoryStore((s) => s.actions);
  const brief = useStoryStore((s) => s.project?.brief);
  const failure = useStoryStore((s) => s.errors.describe);
  const { activeKit, kits } = useBrandKits();
  const [kitId, setKitId] = useState(activeKit?.id ?? NO_KIT);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const { upload, uploading } = useImageUpload((photoUrl) => actions.editBrief({ photoUrl }));

  const kit = kits.find((k) => k.id === kitId);
  useEffect(() => {
    const brand: StoryBrand | undefined = kit && {
      colors: kit.colors ?? [],
      logoUrl: kit.logoUrl,
      name: kit.name,
      notes: [kit.toneOfVoice, kit.styleNotes].filter(Boolean).join('\n') || undefined,
    };
    const state = useStoryStore.getState();
    if (!state.project || (!brand && !state.project.brief.brand)) return;
    actions.editBrief({ brand });
    const color = brand?.colors.find((c) => HEX.test(c));
    if (color) actions.editFinish({ endCardColor: color });
  }, [actions, kit]);

  if (!brief) return null;
  const ready = Boolean(brief.photoUrl && brief.text.trim()) && !uploading;

  return (
    <div className={styles.scroll}>
      <Flexbox className={styles.content} gap={32}>
        <Flexbox gap={4}>
          <Text as={'h1'} fontSize={20} weight={600}>
            {t('brief.title')}
          </Text>
          <Text type={'secondary'}>{t('brief.subtitle')}</Text>
        </Flexbox>

        <Flexbox horizontal gap={24} wrap={'wrap'}>
          <Flexbox flex={'1 1 280px'}>
            <Field
              hint={t('brief.photoOptional')}
              label={t('brief.photo')}
              extra={
                brief.photoUrl && (
                  <Button
                    size={'small'}
                    type={'text'}
                    onClick={() => actions.editBrief({ photoUrl: undefined })}
                  >
                    {t('brief.photoRemove')}
                  </Button>
                )
              }
            >
              <button
                aria-label={t('brief.photo')}
                className={styles.photo}
                data-over={over}
                type={'button'}
                onClick={() => picker.current?.click()}
                onDragLeave={() => setOver(false)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(true);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(false);
                  void upload(e.dataTransfer.files[0]);
                }}
              >
                {brief.photoUrl && !uploading ? (
                  <img alt={t('brief.photo')} src={brief.photoUrl} />
                ) : (
                  <>
                    <ImagePlus size={24} />
                    <span>{t(uploading ? 'brief.photoUploading' : 'brief.photoHint')}</span>
                  </>
                )}
              </button>
              <input
                hidden
                accept={'image/png,image/jpeg,image/webp'}
                data-testid={'story-photo'}
                ref={picker}
                type={'file'}
                onChange={(e) => {
                  void upload(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </Field>
          </Flexbox>

          <Flexbox flex={'2 1 360px'} gap={20}>
            <Field label={t('brief.text')}>
              <TextArea
                aria-label={t('brief.text')}
                maxLength={2000}
                placeholder={t('brief.textPlaceholder')}
                rows={5}
                value={brief.text}
                onChange={(e) => actions.editBrief({ text: e.target.value })}
              />
            </Field>
            <Flexbox horizontal gap={24} wrap={'wrap'}>
              <Field label={t('brief.length')}>
                <Segmented
                  options={STORY_LENGTHS.map((s) => ({ label: `${s}s`, value: String(s) }))}
                  value={String(brief.lengthSec)}
                  onChange={(v) => actions.editBrief({ lengthSec: Number(v) as StoryLength })}
                />
              </Field>
              <Field label={t('brief.aspect')}>
                <Segmented
                  options={[...STORY_ASPECT_RATIOS]}
                  value={brief.aspectRatio}
                  onChange={(v) => actions.editBrief({ aspectRatio: v as StoryAspectRatio })}
                />
              </Field>
              {kits.length > 0 && (
                <Field label={t('brief.brandKit')}>
                  <Select
                    style={{ minWidth: 180 }}
                    value={kitId}
                    options={[
                      { label: t('brief.brandKitNone'), value: NO_KIT },
                      ...kits.map((k) => ({ label: k.name, value: k.id })),
                    ]}
                    onChange={(v) => setKitId(String(v))}
                  />
                </Field>
              )}
            </Flexbox>
            {failure && (
              <Text role={'alert'} type={'danger'}>
                {failure}
              </Text>
            )}
            <div>
              <Button disabled={!ready} type={'primary'} onClick={() => void actions.direct()}>
                {t('action.direct')}
              </Button>
            </div>
          </Flexbox>
        </Flexbox>

        <ProjectList onOpen={onOpen} />
      </Flexbox>
    </div>
  );
});

BriefStep.displayName = 'StorytellerBrief';

export default BriefStep;
