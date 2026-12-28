import type { DinerId, PeelResult } from '../engine/types.ts';

export type DinerMood =
  | 'waiting'
  | 'impressed'
  | 'happy'
  | 'judging'
  | 'laughing'
  | 'horrified'
  | 'crunch';

export interface DinerProfile {
  id: DinerId;
  name: string;
  roleLabel: string;
  skinColor: string;
  hairColor: string;
  shirtColor: string;
}

export const DINERS: Record<DinerId, DinerProfile> = {
  nanay: {
    id: 'nanay',
    name: 'Mama',
    roleLabel: 'NANAY',
    skinColor: '#E8B894',
    hairColor: '#2B211A',
    shirtColor: '#C85A53',
  },
  tatay: {
    id: 'tatay',
    name: 'Papa',
    roleLabel: 'TATAY',
    skinColor: '#D9A47C',
    hairColor: '#3A322E',
    shirtColor: '#486C86',
  },
  bunso: {
    id: 'bunso',
    name: 'Bunso',
    roleLabel: 'SIBLING',
    skinColor: '#EFC29E',
    hairColor: '#2B211A',
    shirtColor: '#4E9A47',
  },
};

export const DINER_LIST: readonly DinerProfile[] = [
  DINERS.nanay,
  DINERS.tatay,
  DINERS.bunso,
];

export function pickRandomDiner(exclude?: DinerId): DinerId {
  const pool = exclude
    ? DINER_LIST.filter((d) => d.id !== exclude)
    : DINER_LIST;
  return pool[Math.floor(Math.random() * pool.length)].id;
}

export interface DinerVerdictReaction {
  mood: DinerMood;
  quote: string;
  actionTag?: string;
}

export function getDinerVerdictReaction(result: PeelResult): DinerVerdictReaction {
  const diner = result.diner;
  const persona = result.persona ?? 'masc';
  const sib = persona === 'fem' ? 'Ate' : 'Kuya';

  if (result.timedOut) {
    const quotes: Record<DinerId, string> = {
      nanay: 'Malamig na ang kanin! Bukas na lang?',
      tatay: 'Tagal naman nak, nag-kape na ko.',
      bunso: `${sib}, tapos na ko kumain!`,
    };
    return {
      mood: 'horrified',
      quote: quotes[diner],
      actionTag: "TIME'S UP!",
    };
  }

  if (result.microShardsMissed > 0) {
    const quotes: Record<DinerId, string> = {
      nanay: 'PWEH! May balat pa!!',
      tatay: 'ARAY! Ngipin ko!!',
      bunso: `KRAK! ${sib}, may balat pa!!`,
    };
    return {
      mood: 'crunch',
      quote: quotes[diner],
      actionTag: 'SPAT IT OUT!',
    };
  }

  if (result.flyLanded) {
    const quotes: Record<DinerId, string> = {
      nanay: 'HOY! Dinapuan ng langaw yan!!',
      tatay: 'May langaw na, ikaw na kumain.',
      bunso: `EWW ${sib}, may langaw yan!!`,
    };
    return {
      mood: 'horrified',
      quote: quotes[diner],
      actionTag: 'LANGAW ALERT!',
    };
  }

  const pct = result.eggRemainingPct;

  if (result.pancaked || pct <= 0) {
    const quotes: Record<DinerId, string> = {
      nanay: 'Over naman sa pagdugmok, anak!!',
      tatay: 'Bili ka na lang sa tindahan.',
      bunso: `${sib}, flat na yung itlog!!`,
    };
    return { mood: 'horrified', quote: quotes[diner] };
  }

  if (pct < 10) {
    const quotes: Record<DinerId, string> = {
      nanay: "Itlog ba 'to o mumo?!",
      tatay: 'Sinangag na lang kakainin ko.',
      bunso: `${sib}, 0/10. Walang natira.`,
    };
    return { mood: 'laughing', quote: quotes[diner] };
  }

  if (pct < 40) {
    const quotes: Record<DinerId, string> = {
      nanay: 'Yolk na lang?! Sayang itlog.',
      tatay: 'Parang holen. Paldo ang balat.',
      bunso: `${sib}, nasaan yung puti?!`,
    };
    return { mood: 'laughing', quote: quotes[diner] };
  }

  if (pct < 70) {
    const quotes: Record<DinerId, string> = {
      nanay: "Kinagat ba ng daga 'to?",
      tatay: 'Anong nangyari dito, nak?',
      bunso: `${sib}, bakit may bawas na agad?`,
    };
    return { mood: 'judging', quote: quotes[diner] };
  }

  if (pct < 95) {
    const quotes: Record<DinerId, string> = {
      nanay: 'Pwede na, kain na tayo.',
      tatay: 'Ayos, saktong tapsilog.',
      bunso: `Solid ${sib}. Akin na yan.`,
    };
    return { mood: 'happy', quote: quotes[diner] };
  }

  const quotes: Record<DinerId, string> = {
    nanay: 'Aba, ang kinis pagkabalat!',
    tatay: 'Gumamit ka ng kutsara no?',
    bunso: `Galing mo ${sib}, parang chef ah.`,
  };
  return { mood: 'impressed', quote: quotes[diner] };
}
