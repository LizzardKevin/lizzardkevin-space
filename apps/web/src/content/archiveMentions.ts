const references = {
  profile: [
    ["arch_sovereignty_of_voices", "联合国北草坪", "North Lawn at the United Nations"],
    ["arch_antarctic_station", "南极的科考站", "research station in Antarctica"],
    ["photo_nyc_storybook", "Memory Capsule", "Memory Capsule"],
    ["music_peekaboo_live", "PeeKaBoo", "PeeKaBoo"],
    ["game_shenzhen_waters", "深圳的三段水岸", "fishing game"],
    ["game_detective_study", "推理游戏", "AI detective"],
    ["tool_voxnip", "截语", "VoXnip"],
  ],
  journal: [
    ["game_shenzhen_waters", "《摸鱼》", "Moyu"],
    ["game_shenzhen_waters", "深圳水边的渔船", "fishing boat from the Shenzhen waterfront"],
    ["game_detective_study", "雪夜庄园的书房", "study from a snowbound manor"],
  ],
} as const;

// The reflowing reader and the 3D projection share the same text ranges.
export function archiveMentions(text: string, language: "zh" | "en", section: keyof typeof references) {
  const matches = [];
  for (const [id, zh, en] of references[section]) {
    const word = language === "en" ? en : zh;
    const start = text.indexOf(word);
    if (start >= 0) matches.push({ id, start, end: start + word.length });
  }
  return matches.sort((a, b) => a.start - b.start);
}
