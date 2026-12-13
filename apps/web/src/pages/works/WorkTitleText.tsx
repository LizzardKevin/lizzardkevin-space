/** Mixed work names keep their original spelling, spaces and Latin metrics. */
export function WorkTitleText({ title }: { title: string }) {
  if (!/[a-z]/i.test(title) || !/\p{Script=Han}/u.test(title)) return title;
  return title.split(/(\p{Script=Han}+)/u).map((part, i) =>
    i % 2 ? <span key={i} className="title-han">{part}</span> : part,
  );
}
