import {
  boardSeconds,
  END_CARD_SECONDS,
  SHOT_SECONDS_MAX,
  SHOT_SECONDS_MIN,
  splitVoiceover,
  TAGLINE_WORDS_MAX,
  wordBudget,
} from './board';
import type { ClipQuote } from './models';
import type {
  DirectionPack,
  StoryArchetype,
  StoryBeat,
  StoryBoard,
  StoryBrief,
  StoryIssue,
  StoryProduct,
  StoryShot,
} from './types';
import { STORY_BEATS, STORY_TRANSITIONS } from './types';

/**
 * Prompt assembly. Taste comes from the direction pack; the lines written here
 * are the mechanics the rest of the pipeline depends on, so a pack can't break
 * them.
 */

const object = (properties: Record<string, unknown>) => ({
  additionalProperties: false,
  properties,
  required: Object.keys(properties),
  type: 'object' as const,
});
const text = { type: 'string' };
const list = (items: unknown) => ({ items, type: 'array' });

/** Error code for an answer that did not have the shape asked for, twice. */
export const STORY_BAD_ANSWER = 'STORY_BAD_ANSWER';
/** Error code for a photo of a person, which the brief screen explains. */
export const STORY_PHOTO_SHOWS_FACE = 'STORY_PHOTO_SHOWS_FACE';

export const PRODUCT_SCHEMA = {
  name: 'product_description',
  schema: object({
    category: text,
    look: text,
    name: text,
    showsFace: { type: 'boolean' },
    visibleText: text,
  }),
};

export const BOARD_SCHEMA = {
  name: 'storyboard',
  schema: object({
    logline: text,
    musicId: text,
    musicReason: text,
    shots: list(
      object({
        beat: { enum: [...STORY_BEATS], type: 'string' },
        durationSec: { type: 'number' },
        frame: text,
        motion: text,
        note: text,
        transitionIn: { enum: [...STORY_TRANSITIONS], type: 'string' },
        transitionReason: text,
      }),
    ),
    styleBible: text,
    tagline: text,
    voiceover: text,
  }),
};

export const VERDICT_SCHEMA = {
  name: 'storyboard_review',
  schema: object({
    idea: list({ enum: [0, 1, 2], type: 'integer' }),
    issues: list(
      object({
        contradiction: { type: 'boolean' },
        description: text,
        kind: { enum: ['logic', 'continuity'], type: 'string' },
        severity: { enum: ['major', 'notable', 'minor'], type: 'string' },
        shots: list({ type: 'integer' }),
      }),
    ),
    retelling: text,
  }),
};

export const TAKE_SCHEMA = {
  name: 'take_check',
  schema: object({
    issues: list(text),
    repair: { enum: ['none', 'motion', 'frame', 'model'], type: 'string' },
    revisedText: text,
    usable: { type: 'boolean' },
  }),
};

export const ROUTE_SCHEMA = {
  name: 'shot_routes',
  schema: object({
    routes: list(object({ option: { type: 'integer' }, reason: text, shot: { type: 'integer' } })),
  }),
};

export const describePrompt = (brief: StoryBrief) =>
  `Describe the product in this photo for people who will redraw it from your words and the photo.

name: the product's name. Use the brief if it names it, otherwise what is printed on it, otherwise a plain noun.
category: what kind of product it is, in a few words.
look: shape, proportions, materials, colours, closures and where the label sits. Only what is visible.
visibleText: the exact words legible on the product, or an empty string.
showsFace: true if a real person's face can be recognised in the photo. False for packaging art, drawings and faces turned away.

Brief: ${brief.text.trim() || '(none)'}`;

const shape: Record<StoryBrief['aspectRatio'], string> = {
  '16:9': 'landscape 16:9, watched on a television',
  '1:1': 'square 1:1, watched in a feed',
  '9:16': 'vertical 9:16, watched on a phone',
};

const productLines = (product: StoryProduct) =>
  [
    `Name: ${product.name}`,
    `Category: ${product.category}`,
    `Look: ${product.look}`,
    `Text on it: ${product.visibleText || 'none'}`,
  ].join('\n');

const brandLines = (brief: StoryBrief) => {
  const { brand } = brief;
  if (!brand) return '';
  return [
    `\n## Brand\nName: ${brand.name}`,
    brand.colors.length > 0 ? `Colours: ${brand.colors.join(', ')}` : '',
    brand.notes ? `Notes: ${brand.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');
};

export interface DirectInput {
  archetype: StoryArchetype;
  beats: StoryBeat[];
  brief: StoryBrief;
  pack: DirectionPack;
  product: StoryProduct;
}

export const directPrompt = ({ archetype, beats, brief, pack, product }: DirectInput) => {
  const budget = wordBudget(brief.lengthSec);
  return `## Product
${productLines(product)}
${brandLines(brief)}

## Brief
${brief.text.trim() || 'No brief was given. Find the most convincing thing about this product yourself.'}

## Kind of story: ${archetype.name}
${archetype.description}
${archetype.norms.map((n) => `- ${n}`).join('\n')}

## Shots
Exactly ${beats.length} shots, with these beats in this order:
${beats.map((b, i) => `${i + 1}. ${b}${archetype.beatNotes[b] ? `: ${archetype.beatNotes[b]}` : ''}`).join('\n')}

## Fixed rules
- The picture is ${shape[brief.aspectRatio]}.
- The spot is ${brief.lengthSec}s: the shots add up to ${brief.lengthSec - END_CARD_SECONDS}s, each between ${SHOT_SECONDS_MIN}s and ${SHOT_SECONDS_MAX}s, and a ${END_CARD_SECONDS}s end card is added afterwards. Do not write the end card as a shot.
- voiceover: ${budget.min} to ${budget.max} words in total, plain spoken text with no stage directions.
- tagline: at most ${TAGLINE_WORDS_MAX} words. It goes on the end card.
- Only claim what the brief or the photo supports. No invented numbers, awards, prices, offers, test results, health or safety claims, and no comparison with competitors.
- No on-screen text, captions or logos in any frame, and no other company's product or mark: props such as laptops, phones, cars and clothes are plain and unbranded.
- Nobody speaks to camera and nobody resembles a real, identifiable person.
- note: one sentence to the client on why the shot is there.
- musicId: one of ${pack.music.map((m) => `${m.id} (${m.name})`).join(', ')}.`;
};

export const retryPrompt = (problems: string[]) =>
  `\n\n## Your last storyboard did not pass\nFix every one of these and return the whole storyboard again:\n${problems.map((p) => `- ${p}`).join('\n')}`;

export const revisePrompt = (input: DirectInput, board: StoryBoard, issues: StoryIssue[]) =>
  `${directPrompt(input)}

## Your current storyboard
${JSON.stringify({ ...board, shots: board.shots.map(({ id: _, ...shot }) => shot) })}

## What a viewer tripped over
${issues.map((i) => `- Shot ${i.shots.join(', ') || '?'} (${i.severity} ${i.kind}): ${i.description}`).join('\n')}

Fix these with the smallest change that works. Keep every shot that is not involved word for word, because its picture is already approved.`;

/** `hasPhoto` false for shots the product must stay out of. */
export const framePrompt = (input: {
  board: Pick<StoryBoard, 'styleBible'>;
  correction?: string;
  hasPhoto: boolean;
  hasStyleReference: boolean;
  pack: DirectionPack;
  product?: StoryProduct;
  shot: Pick<StoryShot, 'beat' | 'frame'>;
}) => {
  const { board, correction, hasPhoto, hasStyleReference, pack, product, shot } = input;
  const references: string[] = [];
  if (hasPhoto) {
    references.push(
      `The first reference image is the real product${product ? ` (${product.name}: ${product.look})` : ''}. Keep its shape, proportions, materials, colours and label exactly as they are. Ignore the background of that photo.`,
    );
  }
  if (hasStyleReference) {
    references.push(
      `The ${hasPhoto ? 'second' : 'first'} reference image is another shot of the same commercial. Match its people, clothes, place, light and colour grade, but not its composition.`,
    );
  }
  return [
    shot.frame.trim(),
    `World and look: ${board.styleBible.trim()}`,
    ...references,
    shot.beat === 'problem' ? 'The advertised product is not in this picture.' : '',
    correction ? `Fix this from the previous attempt: ${correction}` : '',
    pack.frame,
  ]
    .filter(Boolean)
    .join('\n\n');
};

export const motionPrompt = (shot: Pick<StoryShot, 'motion'>, pack: Pick<DirectionPack, 'motion'>) =>
  `${shot.motion.trim()}\n\n${pack.motion}`;

export const judgePrompt = (board: StoryBoard, pack: DirectionPack) => {
  const lines = splitVoiceover(board);
  return `The images are the stills of one ad, in order. Each stands for a short clip.
${board.shots.map((s, i) => `Image ${i + 1}: ${s.durationSec}s, voiceover "${lines[i] || '(none)'}"`).join('\n')}
After them comes a ${END_CARD_SECONDS}s end card with the product and the line "${board.tagline}". The ad runs ${boardSeconds(board)}s.

retelling: what happens, in two or three sentences, from the pictures and the words alone.

issues: what a viewer would trip over.
- kind "logic": the story does not add up, or a step is missing.
- kind "continuity": a person, object or place differs between shots, or something inside one picture is impossible.
- severity "major" breaks the ad, "notable" is seen by most viewers, "minor" only by careful ones.
- contradiction: true when two pictures cannot both be right.
- shots: the image numbers involved.
- Leave out anything only the moving clip could settle.

idea: ${pack.ideaChecks.length} scores in this order, 0 no, 1 partly, 2 clearly.
${pack.ideaChecks.map((q, i) => `${i + 1}. ${q}`).join('\n')}`;
};

export const takePrompt = (shot: StoryShot, product?: StoryProduct) =>
  `The images are frames from one generated video clip, in time order. The first image is the approved still the clip had to start from.

Planned picture: ${shot.frame}
Planned motion: ${shot.motion}
${product ? `Product: ${product.name}. ${product.look}` : ''}

usable: false only for something a client would send back: the product changes shape, colour or label; a body or object deforms; the action does not happen or does something else; text or a watermark appears; the picture cuts to another scene. Small differences from the plan are fine.
issues: each problem in one short sentence, empty when usable.
repair: "none" when usable. "motion" when a simpler or clearer motion would fix it, "frame" when the still itself invites the problem, "model" when the plan is fine and the clip just came out badly.
revisedText: for "motion" the full new motion text, for "frame" the full new picture text, otherwise an empty string. Keep the story of the shot the same.`;

export const routePrompt = (
  shots: { quotes: ClipQuote[]; shot: StoryShot }[],
  budgetUsd: number,
) => `Choose a video model for each shot of a commercial. Every clip starts from an approved still.

${shots
  .map(
    ({ quotes, shot }, i) =>
      `Shot ${i + 1} (${shot.beat}, ${shot.durationSec}s): ${shot.motion}\n${quotes
        .map((q, n) => `  option ${n}: ${q.model.name}, $${q.cost.toFixed(2)}. ${q.model.description}`)
        .join('\n')}`,
  )
  .join('\n\n')}

Spend where it shows: faces, hands, fabric, liquids and complex camera moves earn a stronger model. Simple pushes and still-life shots do not. Prefer few different models, so the spot looks like one piece.
The options you choose must add up to $${budgetUsd.toFixed(2)} or less.
reason: a few words.`;
