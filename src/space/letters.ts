import { ALPHABET } from '../roots';

/**
 * The order of the letters by place of articulation, from the throat to the lips,
 * as al-Khalil arranges them in Kitab al-Ayn (ع ح ه خ غ · ق ك · ج ش ض · ص س ز ·
 * ط د ت · ظ ذ ث · ر ل ن · ف ب م · و ا ي ء), with ا and ء written أ.
 */
export const MAKHRAJ_ORDER = 'عحهخغقكجشضصسزطدتظذثرلنفبمويأ'.split('');

export type AxisOrder = 'alpha' | 'makhraj';

export function lettersIn(order: AxisOrder): string[] {
  return order === 'makhraj' ? MAKHRAJ_ORDER : ALPHABET;
}

/** al-Khalil's families of letters, named after where they start (introduction of Kitab al-Ayn) */
const GROUPS: { name: string; where: string; letters: string }[] = [
  { name: 'حلقية', where: 'مبدؤها من الحلق', letters: 'عحهخغ' },
  { name: 'لهوية', where: 'مبدؤها من اللهاة', letters: 'قك' },
  { name: 'شَجْرية', where: 'مبدؤها من شَجْر الفم، أي مَفرجه', letters: 'جشض' },
  { name: 'أَسَلية', where: 'مبدؤها من أَسَلة اللسان، وهي مستدقّ طرفه', letters: 'صسز' },
  { name: 'نِطْعية', where: 'مبدؤها من نِطْع الغار الأعلى', letters: 'طدت' },
  { name: 'لِثَوية', where: 'مبدؤها من اللثة', letters: 'ظذث' },
  { name: 'ذَلَقية', where: 'مبدؤها من ذَلَق اللسان، وهو طرفه', letters: 'رلن' },
  { name: 'شفوية', where: 'مبدؤها من الشفة', letters: 'فبم' },
  { name: 'هوائية (جوفية)', where: 'هاوية في الهواء لا يتعلق بها شيء', letters: 'ويأ' },
];

/** The place of articulation of each letter, as Sibawayh describes it (al-Kitab, باب الإدغام) */
const PLACE: Record<string, string> = {
  'أ': 'أقصى الحلق',
  'ه': 'أقصى الحلق',
  'ع': 'أوسط الحلق',
  'ح': 'أوسط الحلق',
  'غ': 'أدنى الحلق من الفم',
  'خ': 'أدنى الحلق من الفم',
  'ق': 'أقصى اللسان وما فوقه من الحنك الأعلى',
  'ك': 'أسفل من موضع القاف من اللسان قليلًا',
  'ج': 'وسط اللسان ووسط الحنك الأعلى',
  'ش': 'وسط اللسان ووسط الحنك الأعلى',
  'ي': 'وسط اللسان ووسط الحنك الأعلى',
  'ض': 'أول حافة اللسان وما يليها من الأضراس',
  'ل': 'حافة اللسان من أدناها إلى منتهى طرفه',
  'ن': 'طرف اللسان وما فُوَيق الثنايا',
  'ر': 'طرف اللسان، أدخلُ في ظهره قليلًا من النون',
  'ط': 'طرف اللسان وأصول الثنايا',
  'د': 'طرف اللسان وأصول الثنايا',
  'ت': 'طرف اللسان وأصول الثنايا',
  'ص': 'طرف اللسان وفُوَيق الثنايا السفلى',
  'س': 'طرف اللسان وفُوَيق الثنايا السفلى',
  'ز': 'طرف اللسان وفُوَيق الثنايا السفلى',
  'ظ': 'طرف اللسان وأطراف الثنايا',
  'ذ': 'طرف اللسان وأطراف الثنايا',
  'ث': 'طرف اللسان وأطراف الثنايا',
  'ف': 'باطن الشفة السفلى وأطراف الثنايا العُلى',
  'ب': 'ما بين الشفتين',
  'م': 'ما بين الشفتين',
  'و': 'ما بين الشفتين',
};

// the classical attributes (صفات الحروف), by their mnemonic sets
const MAHMUS = 'فحثهشخصسكت';      // «فحثّه شخص سكت»: voiceless; the rest are voiced (مجهورة)
const SHADID = 'أجدقطبكت';        // «أجد قط بكت»: stops
const MUTAWASSIT = 'لنعمر';       // «لن عمر»: between stop and fricative
const MUSTALI = 'خصضغطقظ';        // «خص ضغط قظ»: raised
const MUTBAQ = 'صضطظ';            // emphatic (covered)
const QALQALA = 'قطبجد';          // «قطب جد»
const SAFIR = 'صسز';              // sibilants
const SPECIAL: Record<string, string> = {
  'ش': 'متفشٍّ', 'ر': 'مكرَّر', 'ل': 'منحرف', 'م': 'أغنّ', 'ن': 'أغنّ', 'و': 'ليّن', 'ي': 'ليّن', 'ض': 'مستطيل',
};

export interface LetterPhonetics {
  group: string;       // al-Khalil's family
  groupWhere: string;
  place: string;       // Sibawayh's place of articulation
  traits: string[];    // صفات
}

export function phonetics(letter: string): LetterPhonetics | null {
  const g = GROUPS.find((x) => x.letters.includes(letter));
  if (!g || !PLACE[letter]) return null;
  const traits = [
    MAHMUS.includes(letter) ? 'مهموس' : 'مجهور',
    SHADID.includes(letter) ? 'شديد' : MUTAWASSIT.includes(letter) ? 'بين الشدة والرخاوة' : 'رِخو',
  ];
  if (MUTBAQ.includes(letter)) traits.push('مُطبَق مستعلٍ');
  else if (MUSTALI.includes(letter)) traits.push('مستعلٍ');
  if (QALQALA.includes(letter)) traits.push('مقلقَل');
  if (SAFIR.includes(letter)) traits.push('صفيري');
  if (SPECIAL[letter]) traits.push(SPECIAL[letter]);
  return { group: g.name, groupWhere: g.where, place: PLACE[letter], traits };
}

export const AXIS_NAMES = ['الأول', 'الثاني', 'الثالث'] as const;
export const AXIS_AS = ['حرفًا أوّل', 'حرفًا ثانيًا', 'حرفًا ثالثًا'] as const;
