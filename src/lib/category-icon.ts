// The database stores no icon for a category, so it follows from the name. First match wins.
const ICONS = [
  ["phone", /\b(hp|handphone|ponsel|phone|sosmed|medsos|scroll(ing)?|tiktok|instagram)\b/],
  ["sleep", /tidur|\b(sleep|nap)/],
  ["study", /belajar|kuliah|sekolah|kelas|\b(study|learn|baca|membaca|read|les\b|course|class)/],
  ["work", /kerja|kantor|\b(work(?!out)|office|deep work|bisnis|proyek|project)/],
  ["food", /makan|sarapan|masak|\b(meal|food|eat|lunch|dinner|breakfast|cook)/],
  ["sport", /olahraga|\b(gym|lari|sport|workout|exercise|fitness|yoga|futsal|badminton|run(ning)?\b)/],
  ["travel", /perjalanan|jalan|macet|\b(travel|commut|transport|nyetir|driv)/],
  ["video", /konten|\b(content|syuting|edit)/],
  ["game", /\b(game|gaming|main)\b/],
  ["fun", /hiburan|nonton|film|youtube|netflix|\b(movie|tv|entertainment|anime)/],
  ["people", /keluarga|teman|sosial|pacar|\b(family|friend|social|nongkrong)/],
  ["shop", /belanja|\b(shop)/],
  ["bath", /mandi|skincare|\b(shower|bath|hygiene)/],
  ["rest", /istirahat|santai|\b(rest|break|relax|me time)/],
  ["home", /rumah|beres|bersih|cuci|\b(chore|clean|home)/],
  ["write", /menulis|nulis|jurnal|\b(writ|journal)/],
] as const;

export type CategoryIconName = (typeof ICONS)[number][0];

/** The icon that fits a category's name, or null when none does. */
export function categoryIcon(name: string): CategoryIconName | null {
  const lower = name.toLowerCase();
  return ICONS.find(([, pattern]) => pattern.test(lower))?.[0] ?? null;
}
