export type EggSpeechEvent =
  | 'soft_tap'
  | 'cracked'
  | 'strain'
  | 'rip'
  | 'burn'
  | 'hubris'
  | 'clean_streak'
  | 'fly_landed';

const LINES: Record<EggSpeechEvent, readonly string[]> = {
  soft_tap: ['Yun na yun?', 'Hina naman.', 'Isa pa nga.'],
  cracked: ['Aray ko!', 'Dahan-dahan!', 'Hoy masakit!'],
  strain: ['Huy dahan-dahan!', 'Sandali lang!', 'Masisira ako!'],
  rip: ['ARAY KO PO!!', 'Yung puti ko!!', 'Ubos na ko!', 'Sayang itlog!'],
  burn: ['Init no?', 'Paso ka!', 'Mainit pa yan!'],
  hubris: ['Konti na lang...', 'Wag kang magmadali.'],
  clean_streak: ['Smooth ah.', 'Chamba lang yan.', 'Tuloy mo lang.'],
  fly_landed: ['HOY MAY LANGAW!!', 'Bugawin mo yan!!'],
};

export function pickTaglishLine(event: EggSpeechEvent): string {
  const list = LINES[event];
  return list[Math.floor(Math.random() * list.length)];
}
