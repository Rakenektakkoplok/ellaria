import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { Crown, Shield, Sparkles, BookOpen, BadgeCheck, Eye, Settings2, Grid3X3, Coins, Repeat2, Bookmark, Heart, Palette, Languages, User, ShieldCheck } from 'lucide-react'
import ShareProfileButton from '@/components/profile/ShareProfileButton'
import ProfileVisitorsPanel from '@/components/profile/ProfileVisitorsPanel'
import { authOptions } from '@/lib/auth/auth'
import { prisma } from '@/lib/db/prisma'
import { hasUnlimitedCoins } from '@/lib/coins/wallet.service'
import FollowStats from '@/components/profile/FollowStats'
import ProfileStories from '@/components/profile/ProfileStories'
import ProfileHighlights from '@/components/profile/ProfileHighlights'

export const dynamic = 'force-dynamic'

export default async function ProfilePage() {
 const session=await getServerSession(authOptions)
 if(!session?.user?.id) redirect('/login')
 const user=await prisma.user.findUnique({where:{id:session.user.id},select:{
  id:true,displayName:true,username:true,avatar:true,coverImage:true,bio:true,role:true,userRoles:{select:{role:true}},coins:true,exp:true,level:true,followersCount:true,followingCount:true,profileNameColor:true,profileNameFont:true,profileRoleIcon:true,profileVerifiedBadgeColor:true,
  titles:{where:{isActive:true},select:{title:{select:{id:true,name:true,color:true}}},take:1},
  frames:{where:{isActive:true},select:{frame:{select:{image:true,name:true}}},take:1},
  profileBanners:{where:{isActive:true},select:{banner:{select:{image:true}}},take:1},
  badges:{select:{badge:{select:{name:true,category:true}}}},
  _count:{select:{stories:{where:{isArchived:false,expiresAt:{gt:new Date()}}},postLikes:true}}
 }})
 if(!user) redirect('/login')
 const [unlimited,visitors,likesReceived,profileStories]=await Promise.all([hasUnlimitedCoins(user.id),prisma.profileView.count({where:{profileId:user.id}}),prisma.postLike.count({where:{post:{userId:user.id}}}),prisma.story.findMany({where:{userId:user.id,isArchived:false,expiresAt:{gt:new Date()}},select:{id:true,mediaUrl:true,mediaType:true,caption:true,visibility:true,createdAt:true,user:{select:{username:true,displayName:true,avatar:true}},_count:{select:{views:true}}},orderBy:{createdAt:'desc'},take:30})])
 const name=user.displayName?.trim()||user.username
 const roles=Array.from(new Set([user.role,...user.userRoles.map(x=>x.role)])).filter(x=>x!=='USER')
 const isFounder=roles.includes('FOUNDER')
 const title=user.titles[0]?.title
 const verified=isFounder||user.badges.some(x=>x.badge.category.toLowerCase().includes('verified')||x.badge.name.toLowerCase().includes('verified'))
 const stories=user._count.stories>0
 const expProgress=Math.min((user.exp%1000)/10,100)
 const RoleIcon=user.profileRoleIcon==='shield'?Shield:user.profileRoleIcon==='sparkles'?Sparkles:user.profileRoleIcon==='book'?BookOpen:Crown
 const roleIcons:Record<string,typeof User>={FOUNDER:Crown,ADMIN:ShieldCheck,MODERATOR:Shield,CREATOR:Palette,TRANSLATOR:Languages}
 const font=user.profileNameFont==='serif'?'Georgia,serif':user.profileNameFont==='mono'?'monospace':user.profileNameFont==='rounded'?'ui-rounded,system-ui,sans-serif':'inherit'
 const tabs=[
  ['Postingan',`/profile/${encodeURIComponent(user.username)}?tab=posts`,Grid3X3],
  ['Series',`/profile/${encodeURIComponent(user.username)}?tab=series`,BookOpen],
  ['Dibagikan',`/profile/${encodeURIComponent(user.username)}?tab=shared`,Repeat2],
  ['Favorit',`/profile/${encodeURIComponent(user.username)}?tab=favorites`,Bookmark],
  ['Disukai',`/profile/${encodeURIComponent(user.username)}?tab=liked`,Heart],
 ] as const
 const banner=user.profileBanners[0]?.banner.image||user.coverImage
 return <main className="min-h-screen bg-[#DFE6E9] px-3 pb-28 pt-4 text-[#263653] sm:px-5 sm:pt-6">
  <div className="mx-auto max-w-4xl overflow-hidden rounded-2xl border border-[#97A7D3]/40 bg-white/80 shadow-xl shadow-[#263653]/10 backdrop-blur">
   <div className="relative h-40 overflow-hidden bg-gradient-to-r from-[#97A7D3]/70 via-[#97A7D3]/35 to-[#DFE6E9] sm:h-52 md:h-60" style={banner?{backgroundImage:`linear-gradient(90deg,rgba(20,35,58,.12),rgba(20,35,58,.02)),url("${banner}")`,backgroundSize:'cover',backgroundPosition:'center'}:undefined}>
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent via-[#DFE6E9]/50 to-[#DFE6E9]/95 backdrop-blur-md [mask-image:linear-gradient(to_bottom,transparent,black_35%)]"/>
    <div className="absolute right-3 top-3 z-20 flex gap-2">
     <Link href="/profile/views" aria-label="Pengunjung profil" title="Pengunjung profil" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/50 bg-white/80 text-[#263653] shadow-sm backdrop-blur"><Eye className="h-4 w-4"/></Link>
     <Link href="/settings/profile" aria-label="Semua pengaturan" title="Semua pengaturan" className="flex h-10 w-10 items-center justify-center rounded-full border border-white/50 bg-white/80 text-[#263653] shadow-sm backdrop-blur"><Settings2 className="h-4 w-4"/></Link>
    </div>
   </div>
   <div className="px-4 pb-5 sm:px-6 sm:pb-7">
    <div className="-mt-12 flex items-end justify-between gap-3 sm:-mt-14">
     <Link href="#my-profile-stories" aria-label="Buka Story" className={`relative z-10 h-[88px] w-[88px] shrink-0 rounded-full p-[3px] sm:h-[104px] sm:w-[104px] ${stories?'bg-gradient-to-tr from-[#F2A65A] via-[#E86B91] to-[#8B7BD6]':'bg-white'}`}>
      <span className="block h-full w-full rounded-full bg-white p-[3px]"><span className="relative block h-full w-full overflow-visible rounded-full bg-[#DFE6E9]">
       {user.avatar?<img src={user.avatar} alt={name} className="h-full w-full rounded-full object-cover"/>:<span className="flex h-full w-full items-center justify-center rounded-full text-3xl font-bold text-[#536A9F]">{name[0]?.toUpperCase()}</span>}
       {user.frames[0]?.frame.image&&<img src={user.frames[0].frame.image} alt={user.frames[0].frame.name} className="pointer-events-none absolute left-1/2 top-1/2 z-10 h-[104px] w-[104px] max-w-none -translate-x-1/2 -translate-y-1/2 object-contain sm:h-[122px] sm:w-[122px]"/>}
      </span></span>
     </Link>
     <div className="mb-1 flex gap-2">
      <ShareProfileButton username={user.username}/>
      <Link href="/settings" aria-label="Pengaturan akun" title="Pengaturan akun" className="flex h-10 w-10 items-center justify-center rounded-full border border-[#97A7D3]/35 bg-white/80"><Settings2 className="h-4 w-4"/></Link>
     </div>
    </div>
    <div className="mt-3">
     <div className="flex flex-wrap items-center gap-2">
      <h1 className="break-all text-2xl font-bold sm:text-3xl" style={{color:user.profileNameColor||'#263653',fontFamily:font}}>{name}</h1>
      {verified&&<BadgeCheck className="h-5 w-5 fill-[#3B82F6]/10" style={{color:isFounder?'#D6A84F':user.profileVerifiedBadgeColor||'#3B82F6'}} aria-label={isFounder?'Founder verified':'Verified'}/>}
      {roles.map(role=>{const Icon=roleIcons[role]||RoleIcon;return <span key={role} className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${role==='FOUNDER'?'border-[#D6A84F]/45 bg-[#FFF4D8] text-[#805D1C]':'border-[#97A7D3]/45 bg-[#97A7D3]/15 text-[#34496f]'}`}><Icon className="h-3 w-3"/>{role}</span>})}
      {!roles.length&&title&&<span className="rounded-full border px-2.5 py-1 text-[10px] font-semibold" style={{color:title.color||'#536A9F',borderColor:title.color||'#97A7D3'}}>{title.name}</span>}
     </div>
     <p className="mt-1 text-sm text-[#7180a0]">@{user.username}</p>
     <p className="mt-3 max-w-2xl whitespace-pre-wrap text-sm leading-6 text-[#52638E]">{user.bio||'Belum ada bio.'}</p>
    </div>
    <div className="mt-5"><FollowStats userId={user.id} followersCount={user.followersCount} followingCount={user.followingCount} likesCount={likesReceived} username={user.username}/></div>
    <div className="mt-4 grid grid-cols-3 gap-2">
     <div className={`rounded-xl border p-3 ${isFounder?'border-[#D6A84F]/45 bg-gradient-to-br from-[#FFF8E8] to-[#EAD7A6]/35':'border-[#97A7D3]/30 bg-[#DFE6E9]/55'}`}><p className="text-[11px] text-[#7180a0]">Coin</p><p className="mt-1 text-sm font-bold sm:text-base">{unlimited||isFounder?<span className="inline-flex items-center gap-1 text-[#805D1C]"><Coins className="h-4 w-4 text-[#B58A36]"/>Unlimited</span>:user.coins.toLocaleString('id-ID')}</p></div>
     <div className={`rounded-xl border p-3 ${isFounder?'border-[#D6A84F]/45 bg-gradient-to-br from-[#FFF8E8] to-[#EAD7A6]/35':'border-[#97A7D3]/30 bg-[#DFE6E9]/55'}`}><p className="text-[11px] text-[#7180a0]">Level</p><p className={`mt-1 text-base font-bold ${isFounder?'text-[#805D1C]':''}`}>{isFounder?<span className="inline-flex items-center gap-1"><Crown className="h-4 w-4 text-[#B58A36]"/>Unlimited</span>:user.level.toLocaleString('id-ID')}</p></div>
     <div className={`rounded-xl border p-3 ${isFounder?'border-[#D6A84F]/45 bg-gradient-to-br from-[#FFF8E8] to-[#EAD7A6]/35':'border-[#97A7D3]/30 bg-[#DFE6E9]/55'}`}><p className="text-[11px] text-[#7180a0]">EXP</p><p className={`mt-1 text-sm font-bold sm:text-base ${isFounder?'text-[#805D1C]':''}`}>{isFounder?<span className="inline-flex items-center gap-1"><Sparkles className="h-4 w-4 text-[#B58A36]"/>Unlimited</span>:user.exp.toLocaleString('id-ID')}</p></div>
    </div>
    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#97A7D3]/20"><div className="h-full rounded-full bg-[#7185B8]" style={{width:`${expProgress}%`}}/></div>
    <div className="mt-5"><ProfileVisitorsPanel username={user.username}/></div>
   </div>
  </div>
  <div id="my-profile-stories" className="mx-auto max-w-4xl"><ProfileStories stories={profileStories.map(story=>({...story,createdAt:story.createdAt.toISOString()}))} isOwner/></div>
  <ProfileHighlights username={user.username} isOwner />
  <nav aria-label="Navigasi konten profil" className="mx-auto mt-4 flex max-w-4xl gap-1 overflow-x-auto rounded-xl border border-[#97A7D3]/35 bg-white/80 p-1.5 [scrollbar-width:none]">
   {tabs.map(([label,href,Icon])=><Link key={label} href={href} title={label} className="flex min-w-[74px] shrink-0 flex-col items-center gap-1 rounded-lg px-3 py-2 text-[#536A9F] hover:bg-[#97A7D3]/15"><Icon className="h-5 w-5"/><span className="text-[9px] font-medium">{label}</span></Link>)}
  </nav>
 </main>
}
