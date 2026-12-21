'use client';

import { Flexbox } from '@lobehub/ui';
import { ActionIcon, Segmented, Slider } from '@lobehub/ui/base-ui';
import { Pause, Play } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSingleton } from '@/hooks/useSingleton';
import { TRANSITION_SECONDS, VOICE_LEAD_IN } from '@/libs/storyteller';
import type { StoryAspectRatio } from '@/libs/storyteller/types';

import { CANVAS, LOGO_BOX, renderText, type TextOverlay } from '../overlays';
import { useStoryStore } from '../store';
import { endCardKey, selectedTake, shotState, voiceKey } from '../store/plan';
import { styles } from '../style';
import { useSpotLayout } from './useSpot';

const MUSIC_UNDER_VOICE = 0.18;
const MUSIC_ALONE = 0.5;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const Overlay = ({ overlay }: { overlay?: TextOverlay }) =>
  overlay ? (
    <img
      alt={''}
      src={overlay.src}
      style={{ insetBlockStart: `${overlay.y * 100}%`, insetInlineStart: 0, width: '100%' }}
    />
  ) : null;

/** How much of a layer shows at `t`: fades in over the blend, then stays until covered. */
const opacityAt = (t: number, start: number, blend: number) => {
  if (t < start) return 0;
  return blend > 0 ? Math.min(1, (t - start) / blend) : 1;
};

const boxFor = (ratio: StoryAspectRatio) => {
  const { height, width } = CANVAS[ratio];
  // As large as fits the area in both directions, whatever the shape.
  return {
    aspectRatio: `${width} / ${height}`,
    width: `min(100cqw, ${(width / height) * 100}cqh)`,
  };
};

const Preview = memo(() => {
  const { t } = useTranslation('storyteller');
  const project = useStoryStore((s) => s.project)!;
  const selectedId = useStoryStore((s) => s.selectedShotId);
  const { captions, timeline, voice } = useSpotLayout();
  const { audio, brief, finish } = project;
  const board = project.board!;

  const [view, setView] = useState<'final' | 'live'>('live');
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const voiceRef = useRef<HTMLAudioElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const videos = useSingleton(() => new Map<string, HTMLVideoElement>());
  const now = useRef(0);

  const hasVoice = Boolean(audio.voiceUrl && audio.voiceFor === voiceKey(project));
  const { endCard, totalSeconds } = timeline;

  useEffect(() => setView(project.finalUrl ? 'final' : 'live'), [project.finalUrl]);

  /** Puts every track at the clock's position; nudges only when it has drifted. */
  const sync = useCallback(
    (at: number, run: boolean, tolerance = 0.25) => {
      const place = (
        el: HTMLMediaElement | null | undefined,
        position: number,
        active: boolean,
        rate = 1,
      ) => {
        if (!el) return;
        const inside =
          active && position >= 0 && (Number.isNaN(el.duration) || position < el.duration);
        if (!inside || !run) {
          if (!el.paused) el.pause();
          if (!run && inside && Math.abs(el.currentTime - position) > 0.04) {
            el.currentTime = position;
          }
          return;
        }
        el.playbackRate = rate;
        if (Math.abs(el.currentTime - position) > tolerance) el.currentTime = position;
        if (el.paused) el.play().catch(() => undefined);
      };
      place(voiceRef.current, (at - VOICE_LEAD_IN) * voice.tempo, hasVoice, voice.tempo);
      place(musicRef.current, at, Boolean(audio.musicUrl));
      if (musicRef.current) musicRef.current.volume = hasVoice ? MUSIC_UNDER_VOICE : MUSIC_ALONE;
      for (const shot of timeline.shots) {
        const position = at - shot.start;
        place(videos.get(shot.id), position, position < shot.clipSeconds);
      }
    },
    [audio.musicUrl, hasVoice, timeline.shots, voice.tempo, videos],
  );

  const seek = useCallback(
    (at: number) => {
      now.current = at;
      setTime(at);
      sync(at, playing, 0);
    },
    [playing, sync],
  );

  useEffect(() => {
    if (!playing) {
      sync(now.current, false);
      return;
    }
    let frame = 0;
    let last = performance.now();
    const tick = (stamp: number) => {
      now.current += (stamp - last) / 1000;
      last = stamp;
      if (now.current >= totalSeconds) {
        now.current = 0;
        setTime(0);
        setPlaying(false);
        return;
      }
      sync(now.current, true);
      setTime(now.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, sync, totalSeconds]);

  // Choosing a shot in the strip or the inspector shows it, just past its blend.
  useEffect(() => {
    const shot = timeline.shots.find((s) => s.id === selectedId);
    if (shot && !playing) seek(shot.start + shot.transitionSeconds);
    // Only a new selection moves the playhead, not every edit to the timeline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const cue = captions.find((c) => time >= c.start && time < c.end);
  const cardOpacity = opacityAt(time, endCard.start, endCard.transitionSeconds);
  const cardImage = finish.endCardFor === endCardKey(project) ? finish.endCardUrl : undefined;

  return (
    <>
      <div className={styles.stageArea}>
        <div className={styles.stage} data-testid={'story-stage'} style={boxFor(brief.aspectRatio)}>
          {view === 'final' && project.finalUrl ? (
            <video controls className={styles.media} src={project.finalUrl} />
          ) : (
            <>
              {board.shots.map((shot, i) => {
                const slot = timeline.shots[i];
                const state = shotState(project, shot.id);
                const take = selectedTake(state);
                const near = time > slot.start - 2 && time < slot.start + slot.clipSeconds + 0.1;
                const visible = time >= slot.start && time < slot.start + slot.clipSeconds;
                const viaBlack = shot.transitionIn === 'dip-to-black' && i > 0;
                const progress = opacityAt(time, slot.start, slot.transitionSeconds);
                return (
                  <div
                    key={shot.id}
                    style={{
                      inset: 0,
                      opacity: visible ? (viaBlack ? 1 : progress) : 0,
                    }}
                  >
                    {take?.url ? (
                      near && (
                        <video
                          muted
                          playsInline
                          className={styles.media}
                          poster={state.frameUrl}
                          preload={'auto'}
                          src={take.url}
                          ref={(el) => {
                            if (el) videos.set(shot.id, el);
                            else videos.delete(shot.id);
                          }}
                          style={{
                            opacity: viaBlack ? Math.max(0, progress * 2 - 1) : 1,
                          }}
                        />
                      )
                    ) : state.frameUrl ? (
                      <img
                        alt={shot.frame}
                        className={styles.media}
                        src={state.frameUrl}
                        style={{ opacity: viaBlack ? Math.max(0, progress * 2 - 1) : 1 }}
                      />
                    ) : (
                      <Flexbox
                        align={'center'}
                        height={'100%'}
                        justify={'center'}
                        style={{ color: '#fff' }}
                      >
                        {t('preview.noFrame')}
                      </Flexbox>
                    )}
                  </div>
                );
              })}
              {cardOpacity > 0 && (
                <div style={{ background: finish.endCardColor, inset: 0, opacity: cardOpacity }}>
                  {cardImage && <img alt={''} className={styles.media} src={cardImage} />}
                </div>
              )}
              {time < endCard.start && (
                <Overlay overlay={renderText(finish.message, 'message', brief.aspectRatio)} />
              )}
              {cue && <Overlay overlay={renderText(cue.text, 'caption', brief.aspectRatio)} />}
              {time >= endCard.start + TRANSITION_SECONDS - 0.1 && (
                <>
                  <Overlay
                    overlay={renderText(
                      board.tagline,
                      'tagline',
                      brief.aspectRatio,
                      finish.endCardColor,
                    )}
                  />
                  {finish.showLogo && brief.brand?.logoUrl && (
                    <img
                      alt={brief.brand.name}
                      src={brief.brand.logoUrl}
                      style={{
                        height: `${LOGO_BOX.height * 100}%`,
                        insetBlockStart: `${LOGO_BOX.y * 100}%`,
                        insetInlineStart: `${LOGO_BOX.x * 100}%`,
                        objectFit: 'contain',
                        objectPosition: 'top',
                        width: `${LOGO_BOX.width * 100}%`,
                      }}
                    />
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
      {hasVoice && <audio preload={'auto'} ref={voiceRef} src={audio.voiceUrl} />}
      {audio.musicUrl && <audio preload={'auto'} ref={musicRef} src={audio.musicUrl} />}
      <Flexbox horizontal align={'center'} gap={12} style={{ minHeight: 32 }}>
        {view === 'live' && (
          <>
            <ActionIcon
              icon={playing ? Pause : Play}
              title={t(playing ? 'preview.pause' : 'preview.play')}
              onClick={() => setPlaying(!playing)}
            />
            <Slider
              aria-label={t('preview.position')}
              max={totalSeconds}
              min={0}
              step={0.1}
              style={{ flex: 1 }}
              value={Math.min(time, totalSeconds)}
              onChange={(v) => seek(Number(v))}
            />
            <span className={styles.label} style={{ fontVariantNumeric: 'tabular-nums' }}>
              {clock(time)} / {clock(totalSeconds)}
            </span>
          </>
        )}
        {project.finalUrl && (
          <>
            {view === 'final' && <Flexbox flex={1} />}
            <Segmented
              size={'small'}
              value={view}
              options={[
                { label: t('preview.live'), value: 'live' },
                { label: t('preview.final'), value: 'final' },
              ]}
              onChange={(v) => {
                setPlaying(false);
                setView(v as 'final' | 'live');
              }}
            />
          </>
        )}
      </Flexbox>
    </>
  );
});

Preview.displayName = 'StorytellerPreview';

export default Preview;
