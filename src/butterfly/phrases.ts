/**
 * The phrase library. Every word instance in the butterfly points at one of these.
 * Phrases repeat across the 12,000 instances. The library itself is curated, not generated.
 *
 * Mood tags:  f = first butterflies · l = falling in love · s = still choosing you
 *             m = missing you · v = forever
 */
export type Mood = 'first' | 'falling' | 'still' | 'missing' | 'forever';

export interface Phrase {
  text: string;
  moods: string; // letters from "flsmv"
}

const P = (text: string, moods = 'flsmv'): Phrase => ({ text, moods });

export const PHRASES: Phrase[] = [
  // the heart of the library
  P('the way you look at me', 'fls'),
  P('your voice'),
  P('your smile'),
  P('our first kiss', 'fl'),
  P('the way you say my name'),
  P('the first time we met', 'flv'),
  P('feeling safe with you', 'lsv'),
  P('the little things'),
  P('your laugh'),
  P('coming home', 'smv'),
  P('your heartbeat', 'lsv'),
  P('the way you hold my hand'),
  P('butterflies'),
  P('forever', 'sv'),
  P('my favorite person'),
  P('in every universe', 'lsv'),
  P('you feel like home', 'lsmv'),
  P('all the little moments'),
  P('still choosing you', 'sv'),
  P('the warmth of your hands'),
  P('everything about you'),
  P('my favorite hello'),
  P('the moments in between', 'lsv'),
  P('the way time stops', 'fl'),
  P('the way you make me feel'),
  P('you and me'),

  // first butterflies
  P('when you said hi', 'f'),
  P('reading your texts twice', 'f'),
  P('hoping it was you', 'fm'),
  P('that first look', 'f'),
  P('your name on my screen', 'fm'),
  P('pretending not to stare', 'f'),
  P('staying up too late talking', 'fl'),
  P('the way you said goodnight', 'fm'),
  P('a little crush', 'f'),
  P('did you feel that too', 'f'),
  P('the first song you sent me', 'fm'),
  P('when our hands almost touched', 'f'),
  P('replaying every word', 'fm'),
  P('that look across the room', 'f'),
  P('trying to sound casual', 'f'),
  P('you, unexpectedly', 'fl'),
  P('i kept the coffee receipt', 'f'),
  P('nervous in the best way', 'f'),
  P('the second date', 'f'),
  P('i couldn\'t stop smiling', 'fl'),
  P('a feeling i couldn\'t explain', 'fl'),
  P('checking my phone again', 'fm'),

  // falling in love
  P('slowly, then all at once', 'l'),
  P('i didn\'t plan for you', 'fl'),
  P('the way you listen', 'ls'),
  P('your sleepy voice', 'lsm'),
  P('dancing in the kitchen', 'ls'),
  P('your hand finding mine', 'lsv'),
  P('rain on the window, you beside me', 'ls'),
  P('how ordinary moments feel special with you', 'ls'),
  P('the little things you don\'t notice', 'ls'),
  P('your hoodie on me', 'lm'),
  P('the sound of your keys at the door', 's'),
  P('the way you remember things', 'ls'),
  P('long drives with you', 'ls'),
  P('you make the quiet feel warm', 'ls'),
  P('when you look at me like that', 'fl'),
  P('the way you get excited', 'ls'),
  P('sunday mornings', 'ls'),
  P('your coffee order', 'lsm'),
  P('your handwriting', 'lm'),
  P('forehead kisses', 'ls'),
  P('you make me brave', 'lsv'),
  P('losing track of time with you', 'fl'),
  P('our inside jokes', 'ls'),
  P('you, in the passenger seat', 'ls'),
  P('the softest kind of love', 'lv'),
  P('slow dancing to nothing', 'lv'),
  P('my heart knows your footsteps', 'ls'),
  P('i\'d follow you anywhere', 'lv'),
  P('you changed my favorite song', 'fl'),
  P('falling for you', 'fl'),
  P('every little thing became a reason', 'l'),
  P('golden hour with you', 'ls'),
  P('the way you laugh at your own jokes', 'ls'),
  P('i memorised your smile', 'flm'),

  // still choosing you
  P('i\'d choose you again', 'sv'),
  P('every single day', 'sv'),
  P('after all this time', 'sv'),
  P('on the hard days too', 'sv'),
  P('we grew together', 'sv'),
  P('the life we\'re building', 'sv'),
  P('our tiny routines', 's'),
  P('you still make me nervous', 'fs'),
  P('you\'re my safe place', 'smv'),
  P('the way you show up', 's'),
  P('growing old with you', 'sv'),
  P('your side of the bed', 'sm'),
  P('the little notes', 's'),
  P('thank you for staying', 'sv'),
  P('you\'re still my favorite', 's'),
  P('i still get butterflies', 's'),
  P('even on ordinary tuesdays', 's'),
  P('the way we fit', 'lsv'),
  P('making coffee for two', 's'),
  P('we made it', 'sv'),
  P('home is wherever you are', 'smv'),
  P('ten thousand mornings', 'sv'),

  // missing you
  P('missing you', 'm'),
  P('counting down the days', 'm'),
  P('same moon, different sky', 'm'),
  P('your voice on the phone', 'm'),
  P('falling asleep on call', 'm'),
  P('distance means nothing', 'mv'),
  P('wish you were here', 'm'),
  P('i saved your voice notes', 'm'),
  P('come home soon', 'm'),
  P('still thinking of you', 'fm'),
  P('the miles between us', 'm'),
  P('i keep your hoodie close', 'm'),
  P('until i see you again', 'm'),
  P('different time zones, same feeling', 'm'),
  P('the airport hug', 'm'),
  P('every goodbye is temporary', 'mv'),

  // forever
  P('in this life and the next', 'v'),
  P('always you', 'sv'),
  P('till the stars burn out', 'v'),
  P('my person', 'lsv'),
  P('my always', 'v'),
  P('a lifetime with you', 'v'),
  P('endlessly yours', 'v'),
  P('no matter what', 'sv'),
  P('it was always you', 'lsv'),
  P('i\'d find you in every lifetime', 'v'),
  P('yours, always', 'mv'),
  P('for all our tomorrows', 'v'),
  P('old and grey, still us', 'sv'),
  P('you give me butterflies'),
  P('some feelings can only be coded'),

  // the quiet, general ones
  P('the way you say good morning', 'ls'),
  P('your eyes'),
  P('your hands'),
  P('your kindness', 'lsv'),
  P('how you make me laugh'),
  P('you get me', 'lsv'),
  P('my heart is yours', 'lv'),
  P('soft mornings', 'ls'),
  P('you light up the room', 'fl'),
  P('i feel it everywhere', 'lv'),
  P('this feeling', 'fl'),
  P('your arms around me', 'lsm'),
  P('the way you exist', 'lv'),
  P('right person, right time', 'lv'),
  P('you make it easy', 'ls'),
  P('quiet love', 'sv'),
  P('my favorite place is next to you', 'lsm'),
  P('heart in my throat', 'f'),
];

/** Short single words used on the body and antennae, where space is narrow. */
export const SHORT_WORDS: string[] = [
  'love', 'you', 'us', 'always', 'yours', 'home', 'forever', 'heart', 'safe', 'warm',
  'stay', 'hold me', 'kiss', 'dream', 'gentle', 'soft', 'glow', 'mine', 'breathe', 'we',
];

export const MOOD_LETTER: Record<Mood, string> = {
  first: 'f',
  falling: 'l',
  still: 's',
  missing: 'm',
  forever: 'v',
};

export const MOOD_LABEL: Record<Mood, string> = {
  first: 'first butterflies',
  falling: 'falling in love',
  still: 'still choosing you',
  missing: 'missing you',
  forever: 'forever',
};

/** Phrase indices that fit a mood (the whole library when mood is null). */
export function phrasePool(mood: Mood | null): number[] {
  const out: number[] = [];
  PHRASES.forEach((p, i) => {
    if (!mood || p.moods.includes(MOOD_LETTER[mood])) out.push(i);
  });
  return out;
}
