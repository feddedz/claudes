/* EVOLUTION — mutations, life stages, heritage perks */

const TRAITS = {
  flagella: { name: 'Flagella',        icon: '🌀', max: 3, desc: '+13% swim speed and a longer, whippier tail.' },
  jet:      { name: 'Jet Siphon',      icon: '💨', max: 3, desc: 'Dash is faster and costs less energy.' },
  spikes:   { name: 'Spikes',          icon: '🦔', max: 3, desc: 'Predators that bite you get stunned and flee.' },
  shell:    { name: 'Armor Plating',   icon: '🛡️', max: 3, desc: '−20% damage taken, but −4% speed.' },
  eyes:     { name: 'Compound Eyes',   icon: '👁️', max: 3, desc: 'See farther in the dark. Radar arrows warn of faraway predators.' },
  glow:     { name: 'Bioluminescence', icon: '💡', max: 3, desc: 'Lights up the deep and pulls nearby food toward you.' },
  electric: { name: 'Electric Pulse',  icon: '⚡', max: 3, desc: 'Periodically paralyzes everything nearby.' },
  regen:    { name: 'Regeneration',    icon: '💚', max: 3, desc: 'Heal an extra 1.5 HP per second.' },
  camo:     { name: 'Camouflage',      icon: '🫥', max: 3, desc: 'Predators notice you from 22% less distance.' },
  maw:      { name: 'Gaping Maw',      icon: '🦷', max: 3, desc: 'Swallow creatures that are closer to your size.' },
  digest:   { name: 'Efficient Gut',   icon: '🍽️', max: 3, desc: '+12% DNA from everything you eat.' },
};

const STAGES = [
  { name: 'Protocell', segs: 1 },
  { name: 'Wriggler',  segs: 3 },
  { name: 'Swimmer',   segs: 4 },
  { name: 'Hunter',    segs: 6 },
  { name: 'Leviathan', segs: 8 },
];

const PERKS = {
  hardy:   { name: 'Hardy Genes',     icon: '❤️', max: 3, desc: '+20 starting health per level.',  cost: (l) => 20 * (l + 1) },
  head:    { name: 'Head Start',      icon: '🧬', max: 3, desc: 'Begin every run with +8 DNA per level.', cost: (l) => 20 * (l + 1) },
  scholar: { name: 'Quick Learner',   icon: '📈', max: 3, desc: '+8% DNA from everything per level.', cost: (l) => 25 * (l + 1) },
  lucky:   { name: 'Lucky Mutations', icon: '🍀', max: 2, desc: 'One extra mutation choice per level.', cost: (l) => 45 * (l + 1) },
};

const FINALE_LEVEL = 12;
const FINALE_TIME = 40;
const needFor = (level) => 8 + 4 * level;
const radiusFor = (level, frac) => 12 * Math.pow(1.12, level + frac);
const stageIndex = (level) => Math.min(STAGES.length - 1, Math.floor(level / 3));

const NPC_NAMES = ['Gulper', 'Snapjaw', 'Lurker', 'Razorfin', 'Voidmaw', 'Thrasher', 'Glimmerfang', 'Drifter'];
