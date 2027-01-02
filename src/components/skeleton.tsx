/** Placeholder activities in minutes of a day: rough shapes of real days, not data. */
const DAYS = [
  [[0, 300], [360, 420], [480, 720], [780, 1020], [1140, 1260], [1320, 1440]],
  [[0, 270], [330, 390], [450, 690], [750, 960], [1080, 1170], [1290, 1440]],
  [[0, 330], [420, 480], [540, 720], [780, 1080], [1200, 1290], [1350, 1440]],
];

/** Fills a box that stands for one day from midnight to midnight. */
export function SkeletonDay({ date }: { date: string | number }) {
  const day = DAYS[Number(String(date).slice(-2)) % DAYS.length];
  return day.map(([from, to]) => (
    <div key={from} aria-hidden="true" className="skeleton absolute inset-x-[3px] rounded-md" style={{ top: `calc(${from / 14.4}% + 1px)`, height: `calc(${(to - from) / 14.4}% - 2px)` }} />
  ));
}
