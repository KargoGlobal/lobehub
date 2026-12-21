import type { DirectionPack } from './types';

/** Generic house style. Deployments can replace it at runtime with their own pack. */
export const DEFAULT_DIRECTION_PACK: DirectionPack = {
  archetypes: [
    {
      beatNotes: {
        demo: 'A new angle, material, use or detail each time. Never repeat a view.',
        payoff: 'The most desirable picture of the product in the whole spot.',
        reveal: 'The product arrives. Give it an entrance worth watching.',
      },
      beats: ['reveal', 'demo', 'demo', 'demo', 'payoff'],
      beatsShort: ['reveal', 'demo', 'demo', 'payoff'],
      description: 'The product carries every shot: form, material, detail, use.',
      id: 'product-hero',
      name: 'Product hero',
      norms: [
        'The product is clearly in frame in every shot.',
        'Change scale between neighbouring shots: wide, close, macro.',
        'People appear as hands or silhouettes at most.',
      ],
    },
    {
      beatNotes: {
        context: 'A specific person in a specific place, before the product matters.',
        demo: 'The person uses the product the way a real owner would.',
        hook: 'Start inside a moment that is already happening.',
        payoff: 'The same person, visibly better off, product nearby.',
        reveal: 'The product enters because the story needs it.',
      },
      beats: ['hook', 'context', 'reveal', 'demo', 'payoff'],
      beatsShort: ['hook', 'reveal', 'demo', 'payoff'],
      description: 'A small moment from someone’s day that the product makes better.',
      id: 'everyday-moment',
      name: 'Everyday moment',
      norms: [
        'One main character, the same in every shot: age, hair and clothes stay put.',
        'One place, or places a few steps apart.',
      ],
    },
    {
      beatNotes: {
        demo: 'The product at work on that exact problem.',
        payoff: 'The opening situation again, now going right.',
        problem: 'Show the trouble as an action, not as a sad face.',
        proof: 'Something the viewer can see change with their own eyes.',
        reveal: 'The turn. The product appears as the answer.',
      },
      beats: ['problem', 'reveal', 'demo', 'proof', 'payoff'],
      beatsShort: ['problem', 'reveal', 'demo', 'payoff'],
      description: 'Something goes wrong, the product puts it right, and you see it happen.',
      id: 'problem-solved',
      name: 'Problem solved',
      norms: [
        'The product stays out of the problem shot.',
        'The payoff returns to the place and framing of the problem.',
        'Never show a result before the action that causes it.',
      ],
    },
    {
      beatNotes: {
        context: 'Another facet of the same world. A new picture, the same people.',
        hook: 'The image people will remember.',
        payoff: 'The feeling the spot promises, with the product as part of it.',
        reveal: 'The product, quietly and beautifully part of the scene.',
      },
      beats: ['hook', 'context', 'context', 'reveal', 'payoff'],
      beatsShort: ['hook', 'context', 'reveal', 'payoff'],
      description: 'Mood first. A world people want to be in, and the product belongs there.',
      id: 'mood-piece',
      name: 'Mood piece',
      norms: [
        'One visual thread, such as a colour, a gesture or the weather, links every shot.',
        'The product appears late but gets a proper shot of its own.',
      ],
    },
  ],
  director: `You direct short commercials for television and online video. You get one product photo, a description of it and a brief, and you hand back a storyboard that can be shot.

Decide on one thing the spot says, and cut everything that does not serve it. Put it in the logline as a plain sentence.

Build one world and stay in it. The style bible names the place, time of day, light, lens character, palette and grade, and describes any person precisely enough (age, build, hair, clothes) to draw them the same way twice. Repeat the parts that matter in every frame description, because each frame is drawn on its own.

Each frame is the first instant of a shot: say what is in it, where, how close the camera is and what the light does. Each motion is what happens next in a few seconds: one main action and one camera move, both physically simple. Hands touching small parts, crowds, mirrors, liquids changing hands and readable screens tend to go wrong, so avoid them unless the idea depends on one.

Neighbouring shots should differ in size or angle, and the viewer should understand the step from one to the next without help. Cut by default. Use a crossfade for time passing and a dip to black for one hard change at most, and give the reason.

The voiceover is one continuous read in a natural speaking voice. It adds what the pictures cannot show instead of describing them. Short sentences. End on the product name or the thought behind the tagline.`,
  frame: `Photographic, like a still from a finished commercial. Natural skin, believable materials, correct anatomy and plausible scale. One clear subject. Leave quiet space near the bottom edge for captions. No added text, captions, logos, borders or watermarks. Apart from the product itself, everything in the picture is plain and unbranded, laptops and phones included.`,
  id: 'generic',
  ideaChecks: [
    'Is there an idea here that a competitor could not run unchanged?',
    'Do pictures and voiceover do different jobs that add up?',
    'Can you see what the viewer gets out of the product?',
    'Would the story fall apart if the product were removed?',
    'Does it make you feel something specific?',
    'Is there a real character, incident or place to remember?',
  ],
  judge: `You are a first-time viewer of an ad, and an attentive one. You only know what the stills and the voiceover give you. Report what a viewer would trip over, and point to the evidence. Do not suggest improvements and do not invent problems: a clean storyboard has an empty list.`,
  motion: `Live-action footage with natural physics and steady exposure. The product keeps its exact shape, colours and label for the whole shot. No cuts, no added text, no morphing.`,
  music: [
    {
      id: 'warm-acoustic',
      name: 'Warm acoustic',
      prompt:
        'Warm instrumental acoustic guitar and soft piano, gentle percussion, hopeful, unhurried, for a television commercial.',
    },
    {
      id: 'bright-pop',
      name: 'Bright pop',
      prompt:
        'Bright instrumental pop with claps, plucky synths and bouncy bass, upbeat and friendly, for a television commercial.',
    },
    {
      id: 'modern-minimal',
      name: 'Modern minimal',
      prompt:
        'Minimal modern electronic instrumental, clean pulses, soft bass and airy texture, confident, for a technology commercial.',
    },
    {
      id: 'cinematic-build',
      name: 'Cinematic build',
      prompt:
        'Cinematic instrumental, strings and piano building gradually to a satisfying resolve, for a television commercial.',
    },
    {
      id: 'late-night-groove',
      name: 'Late night groove',
      prompt:
        'Laid-back instrumental groove, electric piano, round bass and brushed drums, stylish and relaxed, for a commercial.',
    },
    {
      id: 'driving-energy',
      name: 'Driving energy',
      prompt:
        'Driving instrumental with punchy drums, gritty bass and guitar accents, athletic and determined, for a commercial.',
    },
  ],
  name: 'Studio default',
};
