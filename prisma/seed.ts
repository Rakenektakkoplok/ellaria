import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

const connectionString = process.env.DATABASE_URL_UNPOOLED ?? process.env.DIRECT_URL ?? process.env.DATABASE_URL

if (!connectionString) {
  throw new Error('DATABASE_URL_UNPOOLED, DIRECT_URL, or DATABASE_URL is required to seed Ellaria.')
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, max: 1, connectionTimeoutMillis: 20_000 }),
})

const genres = [
  'Shounen', 'Seinen', 'Shoujo', 'Josei', 'Kodomo',
  'Action', 'Adventure', 'Comedy', 'Drama', 'Fantasy',
  'Historical', 'Horror', 'Mystery', 'Psychological', 'Romance',
  'Sci-Fi', 'Slice of Life', 'Supernatural', 'Tragedy', 'Thriller',
  'Crime', 'Echi',
  'School Life', 'Workplace', 'Family', 'Medical', 'Military',
  'Police', 'Post-Apocalyptic', 'Cyberpunk', 'Steampunk',
  'Historical Drama', 'Space', 'Urban', 'Rural', 'College Life',
  'Office', 'Hospital', 'Prison', 'Courtroom', 'Royal Court',
  'Kingdom', 'Empire', 'Slums', 'Wild West', 'Desert', 'Ocean',
  'Island', 'Laboratory', 'Asylum', 'Subterranean',
  'Isekai', 'Reverse Isekai', 'System', 'Regression',
  'Reincarnation', 'Cultivation', 'Xianxia', 'Xuanhuan', 'Wuxia',
  'Murim', 'Dungeon', 'Tower', 'Game', 'LitRPG', 'Otome Game',
  'Villainess', 'Hunter', 'Leveling', 'Gate', 'Transmigration',
  'Possession', 'Virtual Reality', 'MMORPG', 'Tower Climbing',
  'Second Chance', 'Returnee', 'Summoned', 'Rebirth',
  'Acrobatics', 'Secret Identity',
  'Sports', 'Martial Arts', 'Survival', 'Superhero', 'Mecha',
  'Delinquents', 'Football', 'Basketball', 'Baseball', 'Volleyball',
  'Tennis', 'Boxing', 'MMA', 'Wrestling', 'Swimming',
  'Track and Field', 'Cycling', 'Motorsport', 'Golf', 'E-Sports',
  'Chess', 'Go', 'Shogi', 'Mahjong', 'Card Games', 'Gambling',
  'Archery', 'Kendo', 'Judo', 'Karate', 'Taekwondo', 'Fencing',
  'Surfing', 'Skateboarding', 'Ice Skating', 'Gymnastics',
  'Ping Pong', 'Badminton',
  'Gourmet', 'Cooking', 'Food', 'Baking', 'Restaurant', 'Bar',
  'Music', 'Band', 'Idol', 'Singing', 'Dance', 'Art', 'Painting',
  'Calligraphy', 'Photography', 'Fashion', 'Acting', 'Theatre',
  'Filmmaking', 'Crafting',
  'Magic', 'Vampire', 'Zombies', 'Demons', 'Monsters',
  'Time Travel', 'Aliens', 'Angels', 'Ghosts', 'Yokai',
  'Mythology', 'Dragons', 'Elves', 'Orcs', 'Dwarves',
  'Necromancy', 'Alchemy', 'Witchcraft', 'Shamanism', 'Exorcism',
  'Curse', 'Shape Shifter', 'Werewolf', 'Mermaid', 'Gods',
  'Deities', 'Beastmen',
  'Harem', 'Reverse Harem', 'Love Triangle', 'Boys Love',
  'Girls Love', 'Shounen Ai', 'Shoujo Ai', 'Yaoi BL', 'Yuri GL',
  'Smut 18+', 'Arranged Marriage', 'Contract Marriage',
  'Fake Relationship', 'Co-habitation', 'Childhood Friends',
  'Enemies to Lovers', 'Age Gap', 'Office Romance',
  'Unrequited Love', 'First Love', 'Forbidden Love', 'Polyamory',
  'Fluff', 'Teasing',
  'Business', 'Finance', 'Politics', 'Trading', 'Farming',
  'Building', 'Management', 'Kingdom Building', 'Teacher',
  'Student', 'Doctor', 'Nurse', 'Lawyer', 'Detective', 'Spy',
  'Assassin', 'Mercenary', 'Knight', 'Ninja', 'Samurai',
  'Pirate', 'Thief', 'Hunter Guild', 'Adventurer', 'Chef',
  'Craftsman', 'Blacksmith', 'Tailor',
  'Gore', 'Bloody', 'Violence', 'Revenge', 'Betrayal',
  'Dark Fantasy', 'Survival Horror', 'Psychological Horror',
  'Mind Games', 'Monsters Inside', 'Insanity', 'Dystopia',
  'Apocalypse', 'Disaster', 'War', 'Strategy', 'Tactics',
  'Corruption', 'Conspiracy', 'Cult', 'Kidnapping', 'Hostage',
  'Terrorism',
  'Philosophical', 'guide', 'esper', 'Parody', 'Satire',
  'Slapstick', 'Monster Girls', 'Crossdressing', 'Gender Bender',
  'Body Swap', 'Gag', '4-Koma', 'Short Stories', 'Anthology',
  'Webtoon', 'Full Color', 'CGI', 'Showbiz', 'Streaming',
  'Vtubers', 'Social Media', 'Hacking', 'Robots', 'Androids',
  'Artificial Intelligence', 'Clones', 'Genetics', 'Mutants',
  'Superpowers', 'Espers', 'Telekinesis', 'Time Loop',
  'Parallel World', 'Multiverse', 'Dungeon Core',
  'Monster Evolution', 'Pet Companion', 'Raising Children',
  'Parenthood', 'Cute Girls Doing Cute Things',
  'Cute Boys Doing Cute Things', 'Camping', 'Fishing', 'Travel',
  'Tourism', 'Hot Springs', 'Spa', 'Video Games', 'Board Games',
  'Escape Room', 'Treasure Hunt', 'Archaeology', 'Antiques',
  'Museum', 'Astronomy', 'Aviation', 'Nautical', 'Train',
  'Automobile', 'Bikes', 'Animal Companions', 'Cats', 'Dogs',
  'Boutique', 'Hotel Management', 'Tavern', 'Alchemy Shop',
  'Magic Academy', 'Hero Party', 'Demon King',
  'Hero vs Demon King', 'False Hero', 'S-Rank',
  'F-Rank to S-Rank', 'Overpowered Main Character',
  'Weak to Strong', 'Smart Main Character', 'Anti-Hero',
  'Villain Main Character', 'Non-Human Main Character'
]

const dailyRewards = [
  { day: 1, coins: 10, exp: 5 },
  { day: 2, coins: 15, exp: 8 },
  { day: 3, coins: 20, exp: 10 },
  { day: 4, coins: 25, exp: 12 },
  { day: 5, coins: 30, exp: 15 },
  { day: 6, coins: 40, exp: 20 },
  { day: 7, coins: 75, exp: 35 },
]

async function main() {
  console.log('Starting Ellaria seed...')

  for (const name of genres) {
    const slug = name
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')

    await prisma.genre.upsert({
      where: { slug },
      update: { name },
      create: { name, slug },
    })
  }

  for (const reward of dailyRewards) {
    const existingReward = await prisma.dailyReward.findFirst({
      where: { day: reward.day },
      select: { id: true },
    })

    if (existingReward) {
      await prisma.dailyReward.update({
        where: { id: existingReward.id },
        data: {
          coins: reward.coins,
          exp: reward.exp,
        },
      })
    } else {
      await prisma.dailyReward.create({
        data: reward,
      })
    }
  }

  console.log(`Successfully seeded ${genres.length} genres.`)
  console.log(`Successfully seeded ${dailyRewards.length} daily rewards.`)
}

main()
  .catch((error) => {
    console.error('Seed failed:', error)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
